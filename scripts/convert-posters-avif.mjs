import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_SUPABASE_URL = "https://kohvdhjxcvqihvyfgodw.supabase.co";
const POSTER_BUCKET_PATH = "posters%20bucket";
const MAX_ASSET_BYTES = 65 * 1024;
const FETCH_TIMEOUT_MS = 15000;
const CONCURRENCY = 6;
const TIME_BUDGET_MS = 45 * 60 * 1000;
const MAX_ROUNDS = 40;
const SUPABASE_URL = (process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const DRY = process.argv.includes("--dry");
const ROUND_LIMIT = (() => {
  const index = process.argv.indexOf("--limit");
  const value = index !== -1 ? Number.parseInt(process.argv[index + 1], 10) : Number.NaN;
  return Number.isFinite(value) && value > 0 ? value : 150;
})();

function isAvif(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  const header = buffer.toString("ascii", 0, 64).toLowerCase();
  return header.includes("ftyp") && (header.includes("avif") || header.includes("avis"));
}

async function loadSharp() {
  const module = await import("sharp");
  return module.default || module;
}

async function convertAvif(sharp, input, width, height, quality = 65) {
  const qualities = [...new Set([quality, 55, 45, 35, 25, 15])];
  for (const value of qualities) {
    const output = await sharp(input)
      .rotate()
      .resize(width, height, { fit: "cover" })
      .avif({ quality: value, effort: 4 })
      .toBuffer();
    if (output.length <= MAX_ASSET_BYTES) return output;
    if (value === qualities[qualities.length - 1]) throw new Error(`AVIF exceeds ${MAX_ASSET_BYTES} bytes`);
  }
  throw new Error("AVIF conversion failed");
}

async function createSocialCard(sharp, input) {
  const background = await sharp(input)
    .rotate()
    .resize(1200, 630, { fit: "cover" })
    .blur(18)
    .modulate({ brightness: 0.45 })
    .png()
    .toBuffer();
  const overlay = await sharp(input)
    .rotate()
    .resize(400, 600, { fit: "cover" })
    .png()
    .toBuffer();
  const qualities = [75, 65, 55, 45, 35, 25];
  for (const quality of qualities) {
    const output = await sharp(background)
      .composite([{ input: overlay, left: 400, top: 15 }])
      .jpeg({ quality, mozjpeg: true })
      .toBuffer();
    if (output.length <= MAX_ASSET_BYTES) return output;
    if (quality === qualities[qualities.length - 1]) throw new Error(`Social card exceeds ${MAX_ASSET_BYTES} bytes`);
  }
  throw new Error("Social card conversion failed");
}

async function responseError(response) {
  const text = await response.text().catch(() => "");
  return text.slice(0, 200);
}

async function downloadSource(fetchImpl, sourceUrl) {
  let target;
  try {
    target = new URL(sourceUrl);
  } catch (error) {
    throw new Error("Invalid image source URL");
  }
  const hostname = target.hostname.toLowerCase();
  if (!["http:", "https:"].includes(target.protocol) || target.username || target.password || hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname.startsWith("169.254.")) {
    throw new Error("Unsafe image source URL");
  }
  const response = await fetchImpl(target.toString(), {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; CamaflixPosterBot/1.0)", Accept: "image/*,*/*;q=0.8" },
    redirect: "follow",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });
  if (!response.ok) throw new Error(`image download HTTP ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length < 512) throw new Error(`image too small (${buffer.length} bytes)`);
  return { buffer };
}

async function uploadAsset({ fetchImpl, supabaseUrl, serviceKey, assetPath, buffer, contentType }) {
  const response = await fetchImpl(`${supabaseUrl}/storage/v1/object/${POSTER_BUCKET_PATH}/${assetPath}`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": contentType,
      "x-upsert": "true",
      CacheControl: "31536000"
    },
    body: buffer,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });
  if (!response.ok) throw new Error(`storage upload failed: HTTP ${response.status} ${await responseError(response)}`);
  return `${supabaseUrl}/storage/v1/object/public/${POSTER_BUCKET_PATH}/${assetPath}`;
}

async function processAsset(options) {
  const fetchImpl = options.fetch || globalThis.fetch;
  const supabaseUrl = String(options.supabaseUrl || DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
  const serviceKey = String(options.serviceKey || "");
  if (!options.dry && !serviceKey) throw new Error("A service role key is required for uploads");
  const id = String(options.id || "");
  const table = options.type === "series" ? "series" : options.type === "dubbers" ? "dubbers" : "movies";
  const kind = options.kind === "dubber" || table === "dubbers" ? "dubber" : "poster";
  const sourceUrl = String(options.sourceUrl || "").trim();
  if (!id || !sourceUrl) throw new Error("An asset ID and source URL are required");
  const { buffer } = await downloadSource(fetchImpl, sourceUrl);
  const directAvif = isAvif(buffer);
  const sharp = directAvif && kind === "dubber" ? null : await loadSharp();
  const avif = directAvif
    ? buffer
    : await convertAvif(sharp, buffer, kind === "dubber" ? 400 : 600, kind === "dubber" ? 400 : 900, 65);
  const basePath = `avif/${table}/${encodeURIComponent(id)}`;
  const avifPath = `${basePath}.avif`;
  const socialPath = kind === "poster" ? `${basePath}-og.jpg` : "";
  const social = kind === "poster" ? await createSocialCard(sharp, buffer) : null;
  const publicAvifUrl = `${supabaseUrl}/storage/v1/object/public/${POSTER_BUCKET_PATH}/${avifPath}`;
  const publicSocialUrl = socialPath ? `${supabaseUrl}/storage/v1/object/public/${POSTER_BUCKET_PATH}/${socialPath}` : "";
  if (!options.dry) {
    await uploadAsset({ fetchImpl, supabaseUrl, serviceKey, assetPath: avifPath, buffer: avif, contentType: "image/avif" });
    if (social) await uploadAsset({ fetchImpl, supabaseUrl, serviceKey, assetPath: socialPath, buffer: social, contentType: "image/jpeg" });
  }
  return {
    posterUrl: publicAvifUrl,
    socialUrl: publicSocialUrl,
    avifBytes: avif.length,
    socialBytes: social ? social.length : 0,
    directAvif
  };
}

async function processPosterAsset(context, options) {
  return processAsset({
    fetch: context.fetch,
    supabaseUrl: context.supabaseUrl,
    serviceKey: context.serviceKey,
    id: options.id,
    type: options.type === "series" ? "series" : "movies",
    sourceUrl: options.poster,
    kind: "poster",
    dry: false
  });
}

async function processDubberAsset(context, options) {
  return processAsset({
    fetch: context.fetch,
    supabaseUrl: context.supabaseUrl,
    serviceKey: context.serviceKey,
    id: options.id,
    type: "dubbers",
    sourceUrl: options.avatar,
    kind: "dubber",
    dry: false
  });
}

const TABLES = {
  movies: { select: "id,title,type,poster", source: "poster", patch: "poster", kind: "poster" },
  series: { select: "id,title,type,poster", source: "poster", patch: "poster", kind: "poster" },
  dubbers: { select: "id,name,slug,avatar_url", source: "avatar_url", patch: "avatar_url", kind: "dubber" }
};

function headers() {
  return { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, Accept: "application/json" };
}

async function fetchRows(table) {
  const config = TABLES[table];
  const column = config.source;
  const filter = `&${column}=not.is.null&${column}=neq.&${column}=not.ilike.${encodeURIComponent("%.avif")}`;
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=${config.select}${filter}&order=id.asc&limit=${ROUND_LIMIT}`, {
    headers: headers(),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });
  if (!response.ok) throw new Error(`${table} fetch failed: HTTP ${response.status} ${await responseError(response)}`);
  const rows = await response.json();
  if (!Array.isArray(rows)) return [];
  return rows.filter((row) => row && row.id).map((row) => ({ ...row, __table: table }));
}

