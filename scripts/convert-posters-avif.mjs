import sharp from "sharp";

const SUPABASE_URL = (process.env.SUPABASE_URL || "https://kohvdhjxcvqihvyfgodw.supabase.co").replace(/\/+$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const POSTER_BUCKET_PATH = "posters%20bucket";
const DRY = process.argv.includes("--dry");
const ROUND_LIMIT = (() => {
  const i = process.argv.indexOf("--limit");
  const n = i !== -1 ? parseInt(process.argv[i + 1], 10) : NaN;
  return Number.isFinite(n) && n > 0 ? n : 150;
})();
const CONCURRENCY = 6;
const TIME_BUDGET_MS = 45 * 60 * 1000;
const MAX_ROUNDS = 40;
const FETCH_TIMEOUT_MS = 15000;
const AVIF_QUALITY = 65;
const AVIF_EFFORT = 4;

const TABLES = {
  movies: {
    select: "id,title,type,poster",
    nameField: "title",
    path: (id) => `avif/movies/${encodeURIComponent(id)}.avif`,
    width: 600,
    height: 900
  },
  series: {
    select: "id,title,type,poster",
    nameField: "title",
    path: (id) => `avif/series/${encodeURIComponent(id)}.avif`,
    width: 600,
    height: 900
  }
};

if (!SERVICE_KEY) {
  console.error("SUPABASE_SERVICE_ROLE_KEY is required (service role key — never commit it)");
  process.exit(1);
}

const sbHeaders = () => ({ apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY, Accept: "application/json" });

async function fetchRows(table) {
  const cfg = TABLES[table];
  const filter = "&poster=not.is.null&poster=not.ilike." + encodeURIComponent("%.avif");
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=${cfg.select}${filter}&order=id.asc&limit=${ROUND_LIMIT}`, {
    headers: sbHeaders(),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });
  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    throw new Error(`${table} fetch failed: HTTP ${response.status} ${bodyText.slice(0, 200)}`);
  }
  const rows = await response.json();
  if (!Array.isArray(rows)) return [];
  return rows.filter((row) => row && row.id).map((row) => ({ ...row, __table: table }));
}

async function patchRow(row, patch) {
  const url = `${SUPABASE_URL}/rest/v1/${row.__table}?id=eq.${encodeURIComponent(row.id)}`;
  const headers = { ...sbHeaders(), "Content-Type": "application/json", Prefer: "return=minimal" };
  const response = await fetch(url, {
    method: "PATCH",
    headers,
    body: JSON.stringify(patch),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });
  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    throw new Error(`DB update failed: HTTP ${response.status} ${bodyText.slice(0, 200)}`);
  }
}

async function convertRow(row) {
  const cfg = TABLES[row.__table];
  const src = String(row.poster || "").trim();
  if (!src) return { skipped: true, id: row.id };
  const download = await fetch(src, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; CamaflixPosterBot/1.0)", Accept: "image/*,*/*;q=0.8" },
    redirect: "follow",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });
  if (!download.ok) throw new Error(`image download HTTP ${download.status}`);
  const buffer = Buffer.from(await download.arrayBuffer());
  if (buffer.length < 512) throw new Error(`image too small (${buffer.length} bytes)`);
  const avif = await sharp(buffer)
    .rotate()
    .resize(cfg.width, cfg.height, { fit: "cover", position: "centre" })
    .avif({ quality: AVIF_QUALITY, effort: AVIF_EFFORT })
    .toBuffer();
  const path = cfg.path(row.id);
  const name = row[cfg.nameField] || `id:${row.id}`;
  if (DRY) return { dry: true, id: row.id, title: name, path, bytes: avif.length };
  const upload = await fetch(`${SUPABASE_URL}/storage/v1/object/${POSTER_BUCKET_PATH}/${path}`, {
    method: "POST",
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "image/avif",
      "x-upsert": "true",
      CacheControl: "31536000"
    },
    body: avif,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });
  if (!upload.ok) {
    let message = `HTTP ${upload.status}`;
    try {
      const body = await upload.json();
      if (body && body.message) message = body.message;
    } catch (error) {}
    throw new Error(`storage upload failed: ${message}`);
  }
  const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${POSTER_BUCKET_PATH}/${path}`;
  await patchRow(row, { poster: publicUrl });
  return { converted: true, id: row.id, title: name, url: publicUrl };
}

async function main() {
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
    for (const table of Object.keys(TABLES)) queue.push(...await fetchRows(table));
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
          const result = await convertRow(row);
          if (result.converted) summary.converted += 1;
          else if (result.dry) summary.dry += 1;
          else summary.skipped += 1;
        } catch (error) {
          if (summary.errors.length < 50) summary.errors.push({ id: row.id, table: row.__table, title: row[TABLES[row.__table].nameField], error: error.message });
        }
      }
    });
    await Promise.all(workers);
  }

  console.log(`[avif] done: ${JSON.stringify({ converted: summary.converted, dry: summary.dry, skipped: summary.skipped, rounds: summary.rounds, errors: summary.errors.length })}`);
  if (summary.errors.length) console.log(`[avif] error sample: ${JSON.stringify(summary.errors.slice(0, 10), null, 2)}`);
  if (summary.errors.length >= 50) console.log("[avif] further errors omitted (capped at 50)");
}

main().catch((error) => {
  console.error("[avif] fatal:", error);
  process.exitCode = 1;
});
