#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { processPosterAsset, processDubberAsset } from "./convert-posters-avif.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MOCK_COLUMNS = {
  movies: ["id", "slug", "title", "description", "poster", "backdrop", "year", "genre", "country", "interpreter", "rating", "trailer_url", "video_url", "video_url_2"],
  series: ["id", "slug", "title", "description", "poster", "backdrop", "year", "genre", "country", "interpreter", "rating", "trailer_url", "video_url", "video_url_2"],
  dubbers: ["id", "slug", "name", "avatar_url"],
  episodes: ["id", "series_id", "season", "episode", "title", "video_url", "video_url_2"]
};
const SUSPICIOUS_DEFAULT_RATINGS = new Set(["8.9", "9.0", "10.0"]);
const INTERPRETER_ALIASES = new Map(Object.entries({
  agasobanuye: "Agasobanuye",
  abasobanuzi: "Abasobanuzi",
  umusobanuzi: "Umusobanuzi",
  sankra: "Sankara",
  sankara: "Sankara",
  "sankra de premier": "Sankara",
  "sankra the premier": "Sankara",
  sankala: "Sankara",
  rocky: "Rocky Kimomo",
  rockykimomo: "Rocky Kimomo",
  "rocky kimomo": "Rocky Kimomo",
  "rocky 500 frw": "Rocky Kimomo",
  "rocky love story": "Rocky Kimomo",
  "rocky 500": "Rocky Kimomo",
  remy: "Remmy Debande",
  remmy: "Remmy Debande",
  remmydebande: "Remmy Debande",
  "remmy debande": "Remmy Debande",
  junior: "Junior Giti",
  jrgiti: "Junior Giti",
  "junior giti": "Junior Giti",
  "junio giti": "Junior Giti",
  "junior free": "Junior Giti",
  senior: "Senior Kwifarashi",
  "senior kwifarashi": "Senior Kwifarashi",
  kwifarashi: "Senior Kwifarashi",
  gaheza: "Gaheza",
  "gaheza simba": "Gaheza",
  gaheya: "Gaheza",
  "gaheya simba": "Gaheza",
  skov: "Sikov",
  sikov: "Sikov",
  stepin: "Vj Steppin",
  steppin: "Vj Steppin",
  "vj steppin": "Vj Steppin",
  jeromy: "Mr. Jeromy",
  "mr jeromy": "Mr. Jeromy",
  "mr. jeromy": "Mr. Jeromy",
  "be great": "B the Great",
  "be the great": "B the Great",
  "b the great": "B the Great",
  begreat: "B the Great",
  yang: "Yanga",
  yanga: "Yanga",
  "yanga hd": "Yanga",
  dylan: "Dylan Kabaka",
  "dylan kabaka": "Dylan Kabaka",
  savimbi: "Savimbi",
  "savimbi musa": "Savimbi",
  kim: "Kim",
  "kim rwanda": "Kim",
  "master p": "Master P",
  moses: "Moses",
  genius: "Genius",
  perfect: "Perfect",
  didier: "Didier",
  jovi: "Jovi",
  habibu: "Habibu",
  yakuza: "Yakuza",
  nkuba: "Nkuba",
  fey: "Fey",
  pk: "PK",
  "pk the sound": "PK",
  "vj eric": "Vj Eric",
  eric: "Vj Eric",
  "vj kabosi": "Vj Kabosi",
  kabosi: "Vj Kabosi",
  kaboss: "Vj Kaboss",
  doctor: "Dr David",
  "dr david": "Dr David",
  "vj king": "Vj King",
  "vj king yanga": "Vj King"
}));
const GENRE_ALIASES = new Map(Object.entries({
  intambara: "War",
  urukundo: "Romance",
  ibitwenge: "Comedy",
  ubwoba: "Horror",
  ibikorwa: "Action",
  ikinamico: "Drama",
  siyansi: "Science Fiction",
  "sci-fi": "Science Fiction",
  "inkuru mpamo": "Documentary",
  animasiyo: "Animation"
}));
const COUNTRY_ALIASES = new Map(Object.entries({
  "united states": "USA",
  usa: "USA",
  "united states of america": "USA",
  "united kingdom": "UK",
  uk: "UK",
  "great britain": "UK",
  "south korea": "South Korea",
  korea: "South Korea",
  "republic of korea": "South Korea"
}));

function cleanText(value) {
  return String(value ?? "")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
}

