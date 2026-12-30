(function () {
  function init() {
    const api = window.CamaflixAPI;
    const nav = window.CamaflixNav;
    if (!api) return;

    const state = {
      catalog: { movies: [], series: [], titles: [], abasobanuzi: [] },
      query: "",
      genre: "",
      type: "",
      heroItems: [],
      heroIndex: 0
    };

    const elements = {
      heroTitle: document.querySelector("#hero-title"),
      heroDescription: document.querySelector("#hero-description"),
      heroWatch: document.querySelector("#hero-watch"),
      heroWatchLabel: document.querySelector("#hero-watch-label"),
      heroTrailer: document.querySelector("#hero-trailer"),
      heroFan: document.querySelector("#hero-fan"),
      heroControls: document.querySelector("#hero-controls"),
      heroPrev: document.querySelector("#hero-prev"),
      heroNext: document.querySelector("#hero-next"),
      heroSlideStatus: document.querySelector("#hero-slide-status"),
      catalogSearch: document.querySelector("#catalog-search"),
      genreFilter: document.querySelector("#genre-filter"),
      typeFilter: document.querySelector("#type-filter"),
      clearFilters: document.querySelector("#clear-filters"),
      catalogCount: document.querySelector("#catalog-count"),
      catalogGrid: document.querySelector("#catalog-grid")
    };

    const catalogType = document.body.dataset.catalogType;
    if (catalogType === "movie" || catalogType === "series") {
      initCatalogPage(catalogType);
      return;
    }

    function icon(name) {
      return nav ? nav.icon(name) : `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;
    }

    function escapeHTML(value) {
      return String(value === undefined || value === null ? "" : value).replace(/[&<>"']/g, (character) => {
        const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
        return entities[character];
      });
    }

    function safeUrl(value) {
      const url = String(value || "").trim();
      if (!url) return "";
      if (/^[a-z][a-z0-9+.-]*:/i.test(url) && !/^https?:/i.test(url)) return "";
      return url;
    }

    function trailerUrl(item) {
      if (window.CamaflixTrailer) return window.CamaflixTrailer.itemUrl(item);
      const source = item || {};
      return String(source.trailer_url || source.trailerUrl || source.youtube_trailer_url || source.youtube_url || source.trailer || "").trim();
    }

    function watchHref(item) {
      const identifier = item.slug || item.id;
      return `watch.html?type=${item.type === "series" ? "series" : "movie"}&id=${encodeURIComponent(identifier)}`;
    }

    function posterMarkup(item, fallbackIcon) {
      const rawPoster = item.poster_url || item.poster || item.backdrop;
      const resolvedPoster = window.CamaflixResolvePoster ? window.CamaflixResolvePoster(rawPoster) : rawPoster;
      const url = safeUrl(resolvedPoster);
      const title = escapeHTML(item.title || item.name || "Camaflix Films");
      if (url) return `<img src="${escapeHTML(url)}" alt="${title}" loading="lazy" decoding="async">`;
      return `<span class="poster-fallback">${icon(fallbackIcon || "film")}<span>${title}</span></span>`;
    }

    function bookmarkButton(item) {
      const saved = api.isInWatchlist(item.id, item.type);
      return `<button class="watchlist-button${saved ? " watchlist-button-active" : ""}" type="button" data-watchlist-id="${escapeHTML(item.id)}" data-watchlist-type="${item.type}" aria-pressed="${saved}" aria-label="${saved ? "Remove from" : "Add to"} My Watchlist">${icon("bookmark")}</button>`;
    }

    function trailerButton(item) {
      if (!trailerUrl(item)) return "";
      const title = escapeHTML(item.title || item.name || "Camaflix Films");
      return `<button class="trailer-button" type="button" data-trailer-id="${escapeHTML(item.id)}" data-trailer-type="${item.type}" aria-label="Watch ${title} trailer" title="Watch Trailer">${icon("film")}</button>`;
    }

    function titleCard(item, options) {
      const settings = options || {};
      const href = watchHref(item);
      const title = escapeHTML(item.title);
      const rank = settings.rank ? `<span class="rank-badge">#${escapeHTML(settings.rank)}</span>` : "";
      const progressValue = settings.progress === undefined ? null : Math.max(0, Math.min(100, Number(settings.progress) || 0));
      const progress = progressValue === null ? "" : `<span class="progress-track"><span style="width:${progressValue}%"></span></span>`;
      const overlay = progressValue === null ? `<span class="play-overlay">${icon("play")}</span>` : "";
      const genre = Array.isArray(item.genre) && item.genre.length ? item.genre[0] : "";
      const meta = [item.year, genre || (item.type === "series" ? "Series" : "Movies")].filter(Boolean).join(" · ");
      return `
        <article class="media-card">
          <div class="poster-card-wrap">
            <a class="poster-card" href="${href}" aria-label="Watch ${title}">
              ${rank}
              ${posterMarkup(item)}
              ${progress}
              ${overlay}
            </a>
            ${trailerButton(item)}
            ${bookmarkButton(item)}
          </div>
          <div class="card-body">
            <h3 class="card-title"><a href="${href}">${title}</a></h3>
            <p class="card-meta">${escapeHTML(meta)}</p>
          </div>
        </article>`;
    }

    function initCatalogPage(type) {
      const search = document.querySelector("#catalog-search");
      const genre = document.querySelector("#genre-filter");
      const year = document.querySelector("#year-filter");
      const interpreter = document.querySelector("#interpreter-filter");
      const clear = document.querySelector("#clear-filters");
      const count = document.querySelector("#catalog-count");
      const grid = document.querySelector("#catalog-grid");
      const loadMore = document.querySelector("#load-more");
      const pageSize = 12;
      let items = [];
      let visible = pageSize;
      const filters = { query: "", genre: "", year: "", interpreter: "" };
      if (grid) grid.addEventListener("click", (event) => {
        const trigger = event.target.closest("[data-trailer-id]");
        if (!trigger) return;
        event.preventDefault();
        event.stopPropagation();
        const item = items.find((entry) => (String(entry.id) === trigger.dataset.trailerId || String(entry.slug) === trigger.dataset.trailerId) && entry.type === trigger.dataset.trailerType);
        if (item && window.CamaflixTrailer) window.CamaflixTrailer.openModal(item);
      });
      const initialSearch = new URLSearchParams(window.location.search).get("search");
      if (initialSearch) {
        filters.query = initialSearch;
        if (search) search.value = initialSearch;
      }

      function fillSelect(select, values, label) {
        if (!select) return;
        select.innerHTML = `<option value="">${escapeHTML(label)}</option>` + values.map((value) => `<option value="${escapeHTML(value)}">${escapeHTML(value)}</option>`).join("");
      }

      function render() {
        if (!grid) return;
        const query = filters.query.trim().toLocaleLowerCase();
        const filtered = items.filter((item) => {
          const matchesQuery = !query || [item.title, item.description, item.interpreter, (item.genre || []).join(" ")]
            .join(" ")
            .toLocaleLowerCase()
            .includes(query);
          return matchesQuery
            && (!filters.genre || (item.genre || []).includes(filters.genre))
            && (!filters.year || String(item.year) === filters.year)
            && (!filters.interpreter || item.interpreter === filters.interpreter);
        });
        const shown = filtered.slice(0, visible);
        if (count) count.textContent = `${shown.length} / ${filtered.length}`;
        grid.innerHTML = shown.length
          ? shown.map((item) => titleCard(item)).join("")
          : '<p class="empty-state">No matching titles found. Try another search.</p>';
        if (loadMore) {
          loadMore.hidden = shown.length >= filtered.length;
          loadMore.textContent = `Load More (${filtered.length - shown.length})`;
        }
      }

      function reset() {
        visible = pageSize;
        render();
      }

      if (search) search.addEventListener("input", (event) => {
        filters.query = event.target.value;
        reset();
      });
      if (genre) genre.addEventListener("change", (event) => {
        filters.genre = event.target.value;
        reset();
      });
      if (year) year.addEventListener("change", (event) => {
        filters.year = event.target.value;
        reset();
      });
      if (interpreter) interpreter.addEventListener("change", (event) => {
        filters.interpreter = event.target.value;
        reset();
      });
      if (clear) clear.addEventListener("click", () => {
        filters.query = "";
        filters.genre = "";
        filters.year = "";
        filters.interpreter = "";
        if (search) search.value = "";
        if (genre) genre.value = "";
        if (year) year.value = "";
        if (interpreter) interpreter.value = "";
        reset();
      });
      if (loadMore) loadMore.addEventListener("click", () => {
        visible += pageSize;
        render();
      });

      api.loadCatalog()
        .then((catalog) => {
          items = catalog.titles.filter((item) => item.type === type);
          const genres = Array.from(new Set(items.flatMap((item) => item.genre || []))).sort((a, b) => a.localeCompare(b));
          const years = Array.from(new Set(items.map((item) => String(item.year)).filter(Boolean))).sort((a, b) => b.localeCompare(a));
          const interpreters = Array.from(new Set(items.map((item) => item.interpreter).filter(Boolean))).sort((a, b) => a.localeCompare(b));
          fillSelect(genre, genres, "All genres");
          fillSelect(year, years, "All years");
          fillSelect(interpreter, interpreters, "All Abasobanuzi");
          render();
        })
        .catch(() => {
          if (count) count.textContent = "Catalog unavailable";
          if (grid) grid.innerHTML = '<p class="empty-state">The catalog is unavailable right now. Please try again shortly.</p>';
        });
    }

    function renderRow(id, items, getOptions, emptyMessage) {
      const row = document.getElementById(id);
      if (!row) return;
      if (!items.length) {
        row.innerHTML = `<p class="empty-state">${escapeHTML(emptyMessage || "No titles available yet.")}</p>`;
        return;
      }
      row.innerHTML = items.map((item, index) => titleCard(item, getOptions ? getOptions(item, index) : {})).join("");
    }

    function placeholderPoster(label, iconName) {
      return `<div class="hero-poster poster-fallback">${icon(iconName)}<span>${escapeHTML(label)}</span></div>`;
    }

    function updateHeroTrailer(item) {
      if (!elements.heroTrailer) return;
      const hasTrailer = Boolean(item && trailerUrl(item));
      elements.heroTrailer.hidden = !hasTrailer;
      if (hasTrailer) {
        elements.heroTrailer.dataset.trailerId = String(item.id || item.slug || "");
        elements.heroTrailer.dataset.trailerType = item.type;
      } else {
        elements.heroTrailer.removeAttribute("data-trailer-id");
        elements.heroTrailer.removeAttribute("data-trailer-type");
      }
    }

    function updateHeroSlide(index) {
      const items = state.heroItems;
      if (!items.length) return;
      const normalized = ((Number(index) % items.length) + items.length) % items.length;
      state.heroIndex = normalized;
      const primary = items[normalized];
      if (elements.heroFan) {
        elements.heroFan.querySelectorAll("[data-hero-index]").forEach((poster) => {
          const active = Number(poster.dataset.heroIndex) === normalized;
          poster.classList.toggle("is-active", active);
          poster.setAttribute("aria-pressed", String(active));
          if (active) poster.setAttribute("aria-current", "true");
          else poster.removeAttribute("aria-current");
        });
      }
      if (elements.heroTitle) elements.heroTitle.textContent = primary.title;
      if (elements.heroDescription) {
        elements.heroDescription.textContent = primary.description || "Watch the latest Kinyarwanda Agasobanuye titles.";
      }
      if (elements.heroWatch) elements.heroWatch.href = watchHref(primary);
      if (elements.heroSlideStatus) elements.heroSlideStatus.textContent = `${normalized + 1} / ${items.length}`;
      updateHeroTrailer(primary);
      if (window.CamaflixAtmosphere) window.CamaflixAtmosphere.setItem(primary, { mode: "hero" });
    }

    function renderHero() {
      if (!elements.heroFan) return;
      const titles = state.catalog.titles;
      const featured = titles.filter((item) => item.featured || item.hero);
      const source = (featured.length ? featured : titles).slice(0, 3);
      state.heroItems = source;
      state.heroIndex = 0;
      const posters = source.map((item, index) => `<button class="hero-poster${index === 0 ? " is-active" : ""}" type="button" data-hero-index="${index}" aria-label="Feature ${escapeHTML(item.title || "title")}" aria-pressed="${index === 0}">${posterMarkup(item)}</button>`);
      while (posters.length < 3) {
        const index = posters.length;
        posters.push(index === 0 ? placeholderPoster("Movies", "film") : index === 1 ? placeholderPoster("Series", "tv") : placeholderPoster("Abasobanuzi", "users"));
      }
      elements.heroFan.innerHTML = posters.join("");
      if (elements.heroControls) elements.heroControls.hidden = source.length < 2;
      updateHeroTrailer(source[0] || null);
      if (source.length) updateHeroSlide(0);
    }

    function newestFirst(a, b) {
      const yearDifference = Number(b.year || 0) - Number(a.year || 0);
      if (yearDifference) return yearDifference;
      return String(b.created_at || "").localeCompare(String(a.created_at || ""));
    }

    function renderWatchlist() {
      const section = document.querySelector("#watchlist-section");
      const watchlist = api.getWatchlist();
      if (section) section.hidden = !watchlist.length;
      renderRow("watchlist-row", watchlist, null, "Nothing here yet.");
      if (window.CamaflixAtmosphere) window.CamaflixAtmosphere.refreshRows();
    }

    function refreshWatchlistButtons() {
      document.querySelectorAll("[data-watchlist-id]").forEach((button) => {
        const saved = api.isInWatchlist(button.dataset.watchlistId, button.dataset.watchlistType);
        button.classList.toggle("watchlist-button-active", saved);
        button.setAttribute("aria-pressed", String(saved));
      });
    }

    function findTrailerItem(id, type) {
      const candidates = state.catalog.titles.concat(api.getWatchlist()).concat(api.getContinueWatching());
      return candidates.find((item) => item && (String(item.id) === String(id) || String(item.slug) === String(id)) && item.type === type) || null;
    }

    function findWatchlistItem(id, type) {
      return state.catalog.titles.find((item) => String(item.id) === String(id) && item.type === type)
        || api.getWatchlist().find((item) => String(item.id) === String(id) && item.type === type)
        || api.getContinueWatching().find((item) => String(item.id) === String(id) && item.type === type)
        || { id, type, title: String(id) };
    }

    function openDubberDrawer(name) {
      const drawer = document.querySelector("#dubber-drawer");
      if (!drawer) return;
      const group = (state.catalog.interpreters || []).find((entry) => entry.name === name || entry.title === name);
      const items = group && Array.isArray(group.titles)
        ? group.titles
        : state.catalog.titles.filter((item) => item.interpreter === name);
      const title = document.querySelector("#dubber-drawer-title");
      const count = document.querySelector("#dubber-drawer-count");
      const grid = document.querySelector("#dubber-drawer-grid");
      const movies = items.filter((item) => item.type === "movie").length;
      const series = items.filter((item) => item.type === "series").length;
      if (title) title.textContent = name;
      if (count) count.textContent = `${items.length} titles · ${movies} Movies · ${series} Series`;
      if (grid) {
        grid.innerHTML = items.length
          ? items.map((item) => titleCard(item)).join("")
          : '<p class="empty-state">No titles available.</p>';
      }
      drawer.hidden = false;
      document.body.classList.add("modal-open");
      const close = document.querySelector("#close-dubber-drawer");
      if (close) close.focus();
    }

    function closeDubberDrawer() {
      const drawer = document.querySelector("#dubber-drawer");
      if (!drawer || drawer.hidden) return;
      drawer.hidden = true;
      document.body.classList.remove("modal-open");
    }

    function renderRows() {
      const titles = state.catalog.titles;
      const continueItems = api.getContinueWatching().map((item) => Object.assign({}, item, {
        type: item.type === "series" ? "series" : "movie",
        genre: Array.isArray(item.genre) ? item.genre : []
      }));
      const trending = titles.filter((item) => item.trending || item.trending_rank).slice(0, 12);
      const topTen = titles
        .filter((item) => item.top10 || item.top_10 || item.top10_rank || item.top_10_rank || item.rank)
        .map((item, index) => {
          const explicitRank = item.top10_rank || item.top_10_rank || (typeof item.top10 === "number" ? item.top10 : 0) || (typeof item.top_10 === "number" ? item.top_10 : 0) || item.rank;
          return Object.assign({}, item, { _rank: Number(explicitRank) || index + 1 });
        })
        .sort((a, b) => a._rank - b._rank)
        .slice(0, 10);
      const newSeries = state.catalog.series.slice().sort(newestFirst).slice(0, 12);
      const newMovies = state.catalog.movies.slice().sort(newestFirst).slice(0, 12);

      renderRow("continue-row", continueItems, (item) => ({ progress: item.progress }), "Nothing here yet. Start watching a movie or series.");
      renderRow("trending-row", trending, null, "Trending is not available yet.");
      renderRow("top-ten-row", topTen, (item) => ({ rank: item._rank }), "Top 10 is coming soon.");
      renderRow("new-series-row", newSeries, null, "New Series is coming soon.");
      renderRow("new-movies-row", newMovies, null, "New Movies is coming soon.");
      renderWatchlist();
    }

    function renderDubbers() {
      const grid = document.querySelector("#dubber-grid");
      if (!grid) return;
      const dubbers = state.catalog.abasobanuzi || [];
      if (!dubbers.length) {
        grid.innerHTML = '<p class="empty-state">Abasobanuzi are coming soon.</p>';
        return;
      }
      grid.innerHTML = dubbers.map((dubber) => `
        <a class="dubber-card" href="#dubber-drawer" data-dubber="${escapeHTML(dubber.title)}">
          <div class="poster-card">${posterMarkup(dubber, "users")}</div>
          <div class="dubber-info">
            <h3>${escapeHTML(dubber.title)}</h3>
            <p>Abasobanuzi${dubber.count ? ` · ${escapeHTML(dubber.count)} titles` : ""}</p>
          </div>
        </a>`).join("");
    }

    function populateGenres() {
      if (!elements.genreFilter) return;
      const genres = Array.from(new Set(state.catalog.titles.flatMap((item) => item.genre || []))).sort((a, b) => a.localeCompare(b));
      elements.genreFilter.innerHTML = '<option value="">All genres</option>' + genres.map((genre) => `<option value="${escapeHTML(genre)}">${escapeHTML(genre)}</option>`).join("");
      elements.genreFilter.value = state.genre;
    }

    function renderCatalog() {
      if (!elements.catalogGrid) return;
      const query = state.query.trim().toLocaleLowerCase();
      const filtered = state.catalog.titles.filter((item) => {
        const matchesQuery = !query || [item.title, item.description, item.interpreter, (item.genre || []).join(" ")]
          .join(" ")
          .toLocaleLowerCase()
          .includes(query);
        const matchesGenre = !state.genre || (item.genre || []).includes(state.genre);
        const matchesType = !state.type || item.type === state.type;
        return matchesQuery && matchesGenre && matchesType;
      });
      if (elements.catalogCount) elements.catalogCount.textContent = `${filtered.length} titles`;
      elements.catalogGrid.innerHTML = filtered.length
        ? filtered.map((item) => titleCard(item)).join("")
        : '<p class="empty-state">No matching titles found. Try another search.</p>';
    }

    function showLoadError() {
      const message = "The catalog is unavailable right now. Please try again shortly.";
      ["continue-row", "trending-row", "top-ten-row", "new-series-row", "new-movies-row"].forEach((id) => renderRow(id, [], null, message));
      const dubberGrid = document.querySelector("#dubber-grid");
      if (dubberGrid) dubberGrid.innerHTML = `<p class="empty-state">${message}</p>`;
      if (elements.catalogCount) elements.catalogCount.textContent = "Catalog unavailable";
      if (elements.catalogGrid) elements.catalogGrid.innerHTML = `<p class="empty-state">${message}</p>`;
    }

    if (elements.catalogSearch) {
      elements.catalogSearch.addEventListener("input", (event) => {
        state.query = event.target.value;
        renderCatalog();
      });
    }

    if (elements.genreFilter) {
      elements.genreFilter.addEventListener("change", (event) => {
        state.genre = event.target.value;
        renderCatalog();
      });
    }

    if (elements.typeFilter) {
      elements.typeFilter.addEventListener("change", (event) => {
        state.type = event.target.value;
        renderCatalog();
      });
    }

    if (elements.clearFilters) {
      elements.clearFilters.addEventListener("click", () => {
        state.query = "";
        state.genre = "";
        state.type = "";
        if (elements.catalogSearch) elements.catalogSearch.value = "";
        if (elements.genreFilter) elements.genreFilter.value = "";
        if (elements.typeFilter) elements.typeFilter.value = "";
        renderCatalog();
      });
    }

    document.addEventListener("camaflix:search", (event) => {
      state.query = event.detail && event.detail.query ? event.detail.query : "";
      if (elements.catalogSearch) elements.catalogSearch.value = state.query;
      renderCatalog();
    });

    document.addEventListener("click", (event) => {
      const trailerTrigger = event.target.closest("[data-trailer-id]");
      if (trailerTrigger) {
        event.preventDefault();
        event.stopPropagation();
        const item = findTrailerItem(trailerTrigger.dataset.trailerId, trailerTrigger.dataset.trailerType);
        if (item && window.CamaflixTrailer) window.CamaflixTrailer.openModal(item);
        return;
      }
      const watchlistButton = event.target.closest("[data-watchlist-id]");
      if (watchlistButton) {
        event.preventDefault();
        event.stopPropagation();
        api.toggleWatchlist(findWatchlistItem(watchlistButton.dataset.watchlistId, watchlistButton.dataset.watchlistType));
        refreshWatchlistButtons();
        renderWatchlist();
        return;
      }
      const dubber = event.target.closest("[data-dubber]");
      if (dubber) {
        event.preventDefault();
        openDubberDrawer(dubber.dataset.dubber);
        return;
      }
      if (event.target.closest("[data-close-drawer]") || event.target.closest("#close-dubber-drawer")) {
        closeDubberDrawer();
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      const drawer = document.querySelector("#dubber-drawer");
      if (drawer && !drawer.hidden) closeDubberDrawer();
    });

    if (elements.heroFan) {
      elements.heroFan.addEventListener("click", (event) => {
        const poster = event.target.closest("[data-hero-index]");
        if (poster) updateHeroSlide(Number(poster.dataset.heroIndex));
      });
    }
    if (elements.heroPrev) elements.heroPrev.addEventListener("click", () => updateHeroSlide(state.heroIndex - 1));
    if (elements.heroNext) elements.heroNext.addEventListener("click", () => updateHeroSlide(state.heroIndex + 1));

    const initialSearch = new URLSearchParams(window.location.search).get("search");
    if (initialSearch) {
      state.query = initialSearch;
      if (elements.catalogSearch) elements.catalogSearch.value = initialSearch;
    }

    api.loadCatalog()
      .then((catalog) => {
        state.catalog = catalog;
        renderHero();
        renderRows();
        renderDubbers();
        if (window.CamaflixAtmosphere) window.CamaflixAtmosphere.refreshRows();
        populateGenres();
        renderCatalog();
      })
      .catch(showLoadError);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
