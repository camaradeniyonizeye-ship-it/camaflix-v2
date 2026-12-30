(function () {
  let modal = null;
  let video = null;
  let iframe = null;
  let title = null;
  let lastFocus = null;

  function itemUrl(item) {
    const source = item && typeof item === "object" ? item : {};
    const legacyTrailer = typeof source.trailer === "string" ? source.trailer : "";
    return String(source.trailer_url || source.trailerUrl || source.youtube_trailer_url || source.youtube_url || legacyTrailer || "").trim();
  }

  function hostMatches(hostname, host) {
    return hostname === host || hostname.endsWith(`.${host}`);
  }

  function youtubeId(url, hostname) {
    const parts = url.pathname.split("/").filter(Boolean);
    if (hostMatches(hostname, "youtu.be")) return parts[0] || "";
    const queryId = url.searchParams.get("v");
    if (queryId) return queryId.trim();
    const marker = parts.findIndex((part) => ["embed", "shorts", "live"].includes(part.toLowerCase()));
    return marker >= 0 ? parts[marker + 1] || "" : "";
  }

  function normalize(rawUrl) {
    const raw = String(rawUrl || "").trim();
    if (!raw) return { kind: "unknown", url: "", embedUrl: "" };
    let parsed;
    try {
      parsed = new URL(raw, window.location.href);
    } catch (error) {
      return { kind: "unknown", url: "", embedUrl: "" };
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { kind: "unknown", url: "", embedUrl: "" };
    }
    const hostname = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();
    const isYouTube = hostMatches(hostname, "youtube.com")
      || hostMatches(hostname, "youtu.be")
      || hostMatches(hostname, "youtube-nocookie.com");
    if (isYouTube) {
      const id = youtubeId(parsed, hostname);
      const embedUrl = id
        ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`
        : `https://www.youtube-nocookie.com${parsed.pathname}${parsed.search}`;
      return { kind: "embed", url: embedUrl, embedUrl };
    }
    if (path.endsWith(".mp4") || path.endsWith(".m3u8")) {
      return { kind: "video", url: parsed.toString(), embedUrl: "" };
    }
    return { kind: "embed", url: parsed.toString(), embedUrl: parsed.toString() };
  }

  function stop() {
    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.load();
      video.hidden = true;
    }
    if (iframe) {
      iframe.src = "about:blank";
      iframe.hidden = true;
    }
  }

  function closeModal() {
    if (!modal || modal.hidden) return;
    stop();
    modal.hidden = true;
    document.body.classList.remove("modal-open");
    if (lastFocus && document.contains(lastFocus) && typeof lastFocus.focus === "function") lastFocus.focus();
    lastFocus = null;
  }

  function openModal(item) {
    const target = normalize(itemUrl(item));
    if (!modal || !target.url) return false;
    stop();
    lastFocus = document.activeElement;
    if (title) title.textContent = `${item.title || "Title"} Trailer`;
    modal.hidden = false;
    document.body.classList.add("modal-open");
    if (target.kind === "video" && video) {
      video.hidden = false;
      video.src = target.url;
      video.load();
      const playback = video.play();
      if (playback && typeof playback.catch === "function") playback.catch(() => undefined);
    } else if (iframe) {
      iframe.hidden = false;
      iframe.src = target.embedUrl || target.url;
    }
    const closeButton = modal.querySelector("#close-trailer");
    if (closeButton) closeButton.focus();
    return true;
  }

  function init() {
    modal = document.querySelector("#trailer-modal");
    if (!modal) return;
    video = modal.querySelector("#trailer-video");
    iframe = modal.querySelector("#trailer-iframe");
    title = modal.querySelector("#trailer-title");
    modal.addEventListener("click", (event) => {
      if (event.target.closest("[data-close-trailer]") || event.target.closest("#close-trailer")) {
        event.preventDefault();
        closeModal();
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !modal.hidden) {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeModal();
      }
    }, true);
    window.addEventListener("beforeunload", stop);
  }

  window.CamaflixTrailer = Object.freeze({
    itemUrl,
    normalize,
    hasTrailer(item) {
      return Boolean(itemUrl(item));
    },
    openModal,
    closeModal,
    stop
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
