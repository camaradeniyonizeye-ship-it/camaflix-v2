(function () {
  const externalHosts = ["mediafire.com", "google.com", "mega.nz"];
  const embedHosts = ["youtube.com", "youtu.be", "dailymotion.com", "vimeo.com", "vk.com", "ok.ru"];

  if (!window.CamaflixMediaResolver) {
    window.CamaflixMediaResolver = {
      resolve(rawUrl) {
        return rawUrl;
      }
    };
  }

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

  async function resolve(rawUrl, context) {
    const resolver = window.CamaflixMediaResolver;
    if (resolver && typeof resolver.resolve === "function") {
      const resolved = await resolver.resolve(rawUrl, context || {});
      return resolved || rawUrl;
    }
    return rawUrl;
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
