(function () {
  const config = window.CAMAFLIX_CONFIG || {};
  const externalHosts = ["mediafire.com", "google.com", "mega.nz"];
  const embedHosts = ["youtube.com", "youtu.be", "dailymotion.com", "vimeo.com", "vk.com", "ok.ru"];

  function parseUrl(rawUrl) {
    try {
      return new URL(String(rawUrl || ""), window.location.href);
    } catch (error) {
      return null;
    }
  }

  function hostMatches(hostname, host) {
    return hostname === host || hostname.endsWith(`.${host}`);
  }

  function isExternalFileHost(rawUrl) {
    const url = parseUrl(rawUrl);
    if (!url) return false;
    const hostname = url.hostname.toLowerCase();
    return externalHosts.some((host) => hostMatches(hostname, host));
  }

  function classify(rawUrl) {
    const url = parseUrl(rawUrl);
    if (!url) return { kind: "unknown", url: String(rawUrl || ""), hostname: "" };
    const hostname = url.hostname.toLowerCase();
    const path = url.pathname.toLowerCase();
    if (externalHosts.some((host) => hostMatches(hostname, host))) {
      return { kind: "external", url: url.toString(), hostname };
    }
    if (path.endsWith(".mp4") || path.endsWith(".m3u8")) {
      return { kind: "video", url: url.toString(), hostname };
    }
    if (embedHosts.some((host) => hostMatches(hostname, host)) || path.includes("/embed/")) {
      return { kind: "embed", url: url.toString(), hostname };
    }
    return { kind: "unknown", url: url.toString(), hostname };
  }

  function applyMediaCdn(rawUrl) {
    const cdnUrl = config.MEDIA_CDN_URL || config.mediaCdnUrl || "";
    const base = cdnUrl ? String(cdnUrl).replace(/\/+$/, "") : "";
    const raw = String(rawUrl || "");
    if (!base || !raw || isExternalFileHost(raw) || classify(raw).kind === "embed") return raw;
    const parsed = parseUrl(raw);
    if (!parsed) return raw;
    const isAbsolute = /^[a-z][a-z0-9+.-]*:/i.test(raw);
    if (isAbsolute && parsed.origin !== window.location.origin) return raw;
    return `${base}${parsed.pathname}${parsed.search}`;
  }

  if (!window.CamaflixMediaResolver) {
    const hook = (rawUrl) => applyMediaCdn(rawUrl);
    hook.resolve = (rawUrl) => applyMediaCdn(rawUrl);
    window.CamaflixMediaResolver = hook;
  }

  async function resolve(rawUrl, context) {
    if (isExternalFileHost(rawUrl) || classify(rawUrl).kind === "embed") return rawUrl;
    const settings = context || {};
    const purpose = settings.mode === "download" || settings.purpose === "download" ? "download" : "stream";
    const resolver = window.CamaflixMediaResolver;
    let resolved;
    if (typeof resolver === "function") {
      resolved = await resolver(rawUrl, purpose);
    } else if (resolver && typeof resolver.resolve === "function") {
      resolved = await resolver.resolve(rawUrl, { ...settings, purpose });
    }
    return resolved || applyMediaCdn(rawUrl);
  }

  function createExternalLink(rawUrl, label, className) {
    const link = document.createElement("a");
    link.href = rawUrl;
    link.target = "_blank";
    link.rel = "noopener";
    if (className) link.className = className;
    link.textContent = label;
    return link;
  }

  window.CamaflixStreamRouter = Object.freeze({
    classify,
    resolve,
    isExternalFileHost,
    createExternalLink,
    openExternal(rawUrl) {
      const link = createExternalLink(rawUrl, "Open external media");
      link.click();
    }
  });
})();