async function patchRow(row, patch) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${row.__table}?id=eq.${encodeURIComponent(row.id)}`, {
    method: "PATCH",
    headers: { ...headers(), "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify(patch),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });
  if (!response.ok) throw new Error(`DB update failed: HTTP ${response.status} ${await responseError(response)}`);
}

async function main() {
  if (!SERVICE_KEY) throw new Error("SUPABASE_SERVICE_ROLE_KEY is required");
  const started = Date.now();
  const summary = { converted: 0, dry: 0, skipped: 0, errors: [], rounds: 0 };
  console.log(`[avif] start ${DRY ? "(DRY RUN)" : ""} — limit ${ROUND_LIMIT}/table/round, budget ${TIME_BUDGET_MS / 60000} min`);
  console.log(`[avif] tables: ${Object.keys(TABLES).join(", ")}`);
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    if (Date.now() - started > TIME_BUDGET_MS) {
      console.log(`[avif] time budget reached after round ${round}`);
      break;
    }
    const queue = [];
    for (const table of Object.keys(TABLES)) {
      try {
        queue.push(...await fetchRows(table));
      } catch (error) {
        if (table !== "dubbers") throw error;
      }
    }
    if (!queue.length) {
      console.log(`[avif] all tables fully converted after ${round} round(s)`);
      break;
    }
    summary.rounds = round + 1;
    console.log(`[avif] round ${round + 1}: ${queue.length} row(s) queued`);
    const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      while (queue.length) {
        if (Date.now() - started > TIME_BUDGET_MS) return;
        const row = queue.shift();
        try {
          const config = TABLES[row.__table];
          const result = await processAsset({
            fetch: globalThis.fetch,
            supabaseUrl: SUPABASE_URL,
            serviceKey: SERVICE_KEY,
            id: row.id,
            type: row.__table,
            sourceUrl: row[config.source],
            kind: config.kind,
            dry: DRY
          });
          if (!DRY) await patchRow(row, { [config.patch]: result.posterUrl });
          if (DRY) summary.dry += 1;
          else summary.converted += 1;
        } catch (error) {
          if (summary.errors.length < 50) summary.errors.push({ id: row.id, table: row.__table, error: error.message });
        }
      }
    });
    await Promise.all(workers);
  }
  console.log(JSON.stringify(summary));
  if (summary.errors.length) process.exitCode = 1;
}

export { isAvif, createSocialCard, processAsset, processPosterAsset, processDubberAsset };

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
