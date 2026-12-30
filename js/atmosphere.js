(function () {
  const storageKey = "cf_active_hero_poster";

  function icon(name, className) {
    if (window.CamaflixNav && typeof window.CamaflixNav.icon === "function") return window.CamaflixNav.icon(name, className);
    const extra = className ? ` ${className}` : "";
    return `<svg class="icon${extra}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;
  }

  function resolveUrl(value) {
    const raw = String(value || "").trim();
    if (!raw || /^(data|javascript|blob):/i.test(raw)) return "";
    const resolved = window.CamaflixResolvePoster ? window.CamaflixResolvePoster(raw) : raw;
    try {
      const url = new URL(resolved, window.location.href);
      return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : "";
    } catch (error) {
      return "";
    }
  }

  function itemArtwork(item, mode) {
    const source = item || {};
    const poster = source.poster_url || source.poster || source.image || "";
    const backdrop = source.backdrop_url || source.backdrop || poster;
    return resolveUrl(mode === "watch" ? backdrop || poster : poster || backdrop);
  }

  function setBackdrop(value, persist) {
    const image = document.querySelector("#atmospheric-backdrop-image");
    if (!image) return "";
    const url = resolveUrl(value);
    image.style.backgroundImage = url ? `url(${JSON.stringify(url)})` : "none";
    document.body.classList.toggle("has-atmospheric-backdrop", Boolean(url));
    if (persist !== false && url) {
      try {
        window.localStorage.setItem(storageKey, url);
      } catch (error) {
        return url;
      }
    }
    return url;
  }

  function setItem(item, options) {
    const settings = options || {};
    return setBackdrop(itemArtwork(item, settings.mode), true);
  }

  function restore() {
    let saved = "";
    try {
      saved = window.localStorage.getItem(storageKey) || "";
    } catch (error) {
      saved = "";
    }
    if (saved) setBackdrop(saved, false);
  }

  function rowLabel(track) {
    const section = track.closest(".content-section");
    const heading = section && section.querySelector("h2");
    return heading && heading.textContent ? heading.textContent.trim() : track.id || "catalog";
  }

  function updateRow(state) {
    const track = state.track;
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    const left = Math.max(0, track.scrollLeft);
    state.previous.hidden = left <= 4;
    state.next.hidden = left >= maxScroll - 4 || maxScroll <= 4;
    state.previous.disabled = state.previous.hidden;
    state.next.disabled = state.next.hidden;
  }

  function makeButton(direction, label) {
    const button = document.createElement("button");
    const previous = direction === "previous";
    button.type = "button";
    button.className = `row-scroll-button row-scroll-${previous ? "prev" : "next"}`;
    button.setAttribute("aria-label", `Scroll ${label} ${previous ? "left" : "right"}`);
    button.title = `Scroll ${label} ${previous ? "left" : "right"}`;
    button.innerHTML = icon("chevron", previous ? "row-scroll-chevron row-scroll-chevron-prev" : "row-scroll-chevron");
    return button;
  }

  function initRows() {
    document.querySelectorAll(".media-row, #dubber-grid").forEach((track) => {
      if (track.rowScrollState) {
        updateRow(track.rowScrollState);
        return;
      }
      const parent = track.parentNode;
      if (!parent) return;
      const shell = document.createElement("div");
      shell.className = "row-scroll-shell";
      if (track.id === "dubber-grid") shell.classList.add("dubber-row-shell");
      parent.insertBefore(shell, track);
      shell.appendChild(track);
      track.classList.add("row-scroll-track");
      const label = rowLabel(track);
      const previous = makeButton("previous", label);
      const next = makeButton("next", label);
      shell.insertBefore(previous, track);
      shell.appendChild(next);
      const state = { track, previous, next };
      track.rowScrollState = state;
      const scroll = (direction) => {
        const amount = Math.max(320, Math.floor(track.clientWidth * 0.82)) * direction;
        if (typeof track.scrollBy === "function") track.scrollBy({ left: amount, behavior: "smooth" });
        else track.scrollLeft += amount;
      };
      previous.addEventListener("click", () => scroll(-1));
      next.addEventListener("click", () => scroll(1));
      track.addEventListener("scroll", () => updateRow(state), { passive: true });
      window.addEventListener("resize", () => updateRow(state));
      updateRow(state);
    });
  }

  function init() {
    restore();
    initRows();
    document.addEventListener("cf-hero-poster-change", (event) => {
      const detail = event.detail || {};
      setBackdrop(detail.poster || detail.url || "", true);
    });
  }

  window.CamaflixAtmosphere = Object.freeze({
    init,
    setItem,
    setBackdrop,
    refreshRows: initRows,
    resolveUrl,
    itemArtwork
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
