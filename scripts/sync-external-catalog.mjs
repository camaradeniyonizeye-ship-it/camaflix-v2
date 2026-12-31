#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  cleanText,
  cleanTitle,
  cleanInterpreter,
  syncCatalog,
  dedupeCatalogItems,
  mergeEpisodeRecords,
  itemKey as catalogItemKey
} from "./sync-catalog.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_SOURCES = ["dadym", "agasnow", "oshakur", "agaslive", "kinyafilms", "agasobanuyefilms", "ncdtv"];
const BROWSER_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9"
};
const JUNK_TITLE = /zasohotse|za week(?:nd|end)|weekly|zo kureba|yabaye iki|ukunda agasobanuye|nizindi\b|films za muri|icyumweru cya|urukurikirane rw\s*'|iyi paji/i;
const SOCIAL_HOST = /(^|\.)(whatsapp\.com|chat\.whatsapp\.com|t\.me|telegram\.me|facebook\.com|instagram\.com|x\.com|twitter\.com|tiktok\.com|googleapis\.com|apple\.com|vercel\.com|nextjs\.org|github\.com|themoviedb\.org|image\.tmdb\.org|imdb\.com)$/i;
const VIDEO_FILE = /\.(mp4|mkv|mov|webm|avi|m4v|m3u8)(\?|$)/i;
const LOCKER = /(mediafire\.com|mega\.nz|mega\.io|dropbox\.com|terabox|sendspace|pixeldrain|gofile|krakenfiles|4shared)/i;
const FILM_TYPES = new Set(["Q11424", "Q2485636", "Q202866", "Q4024814", "Q15744341", "Q2267306"]);
const TV_TYPES = new Set(["Q5398426", "Q581714", "Q3331189", "Q15416"]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function integer(value, fallback, minimum = 0) {
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(minimum, Math.floor(parsed));
}

function limitForRun(values, context, episode = false) {
  if (context.fullBackfill) return values;
  return values.slice(0, episode ? context.episodeLimit : context.limit);
}

function decode(value) {
  return String(value ?? "")
    .replace(/&apos;|&#0?39;|&#x27;/gi, "'")
    .replace(/&quot;/gi, "\"")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .trim();
}

function stripTags(value) {
  return cleanText(String(value ?? "")
    .replace(/<[a-z\/!][^>]*>/gi, " ")
    .replace(/&apos;|&#0?39;|&#x27;/gi, "'")
    .replace(/&quot;/gi, "\"")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " "));
}

function safeUrl(value, base) {
  const raw = String(value ?? "")
    .replace(/\\\//g, "/")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, "");
  if (!raw) return "";
  const normalized = raw.startsWith("//") ? `https:${raw}` : raw;
  try {
    const url = base ? new URL(normalized, base) : new URL(normalized);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    const hostname = url.hostname.toLowerCase();
    if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname.startsWith("169.254.")) return "";
    return url.toString();
  } catch (error) {
    return "";
  }
}

function safeSlug(value) {
  let decoded = String(value ?? "");
  try {
    decoded = decodeURIComponent(decoded);
  } catch (error) {}
  return decoded
    .toLowerCase()
    .replace(/[^a-z0-9._~%-]/g, "")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 200);
}

function yearFrom(value) {
  const match = String(value ?? "").match(/\b(19\d{2}|20\d{2})\b/);
  if (!match) return null;
  const year = Number(match[1]);
  return year >= 1920 && year <= new Date().getFullYear() + 1 ? year : null;
}

function titleFromSlug(value) {
  const base = safeSlug(value).replace(/\.(html?|php)$/i, "");
  const title = base
    .replace(/[-_]+/g, " ")
    .replace(/\b\d{4}\b\s*$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (character) => character.toUpperCase())
    .slice(0, 200);
  return /^\d+$/.test(title) ? "" : title;
}

function norm(value) {
  return cleanText(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function similarity(left, right) {
  const a = norm(left);
  const b = norm(right);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const grams = (value) => {
    const result = new Set();
    for (let index = 0; index < value.length - 1; index += 1) result.add(value.slice(index, index + 2));
    return result;
  };
  const leftGrams = grams(a);
  const rightGrams = grams(b);
  if (!leftGrams.size || !rightGrams.size) return 0;
  let hits = 0;
  leftGrams.forEach((gram) => {
    if (rightGrams.has(gram)) hits += 1;
  });
  return (2 * hits) / (leftGrams.size + rightGrams.size);
}

function titleCase(value) {
  return String(value ?? "").replace(/\b\w/g, (character) => character.toUpperCase());
}

function isChallenge(text) {
  const head = String(text ?? "").slice(0, 4000);
  return /just a moment|enable javascript and cookies|attention required|checking your browser|cf-browser-verification|_Incapsula_Resource|verify you are a human/i.test(head);
}

async function requestText(context, url, accept = BROWSER_HEADERS.Accept) {
  const target = new URL(url);
  const referer = target.hostname === "agasobanuyenow.com"
    ? "https://agasobanuyenow.com/"
    : target.hostname === "www.oshakurfilms.com" ? "https://www.oshakurfilms.com/" : "";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await context.fetch(url, {
        headers: { ...BROWSER_HEADERS, Accept: accept, ...(referer ? { Referer: referer } : {}) },
        redirect: "follow",
        signal: AbortSignal.timeout(context.timeout)
      });
      if (response.status === 403 && attempt === 0) {
        await sleep(context.delay);
        continue;
      }
      if (response.status === 429 || response.status >= 500) {
        if (attempt === 0) {
          await sleep(context.delay);
          continue;
        }
        return "";
      }
      if (!response.ok) return "";
      return await response.text();
    } catch (error) {
      if (attempt === 0) {
        await sleep(context.delay);
        continue;
      }
    }
  }
  return "";
}

async function fetchHtml(context, url) {
  const text = await requestText(context, url);
  return text && !isChallenge(text) ? text : "";
}

async function fetchJson(context, url) {
  const text = await requestText(context, url, "application/json");
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (error) {
    return null;
  }
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      try {
        results[index] = await worker(items[index], index);
      } catch (error) {
        results[index] = { __error: error.message };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length || 1)) }, run));
  return results;
}

function extractSitemapUrls(text, pathRe) {
  const found = [];
  const seen = new Set();
  const push = (value) => {
    const url = String(value ?? "").replace(/\s+/g, "");
    const match = url.match(pathRe);
    if (match && match[1] && !seen.has(match[1])) {
      seen.add(match[1]);
      found.push(match[1]);
    }
  };
  const locations = [...String(text ?? "").matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/gi)];
  locations.forEach((match) => push(match[1]));
  if (!found.length) {
    const urls = String(text ?? "").match(/https?:\/\/[^\s\)\]"'<>]+/gi) || [];
    urls.forEach(push);
  }
  return found;
}

