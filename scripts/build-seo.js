const fs = require("node:fs/promises");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const staticOnly = process.argv.includes("--static-only");
const siteUrl = (process.env.SITE_URL || "https://camaflixfilms.example").replace(/\/+$/, "");
const supabaseUrl = process.env.SUPABASE_URL || "";
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || "";

function slugify(value, fallback) {
  const slug = String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || String(fallback);
}

function normalizeGenres(value) {
  if (Array.isArray(value)) return value.map((genre) => String(genre).trim()).filter(Boolean);
  if (typeof value === "string") return value.split(",").map((genre) => genre.trim()).filter(Boolean);
  return [];
}

function normalizeTitle(row, type) {
  const releaseDate = row.release_date || row.releaseDate || "";
  return {
    ...row,
    id: String(row.id),
    type,
    slug: String(row.slug || slugify(row.title || row.name, row.id)),
    title: String(row.title || row.name || "Untitled"),
    description: String(row.description || row.overview || ""),
    poster: String(row.poster || row.poster_url || row.image || ""),
    backdrop: String(row.backdrop || row.backdrop_url || row.poster || row.poster_url || ""),
    year: String(row.year || (releaseDate ? String(releaseDate).slice(0, 4) : "")),
    genre: normalizeGenres(row.genre || row.genres),
    country: String(row.country || ""),
    interpreter: String(row.interpreter || row.dubber || row.abasobanuzi || ""),
    video_url: String(row.video_url || ""),
    video_url_2: String(row.video_url_2 || "")
  };
}

function normalizeEpisode(row) {
  return {
    ...row,
    season: Number(row.season) || 1,
    episode: Number(row.episode || row.number) || 1,
    title: String(row.title || `Episode ${row.episode || row.number || 1}`),
    video_url: String(row.video_url || ""),
    video_url_2: String(row.video_url_2 || "")
  };
}

async function fetchTable(table) {
  const pageSize = 1000;
  const rows = [];
  let from = 0;
  while (true) {
    const url = new URL(`${supabaseUrl.replace(/\/+$/, "")}/rest/v1/${table}`);
    url.searchParams.set("select", "*");
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
        Range: `${from}-${from + pageSize - 1}`,
        Prefer: "count=exact"
      }
    });
    if (!response.ok) throw new Error(`${table} request failed with status ${response.status}: ${await response.text()}`);
    const page = await response.json();
    if (!Array.isArray(page)) throw new Error(`${table} returned an unexpected response`);
    rows.push(...page);
    if (!page.length || page.length < pageSize) break;
    const contentRange = response.headers.get("content-range") || "";
    const totalMatch = contentRange.match(/\/(\d+)$/);
    if (totalMatch && rows.length >= Number(totalMatch[1])) break;
    from += page.length;
  }
  return rows;
}

function deriveDubbers(titles) {
  const seen = new Set();
  const dubbers = [];
  titles.forEach((item) => {
    const name = item.interpreter.trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) return;
    seen.add(key);
    dubbers.push({
      id: key,
      slug: slugify(name, key),
      title: name,
      poster: String(item.dubber_poster || item.interpreter_poster || ""),
      description: ""
    });
  });
  return dubbers;
}

function xmlEscape(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&apos;"
  })[character]);
}

function sitemapEntry(location, lastmod) {
  return `  <url>\n    <loc>${xmlEscape(location)}</loc>\n    <lastmod>${xmlEscape(lastmod)}</lastmod>\n  </url>`;
}

async function main() {
  if (!staticOnly && (!supabaseUrl || !supabaseAnonKey || supabaseUrl.includes("YOUR-PROJECT-REF") || supabaseAnonKey.includes("YOUR_"))) {
    throw new Error("SUPABASE_URL and SUPABASE_ANON_KEY are required unless --static-only is used");
  }

  let movieRows = [];
  let seriesRows = [];
  let episodeRows = [];
  if (!staticOnly) {
    [movieRows, seriesRows, episodeRows] = await Promise.all([
      fetchTable("movies"),
      fetchTable("series"),
      fetchTable("episodes")
    ]);
  }

  const movies = movieRows.map((row) => normalizeTitle(row, "movie"));
  const series = seriesRows.map((row) => {
    const item = normalizeTitle(row, "series");
    item.episodes = episodeRows
      .filter((episode) => String(episode.series_id) === String(row.id) || episode.series_slug === item.slug)
      .map(normalizeEpisode)
      .sort((a, b) => a.season - b.season || a.episode - b.episode);
    return item;
  });
  const titles = movies.concat(series);
  const catalog = {
    generatedAt: new Date().toISOString(),
    movies,
    series,
    titles,
    abasobanuzi: deriveDubbers(titles)
  };

  const today = new Date().toISOString().slice(0, 10);
  const staticPages = [
    ["index.html", "/"],
    ["movies.html", "/movies.html"],
    ["series.html", "/series.html"],
    ["watch.html", "/watch.html"],
    ["vip.html", "/vip.html"],
    ["refer.html", "/refer.html"],
    ["about.html", "/about.html"],
    ["privacy.html", "/privacy.html"],
    ["terms.html", "/terms.html"],
    ["dmca.html", "/dmca.html"],
    ["admin.html", "/admin.html"]
  ];
  const entries = staticPages.map(([file, route]) => sitemapEntry(`${siteUrl}${route}`, today));
  titles.forEach((item) => {
    const url = new URL("watch.html", `${siteUrl}/`);
    url.searchParams.set("id", item.slug || item.id);
    url.searchParams.set("type", item.type);
    const lastmod = String(item.updated_at || item.created_at || today).slice(0, 10);
    entries.push(sitemapEntry(url.toString(), lastmod));
  });
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join("\n")}\n</urlset>\n`;
  const robots = `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`;

  await fs.mkdir(path.join(root, "data"), { recursive: true });
  await fs.writeFile(path.join(root, "data", "catalog.json"), `${JSON.stringify(catalog, null, 2)}\n`, "utf8");
  await fs.writeFile(path.join(root, "sitemap.xml"), sitemap, "utf8");
  await fs.writeFile(path.join(root, "robots.txt"), robots, "utf8");
  console.log(`Built catalog with ${movies.length} movies, ${series.length} series, and ${entries.length} sitemap URLs.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
