const fs = require("node:fs/promises");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const staticOnly = process.argv.includes("--static-only");
const siteUrl = (process.env.SITE_URL || "https://camaflixfilms.example").replace(/\/+$/, "");
const supabaseUrl = process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const posterSubdomainUrl = (process.env.POSTER_SUBDOMAIN_URL || "").replace(/\/+$/, "");
const defaultSocialImage = `${siteUrl}/assets/social-card.jpg`;

function resolvePoster(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("//")) return `https:${raw}`;
  if (!posterSubdomainUrl) return raw;
  return `${posterSubdomainUrl}/${raw.replace(/^\/+/, "")}`;
}

function absoluteUrl(value) {
  try {
    return new URL(value, `${siteUrl}/`).toString();
  } catch (error) {
    return "";
  }
}

function socialThumb(value) {
  const resolved = resolvePoster(value);
  if (!resolved) return defaultSocialImage;
  const clean = resolved.split(/[?#]/)[0].toLowerCase();
  if (clean.endsWith(".avif")) return absoluteUrl(resolved.replace(/\.avif(?=[?#]|$)/i, "-og.jpg")) || defaultSocialImage;
  if (clean.endsWith("-og.jpg")) return absoluteUrl(resolved) || defaultSocialImage;
  return defaultSocialImage;
}

function slugify(value, fallback) {
  const slug = String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || String(fallback);
}

function htmlEscape(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function titlePagePath(item) {
  const directory = item.type === "series" ? "series" : "movies";
  return `pages/${directory}/${slugify(item.slug || item.id, item.id)}.html`;
}

function titlePageUrl(item) {
  return `${siteUrl}/${titlePagePath(item)}`;
}

function watchUrl(item) {
  const url = new URL("watch.html", `${siteUrl}/`);
  url.searchParams.set("type", item.type);
  url.searchParams.set("id", item.slug || item.id);
  return url.toString();
}

function renderTitlePage(item) {
  const title = `${item.title} | Camaflix Films`;
  const description = `${item.title} (${item.year || "N/A"}) — ${item.genre || "Agasobanuye"} — ${item.country || "Rwanda"}. ${item.description || "Watch Kinyarwanda Agasobanuye on Camaflix Films."}`;
  const image = item.social_image || socialThumb(item.poster);
  const pageUrl = titlePageUrl(item);
  const schema = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: item.title,
    description,
    url: pageUrl,
    thumbnailUrl: item.poster || image,
    genre: item.genre,
    country: item.country || "Rwanda",
    datePublished: item.year ? `${item.year}-01-01` : undefined
  }).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${htmlEscape(title)}</title>
  <meta name="description" content="${htmlEscape(description)}">
  <link rel="canonical" href="${htmlEscape(pageUrl)}">
  <meta property="og:type" content="${item.type === "series" ? "video.other" : "video.movie"}">
  <meta property="og:site_name" content="Camaflix Films">
  <meta property="og:title" content="${htmlEscape(title)}">
  <meta property="og:description" content="${htmlEscape(description)}">
  <meta property="og:url" content="${htmlEscape(pageUrl)}">
  <meta property="og:image" content="${htmlEscape(image)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${htmlEscape(title)}">
  <meta name="twitter:description" content="${htmlEscape(description)}">
  <meta name="twitter:image" content="${htmlEscape(image)}">
  <meta name="theme-color" content="#08090d">
  <script type="application/ld+json">${schema}</script>
</head>
<body>
  <main>
    <h1>${htmlEscape(item.title)}</h1>
    <p>${htmlEscape(description)}</p>
    <p><a href="${htmlEscape(watchUrl(item))}">Watch Now</a></p>
  </main>
</body>
</html>
`;
}

function normalizeGenres(value) {
  if (Array.isArray(value)) return value.map((genre) => String(genre).trim()).filter(Boolean);
  if (typeof value === "string") return value.split(",").map((genre) => genre.trim()).filter(Boolean);
  return [];
}

function normalizeTitle(row, type) {
  const releaseDate = row.release_date || row.releaseDate || "";
  const rawPoster = row.poster || row.poster_url || row.image || "";
  return {
    ...row,
    id: String(row.id),
    type,
    slug: String(row.slug || slugify(row.title || row.name, row.id)),
    title: String(row.title || row.name || "Untitled"),
    description: String(row.description || row.overview || ""),
    poster: resolvePoster(rawPoster),
    social_image: socialThumb(rawPoster),
    backdrop: resolvePoster(row.backdrop || row.backdrop_url || rawPoster),
    year: String(row.year || (releaseDate ? String(releaseDate).slice(0, 4) : "")),
    genre: normalizeGenres(row.genre || row.genres),
    country: String(row.country || ""),
    interpreter: String(row.interpreter || row.dubber || row.abasobanuzi || ""),
    video_url: String(row.video_url || ""),
    video_url_2: String(row.video_url_2 || ""),
    trailer_url: String(row.trailer_url || row.trailer || row.trailerUrl || row.youtube_trailer_url || row.youtube_url || "").trim()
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
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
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

function deriveInterpreterGroups(titles, dubberRows) {
  const groups = new Map();
  const dubbersByName = new Map();
  (Array.isArray(dubberRows) ? dubberRows : []).forEach((row) => {
    const name = String(row.name || row.title || "").trim();
    if (name) dubbersByName.set(name.toLowerCase(), row);
  });
  titles.forEach((item) => {
    const name = item.interpreter.trim();
    if (!name) return;
    const key = name.toLowerCase();
    const dubber = dubbersByName.get(key);
    if (!groups.has(key)) {
      groups.set(key, {
        id: key,
        slug: slugify(name, key),
        name,
        title: name,
        count: 0,
        movieCount: 0,
        seriesCount: 0,
        titles: [],
        poster: resolvePoster((dubber && dubber.avatar_url) || item.dubber_poster || item.interpreter_poster || "")
      });
    }
    const group = groups.get(key);
    group.titles.push(item);
    group.count += 1;
    if (item.type === "movie") group.movieCount += 1;
    else group.seriesCount += 1;
    if (!group.poster) {
      const avatar = (dubber && dubber.avatar_url) || item.dubber_poster || item.interpreter_poster;
      if (avatar) group.poster = resolvePoster(avatar);
    }
  });
  return Array.from(groups.values()).sort((a, b) => a.name.localeCompare(b.name));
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
  if (!staticOnly && (!supabaseUrl || !supabaseKey || supabaseUrl.includes("YOUR-PROJECT-REF") || supabaseKey.includes("YOUR_"))) {
    throw new Error("SUPABASE_URL and SUPABASE_ANON_KEY or SUPABASE_SERVICE_ROLE_KEY are required unless --static-only is used");
  }

  let movieRows = [];
  let seriesRows = [];
  let episodeRows = [];
  let dubberRows = [];
  if (!staticOnly) {
    [movieRows, seriesRows, episodeRows] = await Promise.all([
      fetchTable("movies"),
      fetchTable("series"),
      fetchTable("episodes")
    ]);
    dubberRows = await fetchTable("dubbers").catch(() => []);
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
  const interpreters = deriveInterpreterGroups(titles, dubberRows);
  const catalog = {
    generatedAt: new Date().toISOString(),
    movies,
    series,
    titles,
    interpreters,
    abasobanuzi: interpreters.map((group) => ({
      id: group.id,
      slug: group.slug,
      title: group.name,
      poster: group.poster,
      description: "",
      count: group.count
    }))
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
    ["admin.html", "/admin.html"],
    ["offline.html", "/offline.html"]
  ];
  const entries = staticPages.map(([file, route]) => sitemapEntry(`${siteUrl}${route}`, today));
  titles.forEach((item) => {
    const lastmod = String(item.updated_at || item.created_at || today).slice(0, 10);
    entries.push(sitemapEntry(titlePageUrl(item), lastmod));
  });
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join("\n")}\n</urlset>\n`;
  const robots = `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`;

  if (!staticOnly) {
    await Promise.all([
      fs.rm(path.join(root, "pages", "movies"), { recursive: true, force: true }),
      fs.rm(path.join(root, "pages", "series"), { recursive: true, force: true })
    ]);
    for (const item of titles) {
      const destination = path.join(root, titlePagePath(item));
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.writeFile(destination, renderTitlePage(item), "utf8");
    }
  }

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
