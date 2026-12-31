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
      schema: document.querySelector("#video-schema"),
      resumePill: document.querySelector("#resume-pill"),
      resumeLabel: document.querySelector("#resume-label"),
      watchlistButton: document.querySelector("#watchlist-button"),
      trailerButton: document.querySelector("#watch-trailer-button"),
      whatsappShare: document.querySelector("#whatsapp-share"),
      copyLink: document.querySelector("#copy-link"),
      playbackSpeed: document.querySelector("#playback-speed"),
      pipButton: document.querySelector("#pip-button"),
      dataSaverButton: document.querySelector("#data-saver-button"),
      theaterButton: document.querySelector("#theater-button"),
      nextCard: document.querySelector("#next-episode-card"),
      nextTitle: document.querySelector("#next-episode-title"),
      nextCountdown: document.querySelector("#next-episode-countdown"),
      nextPlay: document.querySelector("#next-episode-play"),
      nextCancel: document.querySelector("#next-episode-cancel")
    };

    const params = new URLSearchParams(window.location.search);
    const identifier = params.get("id") || params.get("slug");
    const requestedType = params.get("type") === "series" ? "series" : "movie";
    let currentItem = null;
    let currentMediaItem = null;
    let currentCatalog = null;
    let currentMirror = null;
    let currentEpisode = null;
    let episodes = [];
    let currentEpisodeList = [];
    let resumeTime = 0;
    let lastSave = 0;
    let nextTimer = null;
    let pendingNextEpisode = null;
    let countdownValue = 5;

    function escapeHTML(value) {
      return String(value === undefined || value === null ? "" : value).replace(/[&<>"']/g, (character) => {
        const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
        return entities[character];
      });
    }

    function siteBase() {
      const configured = config && (config.SITE_URL || config.siteUrl) ? (config.SITE_URL || config.siteUrl) : "";
      return configured ? String(configured).replace(/\/+$/, "") : window.location.origin;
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
      const type = item.type === "series" ? "series" : "movie";
      const directory = type === "series" ? "series" : "movies";
      const slug = String(item.slug || item.id || "title")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || String(item.id || "title");
      return `${siteBase()}/pages/${directory}/${encodeURIComponent(slug)}.html`;
    }

    function trailerUrl(item) {
      if (window.CamaflixTrailer) return window.CamaflixTrailer.itemUrl(item);
      const source = item || {};
      return String(source.trailer_url || source.trailerUrl || source.youtube_trailer_url || source.youtube_url || source.trailer || "").trim();
    }

    function setStatus(message) {
      if (elements.status) elements.status.textContent = message;
    }

    function formatTime(seconds) {
      const total = Math.max(0, Math.floor(Number(seconds) || 0));
      const minutes = Math.floor(total / 60);
      const remainder = total % 60;
      return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
    }

    function showPlaceholder(message) {
      hideNextEpisode();
      if (elements.video) {
        elements.video.pause();
        elements.video.hidden = true;
      }
      if (elements.iframe) {
        elements.iframe.hidden = true;
        elements.iframe.src = "about:blank";
      }
      if (elements.resumePill) elements.resumePill.hidden = true;
      if (elements.placeholder) {
        elements.placeholder.hidden = false;
        const label = elements.placeholder.querySelector("span");
        if (label) label.textContent = message;
      }
    }

    function setMetaContent(selector, content) {
      const element = document.querySelector(selector);
      if (element) element.content = content;
    }

    function setSEO(item, mediaUrl) {
      const genres = Array.isArray(item.genre) ? item.genre : String(item.genre || "").split(",").map((genre) => genre.trim()).filter(Boolean);
      const genreText = genres.length ? genres.join(", ") : "Agasobanuye";
      const country = item.country || "Rwanda";
      const year = item.year || "N/A";
      const description = `${item.title} (${year}) — ${genreText} — ${country}. ${item.description || "Watch Kinyarwanda Agasobanuye on Camaflix Films."}`;
      const rawPoster = item.poster_url || item.poster || item.backdrop;
      const resolvedPoster = window.CamaflixResolvePoster ? window.CamaflixResolvePoster(rawPoster) : rawPoster;
      const poster = absoluteUrl(resolvedPoster);
      const socialThumb = window.CamaflixSocialThumb ? window.CamaflixSocialThumb(rawPoster) : poster;
      const url = pageUrl(item);
      const title = `${item.title} | Camaflix Films`;
      document.title = title;
      setMetaContent('meta[name="description"]', description);
      const canonical = document.querySelector("#canonical-link");
      if (canonical) canonical.href = url;
      setMetaContent('meta[property="og:type"]', item.type === "movie" ? "video.movie" : "video.other");
      setMetaContent('meta[property="og:title"]', title);
      setMetaContent('meta[property="og:description"]', description);
      setMetaContent('meta[property="og:url"]', url);
      setMetaContent('meta[property="og:image"]', socialThumb);
      setMetaContent('meta[property="og:image:width"]', "1200");
      setMetaContent('meta[property="og:image:height"]', "630");
      setMetaContent('meta[name="twitter:card"]', "summary_large_image");
      setMetaContent('meta[name="twitter:title"]', title);
      setMetaContent('meta[name="twitter:description"]', description);
      setMetaContent('meta[name="twitter:image"]', socialThumb);
      const rawTrailer = trailerUrl(item);
      const trailerTarget = window.CamaflixTrailer
        ? window.CamaflixTrailer.normalize(rawTrailer)
        : { kind: /\.(mp4|m3u8)(?:\?|$)/i.test(rawTrailer) ? "video" : "embed", url: rawTrailer, embedUrl: rawTrailer };
      const trailerSchema = rawTrailer ? {
        "@type": "VideoObject",
        name: `${item.title} Trailer`,
        description: `Trailer for ${item.title}`,
        thumbnailUrl: poster,
        contentUrl: trailerTarget.kind === "video" ? absoluteUrl(trailerTarget.url) : undefined,
        embedUrl: trailerTarget.kind === "embed" ? trailerTarget.embedUrl : undefined,
        url: trailerTarget.url ? absoluteUrl(trailerTarget.url) : undefined,
        genre: genres,
        country,
        datePublished: item.year || undefined
      } : null;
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
          trailer: trailerSchema || undefined,
          genre: genres,
          country,
          datePublished: item.year || undefined,
          publisher: { "@type": "Organization", name: "Camaflix Films" }
        });
      }
      updateBreadcrumb(item);
    }

    function updateBreadcrumb(item) {
      if (!window.CamaflixNav || typeof window.CamaflixNav.setBreadcrumb !== "function") return;
      window.CamaflixNav.setBreadcrumb([
        { label: "Home", href: "index.html" },
        { label: item.type === "series" ? "Series" : "Movies", href: item.type === "series" ? "series.html" : "movies.html" },
        { label: item.title, href: pageUrl(item), current: true }
      ]);
    }

    function renderInfo(item) {
      updateTrailerButton(item);
      if (elements.title) elements.title.textContent = item.title;
      if (elements.type) elements.type.textContent = item.type === "series" ? "Series" : "Movies";
      if (elements.meta) {
        const genre = Array.isArray(item.genre) ? item.genre.join(", ") : item.genre;
        elements.meta.textContent = [item.year, genre, item.country, item.interpreter].filter(Boolean).join(" · ");
      }
      if (elements.description) elements.description.textContent = item.description || "";
    }

    function savedProgressFor(item) {
      if (!item) return null;
      return api.getContinueWatching().find((entry) => {
        return String(entry.id) === String(item.id) && entry.type === item.type && Number(entry.currentTime) > 0;
      });
    }

    function updateResumePill(item) {
      if (!elements.resumePill) return;
      const saved = savedProgressFor(item);
      if (!saved || !elements.video || elements.video.hidden) {
        elements.resumePill.hidden = true;
        return;
      }
      elements.resumePill.dataset.time = String(saved.currentTime);
      if (elements.resumeLabel) elements.resumeLabel.textContent = `Resume at ${formatTime(saved.currentTime)}`;
      elements.resumePill.hidden = false;
    }

    function updateTrailerButton(item) {
      if (!elements.trailerButton) return;
      elements.trailerButton.hidden = !(item && trailerUrl(item));
    }

    function updateWatchlistButton() {
      if (!elements.watchlistButton || !currentItem) return;
      const saved = api.isInWatchlist(currentItem.id, currentItem.type);
      elements.watchlistButton.setAttribute("aria-pressed", String(saved));
      elements.watchlistButton.classList.toggle("watchlist-button-active", saved);
      const label = elements.watchlistButton.querySelector("span");
      if (label) label.textContent = saved ? "Saved to My Watchlist" : "My Watchlist";
    }

    function refreshWatchlistButtons() {
      document.querySelectorAll("[data-watchlist-id]").forEach((button) => {
        const saved = api.isInWatchlist(button.dataset.watchlistId, button.dataset.watchlistType);
        button.classList.toggle("watchlist-button-active", saved);
        button.setAttribute("aria-pressed", String(saved));
      });
      updateWatchlistButton();
    }

    function updateShareLinks() {
      if (!currentItem) return;
      const url = pageUrl(currentItem);
      if (elements.whatsappShare) {
        elements.whatsappShare.href = `https://wa.me/?text=${encodeURIComponent(`${currentItem.title} ${url}`)}`;
      }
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
        if (elements.playbackSpeed) elements.video.playbackRate = Number(elements.playbackSpeed.value) || 1;
        if (autoplay) elements.video.play().catch(() => setStatus("Press play to start playback."));
      };
      setStatus("Direct video playback loaded.");
    }

    function showEmbed(url) {
      if (!elements.video || !elements.iframe) return;
      elements.video.pause();
      elements.video.hidden = true;
      elements.placeholder.hidden = true;
      if (elements.resumePill) elements.resumePill.hidden = true;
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
        const saved = savedProgressFor(item);
        if (saved) resumeTime = Number(saved.currentTime) || 0;
      }
      setStatus("Resolving media...");
      try {
        const resolved = await router.resolve(rawUrl, { mode: "stream", item: currentItem, mediaItem: item });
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
        updateResumePill(item);
      } catch (error) {
        showPlaceholder("This mirror could not be resolved.");
        setStatus("Try another mirror.");
      }
    }

    function selectMirror(mirror, item) {
      hideNextEpisode();
      currentMirror = mirror;
      currentMediaItem = item;
      renderMirrors(item);
      playMedia(mirror.url, item);
      updateResumePill(item);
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
        trailer_url: trailerUrl(item),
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

    function stopNextCountdown() {
      if (nextTimer) {
        window.clearInterval(nextTimer);
        nextTimer = null;
      }
    }

    function hideNextEpisode() {
      stopNextCountdown();
      pendingNextEpisode = null;
      if (elements.nextCard) elements.nextCard.hidden = true;
    }

    function showNextEpisode(next) {
      if (!next || !elements.nextCard) return;
      stopNextCountdown();
      pendingNextEpisode = next;
      countdownValue = 5;
      if (elements.nextTitle) elements.nextTitle.textContent = `${episodeLabel(next)} ${next.title || ""}`.trim();
      if (elements.nextCountdown) elements.nextCountdown.textContent = "5";
      elements.nextCard.hidden = false;
      nextTimer = window.setInterval(() => {
        countdownValue -= 1;
        if (elements.nextCountdown) elements.nextCountdown.textContent = String(Math.max(0, countdownValue));
        if (countdownValue <= 0) playNextEpisode();
      }, 1000);
    }

    function playNextEpisode() {
      const next = pendingNextEpisode;
      if (!next) return;
      hideNextEpisode();
      const season = String(next.season || 1);
      if (elements.season) elements.season.value = season;
      populateEpisodes(season, next);
    }

    function handleEnded() {
      saveProgress();
      if (!currentItem || currentItem.type !== "series" || !currentEpisode) return;
      const sorted = episodes.slice().sort((a, b) => {
        return Number(a.season || 1) - Number(b.season || 1) || Number(a.episode || a.number || 0) - Number(b.episode || b.number || 0);
      });
      const index = sorted.findIndex((episode) => {
        return episode === currentEpisode || (
          String(episode.season || 1) === String(currentEpisode.season || 1)
          && Number(episode.episode || episode.number || 0) === Number(currentEpisode.episode || currentEpisode.number || 0)
        );
      });
      const next = index >= 0 ? sorted[index + 1] : null;
      if (next) showNextEpisode(next);
      else setStatus("You have finished this series.");
    }

    function selectEpisode(episode) {
      if (!currentItem || !episode) return;
      hideNextEpisode();
      currentEpisode = episode;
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

    function populateEpisodes(season, preferredEpisode) {
      if (!elements.episode) return;
      const list = episodes
        .filter((episode) => String(episode.season || 1) === String(season))
        .sort((a, b) => Number(a.episode || a.number || 0) - Number(b.episode || b.number || 0));
      currentEpisodeList = list;
      elements.episode.innerHTML = list.map((episode, index) => `<option value="${index}">${escapeHTML(episodeLabel(episode))} ${escapeHTML(episode.title || "")}</option>`).join("");
      elements.episode.onchange = () => selectEpisode(list[Number(elements.episode.value)]);
      const selected = preferredEpisode || list[0];
      if (selected) selectEpisode(selected);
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

    function bookmarkButton(item) {
      const saved = api.isInWatchlist(item.id, item.type);
      return `<button class="watchlist-button${saved ? " watchlist-button-active" : ""}" type="button" data-watchlist-id="${escapeHTML(item.id)}" data-watchlist-type="${item.type}" aria-pressed="${saved}" aria-label="${saved ? "Remove from" : "Add to"} My Watchlist"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#icon-bookmark"></use></svg></button>`;
    }

    function relatedCard(item) {
      const href = `watch.html?type=${encodeURIComponent(item.type)}&id=${encodeURIComponent(item.slug || item.id)}`;
      const rawPoster = item.poster_url || item.poster || item.backdrop;
      const resolvedPoster = window.CamaflixResolvePoster ? window.CamaflixResolvePoster(rawPoster) : rawPoster;
      const poster = absoluteUrl(resolvedPoster);
      const image = poster
        ? `<img src="${escapeHTML(poster)}" alt="${escapeHTML(item.title)}" loading="lazy" decoding="async">`
        : `<span class="poster-fallback"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><use href="#icon-film"></use></svg><span>${escapeHTML(item.title)}</span></span>`;
      return `<article class="media-card"><div class="poster-card-wrap"><a class="poster-card" href="${href}">${image}</a>${bookmarkButton(item)}</div><div class="card-body"><h3 class="card-title"><a href="${href}">${escapeHTML(item.title)}</a></h3><p class="card-meta">${escapeHTML(item.year || "")}</p></div></article>`;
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
        : '<p class="empty-state">No related titles available.</p>';
    }

    function findWatchlistItem(id, type) {
      const candidates = [currentItem, currentMediaItem]
        .concat(currentCatalog ? currentCatalog.titles : [])
        .concat(api.getWatchlist())
        .concat(api.getContinueWatching());
      return candidates.find((item) => item && String(item.id) === String(id) && item.type === type) || { id, type, title: String(id) };
    }

    function togglePlay() {
      if (!elements.video || elements.video.hidden) return;
      if (elements.video.paused) elements.video.play().catch(() => setStatus("Press play to start playback."));
      else elements.video.pause();
    }

    function seekBy(seconds) {
      if (!elements.video || elements.video.hidden) return;
      const duration = Number(elements.video.duration) || 0;
      const target = (Number(elements.video.currentTime) || 0) + seconds;
      elements.video.currentTime = duration ? Math.max(0, Math.min(duration, target)) : Math.max(0, target);
    }

    async function toggleFullscreen() {
      const shell = document.querySelector(".video-shell");
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else if (shell && shell.requestFullscreen) await shell.requestFullscreen();
        else if (elements.video && elements.video.webkitEnterFullscreen) elements.video.webkitEnterFullscreen();
      } catch (error) {
        setStatus("Fullscreen is unavailable.");
      }
    }

    function toggleMute() {
      if (!elements.video || elements.video.hidden) return;
      elements.video.muted = !elements.video.muted;
      setStatus(elements.video.muted ? "Muted." : "Sound on.");
    }

    async function togglePictureInPicture() {
      if (!elements.video || elements.video.hidden) return;
      try {
        if (document.pictureInPictureElement) await document.exitPictureInPicture();
        else if (document.pictureInPictureEnabled && elements.video.requestPictureInPicture) await elements.video.requestPictureInPicture();
        else setStatus("Picture-in-Picture is not supported by this browser.");
      } catch (error) {
        setStatus("Picture-in-Picture is unavailable.");
      }
    }

    async function copyLink() {
      if (!currentItem) return;
      const url = pageUrl(currentItem);
      try {
        await navigator.clipboard.writeText(url);
        setStatus("Link copied.");
      } catch (error) {
        const textarea = document.createElement("textarea");
        textarea.value = url;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        try {
          document.execCommand("copy");
          setStatus("Link copied.");
        } catch (copyError) {
          setStatus("Unable to copy the link.");
        }
        textarea.remove();
      }
    }

    function setDataSaver(enabled) {
      if (elements.video) elements.video.preload = enabled ? "metadata" : "auto";
      if (elements.dataSaverButton) {
        elements.dataSaverButton.setAttribute("aria-pressed", String(enabled));
        elements.dataSaverButton.classList.toggle("mirror-button-active", enabled);
      }
      try {
        window.localStorage.setItem(config.dataSaverKey || "camaflix.data-saver", String(enabled));
      } catch (error) {
        return;
      }
    }

    function setTheaterMode(enabled) {
      document.body.classList.toggle("theater-mode", enabled);
      if (elements.theaterButton) {
        elements.theaterButton.setAttribute("aria-pressed", String(enabled));
        elements.theaterButton.classList.toggle("mirror-button-active", enabled);
      }
      try {
        window.localStorage.setItem(config.theaterModeKey || "camaflix.theater-mode", String(enabled));
      } catch (error) {
        return;
      }
    }

    function isTyping(target) {
      return Boolean(target && (target.matches("input, textarea, select") || target.isContentEditable));
    }

    function isControl(target) {
      return Boolean(target && target.matches("button, a, input, select, textarea"));
    }

    if (elements.video) {
      elements.video.ontimeupdate = () => {
        if (Date.now() - lastSave < 5000) return;
        lastSave = Date.now();
        saveProgress();
      };
      elements.video.onpause = saveProgress;
      elements.video.onended = handleEnded;
      elements.video.onerror = () => {
        if (!elements.video.hidden) setStatus("Direct playback failed. Try another mirror.");
      };
    }

    document.addEventListener("keydown", (event) => {
      if (event.target.closest && event.target.closest("#trailer-modal")) return;
      if (isTyping(event.target) || !elements.video || elements.video.hidden) return;
      const videoFocused = document.activeElement === elements.video;
      const tvMode = document.body.classList.contains("tv-mode");
      const allowGlobal = !tvMode && !isControl(event.target);
      const key = event.key.toLowerCase();
      if ((event.code === "Space" || event.key === "Enter") && (videoFocused || allowGlobal)) {
        event.preventDefault();
        event.stopPropagation();
        togglePlay();
        return;
      }
      if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && (videoFocused || allowGlobal)) {
        event.preventDefault();
        event.stopPropagation();
        seekBy(event.key === "ArrowLeft" ? -10 : 10);
        return;
      }
      if (key === "f" && (videoFocused || allowGlobal)) {
        event.preventDefault();
        event.stopPropagation();
        toggleFullscreen();
        return;
      }
      if (key === "m" && (videoFocused || allowGlobal)) {
        event.preventDefault();
        event.stopPropagation();
        toggleMute();
      }
    }, true);

    document.addEventListener("click", (event) => {
      const button = event.target.closest("[data-watchlist-id]");
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      api.toggleWatchlist(findWatchlistItem(button.dataset.watchlistId, button.dataset.watchlistType));
      refreshWatchlistButtons();
    });

    if (elements.download) elements.download.addEventListener("click", download);
    if (elements.trailerButton) elements.trailerButton.addEventListener("click", () => {
      if (currentItem && window.CamaflixTrailer) window.CamaflixTrailer.openModal(currentItem);
    });
    if (elements.watchlistButton) elements.watchlistButton.addEventListener("click", () => {
      if (!currentItem) return;
      api.toggleWatchlist(currentItem);
      updateWatchlistButton();
    });
    if (elements.copyLink) elements.copyLink.addEventListener("click", copyLink);
    if (elements.playbackSpeed) elements.playbackSpeed.addEventListener("change", () => {
      if (elements.video) elements.video.playbackRate = Number(elements.playbackSpeed.value) || 1;
    });
    if (elements.pipButton) elements.pipButton.addEventListener("click", togglePictureInPicture);
    if (elements.dataSaverButton) elements.dataSaverButton.addEventListener("click", () => {
      setDataSaver(elements.dataSaverButton.getAttribute("aria-pressed") !== "true");
    });
    if (elements.theaterButton) elements.theaterButton.addEventListener("click", () => {
      setTheaterMode(!document.body.classList.contains("theater-mode"));
    });
    if (elements.nextPlay) elements.nextPlay.addEventListener("click", playNextEpisode);
    if (elements.nextCancel) elements.nextCancel.addEventListener("click", () => {
      hideNextEpisode();
      setStatus("Auto-next canceled.");
    });
    if (elements.resumePill) elements.resumePill.addEventListener("click", () => {
      if (!elements.video || elements.video.hidden) return;
      const time = Number(elements.resumePill.dataset.time) || 0;
      resumeTime = time;
      if (elements.video.readyState >= 1) elements.video.currentTime = time;
      elements.video.play().catch(() => setStatus("Press play to resume."));
      elements.resumePill.hidden = true;
    });
    window.addEventListener("beforeunload", saveProgress);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) saveProgress();
    });

    let savedDataSaver = false;
    let savedTheaterMode = false;
    try {
      savedDataSaver = window.localStorage.getItem(config.dataSaverKey || "camaflix.data-saver") === "true";
      savedTheaterMode = window.localStorage.getItem(config.theaterModeKey || "camaflix.theater-mode") === "true";
    } catch (error) {
      savedDataSaver = false;
      savedTheaterMode = false;
    }
    setDataSaver(savedDataSaver);
    setTheaterMode(savedTheaterMode);

    if (!identifier) {
      updateTrailerButton(null);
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
        currentCatalog = catalog;
        renderInfo(item);
        if (window.CamaflixAtmosphere) window.CamaflixAtmosphere.setItem(item, { mode: "watch" });
        if (window.CamaflixComments) window.CamaflixComments.mount(item);
        setSEO(item, "");
        updateWatchlistButton();
        updateShareLinks();
        renderRelated(catalog);
        if (elements.download) elements.download.disabled = false;
        return loadEpisodes(item).then((hasEpisodes) => {
          if (hasEpisodes) return;
          renderMirrors(item);
          const firstMirror = api.getMirrors(item.type, item).find((mirror) => mirror.url);
          if (firstMirror) selectMirror(firstMirror, item);
          else showPlaceholder("No playable mirror is available.");
        });
      })
      .catch(() => {
        updateTrailerButton(null);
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