function normKey(value) {
  return cleanText(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function slugify(value) {
  return cleanText(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function validYear(value) {
  const match = String(value ?? "").match(/(?:19|20)\d{2}/);
  if (!match) return null;
  const year = Number(match[0]);
  return year >= 1950 && year <= new Date().getFullYear() + 1 ? year : null;
}

function validRating(value) {
  const rating = Number(value);
  return Number.isFinite(rating) && rating > 0 && rating <= 10 ? Math.round(rating * 10) / 10 : null;
}

function cleanTitle(value) {
  const original = cleanText(value);
  let title = original
    .replace(/\s*[[(](?:19|20)\d{2}[)\]]\s*/g, " ")
    .replace(/\s+Agasobanuye[\s\S]*$/i, "")
    .replace(/\s+Mu\s+Kinyarwanda\s*$/i, "")
    .replace(/\s*[-–—|.]\s*(?:HD|Google Drive)\s*$/i, "")
    .replace(/\s+/g, " ")
    .replace(/[\s\-–—|.]+$/, "")
    .trim();
  const suffix = title.match(/^(.*?)\s+[-–—.]\s*([A-Za-z][A-Za-z0-9 .'&]{1,40})$/);
  if (suffix && INTERPRETER_ALIASES.has(normKey(suffix[2]))) title = suffix[1].trim();
  return title || original;
}

function canonicalInterpreter(value) {
  const cleaned = cleanText(value);
  if (!cleaned) return "";
  return INTERPRETER_ALIASES.get(normKey(cleaned)) || cleaned;
}

function cleanInterpreter(raw, title, slug, description) {
  let interpreter = canonicalInterpreter(raw);
  const placeholder = !interpreter || /^(?:unknown|camaflix|oshakur\d*|daddy\s?m)$/i.test(interpreter);
  if (!placeholder) return interpreter;
  const candidates = [];
  const descriptionMatch = cleanText(description).match(/(?:yasobanuw|yashobanuw|yasobanuy)[a-z]*\s+na\s+(.{2,40}?)\s+(?:mu|m)\s+Kinyarwanda/i);
  if (descriptionMatch) candidates.push(descriptionMatch[1]);
  const parenthetical = cleanText(title).match(/\(([^)]+)\)/);
  if (parenthetical) candidates.push(parenthetical[1]);
  const dash = cleanText(title).split(/\s+[-–—]\s+/);
  if (dash.length > 1) candidates.push(dash[dash.length - 1]);
  const slugMatch = cleanText(slug).match(/-by-([a-z0-9-]+)/i);
  if (slugMatch) candidates.push(slugMatch[1].replace(/-/g, " "));
  for (const candidate of candidates) {
    const canonical = INTERPRETER_ALIASES.get(normKey(candidate));
    if (canonical) return canonical;
  }
  return "";
}

function normalizeGenres(value) {
  const source = Array.isArray(value) ? value : String(value || "").split(/[,/|]/);
  const genres = source
    .map((genre) => cleanText(genre && typeof genre === "object" ? genre.name : genre))
    .filter(Boolean)
    .map((genre) => GENRE_ALIASES.get(normKey(genre)) || genre);
  return [...new Set(genres)].sort((a, b) => a.localeCompare(b));
}

function normalizeCountry(value) {
  const first = cleanText(value).split(",")[0].trim();
  return COUNTRY_ALIASES.get(first.toLowerCase()) || first;
}

function formatDescription(value, metadata) {
  const original = cleanText(value);
  const withoutOldMetadata = original.replace(/\s*(?:\||•)?\s*Genre:\s*.*?\s*(?:\||•)\s*Country:\s*.*?\s*(?:\||•)\s*Year:\s*.*$/i, "").trim();
  const genre = metadata.genre || "Agasobanuye";
  const country = metadata.country || "Rwanda";
  const year = metadata.year || "N/A";
  const suffix = `Genre: ${genre} | Country: ${country} | Year: ${year}`;
  return withoutOldMetadata ? `${withoutOldMetadata} ${suffix}` : suffix;
}

function descriptionIsBad(value) {
  const original = String(value ?? "").trim();
  const text = cleanText(original);
  if (!text || text.length < 40 || /(?:\.\.\.|…)\s*$/.test(text)) return true;
  if (/&(quot|amp|lt|gt|apos|nbsp|ndash|mdash|#0?39);/i.test(original)) return true;
  return /^(?:no description available|watch full movie|(?:watch|download|stream)\b.*\bonline\b)/i.test(text);
}

function titleSimilarity(a, b) {
  const left = normKey(a);
  const right = normKey(b);
  if (!left || !right) return 0;
  if (left === right) return 1;
  const bigrams = (value) => {
    const result = new Set();
    for (let index = 0; index < value.length - 1; index += 1) result.add(value.slice(index, index + 2));
    return result;
  };
  const leftGrams = bigrams(left);
  const rightGrams = bigrams(right);
  if (!leftGrams.size || !rightGrams.size) return 0;
  let hits = 0;
  leftGrams.forEach((gram) => {
    if (rightGrams.has(gram)) hits += 1;
  });
  return (2 * hits) / (leftGrams.size + rightGrams.size);
}

function normalizeMediaUrl(value) {
  let url = cleanText(value);
  if (!url) return "";
  if (/^https?:\/\/download\d+\.mediafire\.com\//i.test(url)) return "";
  url = url
    .replace(/^mediafire\.com\//i, "https://www.mediafire.com/")
    .replace(/^https?:\/\/mediafire\.com\//i, "https://www.mediafire.com/")
    .replace(/\?action=check$/i, "");
  const drive = url.match(/^https?:\/\/drive\.google\.com\/file\/d\/([^/]+)(?:\/(?:view|edit))?/i);
  if (drive && !url.includes("/preview")) url = `https://drive.google.com/file/d/${drive[1]}/preview`;
  return url;
}

function jsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
    text: async () => JSON.stringify(data),
    headers: { get: () => null }
  };
}

function createContext(options) {
  const env = options.env || process.env;
  const supabaseUrl = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "");
  const configured = Boolean(supabaseUrl && serviceKey && !supabaseUrl.includes("YOUR") && !serviceKey.includes("YOUR_"));
  if (options.apply && !options.mock && !configured) {
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for --apply");
  }
  const requestedBudget = options.omdbMax !== undefined ? options.omdbMax : env.OMDB_MAX;
  let lookupBudget = 150;
  if (requestedBudget !== undefined && requestedBudget !== "") {
    const parsedBudget = Number(requestedBudget);
    if (!Number.isFinite(parsedBudget) || parsedBudget < 0) throw new Error("OMDB_MAX must be a non-negative number");
    lookupBudget = Math.floor(parsedBudget);
  }
  const processPosters = options.processPosters !== undefined
    ? Boolean(options.processPosters)
    : env.POSTER_BACKFILL !== undefined
      ? ["1", "true", "yes"].includes(String(env.POSTER_BACKFILL).toLowerCase())
      : Boolean(options.apply && !options.mock);
  return {
    fetch: options.fetch || globalThis.fetch,
    supabaseUrl,
    serviceKey,
    configured,
    tmdbKey: String(env.TMDB_API_KEY || ""),
    tmdbToken: String(env.TMDB_READ_ACCESS_TOKEN || ""),
    omdbKey: String(env.OMDB_API_KEY || ""),
    sourceUrl: String(env.CATALOG_SOURCE_URL || ""),
    sourceFile: String(env.CATALOG_SOURCE_FILE || ""),
    apply: Boolean(options.apply),
    processPosters,
    mock: Boolean(options.mock),
    allowUnverified: Boolean(options.allowUnverified),
    offline: !options.apply && !options.mock,
    lookupBudget,
    lookupUsed: 0,
    lookupCache: new Map(),
    columns: new Map()
  };
}

function authHeaders(context, extra = {}) {
  return {
    apikey: context.serviceKey,
    Authorization: `Bearer ${context.serviceKey}`,
    ...extra
  };
}

async function fetchAll(context, table) {
  if (context.offline || (!context.configured && !context.mock)) return [];
  const rows = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const url = new URL(`${context.supabaseUrl}/rest/v1/${table}`);
    url.searchParams.set("select", "*");
    url.searchParams.set("order", "id.asc");
    url.searchParams.set("limit", String(pageSize));
    url.searchParams.set("offset", String(offset));
    const response = await context.fetch(url, {
      headers: authHeaders(context, { Accept: "application/json" }),
      signal: AbortSignal.timeout(30000)
    });
    if (!response.ok) throw new Error(`${table} fetch failed with HTTP ${response.status}`);
    const chunk = await response.json();
    if (!Array.isArray(chunk)) throw new Error(`${table} returned an unexpected response`);
    rows.push(...chunk);
    if (chunk.length < pageSize) break;
  }
  return rows;
}

async function loadExisting(context) {
  const [movies, series, episodes] = await Promise.all([
    fetchAll(context, "movies"),
    fetchAll(context, "series"),
    fetchAll(context, "episodes")
  ]);
  const titles = [
    ...movies.map((row) => ({ ...row, type: "movie", episodes: parseEpisodeList(row.episodes) })),
    ...series.map((row) => ({
      ...row,
      type: "series",
      episodes: mergeEpisodeLists(
        parseEpisodeList(row.episodes),
        episodes.filter((episode) => String(episode.series_id) === String(row.id))
      )
    }))
  ];
  return { movies, series, episodes, titles };
}

async function readSourceFile(file) {
  const data = JSON.parse(await fs.readFile(path.resolve(ROOT, file), "utf8"));
  return sourceRows(data);
}

function sourceRows(data) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== "object") return [];
  if (Array.isArray(data.titles) && data.titles.length) return data.titles;
  const movies = Array.isArray(data.movies) ? data.movies : [];
  const series = Array.isArray(data.series) ? data.series : [];
  return [
    ...movies.map((row) => ({ ...row, type: "movie" })),
    ...series.map((row) => ({ ...row, type: "series" }))
  ];
}

async function loadSourceItems(context, existing, options) {
  if (Array.isArray(options.items)) return options.items;
  if (context.sourceFile) return readSourceFile(context.sourceFile);
  if (context.sourceUrl) {
    if (context.offline) throw new Error("CATALOG_SOURCE_URL requires --apply or --mock; use CATALOG_SOURCE_FILE for offline dry-runs");
    const response = await context.fetch(context.sourceUrl, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(30000)
    });
    if (!response.ok) throw new Error(`Catalog source fetch failed with HTTP ${response.status}`);
    return sourceRows(await response.json());
  }
  if (!context.offline && (context.configured || context.mock)) {
    return existing.titles.map((item) => ({ ...item }));
  }
  const staticCatalog = JSON.parse(await fs.readFile(path.join(ROOT, "data", "catalog.json"), "utf8"));
  return sourceRows(staticCatalog);
}

async function getColumns(context, table) {
  if (context.columns.has(table)) return context.columns.get(table);
  if (context.offline || (!context.configured && !context.mock)) {
    context.columns.set(table, null);
    return null;
  }
  const response = await context.fetch(`${context.supabaseUrl}/rest/v1/`, {
    headers: authHeaders(context, { Accept: "application/openapi+json" }),
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) {
    if (context.apply) throw new Error(`Could not inspect the ${table} table schema before applying changes`);
    context.columns.set(table, null);
    return null;
  }
  const specification = await response.json();
  const definition = specification.definitions?.[table] || specification.components?.schemas?.[table];
  const columns = definition?.properties ? Object.keys(definition.properties) : null;
  if (!columns && context.apply) throw new Error(`Could not determine the ${table} table columns before applying changes`);
  context.columns.set(table, columns);
  return columns;
}

function shapeRow(values, columns) {
  const allowed = columns || Object.keys(values);
  const names = new Map(allowed.map((column) => [column.toLowerCase(), column]));
  const row = {};
  Object.entries(values).forEach(([key, value]) => {
    const column = names.get(key.toLowerCase());
    if (column && value !== undefined) row[column] = value;
  });
  return row;
}

async function tmdbFetch(context, route, params) {
  if (context.offline) return null;
  const key = context.tmdbKey || context.tmdbToken;
  if (!key) return null;
  const bearer = key.startsWith("eyJ") || (!context.tmdbKey && Boolean(context.tmdbToken));
  const url = new URL(`https://api.themoviedb.org/3${route}`);
  Object.entries(params || {}).forEach(([name, value]) => {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(name, String(value));
  });
  const headers = { Accept: "application/json" };
  if (bearer) headers.Authorization = `Bearer ${key}`;
  else url.searchParams.set("api_key", key);
  const response = await context.fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  if (!response.ok) return null;
  return response.json();
}

function dateYear(value) {
  return validYear(value);
}

async function tmdbDetails(context, candidate, kind) {
  const details = await tmdbFetch(context, `/${kind}/${candidate.id}`, {
    language: "en-US",
    append_to_response: "videos,external_ids"
  });
  const data = details || candidate;
  const videos = data.videos?.results || candidate.videos?.results || [];
  const trailerVideo = videos.find((video) => video.site === "YouTube" && video.type === "Trailer" && video.official)
    || videos.find((video) => video.site === "YouTube" && video.type === "Trailer")
    || videos.find((video) => video.site === "YouTube" && video.type === "Teaser");
  const date = data.release_date || data.first_air_date || candidate.release_date || candidate.first_air_date || "";
  return {
    source: "TMDB",
    tmdbId: data.id || candidate.id,
    imdbId: data.external_ids?.imdb_id || candidate.external_ids?.imdb_id || null,
    year: dateYear(date),
    genre: (data.genres || []).map((genre) => genre.name).filter(Boolean).join(", "),
    country: data.production_countries?.[0]?.name || data.origin_country?.[0] || "",
    rating: validRating(data.vote_average ?? candidate.vote_average),
    poster: data.poster_path ? `https://image.tmdb.org/t/p/w500${data.poster_path}` : candidate.poster_path ? `https://image.tmdb.org/t/p/w500${candidate.poster_path}` : "",
    description: cleanText(data.overview || candidate.overview),
    trailer: trailerVideo ? `https://www.youtube.com/watch?v=${trailerVideo.key}` : "",
    verifiedSources: ["TMDB"]
  };
}

async function tmdbLookup(context, title, type, year) {
  const kind = type === "series" ? "tv" : "movie";
  const data = await tmdbFetch(context, `/search/${kind}`, {
    query: title,
    include_adult: "true",
    language: "en-US",
    page: 1,
    ...(year ? kind === "tv" ? { first_air_date_year: year } : { year } : {})
  });
  const candidates = (data?.results || [])
    .filter((candidate) => {
      const candidateTitle = candidate.title || candidate.name || "";
      const candidateYear = dateYear(candidate.release_date || candidate.first_air_date);
      return titleSimilarity(title, candidateTitle) >= 0.85 && (!year || !candidateYear || Math.abs(year - candidateYear) <= 1);
    })
    .sort((a, b) => Number(b.popularity || 0) - Number(a.popularity || 0));
  if (!candidates.length) return null;
  return tmdbDetails(context, candidates[0], kind);
}

async function tmdbFind(context, imdbId, type) {
  const data = await tmdbFetch(context, `/find/${encodeURIComponent(imdbId)}`, { external_source: "imdb_id" });
  const kind = type === "series" ? "tv" : "movie";
  const candidate = kind === "tv" ? data?.tv_results?.[0] : data?.movie_results?.[0];
  if (!candidate) return null;
  return tmdbDetails(context, candidate, kind);
}

async function omdbLookup(context, title, type, year, imdbId) {
  if (context.offline || !context.omdbKey) return null;
  const attempts = imdbId ? [null] : year ? [year, null] : [null];
  for (const hint of attempts) {
    const url = new URL("https://www.omdbapi.com/");
    url.searchParams.set("apikey", context.omdbKey);
    url.searchParams.set("plot", "full");
    url.searchParams.set("type", type === "series" ? "series" : "movie");
    if (imdbId) url.searchParams.set("i", imdbId);
    else {
      url.searchParams.set("t", title);
      if (hint) url.searchParams.set("y", String(hint));
    }
    const response = await context.fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) continue;
    const data = await response.json();
    if (data.Response === "False" || !data.imdbID) continue;
    const foundYear = validYear(data.Year);
    if (year && foundYear && Math.abs(year - foundYear) > 1) continue;
    return {
      source: "OMDb",
      imdbId: String(data.imdbID),
      year: foundYear || year || null,
      genre: cleanText(data.Genre),
      country: normalizeCountry(data.Country),
      rating: validRating(data.imdbRating),
      poster: /^https?:\/\//i.test(String(data.Poster || "")) ? data.Poster : "",
      description: cleanText(data.Plot),
      trailer: "",
      verifiedSources: ["OMDb"]
    };
  }
  return null;
}

function verificationResult(omdb, tmdb, itemYear) {
  if (omdb && tmdb) {
    const yearClash = (omdb.year && tmdb.year && Math.abs(omdb.year - tmdb.year) > 1)
      || (itemYear && omdb.year && Math.abs(itemYear - omdb.year) > 1)
      || (itemYear && tmdb.year && Math.abs(itemYear - tmdb.year) > 1);
    const idClash = omdb.imdbId && tmdb.imdbId && String(omdb.imdbId) !== String(tmdb.imdbId);
    if (yearClash || idClash) return { status: "needs_review", verifiedSources: [], metadata: {}, reason: "source-contradiction" };
  }
  const sources = [...new Set([...(omdb?.verifiedSources || []), ...(tmdb?.verifiedSources || [])])];
  return {
    status: sources.length ? "verified" : "unmatched",
    verifiedSources: sources,
    metadata: {
      description: tmdb?.description || omdb?.description || "",
      rating: omdb?.rating ?? tmdb?.rating ?? null,
      country: omdb?.country || tmdb?.country || "",
      year: omdb?.year || tmdb?.year || null,
      poster: tmdb?.poster || omdb?.poster || "",
      trailer: tmdb?.trailer || "",
      genre: omdb?.genre || tmdb?.genre || "",
      imdbId: omdb?.imdbId || tmdb?.imdbId || null
    }
  };
}

async function enrichItem(item, context) {
  const cacheKey = `${item.type}|${normKey(item.title)}|${item.year || ""}|${item.imdb_id || ""}`;
  if (context.lookupCache.has(cacheKey)) return context.lookupCache.get(cacheKey);
  if (context.offline || (!context.omdbKey && !context.tmdbKey && !context.tmdbToken)) return { status: "skipped", verifiedSources: [], metadata: {} };
  if (context.lookupUsed >= context.lookupBudget) return { status: "skipped", verifiedSources: [], metadata: {}, reason: "lookup-budget" };
  context.lookupUsed += 1;
  const variants = [...new Set([item.title, item.title.split(/\s+[-–—]\s+/)[0], cleanText(item.rawTitle || item.title)].filter((value) => value.length > 1))];
  const imdbId = /^tt\d{7,9}$/.test(String(item.imdb_id || "")) ? String(item.imdb_id) : "";
  for (const variant of variants) {
    const omdb = await omdbLookup(context, variant, item.type, item.year, imdbId);
    let tmdb = null;
    if (context.tmdbKey || context.tmdbToken) {
      tmdb = omdb?.imdbId ? await tmdbFind(context, omdb.imdbId, item.type) : null;
      if (!tmdb) tmdb = await tmdbLookup(context, variant, item.type, item.year);
    }
    const result = verificationResult(omdb, tmdb, item.year);
    if (result.status !== "unmatched" || omdb || tmdb) {
      const completed = { ...result, rawTitle: variant };
      context.lookupCache.set(cacheKey, completed);
      return completed;
    }
  }
  const completed = { status: "unmatched", verifiedSources: [], metadata: {} };
  context.lookupCache.set(cacheKey, completed);
  return completed;
}

async function prepareTitle(raw, context) {
  const type = ["series", "tv"].includes(raw.type) || ["series", "tv"].includes(raw.kind) ? "series" : "movie";
  const rawTitle = cleanText(raw.title || raw.name || "");
  const interpreter = cleanInterpreter(raw.interpreter || raw.dubber || raw.umusobanuzi, rawTitle, raw.slug, raw.description || raw.desc);
  const title = cleanTitle(rawTitle);
  const year = validYear(raw.year || raw.release_date || raw.releaseDate);
  const item = {
    ...raw,
    rawTitle,
    type,
    title,
    interpreter,
    year,
    slug: cleanText(raw.slug) || slugify(title)
  };
  const verification = await enrichItem(item, context);
  const metadata = verification.status === "verified" ? verification.metadata : {};
  const existingGenres = normalizeGenres(raw.genre || raw.genres);
  const genre = existingGenres.length ? existingGenres.join(", ") : normalizeGenres(metadata.genre).join(", ");
  const country = normalizeCountry(raw.country) || normalizeCountry(metadata.country);
  const resolvedYear = year || validYear(metadata.year);
  const rawPoster = cleanText(raw.poster || raw.poster_url || raw.img);
  const poster = rawPoster || metadata.poster || "";
  const rawBackdrop = cleanText(raw.backdrop || raw.backdrop_url);
  const backdrop = rawBackdrop || poster;
  const existingRating = validRating(raw.rating);
  const suspiciousRating = existingRating !== null && SUSPICIOUS_DEFAULT_RATINGS.has(existingRating.toFixed(1));
  const verifiedRating = verification.status === "verified" ? validRating(metadata.rating) : null;
  const rating = existingRating !== null && !suspiciousRating ? existingRating : verifiedRating || existingRating;
  const existingDescription = cleanText(raw.description || raw.desc || raw.overview);
  const description = verification.status === "verified" && descriptionIsBad(existingDescription)
    ? metadata.description || existingDescription
    : existingDescription || metadata.description;
  return {
    ...item,
    slug: item.slug || slugify(title),
    description: formatDescription(description, {
      genre,
      country,
      year: resolvedYear
    }),
    genre,
    country,
    year: resolvedYear,
    poster,
    backdrop,
    rating,
    trailer_url: cleanText(raw.trailer_url || raw.trailer || raw.trailerUrl || metadata.trailer),
    video_url: normalizeMediaUrl(raw.video_url || raw.watchUrl || raw.downloadUrl || ""),
    video_url_2: normalizeMediaUrl(raw.video_url_2 || raw.downloadOverride || ""),
    imdb_id: raw.imdb_id || metadata.imdbId || "",
    verification: {
      status: verification.status,
      verifiedSources: verification.verifiedSources,
      reason: verification.reason || ""
    }
  };
}

function dedupeType(item) {
  const source = item || {};
  return ["series", "season", "tv"].includes(String(source.type || source.kind || "").toLowerCase()) ? "series" : "movie";
}

function dedupeTitle(item) {
  const source = item || {};
  let title = cleanTitle(cleanText(source.title || source.name || ""));
  const suffix = title.match(/^(.*?)\s+[-–—|]\s+(?:by\s+)?([A-Za-z][A-Za-z0-9 .'&]{1,40})$/i);
  if (suffix && (/^by\s+/i.test(title.split(/\s+[-–—|]\s+/).pop() || "") || INTERPRETER_ALIASES.has(normKey(suffix[2])))) {
    title = suffix[1].trim();
  }
  return title;
}

function dedupeInterpreter(item) {
  const source = item || {};
  return cleanInterpreter(
    source.interpreter || source.dubber || source.umusobanuzi,
    source.title || source.name || "",
    source.slug || "",
    source.description || source.desc || ""
  );
}

function itemKey(item) {
  return `${dedupeType(item)}|${normKey(dedupeTitle(item))}|${normKey(dedupeInterpreter(item))}`;
}

function episodeDedupeKey(seriesKey, episode) {
  const source = episode || {};
  const season = episodeNumber(source.season, 1);
  const rawNumber = source.episode ?? source.episode_number ?? source.num ?? source.number ?? source.part ?? source.label ?? "";
  const number = episodeNumber(rawNumber, 1);
  return `${seriesKey}|${season}|${number}`;
}

function uniqueUrls(values) {
  return [...new Set(values
    .filter((value) => typeof value === "string")
    .map((value) => normalizeMediaUrl(value))
    .filter(Boolean))];
}

function mirrorCandidates(item) {
  const source = item || {};
  const parts = Array.isArray(source.parts) ? source.parts : [];
  const episodes = parseEpisodeList(source.episodes);
  return uniqueUrls([
    source.video_url,
    source.video_url_2,
    source.watchUrl,
    source.downloadUrl,
    source.download_url,
    ...(Array.isArray(source.mirror_urls) ? source.mirror_urls : []),
    ...parts.flatMap((part) => [part?.streamingLink, part?.downloadLink, part?.url, part?.videoUrl, part?.downloadUrl]),
    ...episodes.flatMap((episode) => [episode?.url, episode?.downloadUrl, episode?.video_url, episode?.video_url_2])
  ]);
}

function mergeMirrorPair(left, right) {
  const first = left || {};
  const second = right || {};
  const firstPair = uniqueUrls([first.video_url, first.video_url_2]);
  const secondPair = uniqueUrls([second.video_url, second.video_url_2]);
  const all = uniqueUrls([...mirrorCandidates(first), ...mirrorCandidates(second), ...firstPair, ...secondPair]);
  const primary = firstPair[0] || secondPair[0] || all[0] || "";
  const secondaryCandidates = [
    ...(!firstPair[1] ? [secondPair[1], secondPair[0]] : []),
    firstPair[1],
    secondPair[1],
    secondPair[0],
    firstPair[0],
    ...all
  ];
  const secondary = secondaryCandidates.find((url) => url && url !== primary) || "";
  return { video_url: primary, video_url_2: secondary, mirror_urls: all };
}

function mergedGenres(left, right) {
  const values = [];
  for (const value of [left, right]) {
    if (Array.isArray(value)) values.push(...value);
    else if (value) values.push(value);
  }
  return normalizeGenres(values);
}

function normalizeEpisodeForMerge(raw, index) {
  const source = raw && typeof raw === "object" ? raw : {};
  const rawNumber = source.episode ?? source.episode_number ?? source.num ?? source.number ?? source.part ?? source.label ?? index + 1;
  const episode = episodeNumber(rawNumber, index + 1);
  const season = episodeNumber(source.season, 1);
  const videoUrl = normalizeMediaUrl(source.video_url || source.url || source.dl || source.watchUrl || "");
  const videoUrl2 = normalizeMediaUrl(source.video_url_2 || source.downloadUrl || source.download_url || "");
  return {
    ...source,
    season,
    episode,
    title: cleanText(source.title) || `Episode ${episode}`,
    video_url: videoUrl,
    video_url_2: videoUrl2,
    url: videoUrl || cleanText(source.url),
    downloadUrl: videoUrl2 || cleanText(source.downloadUrl)
  };
}

function mergeEpisodeRecords(seriesKey, ...lists) {
  const merged = new Map();
  for (const list of lists) {
    parseEpisodeList(list).forEach((raw, index) => {
      const incoming = normalizeEpisodeForMerge(raw, index);
      const key = episodeDedupeKey(seriesKey, incoming);
      if (!merged.has(key)) {
        merged.set(key, incoming);
        return;
      }
      const previous = merged.get(key);
      const mirrors = mergeMirrorPair(previous, incoming);
      merged.set(key, {
        ...previous,
        ...incoming,
        title: previous.title && !/^Episode \d+$/i.test(previous.title) ? previous.title : incoming.title,
        ...mirrors,
        url: mirrors.video_url || previous.url || incoming.url || "",
        downloadUrl: mirrors.video_url_2 || previous.downloadUrl || incoming.downloadUrl || ""
      });
    });
  }
  return Array.from(merged.values()).sort((a, b) => a.season - b.season || a.episode - b.episode);
}

function normalizeDedupeItem(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const type = dedupeType(source);
  return {
    ...source,
    type,
    title: dedupeTitle(source),
    interpreter: dedupeInterpreter(source),
    poster: cleanText(source.poster || source.poster_url || source.image || ""),
    backdrop: cleanText(source.backdrop || source.backdrop_url || source.poster || source.poster_url || ""),
    trailer_url: cleanText(source.trailer_url || source.trailer || source.trailerUrl || source.youtube_trailer_url || source.youtube_url || ""),
    description: cleanText(source.description || source.desc || source.overview || ""),
    year: source.year || source.release_date || null,
    country: cleanText(source.country || ""),
    genre: source.genre || source.genres || "",
    video_url: normalizeMediaUrl(source.video_url || source.watchUrl || source.downloadUrl || ""),
    video_url_2: normalizeMediaUrl(source.video_url_2 || source.downloadUrl || source.download_url || ""),
    episodes: parseEpisodeList(source.episodes)
  };
}

function metadataScore(item) {
  return ["poster", "backdrop", "trailer_url", "description", "year", "country", "genre", "video_url", "video_url_2"]
    .reduce((score, field) => score + (item[field] && (!Array.isArray(item[field]) || item[field].length) ? 1 : 0), 0);
}

function mergeCatalogItems(left, right) {
  const first = normalizeDedupeItem(left);
  const second = normalizeDedupeItem(right);
  const preferred = metadataScore(second) > metadataScore(first) ? second : first;
  const alternative = preferred === first ? second : first;
  const mirrors = mergeMirrorPair(first, second);
  const ratings = [validRating(first.rating), validRating(second.rating)].filter((value) => value !== null);
  const merged = {
    ...first,
    ...second,
    type: first.type,
    title: first.title || second.title,
    interpreter: first.interpreter || second.interpreter,
    description: first.description.length >= second.description.length ? first.description : second.description,
    poster: preferred.poster || alternative.poster,
    backdrop: preferred.backdrop || alternative.backdrop || preferred.poster || alternative.poster || "",
    trailer_url: preferred.trailer_url || alternative.trailer_url,
    year: validYear(preferred.year) || validYear(alternative.year) || preferred.year || alternative.year || null,
    country: preferred.country || alternative.country,
    genre: mergedGenres(first.genre, second.genre),
    rating: ratings.length ? Math.max(...ratings) : null,
    slug: first.slug || second.slug || "",
    id: first.id || second.id,
    detail_url: first.detail_url || second.detail_url || "",
    source: first.source || second.source || "",
    ...mirrors
  };
  const sourceValues = [first.source, second.source];
  for (const value of [first.sources, second.sources]) {
    if (Array.isArray(value)) sourceValues.push(...value);
    else if (value) sourceValues.push(value);
  }
  merged.sources = [...new Set(sourceValues.filter(Boolean))];
  if (first.type === "series") {
    merged.series_key = itemKey(merged);
    merged.episodes = mergeEpisodeRecords(merged.series_key, first.episodes, second.episodes);
  } else {
    merged.episodes = first.episodes;
  }
  return merged;
}

function dedupeCatalogItems(items) {
  const unique = new Map();
  for (const raw of Array.isArray(items) ? items : []) {
    if (!raw || typeof raw !== "object" || !cleanText(raw.title || raw.name)) continue;
    const item = normalizeDedupeItem(raw);
    const mirrors = mergeMirrorPair(item, {});
    item.video_url = mirrors.video_url;
    item.video_url_2 = mirrors.video_url_2;
    item.mirror_urls = mirrors.mirror_urls;
    if (item.type === "series") {
      item.series_key = itemKey(item);
      item.episodes = mergeEpisodeRecords(item.series_key, item.episodes);
    }
    const key = itemKey(item);
    unique.set(key, unique.has(key) ? mergeCatalogItems(unique.get(key), item) : item);
  }
  return Array.from(unique.values());
}

function findExisting(item, existing) {
  const key = itemKey(item);
  return existing.titles.find((candidate) => itemKey(candidate) === key) || null;
}

function titleValues(item) {
  const mirrors = mergeMirrorPair(item, {});
  return {
    id: item.id || undefined,
    slug: item.slug,
    title: item.title,
    description: item.description,
    poster: item.poster || "",
    backdrop: item.backdrop || "",
    year: item.year,
    genre: item.genre || "",
    country: item.country || "",
    interpreter: item.interpreter || "",
    rating: item.rating,
    trailer_url: item.trailer_url || "",
    video_url: item.video_url || mirrors.video_url || "",
    video_url_2: item.video_url_2 || mirrors.video_url_2 || ""
  };
}

function parseEpisodeList(value) {
  if (Array.isArray(value)) return value.filter((episode) => episode && typeof episode === "object");
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((episode) => episode && typeof episode === "object") : [];
  } catch (error) {
    return [];
  }
}

function mergeEpisodeLists(...lists) {
  return mergeEpisodeRecords("", ...lists);
}

function episodeNumber(value, fallback) {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(1, Math.trunc(value));
  const text = String(value ?? "").trim();
  if (/^[a-d]$/i.test(text)) return text.toUpperCase().charCodeAt(0) - 64;
  const match = text.match(/(\d{1,3})(?:[a-d])?$/i);
  return match ? Number(match[1]) : fallback;
}

function normalizeEpisodes(rawEpisodes, seriesId) {
  const normalized = parseEpisodeList(rawEpisodes).map((source, index) => {
    const rawNumber = source.episode ?? source.episode_number ?? source.num ?? source.number ?? source.part ?? index + 1;
    const episode = episodeNumber(rawNumber, index + 1);
    const season = episodeNumber(source.season, 1);
    return {
      id: source.id || undefined,
      series_id: seriesId || "",
      season,
      episode,
      title: cleanText(source.title) || `Episode ${episode}`,
      video_url: normalizeMediaUrl(source.video_url || source.url || source.dl || source.watchUrl || ""),
      video_url_2: normalizeMediaUrl(source.video_url_2 || source.downloadUrl || "")
    };
  });
  const seen = new Set();
  return normalized
    .filter((episode) => {
      const key = `${episode.season}|${episode.episode}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.season - b.season || a.episode - b.episode);
}

async function writeBatch(context, table, mode, rows) {
  const url = new URL(`${context.supabaseUrl}/rest/v1/${table}`);
  if (mode === "upsert") url.searchParams.set("on_conflict", "id");
  const response = await context.fetch(url, {
    method: "POST",
    headers: authHeaders(context, {
      "Content-Type": "application/json",
      Prefer: mode === "upsert" ? "resolution=merge-duplicates,return=minimal" : "return=representation"
    }),
    body: JSON.stringify(rows),
    signal: AbortSignal.timeout(120000)
  });
  if (!response.ok) {
    const details = await response.text().catch(() => "");
    const error = new Error(`${table} ${mode} failed with HTTP ${response.status}${details ? `: ${details.slice(0, 300)}` : ""}`);
    error.status = response.status;
    throw error;
  }
  if (mode === "insert") return response.json();
  return null;
}

function planMatchesRow(plan, row, table) {
  if (table === "episodes") {
    if (!plan.row.series_id) return false;
    return String(row.series_id) === String(plan.row.series_id)
      && Number(row.season) === Number(plan.row.season)
      && Number(row.episode) === Number(plan.row.episode);
  }
  if (plan.row.slug && row.slug === plan.row.slug) return true;
  return itemKey(plan.item) === itemKey(row);
}

async function reconcilePlans(context, table, plans, seriesIds) {
  if (!context.apply || context.mock || !plans.some((plan) => !plan.row.id || plan.mode === "insert")) return;
  let rows;
  try {
    rows = await fetchAll(context, table);
  } catch (error) {
    return;
  }
  for (const plan of plans) {
    if (plan.mode === "upsert" && plan.row.id) continue;
    const match = rows.find((row) => {
      if (plan.row.id && String(row.id) === String(plan.row.id)) return true;
      return planMatchesRow(plan, row, table);
    });
    if (!match) continue;
    plan.row.id = match.id;
    plan.mode = "upsert";
    plan.item.id = match.id;
    plan.item.isNew = false;
    if (table !== "episodes" && match.slug) plan.row.slug = match.slug;
    if (table === "series" && seriesIds) seriesIds.set(plan.key, match.id);
  }
}

async function flushPlans(context, table, plans, report, seriesIds, attempt = 0) {
  await reconcilePlans(context, table, plans, seriesIds);
  const groups = new Map();
  plans.forEach((plan) => {
    if (!groups.has(plan.mode)) groups.set(plan.mode, []);
    groups.get(plan.mode).push(plan);
  });
  for (const [mode, group] of groups) {
    for (let offset = 0; offset < group.length; offset += 100) {
      const batch = group.slice(offset, offset + 100);
      const rows = batch.map((plan) => plan.row);
      let saved = null;
      try {
        saved = context.apply ? await writeBatch(context, table, mode, rows) : null;
      } catch (error) {
        if (error.status === 409 && attempt < 1) {
          await flushPlans(context, table, batch, report, seriesIds, attempt + 1);
          continue;
        }
        throw error;
      }
      report.batches.push({ table, mode, count: batch.length });
      if (Array.isArray(saved)) {
        saved.forEach((row, index) => {
          batch[index].savedRow = row;
          if (table === "series" && mode === "insert") {
            const key = batch[index]?.key;
            const id = row.id || batch[index]?.row.id;
            if (key && id) seriesIds.set(key, id);
          }
        });
      }
    }
  }
}

async function patchRow(context, table, id, patch) {
  const url = new URL(`${context.supabaseUrl}/rest/v1/${table}`);
  url.searchParams.set("id", `eq.${id}`);
  const response = await context.fetch(url, {
    method: "PATCH",
    headers: authHeaders(context, { "Content-Type": "application/json", Prefer: "return=minimal" }),
    body: JSON.stringify(patch),
    signal: AbortSignal.timeout(120000)
  });
  if (!response.ok) throw new Error(`${table} artwork update failed: HTTP ${response.status}`);
}

async function backfillTitleArtwork(context, plans, report) {
  if (!context.processPosters || !context.apply || context.mock) return;
  for (const table of ["movies", "series"]) {
    for (const plan of plans[table]) {
      const id = plan.row.id || plan.savedRow?.id || plan.item.id;
      if (!id || !plan.item.poster) continue;
      try {
        const result = await processPosterAsset(context, { id, type: table, poster: plan.item.poster });
        await patchRow(context, table, id, { poster: result.posterUrl });
        plan.row.poster = result.posterUrl;
        plan.item.poster = result.posterUrl;
        plan.item.social_url = result.socialUrl;
        report.artwork = (report.artwork || 0) + 1;
      } catch (error) {
        report.errors = report.errors || [];
        report.errors.push(`${table}:${id}: ${error.message}`);
      }
    }
  }
}

async function backfillDubberArtwork(context, source, report) {
  if (!context.processPosters || !context.apply || context.mock) return;
  const candidates = new Map();
  for (const item of Array.isArray(source) ? source : []) {
    const avatar = item.dubber_avatar || item.interpreter_avatar || item.dubber_poster || ((item.dubber || item.interpreter || item.umusobanuzi) ? item.avatar_url : "");
    if (!avatar) continue;
    const name = cleanInterpreter(item.interpreter || item.dubber || item.umusobanuzi, item.title || item.name || "", item.slug || "", item.description || "");
    if (!name) continue;
    const slug = slugify(name, name);
    if (!candidates.has(slug)) candidates.set(slug, { name, slug, avatar });
  }
  if (!candidates.size) return;
  let rows;
  try {
    rows = await fetchAll(context, "dubbers");
  } catch (error) {
    report.errors = report.errors || [];
    report.errors.push(`dubbers: ${error.message}`);
    return;
  }
  for (const candidate of candidates.values()) {
    try {
      let row = rows.find((candidateRow) => candidateRow.slug === candidate.slug || normKey(candidateRow.name) === normKey(candidate.name));
      if (!row) {
        const saved = await writeBatch(context, "dubbers", "insert", [{ name: candidate.name, slug: candidate.slug, avatar_url: "" }]);
        row = Array.isArray(saved) ? saved[0] : null;
        if (row) rows.push(row);
      }
      if (!row || !row.id) throw new Error("Could not resolve dubber row");
      const result = await processDubberAsset(context, { id: row.id, avatar: candidate.avatar });
      await patchRow(context, "dubbers", row.id, { avatar_url: result.posterUrl });
      row.avatar_url = result.posterUrl;
      report.artwork = (report.artwork || 0) + 1;
    } catch (error) {
      report.errors = report.errors || [];
      report.errors.push(`dubbers:${candidate.slug}: ${error.message}`);
    }
  }
}

async function syncCatalog(options = {}) {
  const context = createContext(options);
  if (typeof context.fetch !== "function") throw new Error("Node 18+ with fetch support is required");
  if (context.apply) await Promise.all(["movies", "series", "episodes"].map((table) => getColumns(context, table)));
  const existing = await loadExisting(context);
  const source = dedupeCatalogItems(await loadSourceItems(context, existing, options));
  const report = {
    mode: context.mock ? "mock" : context.apply ? "apply" : "dry-run",
    sourceItems: source.length,
    verified: 0,
    unmatched: 0,
    needsReview: 0,
    skipped: 0,
    invalid: 0,
    batches: []
  };
  const plans = { movies: [], series: [], episodes: [] };
  const seriesIds = new Map();
  for (const raw of source) {
    if (!cleanText(raw.title || raw.name)) {
      report.invalid += 1;
      continue;
    }
    let item = await prepareTitle(raw, context);
    const match = findExisting(item, existing);
    if (match) {
      item = mergeCatalogItems(match, item);
      item.id = match.id;
    }
    item.isNew = !match;
    if (item.verification.status === "skipped") report.skipped += 1;
    if (context.apply && item.verification.status === "skipped" && !match && !context.allowUnverified) continue;
    if (item.verification.status === "needs_review") {
      report.needsReview += 1;
      continue;
    }
    if (item.verification.status === "verified") report.verified += 1;
    if (item.verification.status === "unmatched") report.unmatched += 1;
    const table = item.type === "series" ? "series" : "movies";
    const mode = item.isNew ? "insert" : "upsert";
    const row = shapeRow(titleValues(item), await getColumns(context, table));
    const key = itemKey(item);
    plans[table].push({ mode, row, key, item });
    if (!item.isNew && row.id) seriesIds.set(key, row.id);
    if (item.id && item.type === "series") seriesIds.set(key, item.id);
  }
  await flushPlans(context, "movies", plans.movies, report, seriesIds);
  await flushPlans(context, "series", plans.series, report, seriesIds);
  await backfillTitleArtwork(context, plans, report);
  await backfillDubberArtwork(context, source, report);
  for (const plan of plans.series) {
    const seriesId = seriesIds.get(plan.key) || plan.row.id || "";
    const episodes = normalizeEpisodes(plan.item.episodes, seriesId);
    for (const episode of episodes) {
      const existingEpisode = existing.episodes.find((candidate) => String(candidate.series_id) === String(seriesId)
        && Number(candidate.season) === Number(episode.season)
        && Number(candidate.episode) === Number(episode.episode));
      if (existingEpisode) episode.id = existingEpisode.id;
      const mode = existingEpisode ? "upsert" : "insert";
      const row = shapeRow(episode, await getColumns(context, "episodes"));
      plans.episodes.push({ mode, row, key: `${seriesId}|${episode.season}|${episode.episode}`, item: episode });
    }
  }
  await flushPlans(context, "episodes", plans.episodes, report, seriesIds);
  report.planned = {
    movies: plans.movies.length,
    series: plans.series.length,
    episodes: plans.episodes.length
  };
  return { report, plans, context };
}

async function runMockVerification() {
  const requests = [];
  const columns = Object.fromEntries(Object.entries(MOCK_COLUMNS).map(([table, names]) => [table, { properties: Object.fromEntries(names.map((name) => [name, {}])) }]));
  const mockFetch = async (input, init = {}) => {
    const url = new URL(String(input));
    const method = init.method || "GET";
    const body = init.body ? JSON.parse(init.body) : null;
    requests.push({ method, url: url.toString(), body });
    if (url.hostname === "www.omdbapi.com") {
      const series = url.searchParams.get("type") === "series";
      return jsonResponse({
        Response: "True",
        imdbID: series ? "tt7654321" : "tt1234567",
        Type: series ? "series" : "movie",
        Year: series ? "2023" : "2024",
        Genre: series ? "Drama" : "Action",
        Country: "Rwanda",
        imdbRating: "8.1",
        Poster: "https://images.example/poster.jpg",
        Plot: "Verified plot"
      });
    }
    if (url.hostname === "api.themoviedb.org") {
      const series = url.pathname.includes("/tv") || url.pathname.includes("tt7654321");
      const imdbId = series ? "tt7654321" : "tt1234567";
      if (url.pathname.includes("/find/")) {
        return jsonResponse(series ? { tv_results: [{ id: 202, name: "Example Series", first_air_date: "2023-01-01" }] } : { movie_results: [{ id: 101, title: "Example Movie", release_date: "2024-01-01" }] });
      }
      if (url.pathname.includes("/search/")) {
        return jsonResponse({ results: series ? [{ id: 202, name: "Example Series", first_air_date: "2023-01-01", popularity: 10 }] : [{ id: 101, title: "Example Movie", release_date: "2024-01-01", popularity: 10 }] });
      }
      const id = series ? 202 : 101;
      return jsonResponse({
        id,
        title: series ? "Example Series" : "Example Movie",
        name: series ? "Example Series" : undefined,
        release_date: series ? undefined : "2024-01-01",
        first_air_date: series ? "2023-01-01" : undefined,
        overview: "Verified plot",
        vote_average: 8.2,
        poster_path: "/poster.jpg",
        genres: [{ name: series ? "Drama" : "Action" }],
        production_countries: [{ name: "Rwanda" }],
        external_ids: { imdb_id: imdbId },
        videos: { results: [{ site: "YouTube", key: "trailer123", type: "Trailer", official: true }] }
      });
    }
    if (url.pathname === "/rest/v1/") return jsonResponse({ definitions: columns });
    if (url.pathname.startsWith("/rest/v1/")) {
      const table = url.pathname.split("/").pop();
      if (method === "GET") return jsonResponse([]);
      if (method === "POST") {
        if (url.searchParams.has("on_conflict")) return jsonResponse({});
        return jsonResponse(body.map((row, index) => ({ ...row, id: row.id || `${table}-mock-${index}` })));
      }
    }
    throw new Error(`Unexpected mock request: ${method} ${url.hostname}${url.pathname}`);
  };
  const env = {
    SUPABASE_URL: "https://supabase.mock",
    SUPABASE_SERVICE_ROLE_KEY: "mock-service-key",
    TMDB_API_KEY: "mock-tmdb-key",
    OMDB_API_KEY: "mock-omdb-key"
  };
  const items = [
    {
      type: "movie",
      title: "Example Movie (2024) - Agasobanuye mu Kinyarwanda",
      interpreter: "Remmy Debande",
      year: 2024,
      description: "A movie plot",
      genre: "Action",
      country: "Rwanda",
      video_url: "https://cdn.example/movie.mp4"
    },
    {
      type: "series",
      title: "Example Series - Remmy Debande",
      year: 2023,
      description: "A series plot",
      genre: "Drama",
      country: "Rwanda",
      episodes: [{ season: 1, episode: 1, title: "Pilot", url: "https://cdn.example/pilot.m3u8" }]
    }
  ];
  const dryRun = await syncCatalog({ mock: true, apply: false, items, fetch: mockFetch, env });
  if (requests.some((request) => request.method !== "GET")) throw new Error("Dry-run issued a write request");
  const movie = dryRun.plans.movies[0]?.row;
  if (!movie || movie.title !== "Example Movie" || movie.interpreter !== "Remmy Debande") throw new Error("Title or interpreter cleanup failed");
  const series = dryRun.plans.series[0]?.row;
  if (!series || series.title !== "Example Series" || series.interpreter !== "Remmy Debande") throw new Error("Series title or interpreter cleanup failed");
  for (const field of ["Genre:", "Country:", "Year:"]) {
    if (!movie.description.includes(field)) throw new Error(`Description is missing ${field}`);
  }
  const applied = await syncCatalog({ mock: true, apply: true, items, fetch: mockFetch, env });
  if (!requests.some((request) => request.method === "POST" && request.url.includes("/rest/v1/movies"))) throw new Error("Movie batch was not generated");
  if (!requests.some((request) => request.method === "POST" && request.url.includes("/rest/v1/series"))) throw new Error("Series batch was not generated");
  if (!requests.some((request) => request.method === "POST" && request.url.includes("/rest/v1/episodes"))) throw new Error("Episode batch was not generated");
  const episodeWrite = requests.find((request) => request.method === "POST" && request.url.includes("/rest/v1/episodes"));
  if (!episodeWrite.body[0].series_id) throw new Error("Episode series_id was not resolved");
  if (applied.report.needsReview) throw new Error("Mock sources unexpectedly contradicted");
  console.log(`OK mock catalog sync: ${dryRun.report.planned.movies} movie, ${dryRun.report.planned.series} series, ${dryRun.report.planned.episodes} episode; dry-run suppressed all writes`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--mock")) {
    await runMockVerification();
    return;
  }
  const apply = args.includes("--apply") && !args.includes("--dry-run");
  const budget = args.find((arg) => arg.startsWith("--omdb-max="));
  const budgetFlag = args.indexOf("--omdb-max");
  const omdbMax = budget ? Number(budget.split("=")[1]) : budgetFlag >= 0 ? Number(args[budgetFlag + 1]) : undefined;
  const result = await syncCatalog({ apply, omdbMax });
  console.log(JSON.stringify(result.report, null, 2));
}

export {
  cleanText,
  cleanTitle,
  cleanInterpreter,
  normalizeGenres,
  formatDescription,
  normalizeMediaUrl,
  tmdbLookup,
  omdbLookup,
  enrichItem,
  prepareTitle,
  parseEpisodeList,
  mergeEpisodeLists,
  normalizeEpisodes,
  itemKey,
  episodeDedupeKey,
  mirrorCandidates,
  mergeMirrorPair,
  mergeEpisodeRecords,
  mergeCatalogItems,
  dedupeCatalogItems,
  backfillTitleArtwork,
  backfillDubberArtwork,
  syncCatalog,
  runMockVerification
};

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
