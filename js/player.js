(function () {
  function init() {
    const api = window.CamaflixAPI;
    const router = window.CamaflixStreamRouter;
    const config = window.CAMAFLIX_CONFIG;
    if (!api || !router) return;

    const elements = {
      video: document.querySelector("#video-player"),
      iframe: document.querySelector("#embed-player"),
      placeholder: document.querySelector("#player-placeholder"),
      status: document.querySelector("#player-status"),
      download: document.querySelector("#download-button"),
      title: document.querySelector("#watch-title"),
      type: document.querySelector("#watch-type"),
      meta: document.querySelector("#watch-meta"),
      description: document.querySelector("#watch-description"),
      mirrors: document.querySelector("#mirror-list"),
      episodeSection: document.querySelector("#episode-section"),
      season: document.querySelector("#season-select"),
      episode: document.querySelector("#episode-select"),
      related: document.querySelector("#related-grid"),
      schema: document.querySelector("#video-schema")
    };

    const params = new URLSearchParams(window.location.search);
    const identifier = params.get("id") || params.get("slug");
    const requestedType = params.get("type") === "series" ? "series" : "movie";
    let currentItem = null;
    let currentMediaItem = null;
    let currentMirror = null;
    let episodes = [];
    let resumeTime = 0;
    let lastSave = 0;

    function escapeHTML(value) {
      return String(value === undefined || value === null ? "" : value).replace(/[&<>"']/g, (character) => {
        const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
        return entities[character];
      });
    }

    function siteBase() {
      const configured = config && config.siteUrl ? config.siteUrl : "";
      if (configured && !configured.includes(".example")) return configured.replace(/\/$/, "");
      return window.location.origin;
    }

    function absoluteUrl(value) {
      if (!value) return "";
      try {
        return new URL(value, `${siteBase()}/`).toString();
      } catch (error) {
        return "";
      }
    }

    function pageUrl(item) {
      const url = new URL("watch.html", `${siteBase()}/`);
      url.searchParams.set("id", item.slug || item.id);
      url.searchParams.set("type", item.type);
      return url.toString();
    }

    function setStatus(message) {
      if (elements.status) elements.status.textContent = message;
    }

    function showPlaceholder(message) {
      if (elements.video) {
        elements.video.pause();
        elements.video.hidden = true;
      }
      if (elements.iframe) {
        elements.iframe.hidden = true;
        elements.iframe.src = "about:blank";
      }
      if (elements.placeholder) {
        elements.placeholder.hidden = false;
        const label = elements.placeholder.querySelector("span");
        if (label) label.textContent = message;
      }
    }

    function setSEO(item, mediaUrl) {
      const genres = Array.isArray(item.genre) ? item.genre : String(item.genre || "").split(",").map((genre) => genre.trim()).filter(Boolean);
      const genreText = genres.length ? genres.join(", ") : "Agasobanuro";
      const country = item.country || "Rwanda";
      const year = item.year || "N/A";
      const description = `${item.title} (${year}) — ${genreText} — ${country}. ${item.description || "Komeza urebe Agasobanuro by’Kinyarwanda ku Camaflix Films."}`;
      const url = pageUrl(item);
      const poster = absoluteUrl(item.poster || item.backdrop);
      document.title = `${item.title} | Camaflix Films`;
      const metaDescription = document.querySelector('meta[name="description"]');
      if (metaDescription) metaDescription.content = description;
      const canonical = document.querySelector("#canonical-link");
      if (canonical) canonical.href = url;
      const ogType = document.querySelector("#og-type");
      if (ogType) ogType.content = item.type === "movie" ? "video.movie" : "video.other";
      const ogTitle = document.querySelector("#og-title");
      if (ogTitle) ogTitle.content = `${item.title} | Camaflix Films`;
      const ogDescription = document.querySelector("#og-description");
      if (ogDescription) ogDescription.content = description;
      const ogUrl = document.querySelector("#og-url");
      if (ogUrl) ogUrl.content = url;
      const ogImage = document.querySelector("#og-image");
      if (ogImage) ogImage.content = poster;
      if (elements.schema) {
        elements.schema.textContent = JSON.stringify({
          "@context": "https://schema.org",
          "@type": "VideoObject",
          name: item.title,
          description,
          thumbnailUrl: poster,
          uploadDate: item.release_date || (item.year ? `${item.year}-01-01` : new Date().toISOString()),
          contentUrl: mediaUrl ? absoluteUrl(mediaUrl) : undefined,
          embedUrl: url,
          genre: genres,
          country,
          datePublished: item.year || undefined,
          publisher: { "@type": "Organization", name: "Camaflix Films" }
        });
      }
    }

    function renderInfo(item) {
      if (elements.title) elements.title.textContent = item.title;
      if (elements.type) elements.type.textContent = item.type === "series" ? "Series" : "Filime";
      if (elements.meta) {
        const genre = Array.isArray(item.genre) ? item.genre.join(", ") : item.genre;
        elements.meta.textContent = [item.year, genre, item.country, item.interpreter].filter(Boolean).join(" · ");
      }
      if (elements.description) elements.description.textContent = item.description || "";
    }

    function renderMirrors(item) {
      if (!elements.mirrors) return;
      const mirrors = api.getMirrors(item.type, item);
      elements.mirrors.innerHTML = "";
      mirrors.forEach((mirror) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `button mirror-button${currentMirror && currentMirror.id === mirror.id ? " mirror-button-active" : ""}`;
        button.textContent = mirror.label;
        button.disabled = !mirror.url;
        button.addEventListener("click", () => selectMirror(mirror, item));
        elements.mirrors.appendChild(button);
      });
    }

    function showVideo(url, autoplay) {
      if (!elements.video) return;
      const previousTime = elements.video.currentTime || resumeTime;
      elements.iframe.hidden = true;
      elements.iframe.src = "about:blank";
      elements.placeholder.hidden = true;
      elements.video.hidden = false;
      elements.video.src = url;
      elements.video.load();
      elements.video.onloadedmetadata = () => {
        if (previousTime && Number.isFinite(previousTime)) elements.video.currentTime = previousTime;
        resumeTime = 0;
        if (autoplay) elements.video.play().catch(() => setStatus("Press play to start playback."));
      };
      setStatus("Direct video playback loaded.");
    }

    function showEmbed(url) {
      if (!elements.video || !elements.iframe) return;
      elements.video.pause();
      elements.video.hidden = true;
      elements.placeholder.hidden = true;
      elements.iframe.hidden = false;
      elements.iframe.src = url;
      setStatus("Embedded player loaded.");
    }

    async function playMedia(rawUrl, item) {
      if (!rawUrl) {
        showPlaceholder("No playable mirror is available.");
        return;
      }
      if (router.isExternalFileHost(rawUrl)) {
        router.openExternal(rawUrl);
        setStatus("Opening external media in a new tab.");
        return;
      }
      if (!resumeTime && elements.video && !elements.video.currentTime) {
        const saved = api.getContinueWatching().find((entry) => String(entry.id) === String(item.id) && entry.type === item.type);
        if (saved && saved.currentTime) resumeTime = Number(saved.currentTime) || 0;
      }
      setStatus("Resolving media...");
      try {
        const resolved = await router.resolve(rawUrl, { mode: "playback", item: currentItem, mediaItem: item });
        const target = router.classify(resolved);
        if (target.kind === "external") {
          router.openExternal(resolved);
          setStatus("Opening external media in a new tab.");
          return;
        }
        if (target.kind === "embed") {
          showEmbed(resolved);
          setSEO(item, resolved);
          return;
        }
        showVideo(resolved, true);
        setSEO(item, resolved);
      } catch (error) {
        showPlaceholder("This mirror could not be resolved.");
        setStatus("Try another mirror.");
      }
    }

    function selectMirror(mirror, item) {
      currentMirror = mirror;
      currentMediaItem = item;
      renderMirrors(item);
      playMedia(mirror.url, item);
    }

    function progressPayload() {
      const item = currentMediaItem || currentItem;
      if (!item || !elements.video || elements.video.hidden) return null;
      const duration = Number(elements.video.duration) || 0;
      const currentTime = Number(elements.video.currentTime) || 0;
      return {
        id: item.id,
        slug: item.slug,
        type: item.type,
        title: item.title,
        poster: item.poster,
        progress: duration ? Math.round((currentTime / duration) * 100) : 0,
        currentTime,
        duration,
        mirror: currentMirror ? currentMirror.id : ""
      };
    }

    function saveProgress() {
      const payload = progressPayload();
      if (payload) api.saveContinueWatching(payload);
    }

    async function download() {
      const item = currentMediaItem || currentItem;
      const rawUrl = currentMirror && currentMirror.url ? currentMirror.url : item && (item.video_url || item.video_url_2);
      if (!item || !rawUrl) {
        setStatus("No downloadable file is available.");
        return;
      }
      if (router.isExternalFileHost(rawUrl)) {
        router.openExternal(rawUrl);
        setStatus("Opening external file host in a new tab.");
        return;
      }
      try {
        const resolved = await router.resolve(rawUrl, { mode: "download", item: currentItem, mediaItem: item });
        const target = router.classify(resolved);
        if (target.kind === "external") {
          router.openExternal(resolved);
          return;
        }
        if (target.kind === "embed") {
          setStatus("Download is unavailable for embedded playback.");
          return;
        }
        const link = document.createElement("a");
        link.href = resolved;
        link.download = `${item.title.replace(/[^a-z0-9_-]+/gi, "-")}.${target.url.toLowerCase().endsWith(".m3u8") ? "m3u8" : "mp4"}`;
        link.rel = "noopener";
        document.body.appendChild(link);
        link.click();
        link.remove();
        setStatus("Download started.");
      } catch (error) {
        setStatus("The download URL could not be resolved.");
      }
    }

    function episodeLabel(episode) {
      const season = String(episode.season || 1).padStart(2, "0");
      const number = String(episode.episode || episode.number || 1).padStart(2, "0");
      return `S${season}E${number}`;
    }

    function selectEpisode(episode) {
      if (!currentItem || !episode) return;
      const season = String(episode.season || 1).padStart(2, "0");
      const number = String(episode.episode || episode.number || 1).padStart(2, "0");
      const mediaItem = Object.assign({}, currentItem, {
        id: `${currentItem.id}-s${season}e${number}`,
        title: `${currentItem.title} ${episodeLabel(episode)}`,
        video_url: episode.video_url || currentItem.video_url,
        video_url_2: episode.video_url_2 || currentItem.video_url_2
      });
      currentMediaItem = mediaItem;
      currentMirror = null;
      renderMirrors(mediaItem);
      const firstMirror = api.getMirrors("series", mediaItem).find((mirror) => mirror.url);
      if (firstMirror) selectMirror(firstMirror, mediaItem);
      else showPlaceholder("No episode mirror is available.");
    }

    function populateEpisodes(season) {
      if (!elements.episode) return;
      const list = episodes
        .filter((episode) => String(episode.season || 1) === String(season))
        .sort((a, b) => Number(a.episode || a.number || 0) - Number(b.episode || b.number || 0));
      elements.episode.innerHTML = list.map((episode, index) => `<option value="${index}">${escapeHTML(episodeLabel(episode))} ${escapeHTML(episode.title || "")}</option>`).join("");
      elements.episode.onchange = () => selectEpisode(list[Number(elements.episode.value)]);
      if (list.length) selectEpisode(list[0]);
    }

    async function loadEpisodes(item) {
      if (item.type !== "series" || !elements.episodeSection) return false;
      try {
        episodes = await api.getEpisodes(item.id || item.slug);
      } catch (error) {
        episodes = Array.isArray(item.episodes) ? item.episodes : [];
      }
      if (!episodes.length) {
        elements.episodeSection.hidden = true;
        return false;
      }
      elements.episodeSection.hidden = false;
      const seasons = Array.from(new Set(episodes.map((episode) => String(episode.season || 1)))).sort((a, b) => Number(a) - Number(b));
      if (elements.season) {
        elements.season.innerHTML = seasons.map((season) => `<option value="${escapeHTML(season)}">Season ${escapeHTML(season)}</option>`).join("");
        elements.season.onchange = () => populateEpisodes(elements.season.value);
      }
      populateEpisodes(seasons[0]);
      return true;
    }

    function relatedCard(item) {
      const href = `watch.html?id=${encodeURIComponent(item.slug || item.id)}&type=${item.type}`;
      const poster = absoluteUrl(item.poster || item.backdrop);
      const image = poster
        ? `<img src="${escapeHTML(poster)}" alt="${escapeHTML(item.title)}" loading="lazy">`
        : `<span class="poster-fallback"><span>${escapeHTML(item.title)}</span></span>`;
      return `<article class="media-card"><a class="poster-card" href="${href}">${image}</a><div class="card-body"><h3 class="card-title"><a href="${href}">${escapeHTML(item.title)}</a></h3><p class="card-meta">${escapeHTML(item.year || "")}</p></div></article>`;
    }

    function renderRelated(catalog) {
      if (!elements.related || !currentItem) return;
      const currentGenres = currentItem.genre || [];
      const related = catalog.titles
        .filter((item) => item.type === currentItem.type && String(item.id) !== String(currentItem.id) && String(item.slug) !== String(currentItem.slug))
        .map((item) => ({
          item,
          score: (item.genre || []).filter((genre) => currentGenres.includes(genre)).length
        }))
        .sort((a, b) => b.score - a.score || String(a.item.title).localeCompare(String(b.item.title)))
        .slice(0, 6)
        .map((entry) => entry.item);
      elements.related.innerHTML = related.length
        ? `<div class="catalog-grid">${related.map(relatedCard).join("")}</div>`
        : '<p class="empty-state">Nta related titles hese.</p>';
    }

    if (elements.video) {
      elements.video.ontimeupdate = () => {
        if (Date.now() - lastSave < 5000) return;
        lastSave = Date.now();
        saveProgress();
      };
      elements.video.onpause = saveProgress;
      elements.video.onended = saveProgress;
      elements.video.onerror = () => {
        if (!elements.video.hidden) setStatus("Direct playback failed. Try another mirror.");
      };
    }

    if (elements.download) elements.download.addEventListener("click", download);
    window.addEventListener("beforeunload", saveProgress);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) saveProgress();
    });

    if (!identifier) {
      showPlaceholder("No title was selected.");
      setStatus("Return to the catalog and choose a title.");
      if (elements.download) elements.download.disabled = true;
      return;
    }

    Promise.all([api.getTitle(identifier, requestedType), api.loadCatalog()])
      .then(([item, catalog]) => {
        if (!item) throw new Error("Title not found");
        currentItem = item;
        currentMediaItem = item;
        renderInfo(item);
        setSEO(item, "");
        if (elements.download) elements.download.disabled = false;
        renderRelated(catalog);
        return loadEpisodes(item).then((hasEpisodes) => {
          if (hasEpisodes) return;
          renderMirrors(item);
          const firstMirror = api.getMirrors(item.type, item).find((mirror) => mirror.url);
          if (firstMirror) selectMirror(firstMirror, item);
          else showPlaceholder("No playable mirror is available.");
        });
      })
      .catch(() => {
        showPlaceholder("Title not found.");
        setStatus("The selected title is unavailable.");
        if (elements.download) elements.download.disabled = true;
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
