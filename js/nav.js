(function () {
  const config = window.CAMAFLIX_CONFIG || {};
  const icons = {
    home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/>',
    film: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4"/>',
    tv: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="m8 2 4 4 4-4"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    play: '<path d="m8 5 11 7-11 7Z" fill="currentColor" stroke="none"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>'
  };

  function icon(name, className) {
    const extra = className ? ` ${className}` : "";
    return `<svg class="icon${extra}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;
  }

  function spriteMarkup() {
    const symbols = Object.entries(icons)
      .map(([name, paths]) => `<symbol id="icon-${name}" viewBox="0 0 24 24">${paths}</symbol>`)
      .join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true">${symbols}</svg>`;
  }

  function navbarMarkup() {
    return `
      <header class="site-header">
        <nav class="navbar container" aria-label="Navigation ya mbere">
          <a class="brand" href="index.html" data-page="index" aria-label="Camaflix Films - Ahabanza">
            <span class="brand-mark">${icon("film")}</span>
            <span>Camaflix <strong>Films</strong></span>
          </a>
          <div class="nav-links">
            <a class="nav-link" href="index.html" data-page="index">Ahabanza</a>
            <a class="nav-link" href="movies.html" data-page="movies">Filime</a>
            <a class="nav-link" href="series.html" data-page="series">Series</a>
            <a class="nav-link" href="index.html#abasobanuzi" data-page="abasobanuzi">Abasobanuzi</a>
          </div>
          <div class="nav-actions">
            <button class="icon-button" type="button" data-action="search" aria-label="Shakisha">${icon("search")}</button>
            <button class="tv-toggle" id="tv-mode-toggle" type="button" aria-pressed="false" aria-label="Flip TV Mode">
              ${icon("tv")}<span class="tv-label">TV Mode</span>
            </button>
          </div>
        </nav>
      </header>`;
  }

  function searchModalMarkup() {
    return `
      <div class="search-modal" id="search-modal" hidden>
        <div class="modal-backdrop" data-close="search"></div>
        <section class="search-dialog" role="dialog" aria-modal="true" aria-labelledby="search-title">
          <div class="search-dialog-header">
            <h2 id="search-title">Shakisha Camaflix</h2>
            <button class="icon-button" type="button" data-close="search" aria-label="Funga">${icon("close")}</button>
          </div>
          <form class="search-form" id="global-search-form" role="search">
            <label class="sr-only" for="global-search">Shakisha filime cyangwa series</label>
            <input class="input" id="global-search" name="search" type="search" placeholder="Shakisha filime, series, umubano..." autocomplete="off">
            <button class="button button-primary" type="submit">${icon("search")} Shakisha</button>
          </form>
          <p class="search-hint">Tanga “/” kugira ngo uvore ubushakisha bilo.</p>
        </section>
      </div>`;
  }

  function bottomNavMarkup() {
    return `
      <nav class="bottom-nav" aria-label="Navigation ya mouse">
        <a class="bottom-link" href="index.html" data-page="index">${icon("home")}<span>Ahabanza</span></a>
        <a class="bottom-link" href="movies.html" data-page="movies">${icon("film")}<span>Filime</span></a>
        <button class="bottom-link bottom-button" type="button" data-action="search">${icon("search")}<span>Shakisha</span></button>
        <a class="bottom-link" href="series.html" data-page="series">${icon("tv")}<span>Series</span></a>
        <a class="bottom-link" href="index.html#abasobanuzi" data-page="abasobanuzi">${icon("users")}<span>Abasobanuzi</span></a>
      </nav>`;
  }

  function footerMarkup() {
    return `
      <footer class="site-footer">
        <div class="container">
          <div class="footer-grid">
            <div class="footer-brand">
              <a class="brand" href="index.html">${icon("film")}<span>Camaflix <strong>Films</strong></span></a>
              <p>Filime n’ibikorwa by’Agasobanuro by’Kinyarwanda, biri ahiswe neza ku mutindu wacu.</p>
            </div>
            <div class="footer-column">
              <h2>Reba</h2>
              <ul class="footer-links">
                <li><a href="index.html">Ahabanza</a></li>
                <li><a href="movies.html">Filime</a></li>
                <li><a href="series.html">Series</a></li>
                <li><a href="watch.html">Komeza Kureba</a></li>
                <li><a href="index.html#abasobanuzi">Abasobanuzi</a></li>
              </ul>
            </div>
            <div class="footer-column">
              <h2>Camaflix</h2>
              <ul class="footer-links">
                <li><a href="about.html">About Camaflix Films</a></li>
                <li><a href="vip.html">VIP Membership</a></li>
                <li><a href="refer.html">Refer &amp; Earn</a></li>
                <li><a href="admin.html">Owner Portal</a></li>
              </ul>
            </div>
            <div class="footer-column">
              <h2>Amategeko</h2>
              <ul class="footer-links">
                <li><a href="privacy.html">Privacy Policy</a></li>
                <li><a href="terms.html">Terms &amp; Conditions</a></li>
                <li><a href="dmca.html">Copyright / DMCA</a></li>
              </ul>
            </div>
          </div>
          <p class="footer-bottom">&copy; ${new Date().getFullYear()} Camaflix Films. Amahinzi yose afashwe.</p>
        </div>
      </footer>`;
  }

  function currentPage() {
    const path = window.location.pathname;
    if (!path || path.endsWith("/")) return "index";
    const file = path.split("/").pop();
    if (!file || file === "index.html") return "index";
    return file.replace(/\.html$/, "");
  }

  function markCurrentPage() {
    const page = currentPage();
    document.querySelectorAll("[data-page]").forEach((link) => {
      if (link.dataset.page === page) link.setAttribute("aria-current", "page");
    });
  }

  function init() {
    if (document.querySelector(".site-header")) return;
    const navRoot = document.querySelector("#site-nav");
    if (navRoot) navRoot.innerHTML = navbarMarkup();
    document.body.insertAdjacentHTML("afterbegin", spriteMarkup());
    document.body.insertAdjacentHTML("beforeend", searchModalMarkup() + bottomNavMarkup() + footerMarkup());
    markCurrentPage();

    const modal = document.querySelector("#search-modal");
    const searchInput = document.querySelector("#global-search");
    const searchForm = document.querySelector("#global-search-form");
    const tvToggle = document.querySelector("#tv-mode-toggle");
    let lastFocus = null;

    function searchIsOpen() {
      return Boolean(modal && !modal.hidden);
    }

    function openSearch() {
      if (!modal) return;
      lastFocus = document.activeElement;
      modal.hidden = false;
      document.body.classList.add("modal-open");
      window.setTimeout(() => searchInput && searchInput.focus(), 0);
    }

    function closeSearch() {
      if (!modal || modal.hidden) return;
      modal.hidden = true;
      document.body.classList.remove("modal-open");
      if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
    }

    function setTVMode(enabled) {
      document.body.classList.toggle("tv-mode", enabled);
      if (tvToggle) {
        tvToggle.setAttribute("aria-pressed", String(enabled));
        const label = tvToggle.querySelector(".tv-label");
        if (label) label.textContent = enabled ? "TV On" : "TV Mode";
      }
      try {
        window.localStorage.setItem(config.tvModeKey || "camaflix.tv-mode", String(enabled));
      } catch (error) {
        return;
      }
    }

    function isTyping(target) {
      return Boolean(target && (target.matches("input, textarea, select") || target.isContentEditable));
    }

    function focusableElements() {
      const root = searchIsOpen() ? modal : document;
      const selector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
      return Array.from(root.querySelectorAll(selector)).filter((element) => {
        if (element.closest("[hidden]")) return false;
        const style = window.getComputedStyle(element);
        return style.visibility !== "hidden" && style.display !== "none" && element.getClientRects().length > 0;
      });
    }

    function moveFocus(direction) {
      const elements = focusableElements();
      if (!elements.length) return;
      const current = document.activeElement;
      if (!elements.includes(current)) {
        elements[0].focus();
        return;
      }
      const currentRect = current.getBoundingClientRect();
      const currentX = currentRect.left + currentRect.width / 2;
      const currentY = currentRect.top + currentRect.height / 2;
      let best = null;
      let bestScore = Number.POSITIVE_INFINITY;

      elements.forEach((element) => {
        if (element === current) return;
        const rect = element.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const dx = x - currentX;
        const dy = y - currentY;
        let primary = 0;
        let secondary = 0;
        if (direction === "ArrowRight" && dx > 8) {
          primary = dx;
          secondary = Math.abs(dy);
        } else if (direction === "ArrowLeft" && dx < -8) {
          primary = -dx;
          secondary = Math.abs(dy);
        } else if (direction === "ArrowDown" && dy > 8) {
          primary = dy;
          secondary = Math.abs(dx);
        } else if (direction === "ArrowUp" && dy < -8) {
          primary = -dy;
          secondary = Math.abs(dx);
        } else {
          return;
        }
        const overlap = direction === "ArrowLeft" || direction === "ArrowRight"
          ? Math.max(0, Math.min(rect.bottom, currentRect.bottom) - Math.max(rect.top, currentRect.top))
          : Math.max(0, Math.min(rect.right, currentRect.right) - Math.max(rect.left, currentRect.left));
        const score = primary + secondary * 2 - overlap * 0.25;
        if (score < bestScore) {
          bestScore = score;
          best = element;
        }
      });

      if (best) {
        best.focus({ preventScroll: true });
        best.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    }

    document.addEventListener("click", (event) => {
      const searchTrigger = event.target.closest('[data-action="search"]');
      if (searchTrigger) {
        event.preventDefault();
        openSearch();
        return;
      }
      if (event.target.closest('[data-close="search"]')) closeSearch();
    });

    if (tvToggle) {
      tvToggle.addEventListener("click", () => {
        setTVMode(!document.body.classList.contains("tv-mode"));
      });
    }

    if (searchForm) {
      searchForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const query = searchInput.value.trim();
        if (!query) {
          searchInput.focus();
          return;
        }
        const page = currentPage();
        if (page === "index") {
          document.dispatchEvent(new CustomEvent("camaflix:search", { detail: { query } }));
          closeSearch();
          const catalog = document.querySelector("#catalog");
          if (catalog) catalog.scrollIntoView({ behavior: "smooth", block: "start" });
        } else {
          window.location.href = `index.html?search=${encodeURIComponent(query)}`;
        }
      });
    }

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        if (searchIsOpen()) {
          event.preventDefault();
          closeSearch();
        } else if (document.body.classList.contains("tv-mode")) {
          event.preventDefault();
          setTVMode(false);
        }
        return;
      }

      if (event.key === "/" && !isTyping(event.target) && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        openSearch();
        return;
      }

      if (!document.body.classList.contains("tv-mode")) return;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
        event.preventDefault();
        moveFocus(event.key);
        return;
      }

      if (event.key === "Enter") {
        const active = document.activeElement;
        if (active && active.matches('a[href], button, [tabindex]:not([tabindex="-1"])')) {
          event.preventDefault();
          active.click();
        }
      }
    });

    let savedTVMode = false;
    try {
      savedTVMode = window.localStorage.getItem(config.tvModeKey || "camaflix.tv-mode") === "true";
    } catch (error) {
      savedTVMode = false;
    }
    setTVMode(savedTVMode);
  }

  window.CamaflixNav = Object.freeze({ icon, openSearch: () => {
    const trigger = document.querySelector('[data-action="search"]');
    if (trigger) trigger.click();
  } });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