function metaContent(html, property) {
  const match = html.match(new RegExp(`<meta[^>]+property=["']${property}(?::secure_url)?["'][^>]+content=["']([^"']+)["']`, "i"))
    || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${property}["']`, "i"))
    || html.match(new RegExp(`<meta[^>]+name=["']${property}["'][^>]+content=["']([^"']+)["']`, "i"))
    || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+name=["']${property}["']`, "i"));
  return match ? decode(match[1]) : "";
}

function realPoster(value, base) {
  const raw = String(value ?? "").replace(/\\\//g, "/").replace(/&amp;/gi, "&").replace(/\s+/g, "");
  const url = safeUrl(value, base) || (!base && /^(?:\/|\.\/)[^\s]*$/.test(raw) ? raw : "");
  if (!url) return "";
  if (/(?:agasobanuye|oshakur|daddym?)[-_]?(?:cover|logo|placeholder)\.(?:png|jpe?g|webp|gif)(?:$|[?#])/i.test(url)) return "";
  if (/encrypted-tbn\d*\.gstatic\.com|dashboard\.oshakurfilms\.com|oshakurfilms\.com\/(?:icon|images\/logo)|res\.cloudinary\.com/i.test(url)) return "";
  return url;
}

function youtubeUrl(html) {
  const match = String(html ?? "").match(/(?:youtube\.com\/(?:embed|watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/i);
  return match ? `https://www.youtube.com/watch?v=${match[1]}` : "";
}

function agasnowSlugParts(slug) {
  const value = decode(slug).toLowerCase().replace(/^agasobanuye-/, "").replace(/^movie-/, "");
  const index = value.lastIndexOf("-by-");
  if (index > 0) {
    return {
      title: value.slice(0, index).replace(/-+/g, " ").trim(),
      dubber: value.slice(index + 4).replace(/-+/g, " ").trim()
    };
  }
  return { title: value.replace(/-+/g, " ").trim(), dubber: "" };
}

function agasnowEpisodesFromText(text, slug) {
  const guess = agasnowSlugParts(slug);
  const base = guess.title.replace(/\s+/g, "-");
  const alternatives = [...new Set([String(slug), base].filter(Boolean))]
    .map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  const expression = new RegExp(`/watch/tv/(?:${alternatives})/(\\d{1,2})/(\\d{1,3})`, "gi");
  const seen = new Set();
  const episodes = [];
  for (const match of String(text ?? "").matchAll(expression)) {
    const key = `${match[1]}-${match[2]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    episodes.push([Number(match[1]) || 1, Number(match[2]) || 0]);
  }
  return episodes.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

function agasnowPickLinks(html) {
  const urls = [];
  const expression = /https?:\\?\/\\?\/[^"'\s<>\\]+\.mp4[^"'\s<>\\]*/gi;
  for (const match of String(html ?? "").matchAll(expression)) {
    urls.push(match[0].replace(/\\\//g, "/").replace(/&amp;/g, "&"));
  }
  return {
    stream: urls.find((url) => !url.includes("/download/")) || "",
    download: urls.find((url) => url.includes("/download/")) || ""
  };
}

function agasnowEmbedStream(html) {
  const match = String(html ?? "").match(/url:\s*["']([^"']+)["']/i);
  return match ? match[1].replace(/\\\//g, "/").trim() : "";
}

function agasnowServer2(html) {
  const source = String(html ?? "");
  const download = source.match(/const\s+downloadId\s*=\s*"([^"]+)"/i);
  if (download) {
    const url = download[1].replace(/\\\//g, "/").trim();
    if (/\.mp4([?#]|$)/i.test(url)) return url;
  }
  const iframe = source.match(/<div class="player-container">\s*<iframe[^>]*src="(https?:\/\/[^"\s]+)"/i)
    || source.match(/<iframe[^>]*class="[^"]*player[^"]*"[^>]*src="(https?:\/\/[^"\s]+)"/i);
  if (iframe && !/agasobanuyenow\.com\/(?:movies|movie|tv|series)\//i.test(iframe[1])) return iframe[1].replace(/&amp;/g, "&").trim();
  return "";
}

function parseAgasnowDetail(html, slug, type) {
  const guess = agasnowSlugParts(slug);
  const heading = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const headingTitle = stripTags(heading ? heading[1] : "");
  let title = headingTitle;
  title = title
    .replace(/\s*\((?:19|20)\d{2}\)\s*/g, " ")
    .replace(/\s*Agasobanuye\s+by\s+[\s\S]*$/i, " ")
    .replace(/\s*[-|]\s*Agasobanuye Now\s*$/i, " ")
    .replace(/\s+/g, " ")
    .replace(/[\s\-–—|.]+$/, "")
    .trim();
  title = title || titleCase(guess.title) || titleFromSlug(slug);
  if (JUNK_TITLE.test(title)) title = "";
  const description = metaContent(html, "og:description") || metaContent(html, "description");
  return {
    slug: safeSlug(slug),
    type: type === "tv" ? "series" : "movie",
    title,
    dubber: guess.dubber ? titleCase(guess.dubber) : "",
    year: yearFrom(slug) || yearFrom(headingTitle) || yearFrom(title),
    source: "agasobanuyenow",
    genre: "",
    country: "Rwanda",
    poster: realPoster(metaContent(html, "og:image"), `https://agasobanuyenow.com/`),
    description: stripTags(description).slice(0, 900),
    trailer: youtubeUrl(html),
    parts: [],
    episodes: type === "tv" ? agasnowEpisodesFromText(html, slug) : []
  };
}

function mediaUrl(value, base) {
  const url = safeUrl(value, base);
  if (url) return url;
  const raw = String(value ?? "").replace(/\\\//g, "/").replace(/&amp;/gi, "&").replace(/\s+/g, "");
  return !base && /^(?:\/|\.\/)[^\s]*$/.test(raw) ? raw : "";
}

function partLink(part, kind, base) {
  if (!part) return "";
  if (kind === "download") return mediaUrl(part.downloadLink || part.downloadUrl || part.dl || part.url || part.streamingLink || part.videoUrl, base);
  return mediaUrl(part.streamingLink || part.url || part.videoUrl || part.watchUrl || part.downloadLink || part.dl, base);
}

function episodeNumber(value, fallback) {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(1, Math.trunc(value));
  const text = String(value ?? "").trim();
  const part = text.match(/^(?:part\s*)?([a-d])$/i);
  if (part) return part[1].toUpperCase().charCodeAt(0) - 64;
  const label = text.match(/(\d{1,3})(?:[a-d])?$/i);
  return label ? Number(label[1]) : fallback;
}

function docToItem(doc, source) {
  const type = ["series", "season", "tv"].includes(String(doc.type || "").toLowerCase()) ? "series" : "movie";
  const base = safeUrl(doc.detail_url) || undefined;
  const parts = Array.isArray(doc.parts) ? doc.parts.filter(Boolean) : [];
  let rawEpisodes = Array.isArray(doc.episodes) ? doc.episodes.filter(Boolean) : [];
  if (type === "series" && !rawEpisodes.length && parts.length) rawEpisodes = parts;
  const episodes = rawEpisodes.map((episode, index) => {
    if (Array.isArray(episode)) {
      const season = episodeNumber(episode[0], 1);
      const number = episodeNumber(episode[1], index + 1);
      const isAgasnow = doc.source === "agasobanuyenow" || String(doc.detail_url || "").includes("agasobanuyenow.com");
      const url = isAgasnow
        ? `https://agasobanuyenow.com/embed/tv/${encodeURIComponent(safeSlug(doc.slug))}/${season}/${number}`
        : mediaUrl(episode[2], base);
      return { season, episode: number, num: number, title: `Episode ${number}`, url, downloadUrl: "" };
    }
    const label = String(episode.label || episode.title || "");
    const seasonLabel = label.match(/(?:^|\b)s(\d{1,2})e\d+/i) || label.match(/season\s*(\d{1,2})/i);
    const season = episodeNumber(episode.season, seasonLabel ? Number(seasonLabel[1]) : 1);
    const number = episodeNumber(episode.episode ?? episode.episode_number ?? episode.num ?? episode.ep ?? episode.part ?? episode.label, index + 1);
    return {
      season,
      episode: number,
      num: number,
      title: stripTags(label || `Episode ${number}`).slice(0, 80),
      url: partLink(episode, "stream", base),
      downloadUrl: partLink(episode, "download", base)
    };
  }).filter((episode) => episode.url || episode.downloadUrl);
  const firstPart = parts[0] || {};
  const secondPart = parts[1] || {};
  let videoUrl = mediaUrl(doc.video_url || doc.watchUrl || partLink(firstPart, "stream", base) || episodes[0]?.url, base);
  let videoUrl2 = mediaUrl(doc.video_url_2 || partLink(firstPart, "download", base) || episodes[0]?.downloadUrl, base);
  if (type !== "series" && parts.length > 1) {
    videoUrl = partLink(firstPart, "stream", base) || videoUrl;
    videoUrl2 = partLink(secondPart, "stream", base) || partLink(secondPart, "download", base) || videoUrl2;
  }
  if (type === "series" && episodes.length) {
    videoUrl = episodes[0].url || videoUrl;
    videoUrl2 = episodes[0].downloadUrl || videoUrl2;
  }
  const rawTitle = cleanText(doc.title || doc.name || "");
  const title = cleanTitle(rawTitle);
  const interpreter = cleanInterpreter(doc.dubber || doc.interpreter || doc.umusobanuzi, rawTitle, doc.slug, doc.description || doc.desc);
  return {
    type,
    title,
    slug: safeSlug(doc.slug) || "",
    interpreter,
    year: yearFrom(doc.year) || yearFrom(doc.release_date) || null,
    rating: doc.rating ?? null,
    imdb_id: doc.imdb_id || "",
    genre: cleanText(doc.category || doc.genre || ""),
    country: cleanText(doc.country || ""),
    description: cleanText(doc.description || doc.desc || doc.overview || ""),
    poster: realPoster(doc.poster || doc.img || doc.poster_url, base),
    dubber_avatar: realPoster(doc.dubber_avatar || doc.dubber_poster || doc.interpreter_avatar || "", base),
    backdrop: realPoster(doc.backdrop || doc.poster || doc.img, base),
    trailer_url: mediaUrl(doc.trailer_url || doc.trailer || youtubeUrl(doc.description), base),
    video_url: videoUrl,
    video_url_2: videoUrl2,
    episodes,
    source: source || doc.source || "",
    detail_url: base || ""
  };
}

async function crawlAgasnow(context) {
  const [movieXml, tvXml] = await Promise.all([
    fetchHtml(context, "https://agasobanuyenow.com/sitemap-movies.xml"),
    fetchHtml(context, "https://agasobanuyenow.com/sitemap-tv.xml")
  ]);
  const entries = [];
  const seen = new Set();
  const collect = (xml, type) => {
    const expression = type === "tv" ? /\/tv\/([A-Za-z0-9._~%-]+?)\/?$/i : /\/movies\/([A-Za-z0-9._~%-]+?)\/?$/i;
    extractSitemapUrls(xml, expression).forEach((slug) => {
      const clean = safeSlug(slug);
      const key = `${type}:${clean}`;
      if (clean && !seen.has(key)) {
        seen.add(key);
        entries.push({ slug: clean, type });
      }
    });
  };
  collect(movieXml, "movie");
  collect(tvXml, "tv");
  const docs = await mapLimit(limitForRun(entries, context), context.concurrency, async (entry) => {
    const slug = safeSlug(entry.slug);
    const base = `https://agasobanuyenow.com/${entry.type === "tv" ? "tv" : "movies"}/${encodeURIComponent(slug)}`;
    const detail = await fetchHtml(context, base);
    if (!detail) return null;
    const doc = parseAgasnowDetail(detail, slug, entry.type);
    doc.detail_url = base;
    if (entry.type === "movie") {
      const [watch, embed, server] = await Promise.all([
        fetchHtml(context, `${base}/watch`),
        fetchHtml(context, `https://agasobanuyenow.com/embed/movie/${encodeURIComponent(slug)}`),
        fetchHtml(context, `${base}/watch/server/2`)
      ]);
      const links = agasnowPickLinks(watch);
      const stream = agasnowEmbedStream(embed) || links.stream;
      const direct = stream || agasnowServer2(server) || links.download || links.stream;
      doc.parts = [{
        streamingLink: `https://agasobanuyenow.com/embed/movie/${encodeURIComponent(slug)}`,
        downloadLink: direct
      }];
    } else {
      const pairs = limitForRun(agasnowEpisodesFromText(detail, slug), context, true);
      doc.episodes = await mapLimit(pairs, context.concurrency, async ([season, episode]) => {
        const watchUrl = `https://agasobanuyenow.com/watch/tv/${encodeURIComponent(slug)}/${season}/${episode}`;
        const watch = await fetchHtml(context, watchUrl);
        const links = agasnowPickLinks(watch);
        return {
          season,
          episode,
          num: episode,
          title: `Episode ${episode}`,
          url: `https://agasobanuyenow.com/embed/tv/${encodeURIComponent(slug)}/${season}/${episode}`,
          downloadUrl: links.download || links.stream || ""
        };
      });
    }
    return docToItem(doc, "agasobanuyenow");
  });
  return {
    items: docs.filter((doc) => doc && !doc.__error && doc.title && (doc.type !== "series" || doc.episodes.length)),
    errors: docs.filter((doc) => doc && doc.__error).map((doc) => doc.__error)
  };
}

function parseLd(html) {
  const output = {};
  for (const match of String(html ?? "").matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try {
      data = JSON.parse(match[1]);
    } catch (error) {
      continue;
    }
    const graph = Array.isArray(data?.["@graph"]) ? data["@graph"] : [data];
    for (const entry of graph) {
      if (!entry || typeof entry !== "object") continue;
      const type = String(entry["@type"] || "");
      if (!/^(Movie|TVSeries|TVEpisode)$/.test(type)) continue;
      if (!output.description && String(entry.description || "").length >= 40) output.description = String(entry.description);
      if (!output.genre && entry.genre) output.genre = String(Array.isArray(entry.genre) ? entry.genre[0] : entry.genre);
      if (!output.rating && entry.aggregateRating?.ratingValue) output.rating = Number(entry.aggregateRating.ratingValue) || null;
      const trailer = entry.trailer?.embedUrl || entry.trailer?.contentUrl || "";
      const key = String(trailer).match(/(?:embed\/|watch\?v=|shorts\/)([A-Za-z0-9_-]{6,})/);
      if (!output.trailer && key) output.trailer = `https://www.youtube.com/watch?v=${key[1]}`;
      if (/^TV/.test(type)) output.season = true;
    }
  }
  return output;
}

function parseMarkdownDoc(markdown, slug, type) {
  const text = String(markdown ?? "");
  const titleMatch = text.match(/^Title:\s*(.+)$/mi) || text.match(/^#\s+(.+)$/mi);
  const title = titleMatch ? stripTags(titleMatch[1].replace(/\[(.+)\]\(.*\)/g, "$1")).slice(0, 200) : titleFromSlug(slug);
  const image = text.match(/!\[[^\]]*\]\((https?:\/\/[^\s\)]+)\)/i);
  const paragraphs = text.split(/\n\s*\n/).map((paragraph) => stripTags(paragraph.replace(/!\[[^\]]*\]\([^\)]*\)/g, " ").replace(/\[([^\]]*)\]\([^\)]*\)/g, "$1"))).filter((paragraph) => paragraph.length >= 60);
  const parts = [];
  const seen = new Set();
  for (const match of text.matchAll(/\[([^\]]{0,40})\]\((https?:\/\/[^\s\)]+)\)/gi)) {
    const url = safeUrl(match[2]);
    if (!url || seen.has(url)) continue;
    const label = match[1].toLowerCase();
    if (/watch|play|stream|download|\bdl\b|\.(mp4|mkv|mov|webm|avi|m4v|m3u8)(\?|$)/i.test(`${label} ${url}`)) {
      seen.add(url);
      parts.push({ streamingLink: url, downloadLink: url });
    }
    if (parts.length >= 8) break;
  }
  const sourceType = String(type || "Movie").toLowerCase();
  const isSeries = ["season", "series", "tv"].includes(sourceType) || /-s\d{1,2}|season|episode|\bep\d{1,3}/i.test(slug);
  return {
    slug: safeSlug(slug),
    type: isSeries ? "series" : "movie",
    title: JUNK_TITLE.test(title) ? "" : title,
    dubber: "",
    category: "",
    year: yearFrom(slug) || yearFrom(title),
    poster: realPoster(image?.[1]),
    description: paragraphs[0]?.slice(0, 900) || "",
    trailer: youtubeUrl(text),
    parts
  };
}

function scanAnchors(html, sourceHost) {
  const watches = [];
  const downloads = [];
  const seen = new Set();
  for (const match of String(html ?? "").matchAll(/<a[^>]+href=["'](https?:\/\/[^"'\s]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = safeUrl(match[1]);
    if (!url || seen.has(url)) continue;
    const hostname = new URL(url).hostname.toLowerCase();
    if (SOCIAL_HOST.test(hostname) || (sourceHost && (hostname === sourceHost || hostname.endsWith(`.${sourceHost}`)))) continue;
    if (/^(?:(?:www|play|accounts|mail|news|maps|sites)\.)?google\.com$/i.test(hostname)) continue;
    const label = stripTags(match[2]).toLowerCase();
    if (!label || label.length > 40) continue;
    if (/watch|play|stream/.test(label)) {
      watches.push(url);
      seen.add(url);
    } else if (/download|\bdl\b/.test(label)) {
      downloads.push(url);
      seen.add(url);
    }
    if (watches.length + downloads.length >= 8) break;
  }
  if (!watches.length && !downloads.length) {
    for (const match of String(html ?? "").matchAll(/(?:href|data-(?:href|url|link))=["'](https?:\/\/[^"'\s]+)["']/gi)) {
      const url = safeUrl(match[1]);
      if (!url || seen.has(url) || /\.(png|jpe?g|webp|gif|svg|ico|css|js|woff2?)(\?|$)/i.test(url)) continue;
      const hostname = new URL(url).hostname.toLowerCase();
      if (SOCIAL_HOST.test(hostname) || (sourceHost && (hostname === sourceHost || hostname.endsWith(`.${sourceHost}`)))) continue;
      watches.push(url);
      seen.add(url);
      if (watches.length >= 6) break;
    }
  }
  return { watches, downloads };
}

function parseSourcePage(html, slug, type = "Movie", sourceHost = "") {
  if (!/<h1/i.test(html)) {
    const markdown = parseMarkdownDoc(html, slug, type);
    if (!markdown.parts.length) {
      const { watches, downloads } = scanAnchors(html, sourceHost);
      const count = Math.max(watches.length, downloads.length);
      markdown.parts = Array.from({ length: count }, (_, index) => ({
        streamingLink: watches[index] || downloads[index] || "",
        downloadLink: downloads[index] || watches[index] || ""
      }));
    }
    return markdown;
  }
  const heading = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const ld = parseLd(html);
  let title = stripTags(heading?.[1] || "").slice(0, 200) || titleFromSlug(slug);
  if (JUNK_TITLE.test(title)) title = "";
  const headSegment = html.slice(heading?.index || 0, (heading?.index || 0) + 5000);
  const category = headSegment.match(/<span class="rounded bg-red-700[^"]*">([^<]+)</i)
    || headSegment.match(/href=["'][^"']*category=([A-Za-z]+)[^"']*["']/i);
  let dubber = "";
  if (heading) {
    const afterHeading = html.slice((heading.index || 0) + heading[0].length, (heading.index || 0) + heading[0].length + 12000);
    const match = afterHeading.match(/<a[^>]+href=["'][^"']*(?:abasobanuzi|umusobanuzi|dubber|translator|interpreter)[^"']*["'][^>]*>([\s\S]*?)<\/a>/i);
    if (match) {
      const candidate = stripTags(match[1]);
      if (candidate.length <= 60 && !/^(?:oshakur\d*|admin|camaflix|daddy\s?m)$/i.test(candidate) && candidate.toLowerCase() !== title.toLowerCase()) dubber = candidate;
    }
  }
  if (!dubber) {
    for (const match of html.matchAll(/<a[^>]+href=["'][^"']*(?:abasobanuzi|umusobanuzi|dubber|translator|interpreter)[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      const candidate = stripTags(match[1]);
      if (candidate && candidate.length <= 60 && !/^(?:oshakur\d*|admin|camaflix|daddy\s?m)$/i.test(candidate) && candidate.toLowerCase() !== title.toLowerCase()) {
        dubber = candidate;
        break;
      }
    }
  }
  const labels = [...html.matchAll(/class=["']episode-label[^"]*["']>([^<]+)</gi)].map((match) => stripTags(match[1])).filter(Boolean);
  const { watches, downloads } = scanAnchors(html, sourceHost);
  const count = Math.max(watches.length, downloads.length);
  const isSeason = ld.season || /-s\d{1,2}-/.test(slug) || labels.filter((label) => /^episode/i.test(label)).length >= 2 && count >= 2 || type === "Season" || type === "series";
  const parts = Array.from({ length: count }, (_, index) => ({
    streamingLink: watches[index] || downloads[index] || "",
    downloadLink: downloads[index] || watches[index] || "",
    label: labels[index] || ""
  }));
  return {
    slug: safeSlug(slug),
    type: isSeason ? "series" : "movie",
    title,
    dubber,
    category: stripTags(category?.[1] || ld.genre || "").slice(0, 40),
    year: yearFrom(slug) || yearFrom(title),
    rating: ld.rating || null,
    poster: realPoster(metaContent(html, "og:image"), sourceHost ? `https://${sourceHost}/` : undefined),
    description: stripTags(ld.description || metaContent(html, "og:description") || metaContent(html, "description")).slice(0, 900),
    trailer: ld.trailer || youtubeUrl(html),
    parts
  };
}

function oshakurSlugInfo(slug) {
  const value = safeSlug(slug);
  let match = value.match(/^(.*?)-seasons?-?(\d{1,2})$/);
  if (match) return { kind: "season", base: match[1], season: Number(match[2]) || 1, episode: 0 };
  match = value.match(/^(.*?)-s(\d{1,2})ep\.?(\d{1,3})[a-d]?$/);
  if (match) return { kind: "episode", base: match[1], season: Number(match[2]) || 1, episode: Number(match[3]) || 0 };
  match = value.match(/^(.*?)(?:-s\d{1,2})?-(?:ep|e)\.?-?(\d{1,3})[a-d]?$/);
  if (match) return { kind: "episode", base: match[1], season: 1, episode: Number(match[2]) || 0 };
  return { kind: "movie", base: value, season: 1, episode: 0 };
}

async function crawlOshakur(context) {
  const xml = await fetchHtml(context, "https://www.oshakurfilms.com/sitemap.xml");
  const slugs = limitForRun(extractSitemapUrls(xml, /\/watch\/([A-Za-z0-9._~%-]+?)\/?$/i).map(safeSlug).filter(Boolean), context);
  const docs = await mapLimit(slugs, context.concurrency, async (slug) => {
    const html = await fetchHtml(context, `https://www.oshakurfilms.com/watch/${encodeURIComponent(slug)}`);
    return html ? parseSourcePage(html, slug, "Movie", "oshakurfilms.com") : null;
  });
  const movies = [];
  const groups = new Map();
  for (const doc of docs) {
    if (!doc || doc.__error || !doc.title) continue;
    const info = oshakurSlugInfo(doc.slug);
    const item = docToItem({ ...doc, detail_url: `https://www.oshakurfilms.com/watch/${encodeURIComponent(doc.slug)}` }, "oshakur");
    const labeled = (doc.parts || []).filter((part) => /^episode/i.test(String(part.label || ""))).length;
    const isSeries = doc.type === "series" || info.kind !== "movie" || labeled >= 2;
    if (!isSeries) {
      movies.push(item);
      continue;
    }
    const motherTitle = info.kind === "episode" ? titleCase(info.base.replace(/-+/g, " ")) : String(doc.title || "").replace(/\s+season\s*\d+$/i, "").trim();
    const key = `${norm(motherTitle)}|${norm(item.interpreter)}`;
    if (!groups.has(key)) groups.set(key, { ...item, title: motherTitle || item.title, slug: info.base || item.slug, episodes: [] });
    const group = groups.get(key);
    const incoming = item.episodes.length ? item.episodes : item.video_url ? [{
      season: info.season || 1,
      episode: info.episode || 1,
      num: info.episode || 1,
      title: `Episode ${info.episode || 1}`,
      url: item.video_url,
      downloadUrl: item.video_url_2
    }] : [];
    group.episodes.push(...incoming);
  }
  const series = Array.from(groups.values()).map((group) => {
    const episodes = mergeEpisodeRecords(catalogItemKey(group), group.episodes);
    return { ...group, episodes, video_url: episodes[0]?.url || group.video_url, video_url_2: episodes[0]?.downloadUrl || group.video_url_2 };
  }).filter((item) => item.episodes.length);
  return { items: movies.concat(series), errors: docs.filter((doc) => doc && doc.__error).map((doc) => doc.__error) };
}

async function crawlAgaslive(context) {
  const items = [];
  const errors = [];
  const seenPages = new Set();
  const pages = context.fullBackfill ? Number.POSITIVE_INFINITY : Math.min(15, integer(context.env.EXTERNAL_WORDPRESS_PAGES, 1, 1));
  for (let page = 1; page <= pages; page += 1) {
    const endpoint = `https://www.agasobanuyelive.com/wp-json/wp/v2/posts?per_page=100&page=${page}&_fields=${encodeURIComponent("id,title,date,link,content")}`;
    const posts = await fetchJson(context, endpoint);
    if (!Array.isArray(posts) || !posts.length) break;
    const pageSignature = posts.map((post) => post.id || post.link).join("|");
    if (seenPages.has(pageSignature)) break;
    seenPages.add(pageSignature);
    const docs = await mapLimit(posts, context.concurrency, async (post) => {
      const content = String(post.content?.rendered || "");
      const slug = `agaslive-${post.id}`;
      const type = /\bS\d{1,2}\b|season/i.test(String(post.title?.rendered || "")) ? "Season" : "Movie";
      const doc = parseSourcePage(content, slug, type, "agasobanuyelive.com");
      doc.title = stripTags(post.title?.rendered || doc.title).slice(0, 200) || doc.title;
      doc.year = yearFrom(post.link) || yearFrom(post.title?.rendered) || doc.year;
      doc.detail_url = safeUrl(post.link);
      return docToItem(doc, "agasobanuyelive");
    });
    items.push(...docs.filter((doc) => doc && !doc.__error && doc.title));
    errors.push(...docs.filter((doc) => doc && doc.__error).map((doc) => doc.__error));
    if (posts.length < 100) break;
    await sleep(context.delay);
  }
  return { items, errors };
}

const SITEMAP_SOURCES = [
  {
    name: "agasobanuyefilms",
    sitemap: "https://agasobanuyefilms.com/sitemap-films.xml",
    path: /\/watch\/([A-Za-z0-9._~%-]+?)\/?$/i,
    detail: (slug) => `https://agasobanuyefilms.com/watch/${encodeURIComponent(slug)}/`,
    host: "agasobanuyefilms.com",
    skipNumeric: true
  },
  {
    name: "ncdtv",
    sitemap: "https://ncdtv.net/sitemap.xml",
    path: /\/title\/([A-Za-z0-9._~%-]+)$/i,
    detail: (slug) => `https://ncdtv.net/title/${encodeURIComponent(slug)}`,
    host: "ncdtv.net",
    skipNumeric: false
  }
];

async function crawlSitemapSource(context, config) {
  const xml = await fetchHtml(context, config.sitemap);
  let slugs = extractSitemapUrls(xml, config.path).map(safeSlug).filter(Boolean);
  if (config.skipNumeric) slugs = slugs.filter((slug) => !/^\d+$/.test(slug));
  slugs = limitForRun([...new Set(slugs)], context);
  const docs = await mapLimit(slugs, context.concurrency, async (slug) => {
    const html = await fetchHtml(context, config.detail(slug));
    if (!html) return null;
    const type = /\bS\d{1,2}\b|season/i.test(slug) ? "Season" : "Movie";
    const doc = parseSourcePage(html, slug, type, config.host);
    doc.detail_url = config.detail(slug);
    return docToItem(doc, config.name);
  });
  return {
    items: docs.filter((doc) => doc && !doc.__error && doc.title && (doc.type !== "series" || doc.episodes.length)),
    errors: docs.filter((doc) => doc && doc.__error).map((doc) => doc.__error)
  };
}

const DADDYM_SANITY = "https://69cl5341.apicdn.sanity.io/v1/data/query/production?query=";
const DADDYM_CATALOG_QUERY = '*[_type=="movie"]{title,"slug":slug.current,"dubber":translator->name,category,type,"nparts":count(movieLinks),"created":_createdAt} | order(_createdAt desc)';

function daddySlug(value) {
  const raw = String(value && typeof value === "object" ? value.current || value.slug || "" : value || "").trim();
  const watch = raw.match(/daddymfilms\.com\/watch\/([a-z0-9-]+)/i);
  const direct = raw.match(/^([a-z0-9][a-z0-9-]{1,80})$/i);
  const candidate = watch ? watch[1] : direct ? direct[1] : raw;
  return candidate.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 200);
}

function daddyDetailQuery(slug) {
  const clean = daddySlug(slug);
  return `*[_type=="movie" && slug.current=="${clean}"][0]{title, description, category, type, trailer, "poster": image.asset->url, "dubber": translator->name, "parts": movieLinks[]{streamingLink, downloadLink}}`;
}

async function daddyQuery(context, groq) {
  const data = await fetchJson(context, `${DADDYM_SANITY}${encodeURIComponent(groq)}`);
  if (!data || !Object.prototype.hasOwnProperty.call(data, "result")) throw new Error("Daddy M catalog response was invalid");
  const result = data.result;
  return Array.isArray(result) ? result : result ? [result] : [];
}

function daddyEpisodeInfo(doc) {
  const title = cleanText(doc.title);
  let match = title.match(/\b(?:episode|ep\.?)\s*(\d{1,3})\s*$/i);
  let season = 1;
  let episode = match ? Number(match[1]) : 0;
  if (!match) {
    match = title.match(/\bs(\d{1,2})e(\d{1,3})\s*$/i);
    if (match) {
      season = Number(match[1]) || 1;
      episode = Number(match[2]) || 0;
    }
  }
  if (!match || !episode) return null;
  const mother = cleanText(title.slice(0, match.index)).replace(/[\s\-–—|]+$/, "");
  return mother ? { mother, season, episode } : null;
}

function normalizeDaddyDoc(doc, fallbackSlug) {
  const source = doc && typeof doc === "object" ? doc : {};
  const slug = daddySlug(source.slug?.current || source.slug || fallbackSlug) || safeSlug(fallbackSlug);
  const rawParts = Array.isArray(source.parts) ? source.parts : Array.isArray(source.movieLinks) ? source.movieLinks : [];
  const parts = rawParts.filter((part) => part && (part.streamingLink || part.downloadLink)).map((part) => ({ ...part }));
  const title = cleanText(source.title || source.name || "");
  const rawDubber = typeof source.dubber === "object" ? source.dubber?.name : source.dubber || source.translator?.name || "";
  const sourceType = String(source.type || "").toLowerCase();
  const episodeLabeled = parts.length >= 2 && parts.every((part) => /episode/i.test(String(part.label || part.title || "")));
  const type = /^s/i.test(sourceType) || sourceType === "tv" || sourceType === "tv series" || episodeLabeled ? "series" : "movie";
  const poster = typeof source.poster === "object" ? source.poster?.asset?.url || source.poster?.url || "" : source.poster || "";
  return {
    ...source,
    slug,
    title,
    dubber: cleanText(rawDubber),
    type,
    parts,
    poster: cleanText(poster),
    detail_url: slug ? `https://daddymfilms.com/watch/${encodeURIComponent(slug)}` : source.detail_url || ""
  };
}

function assignDaddyEpisodeNumbers(parts) {
  const used = new Set();
  return parts.map((part, index) => {
    const label = cleanText(part.label || part.title || "");
    const labelNumber = label.match(/(\d{1,3})/);
    const season = episodeNumber(part.season, 1);
    let number = episodeNumber(part.ep ?? part.episode ?? part.num ?? labelNumber?.[1], index + 1);
    while (used.has(`${season}|${number}`)) number += 1;
    used.add(`${season}|${number}`);
    return { ...part, season, ep: number, label: label || `Episode ${number}`, title: label || `Episode ${number}` };
  });
}

function daddyDocsToItems(docs) {
  const documents = [];
  const groups = new Map();
  for (const raw of Array.isArray(docs) ? docs : []) {
    if (!raw || raw.__error) continue;
    const doc = normalizeDaddyDoc(raw, raw.slug?.current || raw.slug || "");
    const info = daddyEpisodeInfo(doc);
    if (!info) {
      documents.push(doc);
      continue;
    }
    const interpreter = cleanInterpreter(doc.dubber, doc.title, doc.slug, doc.description);
    const key = `${norm(cleanTitle(info.mother))}|${norm(interpreter)}`;
    if (!groups.has(key)) groups.set(key, { ...doc, title: info.mother, type: "series", parts: [] });
    const group = groups.get(key);
    for (const field of ["description", "category", "trailer", "poster", "dubber", "year", "country", "genre", "release_date"]) {
      if (!group[field] && doc[field]) group[field] = doc[field];
    }
    group.parts.push(...doc.parts.map((part, index) => ({
      ...part,
      season: part.season || info.season,
      ep: part.ep || (doc.parts.length === 1 ? info.episode : info.episode + index),
      label: part.label || `Episode ${part.ep || info.episode + index}`
    })));
  }
  documents.push(...Array.from(groups.values()).map((group) => ({ ...group, parts: assignDaddyEpisodeNumbers(group.parts) })));
  return documents.map((doc) => {
    const item = docToItem(doc, "daddym");
    return { ...item, parts: doc.parts || [] };
  }).filter((item) => item.title && (item.type !== "series" || item.episodes.length));
}

async function crawlDadym(context) {
  const errors = [];
  const summaries = [];
  const seenPages = new Set();
  const pageSize = 400;
  for (let offset = 0; ; offset += pageSize) {
    if (!context.fullBackfill && offset >= context.limit) break;
    let rows;
    try {
      rows = await daddyQuery(context, `${DADDYM_CATALOG_QUERY}[${offset}...${offset + pageSize}]`);
    } catch (error) {
      errors.push(`dadym: ${error.message}`);
      break;
    }
    if (!rows.length) break;
    const signature = rows.map((row) => daddySlug(row.slug?.current || row.slug || "")).join("|");
    if (seenPages.has(signature)) break;
    seenPages.add(signature);
    summaries.push(...rows);
    if (rows.length < pageSize || (!context.fullBackfill && summaries.length >= context.limit)) break;
  }
  const entryMap = new Map();
  summaries.forEach((row) => {
    const slug = daddySlug(row.slug?.current || row.slug || "");
    if (slug && !entryMap.has(slug)) entryMap.set(slug, { slug, summary: row });
  });
  const entries = Array.from(entryMap.values());
  const selected = context.fullBackfill ? entries : entries.slice(0, context.limit);
  const docs = await mapLimit(selected, context.concurrency, async (entry) => {
    const rows = await daddyQuery(context, daddyDetailQuery(entry.slug));
    const doc = rows[0];
    return doc ? normalizeDaddyDoc({ ...entry.summary, ...doc, slug: entry.slug }, entry.slug) : null;
  });
  return {
    items: daddyDocsToItems(docs.filter(Boolean)),
    errors: errors.concat(docs.filter((doc) => doc?.__error).map((doc) => doc.__error))
  };
}

function mujyosiMediaUrl(value, base) {
  const url = safeUrl(value, base);
  if (!url) return "";
  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.toLowerCase();
    if (/(^|\.)(youtube\.com|youtu\.be|image\.tmdb\.org|media\.themoviedb\.org)$/i.test(hostname)) return "";
    const knownHost = /(^|\.)(isatafilez\.my|mediafire\.com|drive\.google\.com|mega\.nz|mediadelivery\.net)$/i.test(hostname);
    const mediaFile = /\.(?:mp4|m3u8|mkv|avi|webm|mov|vob)(?:$|[/?#])/i.test(url);
    const mediaPath = /\/(?:files|download|stream|e)(?:\/|$)/i.test(parsed.pathname)
      || (knownHost && /\/(?:embed|watch|play)(?:\/|$)/i.test(parsed.pathname));
    return knownHost || mediaFile || mediaPath ? parsed.toString() : "";
  } catch (error) {
    return "";
  }
}

function extractMujyosiDownloads(html, base) {
  const candidates = [];
  const source = String(html || "");
  for (const match of source.matchAll(/(?:href|src|data-url|data-link|data-video|data-src)\s*=\s*["']([^"']+)["']/gi)) {
    candidates.push(match[1]);
  }
  for (const match of source.matchAll(/https?:\/\/[^\s"'<>\\]+/gi)) {
    candidates.push(match[0]);
  }
  const urls = [];
  for (const candidate of candidates) {
    const url = mujyosiMediaUrl(candidate, base);
    if (url && !urls.includes(url)) urls.push(url);
  }
  return urls;
}

function parseMujyosiDetail(html, id, type) {
  let title = stripTags((html.match(/<title>([^<]+)<\/title>/i) || [])[1] || "");
  title = title.replace(/\s*-\s*Download Free.*$/i, "").replace(/\s*-\s*Agasobanuye.*$/i, "").trim();
  if (!title) return null;
  const dubber = stripTags((html.match(/Agasobanuye by ([A-Za-z .'’-]{2,40})</i) || [])[1] || "");
  const poster = realPoster((html.match(/https:\/\/image\.tmdb\.org\/t\/p\/(?:w500|original)\/[A-Za-z0-9._-]+\.(?:jpg|png|webp)/i) || [])[0] || "");
  const detailUrl = `https://mujyosi.store/${type}/${id}`;
  const downloads = extractMujyosiDownloads(html, detailUrl);
  const text = stripTags(html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " "));
  const year = yearFrom((text.match(/Y Year\s+((?:19|20)\d{2})\b/) || text.match(/\b((?:19|20)\d{2})\b/) || [])[1]);
  const ratingMatch = text.match(/Advertisement\s+(\d(?:\.\d)?)\s+/) || text.match(/^\s*(\d(?:\.\d)?)\s+/);
  const rating = ratingMatch ? Number(ratingMatch[1]) || null : null;
  const description = (text.match(/Synopsis\s+(.{30,600}?)\s+(?:Y Year|Year)\b/) || [])[1] || "";
  const genre = (text.match(/Genre[s]?\s+([A-Za-z|, ]{3,40})/) || [])[1] || "";
  const country = /america/i.test(html) ? "America" : /india|bollywood/i.test(html) ? "India" : /korea/i.test(html) ? "Korea" : /philippines/i.test(html) ? "Philippines" : /nigeria|nollywood/i.test(html) ? "Nigeria" : /china/i.test(html) ? "China" : "";
  return {
    slug: `mujyosi-${type}-${id}`,
    type,
    title,
    dubber,
    year,
    rating,
    genre: stripTags(genre),
    country,
    poster,
    description: stripTags(description),
    trailer: youtubeUrl(html),
    detail_url: detailUrl,
    parts: downloads.map((url, index) => {
      const episode = url.match(/Ep(\d+)/i);
      const number = episode ? Number(episode[1]) : index + 1;
      return {
        streamingLink: url.replace("/files/", "/e/").replace(/\.mp4$/i, ""),
        downloadLink: url,
        label: `Episode ${number}`
      };
    })
  };
}

async function crawlMujyosi(context) {
  const explicitRange = context.env.MUJ_YOSI_START !== undefined || context.env.MUJ_YOSI_END !== undefined;
  const maxId = integer(context.env.MUJ_YOSI_MAX_ID, 0, 0);
  if (!explicitRange && !maxId) return { items: [], errors: ["MUJ_YOSI_MAX_ID or MUJ_YOSI_START/MUJ_YOSI_END is required when the mujyosi source is enabled"] };
  const start = integer(context.env.MUJ_YOSI_START, 1, 1);
  const end = integer(context.env.MUJ_YOSI_END, explicitRange ? start : maxId, start);
  const seriesStart = integer(context.env.MUJ_YOSI_SERIES_START, start, 1);
  const seriesEnd = explicitRange
    ? integer(context.env.MUJ_YOSI_SERIES_END ?? context.env.MUJ_YOSI_END, end, seriesStart)
    : integer(context.env.MUJ_YOSI_MAX_SERIES_ID, maxId, seriesStart);
  if (end < start || seriesEnd < seriesStart) return { items: [], errors: ["Mujyosi range end must be greater than or equal to its start"] };
  const movieCount = end - start + 1;
  const seriesCount = seriesEnd - seriesStart + 1;
  const movieTotal = explicitRange || context.fullBackfill ? movieCount : Math.min(movieCount, context.limit);
  const seriesTotal = explicitRange || context.fullBackfill ? seriesCount : Math.min(seriesCount, context.limit);
  const entries = [
    ...Array.from({ length: movieTotal }, (_, index) => ({ id: start + index, type: "movie" })),
    ...Array.from({ length: seriesTotal }, (_, index) => ({ id: seriesStart + index, type: "series" }))
  ];
  const docs = await mapLimit(entries, context.concurrency, async (entry) => {
    const html = await fetchHtml(context, `https://mujyosi.store/${entry.type}/${entry.id}`);
    return html ? parseMujyosiDetail(html, entry.id, entry.type) : null;
  });
  return {
    items: docs.filter((doc) => doc && !doc.__error).map((doc) => docToItem(doc, "mujyosi")).filter((item) => item.title && (item.type !== "series" || item.episodes.length)),
    errors: docs.filter((doc) => doc && doc.__error).map((doc) => doc.__error)
  };
}

function kinyaNormalizeVideoUrl(value) {
  const url = safeUrl(value);
  const match = url.match(/mediadelivery\.net\/(?:play|embed)\/(\d+)\/([A-Za-z0-9-]+)/i);
  return match ? `https://iframe.mediadelivery.net/embed/${match[1]}/${match[2]}` : url;
}

function kinyaDocFromRow(row) {
  const stream = kinyaNormalizeVideoUrl(row.video_url);
  const download = safeUrl(row.download_link);
  return {
    slug: `kinyafilms-${row.id}`,
    _kinyaId: row.id,
    title: cleanText(row.title).slice(0, 200),
    dubber: cleanText(row.umusobanuzi).slice(0, 60),
    category: cleanText(row.genre),
    type: ["Series", "Season"].includes(row.type) ? "series" : "movie",
    poster: realPoster(row.posterImageUrl, "https://kinyafilms.com/"),
    description: cleanText(row.description).slice(0, 900),
    year: yearFrom(row.year),
    detail_url: "https://kinyafilms.com/",
    parts: stream ? [{ streamingLink: stream, downloadLink: download || stream }] : download ? [{ streamingLink: "", downloadLink: download }] : [],
    episodes: []
  };
}

async function kinyaRequest(context, key, route) {
  try {
    const response = await context.fetch(`https://hunhqcyiabjnxbwpjlma.supabase.co/rest/v1${route}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json" },
      signal: AbortSignal.timeout(context.timeout)
    });
    if (!response.ok) return null;
    return await response.json();
  } catch (error) {
    return null;
  }
}

async function crawlKinyaFilms(context) {
  const key = String(context.env.KINYA_FILMS_ANON_KEY || "");
  if (!key) return { items: [], errors: [], skipped: ["kinyafilms skipped: KINYA_FILMS_ANON_KEY is not configured"] };
  const items = [];
  const errors = [];
  const seenPages = new Set();
  const pages = context.fullBackfill ? Number.POSITIVE_INFINITY : Math.min(15, integer(context.env.EXTERNAL_KINYA_PAGES, 1, 1));
  for (let page = 0; page < pages; page += 1) {
    const offset = page * 300;
    const rows = await kinyaRequest(context, key, `/Movies?select=id,title,type,year,umusobanuzi,posterImageUrl,description,genre,video_url,download_link&limit=300&offset=${offset}&order=id`);
    if (!Array.isArray(rows) || !rows.length) {
      if (page === 0) errors.push("KinyaFilms listing unavailable");
      break;
    }
    const pageSignature = rows.map((row) => row.id).join("|");
    if (seenPages.has(pageSignature)) break;
    seenPages.add(pageSignature);
    const seasonIds = rows.filter((row) => ["Series", "Season"].includes(row.type)).map((row) => row.id);
    const episodesBySeries = new Map();
    if (seasonIds.length) {
      const episodeRows = await kinyaRequest(context, key, `/episodes?select=series_id,episode_number,title,video_url&series_id=in.(${seasonIds.join(",")})&order=series_id.asc,episode_number.asc`);
      if (Array.isArray(episodeRows)) {
        episodeRows.forEach((episode, index) => {
          if (!episodesBySeries.has(episode.series_id)) episodesBySeries.set(episode.series_id, []);
          const number = Number(episode.episode_number) || index + 1;
          episodesBySeries.get(episode.series_id).push({
            season: 1,
            episode: number,
            num: number,
            title: cleanText(episode.title) || `Episode ${number}`,
            url: kinyaNormalizeVideoUrl(episode.video_url),
            downloadUrl: ""
          });
        });
      }
    }
    const docs = rows.map((row) => {
      const doc = kinyaDocFromRow(row);
      doc.episodes = episodesBySeries.get(row.id) || [];
      return docToItem(doc, "kinyafilms");
    });
    items.push(...docs.filter((doc) => doc.title && (doc.type !== "series" || doc.episodes.length)));
    if (rows.length < 300) break;
    await sleep(context.delay);
  }
  return { items, errors };
}

async function crawlExternalCatalog(context) {
  const parseSources = (value) => (Array.isArray(value) ? value : String(value || "").split(/[,\s]+/))
    .map((name) => String(name).trim().toLowerCase())
    .map((name) => name === "daddym" ? "dadym" : name)
    .filter(Boolean);
  const requested = parseSources(context.sources || context.env.EXTERNAL_SOURCES || DEFAULT_SOURCES.join(","));
  const excluded = new Set(parseSources(context.excludeSources || context.env.EXTERNAL_EXCLUDE_SOURCES));
  const crawlers = {
    dadym: crawlDadym,
    daddym: crawlDadym,
    agasnow: crawlAgasnow,
    oshakur: crawlOshakur,
    agaslive: crawlAgaslive,
    kinyafilms: crawlKinyaFilms,
    agasobanuyefilms: (context) => crawlSitemapSource(context, SITEMAP_SOURCES[0]),
    ncdtv: (context) => crawlSitemapSource(context, SITEMAP_SOURCES[1]),
    mujyosi: crawlMujyosi
  };
  const items = [];
  const report = { sources: [], errors: [], skipped: [] };
  for (const name of requested.filter((source) => !excluded.has(source))) {
    if (!crawlers[name]) {
      report.errors.push(`Unknown external source: ${name}`);
      continue;
    }
    try {
      const result = await crawlers[name](context);
      items.push(...result.items);
      report.sources.push({ name, count: result.items.length });
      report.errors.push(...(result.errors || []));
      report.skipped.push(...(result.skipped || []));
    } catch (error) {
      report.errors.push(`${name}: ${error.message}`);
    }
  }
  return { items: context.fullBackfill ? items : items.slice(0, context.totalLimit), report };
}

function claimIds(entity, property) {
  return (entity.claims?.[property] || []).map((claim) => claim.mainsnak?.datavalue?.value?.id).filter(Boolean);
}

function wikidataYear(entity) {
  const claim = (entity.claims?.P577 || [])[0];
  const time = claim?.mainsnak?.datavalue?.value?.time || "";
  return yearFrom(time);
}

async function wikidataLookup(context, item) {
  if (context.wikidataUsed >= context.wikidataBudget) return null;
  const query = cleanText(item.title).replace(/\s*\((?:19|20)\d{2}\)\s*/g, " ").trim();
  if (query.length < 2) return null;
  context.wikidataUsed += 1;
  const searchUrl = new URL("https://www.wikidata.org/w/api.php");
  searchUrl.searchParams.set("action", "wbsearchentities");
  searchUrl.searchParams.set("search", `${query} ${item.type === "series" ? "television series" : "film"}`);
  searchUrl.searchParams.set("language", "en");
  searchUrl.searchParams.set("format", "json");
  searchUrl.searchParams.set("limit", "5");
  searchUrl.searchParams.set("type", "item");
  const search = await fetchJson(context, searchUrl);
  const candidates = (search?.search || []).filter((candidate) => /film|television|tv series|miniseries|animated/i.test(candidate.description || ""));
  for (const candidate of candidates.slice(0, 3)) {
    const entityUrl = new URL("https://www.wikidata.org/w/api.php");
    entityUrl.searchParams.set("action", "wbgetentities");
    entityUrl.searchParams.set("ids", candidate.id);
    entityUrl.searchParams.set("props", "labels|claims");
    entityUrl.searchParams.set("languages", "en");
    entityUrl.searchParams.set("format", "json");
    const data = await fetchJson(context, entityUrl);
    const entity = data?.entities?.[candidate.id];
    if (!entity) continue;
    const label = entity.labels?.en?.value || candidate.label || "";
    if (similarity(query, label) < 0.65) continue;
    const types = new Set(claimIds(entity, "P31"));
    const isFilm = [...FILM_TYPES].some((type) => types.has(type));
    const isTv = [...TV_TYPES].some((type) => types.has(type));
    if (item.type === "series" ? !isTv : !isFilm) continue;
    const year = wikidataYear(entity);
    if (item.year && year && Math.abs(Number(item.year) - year) > 1) continue;
    const imdb = (entity.claims?.P345 || []).map((claim) => claim.mainsnak?.datavalue?.value).find(Boolean) || "";
    return { year, imdbId: /^tt\d{7,9}$/.test(String(imdb)) ? String(imdb) : "" };
  }
  return null;
}

async function enrichExternalItems(context, items) {
  const enriched = [];
  const cache = new Map();
  for (const item of items) {
    const key = `${item.type}|${norm(item.title)}|${item.year || ""}|${item.imdb_id || ""}`;
    if (cache.has(key)) {
      enriched.push(cache.get(key));
      continue;
    }
    if ((item.year && item.imdb_id) || context.wikidataUsed >= context.wikidataBudget) {
      cache.set(key, item);
      enriched.push(item);
      continue;
    }
    const metadata = await wikidataLookup(context, item);
    const next = metadata ? {
      ...item,
      year: item.year || metadata.year || null,
      imdb_id: item.imdb_id || metadata.imdbId || ""
    } : item;
    cache.set(key, next);
    enriched.push(next);
  }
  return enriched;
}

function rowsFromJson(data) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== "object") return [];
  if (Array.isArray(data.titles) && data.titles.length) return data.titles;
  return [
    ...(Array.isArray(data.movies) ? data.movies : []).map((row) => ({ ...row, type: "movie" })),
    ...(Array.isArray(data.series) ? data.series : []).map((row) => ({ ...row, type: "series" }))
  ];
}

async function readLocalItems(env) {
  const file = env.EXTERNAL_CATALOG_FILE || env.CATALOG_SOURCE_FILE;
  if (!file) return [];
  try {
    return rowsFromJson(JSON.parse(await fs.readFile(path.resolve(ROOT, file), "utf8")));
  } catch (error) {
    return [];
  }
}

async function readRemoteItems(context) {
  if (!context.env.CATALOG_SOURCE_URL) return [];
  const data = await fetchJson(context, context.env.CATALOG_SOURCE_URL);
  return rowsFromJson(data);
}

function dedupeItems(items) {
  return dedupeCatalogItems(items);
}

function makeContext(options) {
  const env = options.env || process.env;
  return {
    env,
    fetch: options.fetch || globalThis.fetch,
    sources: options.sources ?? env.EXTERNAL_SOURCES ?? "",
    excludeSources: options.excludeSources ?? env.EXTERNAL_EXCLUDE_SOURCES ?? "",
    fullBackfill: options.fullBackfill !== undefined
      ? Boolean(options.fullBackfill)
      : ["1", "true", "yes"].includes(String(env.FULL_BACKFILL || "").toLowerCase()),
    limit: integer(options.limit ?? env.EXTERNAL_LIMIT, 25, 1),
    totalLimit: integer(options.totalLimit ?? env.EXTERNAL_TOTAL_LIMIT, 200, 1),
    concurrency: integer(options.concurrency ?? env.EXTERNAL_CONCURRENCY, 4, 1),
    episodeLimit: integer(options.episodeLimit ?? env.EXTERNAL_EPISODE_LIMIT, 25, 1),
    wikidataBudget: integer(options.wikidataMax ?? env.WIKIDATA_MAX, 50, 0),
    wikidataUsed: 0,
    timeout: integer(options.timeout ?? env.EXTERNAL_TIMEOUT_MS, 15000, 1000),
    delay: options.mock ? 0 : integer(env.EXTERNAL_DELAY_MS, 250, 0)
  };
}

async function syncExternalCatalog(options = {}) {
  const context = makeContext(options);
  if (typeof context.fetch !== "function") throw new Error("Node 18+ with fetch support is required");
  const apply = Boolean(options.apply);
  const mock = Boolean(options.mock);
  let items = Array.isArray(options.items) ? options.items : undefined;
  let external = { mode: apply ? "apply" : "dry-run", sources: [], errors: [], skipped: [] };
  if (!items && (options.crawl ?? apply)) {
    const crawled = await crawlExternalCatalog(context);
    items = crawled.items;
    external = { ...crawled.report, mode: apply ? "apply" : "dry-run" };
  }
  const supplemental = [];
  if (apply && context.env.CATALOG_SOURCE_URL) {
    const remote = await readRemoteItems(context);
    supplemental.push(...remote);
    if (!remote.length) external.errors.push("CATALOG_SOURCE_URL returned no readable catalog items");
  }
  if (context.env.EXTERNAL_CATALOG_FILE || context.env.CATALOG_SOURCE_FILE) {
    supplemental.push(...await readLocalItems(context.env));
  }
  items = dedupeItems([...(items || []), ...supplemental]);
  if (!context.fullBackfill) items = items.slice(0, context.totalLimit);
  if (apply && options.enrich !== false) items = await enrichExternalItems(context, items);
  const result = await syncCatalog({
    items,
    apply,
    mock,
    allowUnverified: true,
    fetch: context.fetch,
    env: context.env,
    omdbMax: options.omdbMax,
    processPosters: options.processPosters
  });
  return {
    report: { ...result.report, external },
    items,
    result
  };
}

async function runMockVerification() {
  const movieHtml = `<html><head><meta property="og:image" content="https://images.example/movie.jpg"><meta property="og:description" content="A verified movie plot"></head><body><h1>Example Movie (2024) - Agasobanuye by Remmy</h1><a href="https://www.youtube.com/watch?v=trailer123">Trailer</a></body></html>`;
  const movie = parseAgasnowDetail(movieHtml, "example-movie-2024-by-remmy-debande", "movie");
  if (movie.title !== "Example Movie" || movie.dubber !== "Remmy Debande" || movie.year !== 2024) throw new Error("Agasobanuye Now movie parsing failed");
  const seriesHtml = `<html><head><meta property="og:description" content="A verified series plot"></head><body><h1>Example Series</h1><a href="/watch/tv/example-series/1/1">Episode 1</a><a href="/watch/tv/example-series/1/2">Episode 2</a></body></html>`;
  const series = parseAgasnowDetail(seriesHtml, "example-series-by-abasobanuzi", "tv");
  if (series.type !== "series" || series.episodes.length !== 2 || series.dubber !== "Abasobanuzi") throw new Error("Agasobanuye Now episode parsing failed");
  const source = parseSourcePage(`<html><body><h1>Example Show</h1><a href="/abasobanuzi/umusobanuzi">Umusobanuzi</a><span class="episode-label">Episode 1</span><span class="episode-label">Episode 2</span><a href="https://media.example/e1.m3u8">Watch</a><a href="https://media.example/e1.mp4">Download</a><a href="https://media.example/e2.m3u8">Watch</a><a href="https://media.example/e2.mp4">Download</a></body></html>`, "example-show-s01ep01", "Season", "oshakurfilms.com");
  if (source.type !== "series" || source.parts.length !== 2 || source.dubber !== "Umusobanuzi") throw new Error("Oshakur parser failed");
  const columns = {
    movies: { properties: Object.fromEntries(["id", "slug", "title", "description", "poster", "backdrop", "year", "genre", "country", "interpreter", "rating", "trailer_url", "video_url", "video_url_2"].map((name) => [name, {}])) },
    series: { properties: Object.fromEntries(["id", "slug", "title", "description", "poster", "backdrop", "year", "genre", "country", "interpreter", "rating", "trailer_url", "video_url", "video_url_2"].map((name) => [name, {}])) },
    episodes: { properties: Object.fromEntries(["id", "series_id", "season", "episode", "title", "video_url", "video_url_2"].map((name) => [name, {}])) }
  };
  const requests = [];
  const mockFetch = async (input, init = {}) => {
    const url = new URL(String(input));
    const method = init.method || "GET";
    const body = init.body ? JSON.parse(init.body) : null;
    requests.push({ method, url: url.toString(), body });
    if (url.pathname === "/rest/v1/") return { ok: true, json: async () => ({ definitions: columns }) };
    if (url.pathname.startsWith("/rest/v1/")) {
      if (method === "GET") return { ok: true, json: async () => [] };
      if (method === "POST") return { ok: true, json: async () => body.map((row, index) => ({ ...row, id: row.id || `mock-${index}` })) };
    }
    throw new Error(`Unexpected mock request: ${method} ${url.hostname}${url.pathname}`);
  };
  const env = { SUPABASE_URL: "https://supabase.mock", SUPABASE_SERVICE_ROLE_KEY: "mock-service-key" };
  const items = [docToItem({ ...movie, parts: [{ streamingLink: "https://media.example/movie.m3u8", downloadLink: "https://media.example/movie.mp4" }] }, "mock"), docToItem({ ...series, episodes: [{ season: 1, episode: 1, title: "Pilot", url: "https://media.example/pilot.m3u8" }] }, "mock")];
  const dryRun = await syncExternalCatalog({ mock: true, apply: false, items, fetch: mockFetch, env });
  if (requests.some((request) => request.method !== "GET")) throw new Error("External dry-run issued a write");
  const applied = await syncExternalCatalog({ mock: true, apply: true, items, fetch: mockFetch, env, enrich: false });
  for (const table of ["movies", "series", "episodes"]) {
    if (!requests.some((request) => request.method === "POST" && request.url.includes(`/rest/v1/${table}`))) throw new Error(`Missing ${table} mock write`);
  }
  if (applied.report.skipped !== items.length) throw new Error("Keyless ingestion did not preserve unverified rows");
  console.log(`OK external catalog mock: ${dryRun.report.planned.movies} movie, ${dryRun.report.planned.series} series, ${dryRun.report.planned.episodes} episode; keyless apply writes passed`);
}

function flagValue(args, name) {
  const inline = args.find((arg) => arg.startsWith(`--${name}=`));
  if (inline) return inline.slice(name.length + 3);
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--mock")) {
    await runMockVerification();
    return;
  }
  const apply = args.includes("--apply") && !args.includes("--dry-run");
  const limitValue = flagValue(args, "limit");
  const limit = limitValue === undefined ? undefined : Number(limitValue);
  const omdbValue = flagValue(args, "omdb-max");
  const omdbMax = omdbValue === undefined ? undefined : Number(omdbValue);
  const wikidataValue = flagValue(args, "wikidata-max");
  const wikidataMax = wikidataValue === undefined ? undefined : Number(wikidataValue);
  const fullBackfill = args.includes("--full-backfill") ? true : undefined;
  const sources = flagValue(args, "source");
  const excludeSources = flagValue(args, "exclude-source");
  const result = await syncExternalCatalog({ apply, limit, omdbMax, wikidataMax, fullBackfill, sources, excludeSources });
  console.log(JSON.stringify(result.report, null, 2));
}

export {
  DEFAULT_SOURCES,
  agasnowEpisodesFromText,
  parseAgasnowDetail,
  parseSourcePage,
  parseMujyosiDetail,
  docToItem,
  extractSitemapUrls,
  DADDYM_SANITY,
  DADDYM_CATALOG_QUERY,
  daddySlug,
  daddyDetailQuery,
  daddyQuery,
  normalizeDaddyDoc,
  daddyDocsToItems,
  crawlDadym,
  crawlDadym as crawlDaddym,
  crawlExternalCatalog,
  crawlMujyosi,
  makeContext,
  dedupeItems,
  wikidataLookup,
  enrichExternalItems,
  syncExternalCatalog,
  runMockVerification
};

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
