(function () {
  function init() {
    const api = window.CamaflixAPI;
    const nav = window.CamaflixNav;
    if (!api) return;

    const state = {
      catalog: { movies: [], series: [], titles: [], abasobanuzi: [] },
      query: "",
      genre: "",
      type: ""
    };

    const elements = {
      heroTitle: document.querySelector("#hero-title"),
      heroDescription: document.querySelector("#hero-description"),
      heroWatch: document.querySelector("#hero-watch"),
      heroWatchLabel: document.querySelector("#hero-watch-label"),
      heroFan: document.querySelector("#hero-fan"),
      catalogSearch: document.querySelector("#catalog-search"),
      genreFilter: document.querySelector("#genre-filter"),
      typeFilter: document.querySelector("#type-filter"),
      clearFilters: document.querySelector("#clear-filters"),
      catalogCount: document.querySelector("#catalog-count"),
      catalogGrid: document.querySelector("#catalog-grid")
    };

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

    function watchHref(item) {
      const identifier = item.slug || item.id;
      return `watch.html?id=${encodeURIComponent(identifier)}&type=${item.type === "series" ? "series" : "movie"}`;
    }

    function posterMarkup(item, fallbackIcon) {
      const url = safeUrl(item.poster || item.backdrop);
      const title = escapeHTML(item.title || item.name || "Camaflix Films");
      if (url) return `<img src="${escapeHTML(url)}" alt="${title}" loading="lazy">`;
      return `<span class="poster-fallback">${icon(fallbackIcon || "film")}<span>${title}</span></span>`;
    }

    function titleCard(item, options) {
      const settings = options || {};
      const href = watchHref(item);
      const title = escapeHTML(item.title);
      const rank = settings.rank ? `<span class="rank-badge">${escapeHTML(settings.rank)}</span>` : "";
      const progressValue = settings.progress === undefined ? null : Math.max(0, Math.min(100, Number(settings.progress) || 0));
      const progress = progressValue === null ? "" : `<span class="progress-track"><span style="width:${progressValue}%"></span></span>`;
      const overlay = progressValue === null ? `<span class="play-overlay">${icon("play")}</span>` : "";
      const genre = Array.isArray(item.genre) && item.genre.length ? item.genre[0] : "";
      const meta = [item.year, genre || (item.type === "series" ? "Series" : "Filime")].filter(Boolean).join(" · ");
      return `
        <article class="media-card">
          <a class="poster-card" href="${href}" aria-label="Komeza urebe ${title}">
            ${rank}
            ${posterMarkup(item)}
            ${progress}
            ${overlay}
          </a>
          <div class="card-body">
            <h3 class="card-title"><a href="${href}">${title}</a></h3>
            <p class="card-meta">${escapeHTML(meta)}</p>
          </div>
        </article>`;
    }

    function renderRow(id, items, getOptions, emptyMessage) {
      const row = document.getElementById(id);
      if (!row) return;
      if (!items.length) {
        row.innerHTML = `<p class="empty-state">${escapeHTML(emptyMessage || "Tamuna ibikorwa byo hese.")}</p>`;
        return;
      }
      row.innerHTML = items.map((item, index) => titleCard(item, getOptions ? getOptions(item, index) : {})).join("");
    }

    function placeholderPoster(label, iconName) {
      return `<div class="hero-poster poster-fallback">${icon(iconName)}<span>${escapeHTML(label)}</span></div>`;
    }

    function renderHero() {
      if (!elements.heroFan) return;
      const titles = state.catalog.titles;
      const featured = titles.filter((item) => item.featured || item.hero);
      const source = (featured.length ? featured : titles).slice(0, 3);
      const posters = source.map((item) => `<div class="hero-poster">${posterMarkup(item)}</div>`);
      while (posters.length < 3) {
        const index = posters.length;
        posters.push(index === 0 ? placeholderPoster("Filime", "film") : index === 1 ? placeholderPoster("Series", "tv") : placeholderPoster("Abasobanuzi", "users"));
      }
      elements.heroFan.innerHTML = posters.join("");
      if (!source.length) return;
      const primary = source[0];
      if (elements.heroTitle) elements.heroTitle.textContent = primary.title;
      if (elements.heroDescription) {
        elements.heroDescription.textContent = primary.description || "Komeza urebe amateka mashya n’ibikorwa by’Agasobanuro by’Kinyarwanda.";
      }
      if (elements.heroWatch) elements.heroWatch.href = watchHref(primary);
    }

    function newestFirst(a, b) {
      const yearDifference = Number(b.year || 0) - Number(a.year || 0);
      if (yearDifference) return yearDifference;
      return String(b.created_at || "").localeCompare(String(a.created_at || ""));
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

      renderRow("continue-row", continueItems, (item) => ({ progress: item.progress }), "Ntanamo birimo. Tangira urebe filime cyangwa series.");
      renderRow("trending-row", trending, null, "Trending ntiyabonetse hese.");
      renderRow("top-ten-row", topTen, (item) => ({ rank: item._rank }), "Top 10 nzashiraho vuba.");
      renderRow("new-series-row", newSeries, null, "New Series nzashiraho vuba.");
      renderRow("new-movies-row", newMovies, null, "New Movies nzashiraho vuba.");
    }

    function renderDubbers() {
      const grid = document.querySelector("#dubber-grid");
      if (!grid) return;
      const dubbers = state.catalog.abasobanuzi || [];
      if (!dubbers.length) {
        grid.innerHTML = '<p class="empty-state">Abasobanuzi nzashiraho vuba.</p>';
        return;
      }
      grid.innerHTML = dubbers.map((dubber) => `
        <article class="dubber-card">
          <div class="poster-card">${posterMarkup(dubber, "users")}</div>
          <div class="dubber-info">
            <h3>${escapeHTML(dubber.title)}</h3>
            <p>Abasobanuzi</p>
          </div>
        </article>`).join("");
    }

    function populateGenres() {
      if (!elements.genreFilter) return;
      const genres = Array.from(new Set(state.catalog.titles.flatMap((item) => item.genre || []))).sort((a, b) => a.localeCompare(b));
      elements.genreFilter.innerHTML = '<option value="">Genere byose</option>' + genres.map((genre) => `<option value="${escapeHTML(genre)}">${escapeHTML(genre)}</option>`).join("");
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
      if (elements.catalogCount) elements.catalogCount.textContent = `${filtered.length} byerekewe`;
      elements.catalogGrid.innerHTML = filtered.length
        ? filtered.map((item) => titleCard(item)).join("")
        : '<p class="empty-state">Nta cyo ushakisha cyabonetse. Ongera ubushakisha.</p>';
    }

    function showLoadError() {
      const message = "Catalog ntiyiboneka ubu. Ongera uyongere ubugenzura vuba.";
      ["continue-row", "trending-row", "top-ten-row", "new-series-row", "new-movies-row"].forEach((id) => renderRow(id, [], null, message));
      const dubberGrid = document.querySelector("#dubber-grid");
      if (dubberGrid) dubberGrid.innerHTML = `<p class="empty-state">${message}</p>`;
      if (elements.catalogCount) elements.catalogCount.textContent = "Catalog ntiyiboneka";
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
