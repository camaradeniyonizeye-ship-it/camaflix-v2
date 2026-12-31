(function () {
  const config = window.CAMAFLIX_CONFIG;
  if (!config) throw new Error("Camaflix config.js must load before api.js");

  function readStorage(key, fallback) {
    try {
      const value = window.localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch (error) {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      return false;
    }
  }

  function asArray(value) {
    return Array.isArray(value) ? value : [];
  }

  function normalizeGenres(value) {
    if (Array.isArray(value)) {
      return value.map((genre) => String(genre).trim()).filter(Boolean);
    }
    if (typeof value === "string") {
      return value.split(",").map((genre) => genre.trim()).filter(Boolean);
    }
    return [];
  }

  function normalizeTitle(raw, fallbackType) {
    const source = raw && typeof raw === "object" ? raw : {};
    const type = source.type === "series" || source.kind === "series" || fallbackType === "series" ? "series" : "movie";
    const identifier = source.slug || source.id || source.title || source.name || "";
    const releaseDate = source.release_date || source.releaseDate || "";
    return Object.assign({}, source, {
      id: String(source.id !== undefined && source.id !== null ? source.id : identifier),
      slug: String(source.slug || identifier),
      title: String(source.title || source.name || "Untitled"),
      type,
      description: String(source.description || source.overview || ""),
      poster: String(source.poster || source.poster_url || source.image || ""),
      backdrop: String(source.backdrop || source.backdrop_url || source.poster || source.poster_url || ""),
      year: String(source.year || (releaseDate ? String(releaseDate).slice(0, 4) : "")),
      genre: normalizeGenres(source.genre || source.genres),
      country: String(source.country || ""),
      interpreter: String(source.interpreter || source.dubber || source.abasobanuzi || ""),
      video_url: String(source.video_url || ""),
      video_url_2: String(source.video_url_2 || ""),
      trailer_url: String(source.trailer_url || source.trailer || source.trailerUrl || source.youtube_trailer_url || source.youtube_url || "").trim(),
      episodes: asArray(source.episodes)
    });
  }

  function normalizeDubber(raw, index) {
    const source = raw && typeof raw === "object" ? raw : { title: String(raw || "") };
    const title = String(source.title || source.name || `Abasobanuzi ${index + 1}`);
    return Object.assign({}, source, {
      id: String(source.id || source.slug || title),
      slug: String(source.slug || source.id || title),
      title,
      poster: String(source.poster || source.poster_url || source.image || ""),
      description: String(source.description || source.bio || "")
    });
  }

  function normalizeCatalog(payload) {
    const source = Array.isArray(payload) ? { titles: payload } : payload && typeof payload === "object" ? payload : {};
    const rawTitles = asArray(source.titles).map((item) => normalizeTitle(item, item && item.type));
    const hasMovies = Array.isArray(source.movies);
    const hasSeries = Array.isArray(source.series);
    const movies = hasMovies
      ? source.movies.map((item) => normalizeTitle(item, "movie"))
      : rawTitles.filter((item) => item.type === "movie");
    const series = hasSeries
      ? source.series.map((item) => normalizeTitle(item, "series"))
      : rawTitles.filter((item) => item.type === "series");
    const titles = rawTitles.length && !hasMovies && !hasSeries ? rawTitles : movies.concat(series);
    const suppliedDubbers = asArray(source.abasobanuzi || source.dubbers).map(normalizeDubber);
    const dubbers = suppliedDubbers.length ? suppliedDubbers : deriveDubbers(titles);
    const interpreters = asArray(source.interpreters).map((group) => Object.assign({}, group, {
      titles: asArray(group.titles).map((item) => normalizeTitle(item, item && item.type))
    }));
    return Object.assign({}, source, {
      movies,
      series,
      titles,
      interpreters,
      abasobanuzi: dubbers
    });
  }

  function deriveDubbers(titles) {
    const seen = new Set();
    const dubbers = [];
    titles.forEach((item) => {
      const name = item.interpreter.trim();
      const key = name.toLocaleLowerCase();
      if (!name || seen.has(key)) return;
      seen.add(key);
      dubbers.push(normalizeDubber({ id: key, title: name }, dubbers.length));
    });
    return dubbers;
  }

  function hasCatalogTitles(data) {
    if (!data) return false;
    if (Array.isArray(data)) return data.length > 0;
    if (Array.isArray(data.titles) && data.titles.length) return true;
    return (Array.isArray(data.movies) && data.movies.length > 0)
      || (Array.isArray(data.series) && data.series.length > 0);
  }

  function titleHasMedia(item) {
    const source = item || {};
    if (source.video_url || source.video_url_2) return true;
    return asArray(source.episodes).some((episode) => {
      const entry = episode || {};
      return Boolean(entry.url || entry.downloadUrl || entry.video_url || entry.video_url_2);
    });
  }

  function catalogIsIncomplete(data) {
    if (!hasCatalogTitles(data)) return true;
    const titles = Array.isArray(data)
      ? data
      : asArray(data.titles).length
        ? data.titles
        : [...asArray(data.movies), ...asArray(data.series)];
    return titles.some((item) => !titleHasMedia(item));
  }

  async function fetchStaticCatalog() {
    const response = await window.fetch("data/catalog.json", {
      headers: { Accept: "application/json" },
      cache: "no-cache"
    });
    if (!response.ok) throw new Error(`Catalog request failed with status ${response.status}`);
    return response.json();
  }

  function isSupabaseConfigured() {
    const url = config.supabase && config.supabase.url ? config.supabase.url : "";
    const key = config.supabase && config.supabase.anonKey ? config.supabase.anonKey : "";
    return Boolean(url && key && !url.includes("YOUR-PROJECT-REF") && !key.includes("YOUR_"));
  }

  async function supabaseRequest(table, params) {
    if (!isSupabaseConfigured()) throw new Error("Supabase placeholders must be replaced before REST requests");
    const base = config.supabase.url.replace(/\/$/, "");
    const url = new URL(`${base}/rest/v1/${table}`);
    url.searchParams.set("select", "*");
    Object.entries(params || {}).forEach(([key, value]) => url.searchParams.set(key, value));
    const response = await window.fetch(url.toString(), {
      headers: {
        Accept: "application/json",
        apikey: config.supabase.anonKey,
        Authorization: `Bearer ${config.supabase.anonKey}`
      }
    });
    if (!response.ok) throw new Error(`Supabase request failed with status ${response.status}`);
    return response.json();
  }

  async function fetchSupabaseCatalog() {
    const tables = config.tables;
    const results = await Promise.all([
      supabaseRequest(tables.movies, {}),
      supabaseRequest(tables.series, {})
    ]);
    return normalizeCatalog({ movies: results[0], series: results[1] });
  }

  async function fetchCatalog() {
    let staticData = null;
    try {
      staticData = normalizeCatalog(await fetchStaticCatalog());
      if (!catalogIsIncomplete(staticData) || !isSupabaseConfigured()) return staticData;
    } catch (error) {
      if (!isSupabaseConfigured()) throw error;
    }
    if (isSupabaseConfigured()) {
      try {
        const supabaseData = await fetchSupabaseCatalog();
        if (hasCatalogTitles(supabaseData) || !hasCatalogTitles(staticData)) return supabaseData;
      } catch (error) {
        if (!hasCatalogTitles(staticData)) throw error;
      }
    }
    return staticData || normalizeCatalog({});
  }

  function readCache() {
    const cached = readStorage(config.cacheKey, null);
    if (!cached || catalogIsIncomplete(cached.data) || typeof cached.timestamp !== "number") return null;
    return cached;
  }

  function writeCache(data) {
    if (catalogIsIncomplete(data)) return;
    writeStorage(config.cacheKey, { timestamp: Date.now(), data });
  }

  function revalidateCatalog() {
    fetchCatalog()
      .then((data) => writeCache(data))
      .catch(() => undefined);
  }

  async function loadCatalog(options) {
    const settings = options || {};
    const cached = readCache();
    const fresh = cached && Date.now() - cached.timestamp < config.cacheTTL;
    if (cached && !settings.force) {
      if (!fresh) revalidateCatalog();
      return cached.data;
    }
    try {
      const data = await fetchCatalog();
      writeCache(data);
      return data;
    } catch (error) {
      if (cached) return cached.data;
      throw error;
    }
  }

  const titleSelect = "id,slug,title,description,poster,backdrop,year,genre,country,interpreter,video_url,video_url_2,trailer_url,episodes,release_date,created_at,updated_at";

  async function getTitle(identifier, type) {
    const key = String(identifier || "").trim();
    if (!key) return null;
    const catalog = await loadCatalog();
    const existing = catalog.titles.find((item) => {
      const matchesIdentity = String(item.id) === key || String(item.slug) === key;
      return matchesIdentity && (!type || item.type === type);
    });
    if (existing) return existing;
    if (!isSupabaseConfigured()) return null;
    const table = type === "series" ? config.tables.series : config.tables.movies;
    let rows = await supabaseRequest(table, { slug: `eq.${key}`, select: titleSelect });
    if (!rows.length) rows = await supabaseRequest(table, { id: `eq.${key}`, select: titleSelect });
    return rows.length ? normalizeTitle(rows[0], type) : null;
  }

  async function getEpisodes(seriesId) {
    const key = String(seriesId || "");
    if (!key) return [];
    const catalog = await loadCatalog();
    const series = catalog.series.find((item) => String(item.id) === key || String(item.slug) === key);
    if (series && series.episodes.length) return series.episodes;
    if (!isSupabaseConfigured()) return [];
    return supabaseRequest(config.tables.episodes, {
      series_id: `eq.${key}`,
      order: "season.asc,episode.asc"
    });
  }

  function getMirrors(type, item) {
    const source = item || {};
    return config.mirrors
      .filter((mirror) => mirror.type === type)
      .map((mirror) => Object.assign({}, mirror, { url: String(source[mirror.field] || "") }));
  }

  function getContinueWatching() {
    const value = readStorage(config.continueWatchingKey, []);
    return Array.isArray(value) ? value : [];
  }

  function saveContinueWatching(entry) {
    if (!entry || !entry.id) return getContinueWatching();
    const list = getContinueWatching().filter((item) => {
      return !(String(item.id) === String(entry.id) && item.type === entry.type);
    });
    list.unshift(Object.assign({}, entry, { updatedAt: Date.now() }));
    const trimmed = list.slice(0, 30);
    writeStorage(config.continueWatchingKey, trimmed);
    return trimmed;
  }

  function removeContinueWatching(id, type) {
    const list = getContinueWatching().filter((item) => {
      return !(String(item.id) === String(id) && item.type === type);
    });
    writeStorage(config.continueWatchingKey, list);
    return list;
  }

  function clearContinueWatching() {
    writeStorage(config.continueWatchingKey, []);
  }

  function getWatchlist() {
    const value = readStorage(config.watchlistKey, []);
    return Array.isArray(value) ? value : [];
  }

  function isInWatchlist(id, type) {
    return getWatchlist().some((item) => String(item.id) === String(id) && item.type === type);
  }

  function toggleWatchlist(item) {
    if (!item) return getWatchlist();
    const id = String(item.id || item.slug || "");
    if (!id) return getWatchlist();
    const type = item.type === "series" ? "series" : "movie";
    const list = getWatchlist();
    const index = list.findIndex((entry) => String(entry.id) === id && entry.type === type);
    if (index >= 0) {
      list.splice(index, 1);
    } else {
      list.unshift({
        id,
        slug: String(item.slug || id),
        type,
        title: String(item.title || id),
        poster: String(item.poster || item.backdrop || ""),
        trailer_url: String(item.trailer_url || item.trailer || item.trailerUrl || ""),
        year: String(item.year || ""),
        genre: Array.isArray(item.genre) ? item.genre : [],
        interpreter: String(item.interpreter || ""),
        updatedAt: Date.now()
      });
    }
    writeStorage(config.watchlistKey, list);
    return list;
  }

  window.CamaflixAPI = Object.freeze({
    loadCatalog,
    getTitle,
    getEpisodes,
    getMirrors,
    getContinueWatching,
    saveContinueWatching,
    saveProgress: saveContinueWatching,
    removeContinueWatching,
    clearContinueWatching,
    getWatchlist,
    isInWatchlist,
    toggleWatchlist,
    isSupabaseConfigured,
    normalizeCatalog
  });
})();
