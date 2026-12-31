(function () {
  const config = window.CAMAFLIX_CONFIG || {};
  const icons = {
    home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/>',
    film: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4"/>',
    tv: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="m8 2 4 4 4-4"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    comment: '<path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4Z"/><path d="M8 9h8M8 13h5"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    play: '<path d="m8 5 11 7-11 7Z" fill="currentColor" stroke="none"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    chevron: '<path d="m9 18 6-6-6-6"/>',
    bookmark: '<path d="M6 3h12v18l-6-4-6 4Z"/>',
    download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
    whatsapp: '<path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 21l2.1-5.4A8.5 8.5 0 1 1 21 11.5Z"/><path d="M8 8c0 4 3 7 7 7l1-2-3-1-1 1c-1.5-.5-2.5-1.5-3-3l1-1-1-3Z"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    youtube: '<path d="M22 12s0-3.8-.5-5.6c-.3-1-1-1.7-2-2C18.7 4 12 4 12 4s-6.7 0-8.5.4c-1 .3-1.7 1-2 2C1 8.2 1 12 1 12s0 3.8.5 5.6c.3 1 1 1.7 2 2 1.8.4 8.5.4 8.5.4s6.7 0 8.5-.4c1-.3 1.7-1 2-2 .5-1.8.5-5.6.5-5.6z"/><path d="m9.8 15.5v-7l6 3.5z" fill="currentColor" stroke="none"/>',
    tiktok: '<path d="M16.6 3c.4 2.1 1.8 3.6 3.9 3.8v3c-1.5.1-2.9-.4-3.9-1.2v6.6c0 3.7-2.6 6.3-6.1 6.3-3.4 0-6-2.5-6-5.9 0-3.3 2.6-5.9 6-5.9.3 0 .7 0 1 .1v3.1c-.3-.1-.7-.2-1-.2-1.6 0-2.9 1.3-2.9 2.9s1.3 2.9 2.9 2.9c1.7 0 3.1-1.3 3.1-3.4V3h3z"/>',
    instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/>',
    facebook: '<path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>',
    telegram: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.8a2 2 0 0 1-.5 2.1L8 10a16 16 0 0 0 6 6l1.4-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.8.7a2 2 0 0 1 1.7 2z"/>'
  };

  function icon(name, className) {
    const extra = className ? ` ${className}` : "";
    return `<svg class="icon${extra}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;
  }

  function escapeHTML(value) {
    return String(value === undefined || value === null ? "" : value).replace(/[&<>"']/g, (character) => {
      const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
      return entities[character];
    });
  }

  function socialLinksMarkup() {
    const links = config.SOCIAL_LINKS || {};
    const definitions = [
      { key: "youtube", label: "YouTube", icon: "youtube" },
      { key: "tiktok", label: "TikTok", icon: "tiktok" },
      { key: "instagram", label: "Instagram", icon: "instagram" },
      { key: "facebook", label: "Facebook", icon: "facebook" },
      { key: "whatsappChannel", label: "WhatsApp Channel", icon: "whatsapp" },
      { key: "whatsapp", label: "WhatsApp Direct", icon: "whatsapp" },
      { key: "telegram", label: "Telegram", icon: "telegram" },
      { key: "phone", label: `Call ${links.phoneDisplay || links.phone || ""}`, icon: "phone", phone: true }
    ];
    return definitions.filter((definition) => links[definition.key]).map((definition) => {
      const href = definition.phone ? `tel:${links.phone}` : links[definition.key];
      const target = definition.phone ? "" : ' target="_blank" rel="noopener"';
      return `<a href="${href}"${target} aria-label="${definition.label}">${icon(definition.icon)}<span>${definition.label}</span></a>`;
    }).join("");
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
        <nav class="navbar container" aria-label="Primary navigation">
          <a class="brand" href="index.html" data-page="index" aria-label="Camaflix Films - Home">
            <span class="brand-mark">${icon("film")}</span>
            <span>Camaflix <strong>Films</strong></span>
          </a>
          <div class="nav-links">
            <a class="nav-link" href="index.html" data-page="index">Home</a>
            <a class="nav-link" href="movies.html" data-page="movies">Movies</a>
            <a class="nav-link" href="series.html" data-page="series">Series</a>
            <a class="nav-link" href="index.html#abasobanuzi" data-page="abasobanuzi">Abasobanuzi</a>
          </div>
          <div class="nav-actions">
            <button class="tv-toggle install-button" id="install-app-nav" type="button" aria-label="Install App" title="Install App" hidden>
              ${icon("download")}<span class="install-label">Install App</span>
            </button>
            <button class="icon-button" type="button" data-action="search" aria-label="Search">${icon("search")}</button>
            <button class="tv-toggle" id="tv-mode-toggle" type="button" aria-pressed="false" aria-label="Toggle TV Mode">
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
            <h2 id="search-title">Search Camaflix</h2>
            <button class="icon-button" type="button" data-close="search" aria-label="Close">${icon("close")}</button>
          </div>
          <form class="search-form" id="global-search-form" role="search">
            <label class="sr-only" for="global-search">Search movies or series</label>
            <input class="input" id="global-search" name="search" type="search" placeholder="Search movies, series, or Umusobanuzi..." autocomplete="off">
            <button class="button button-primary" type="submit">${icon("search")} Search</button>
          </form>
          <p class="search-hint">Press “/” to open search.</p>
        </section>
      </div>`;
  }

  function bottomNavMarkup() {
    return `
      <nav class="bottom-nav" aria-label="Mobile navigation">
        <a class="bottom-link" href="index.html" data-page="index">${icon("home")}<span>Home</span></a>
        <a class="bottom-link" href="movies.html" data-page="movies">${icon("film")}<span>Movies</span></a>
        <button class="bottom-link bottom-button" type="button" data-action="search">${icon("search")}<span>Search</span></button>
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
              <p>Agasobanuye movies and series in Kinyarwanda, all in one clean catalog.</p>
              <div class="footer-social-links" aria-label="Follow Camaflix Films">${socialLinksMarkup()}</div>
            </div>
            <div class="footer-column">
              <h2>Watch</h2>
              <ul class="footer-links">
                <li><a href="index.html">Home</a></li>
                <li><a href="movies.html">Movies</a></li>
                <li><a href="series.html">Series</a></li>
                <li><a href="watch.html">Watch Now</a></li>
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
              <h2>Legal</h2>
              <ul class="footer-links">
                <li><a href="privacy.html">Privacy Policy</a></li>
                <li><a href="terms.html">Terms &amp; Conditions</a></li>
                <li><a href="dmca.html">Copyright / DMCA</a></li>
              </ul>
            </div>
          </div>
          <p class="footer-bottom">&copy; ${new Date().getFullYear()} Camaflix Films. All rights reserved.<br>Ushaka Kwamamaza Hamagara +250 798373539</p>
          <div class="footer-install">
            <button class="button button-gold" id="install-app-footer" type="button" hidden>${icon("download")} Install App</button>
          </div>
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

  function absoluteUrl(value) {
    try {
      return new URL(value, window.location.href).toString();
    } catch (error) {
      return String(value || "");
    }
  }

  function defaultBreadcrumbTrail() {
    const page = currentPage();
    const labels = {
      movies: "Movies",
      series: "Series",
      watch: "Watch Now",
      about: "About",
      vip: "VIP Membership",
      refer: "Refer & Earn",
      privacy: "Privacy Policy",
      terms: "Terms & Conditions",
      dmca: "Copyright / DMCA",
      admin: "Owner Portal",
      offline: "Offline"
    };
    if (page === "index") return [{ label: "Home", href: "index.html", current: true }];
    return [
      { label: "Home", href: "index.html" },
      { label: labels[page] || "Page", href: `${page}.html`, current: true }
    ];
  }

  function breadcrumbMarkup(items) {
    if (!items || !items.length) return "";
    return `<nav class="breadcrumb" aria-label="Breadcrumb"><ol>${items.map((item, index) => `<li>${index > 0 ? icon("chevron", "breadcrumb-chevron") : ""}${item.current ? `<span>${escapeHTML(item.label)}</span>` : `<a href="${escapeHTML(item.href)}">${escapeHTML(item.label)}</a>`}</li>`).join("")}</ol></nav>`;
  }

  function setBreadcrumb(items) {
    const trail = items || defaultBreadcrumbTrail();
    const container = document.querySelector("#breadcrumb");
    if (container) container.innerHTML = breadcrumbMarkup(trail);
    let schema = document.querySelector("#breadcrumb-schema");
    if (!schema) {
      schema = document.createElement("script");
      schema.type = "application/ld+json";
      schema.id = "breadcrumb-schema";
      document.head.appendChild(schema);
    }
    schema.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: trail.map((item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: item.label,
        item: absoluteUrl(item.href || window.location.href)
      }))
    });
  }

  function syncCanonicals() {
    const base = String(config.SITE_URL || config.siteUrl || "").replace(/\/+$/, "");
    if (!base) return;
    const file = window.location.pathname.split("/").pop();
    const canonical = file && file !== "index.html" ? `${base}/${file}` : `${base}/`;
    document.querySelectorAll('link[rel="canonical"]').forEach((link) => {
      link.href = canonical;
    });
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
    setBreadcrumb(defaultBreadcrumbTrail());
    syncCanonicals();

    const aboutSocialLinks = document.querySelector("#about-social-links");
    if (aboutSocialLinks) aboutSocialLinks.innerHTML = socialLinksMarkup();

    const installButtons = Array.from(document.querySelectorAll("#install-app-nav, #install-app-footer"));
    let deferredInstallPrompt = null;

    function hideInstallButtons() {
      installButtons.forEach((button) => {
        button.hidden = true;
      });
    }

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      deferredInstallPrompt = event;
      installButtons.forEach((button) => {
        button.hidden = false;
      });
    });

    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      hideInstallButtons();
    });

    installButtons.forEach((button) => button.addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      try {
        await deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
      } catch (error) {
        return;
      }
      deferredInstallPrompt = null;
      hideInstallButtons();
    }));

    if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
      navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => undefined);
    }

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
      const trailerModal = document.querySelector("#trailer-modal");
      const root = searchIsOpen() ? modal : trailerModal && !trailerModal.hidden ? trailerModal : document;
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

  window.CamaflixNav = Object.freeze({ icon, socialLinksMarkup, setBreadcrumb, openSearch: () => {
    const trigger = document.querySelector('[data-action="search"]');
    if (trigger) trigger.click();
  } });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
