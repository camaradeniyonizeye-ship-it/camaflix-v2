(function () {
  const siteUrl = "https://camaflixfilms.example";
  const config = {
    SITE_URL: siteUrl,
    siteUrl,
    MEDIA_CDN_URL: "",
    POSTER_SUBDOMAIN_URL: "https://kohvdhjxcvqihvyfgodw.supabase.co",
    POSTER_TARGET_WIDTH: 600,
    POSTER_AVIF_QUALITY: 0.78,
    POSTER_BUCKET: "posters bucket",
    DEFAULT_SOCIAL_IMAGE: `${siteUrl}/assets/social-card.jpg`,
    SOCIAL_LINKS: {
      youtube: "https://www.youtube.com/@camaflixfilms",
      tiktok: "https://www.tiktok.com/@camaflixfilms",
      instagram: "https://www.instagram.com/camaflixfilms",
      facebook: "https://www.facebook.com/profile.php?id=61597932929253",
      whatsappChannel: "https://whatsapp.com/channel/0029Vb9BtmLHQbS4UHSUlu0b",
      whatsapp: "https://wa.me/250798373539",
      telegram: "https://t.me/camaflixmovie",
      phone: "+250798373539",
      phoneDisplay: "+250 798 373 539"
    },
    supabase: {
      url: "https://kohvdhjxcvqihvyfgodw.supabase.co",
      anonKey: "sb_publishable_Ez6mjEaJctfGOr783XC_Gg_a-yKaKgB"
    },
    tables: {
      movies: "movies",
      series: "series",
      episodes: "episodes",
      dubbers: "dubbers",
      profiles: "profiles",
      referrals: "referrals",
      COMMENTS: "comments"
    },
    mirrors: [
      { id: "movie-mirror-1", type: "movie", label: "Mirror 1", field: "video_url" },
      { id: "movie-mirror-2", type: "movie", label: "Mirror 2", field: "video_url_2" },
      { id: "series-mirror-1", type: "series", label: "Mirror 1", field: "video_url" },
      { id: "series-mirror-2", type: "series", label: "Mirror 2", field: "video_url_2" }
    ],
    cacheTTL: 6 * 60 * 60 * 1000,
    commentCacheTTL: 5 * 60 * 1000,
    commentCacheKey: "camaflix.comments.v1",
    cacheKey: "camaflix.catalog.v2",
    continueWatchingKey: "camaflix.continue-watching.v1",
    watchlistKey: "camaflix.watchlist.v1",
    dataSaverKey: "camaflix.data-saver",
    theaterModeKey: "camaflix.theater-mode",
    tvModeKey: "camaflix.tv-mode"
  };

  function absoluteUrl(url) {
    const configured = config.SITE_URL || config.siteUrl || window.location.origin;
    const base = `${String(configured).replace(/\/+$/, "")}/`;
    try {
      return new URL(url, base).toString();
    } catch (error) {
      return "";
    }
  }

  window.CamaflixResolvePoster = function (url) {
    const raw = String(url || "").trim();
    if (!raw) return "";
    if (/^https?:\/\//i.test(raw)) return raw;
    if (raw.startsWith("//")) return `https:${raw}`;
    const subdomain = String(config.POSTER_SUBDOMAIN_URL || "").replace(/\/+$/, "");
    if (!subdomain) return raw;
    return `${subdomain}/${raw.replace(/^\/+/, "")}`;
  };

  window.CamaflixSocialThumb = function (posterUrl) {
    const fallback = config.DEFAULT_SOCIAL_IMAGE;
    const resolved = window.CamaflixResolvePoster(posterUrl);
    if (!resolved) return fallback;
    const clean = resolved.split(/[?#]/)[0].toLowerCase();
    if (clean.endsWith(".avif")) {
      const card = resolved.replace(/\.avif(?=[?#]|$)/i, "-og.jpg");
      return absoluteUrl(card) || fallback;
    }
    if (clean.endsWith("-og.jpg")) return absoluteUrl(resolved) || fallback;
    return fallback;
  };

  config.TABLES = config.tables;
  window.CAMAFLIX_CONFIG = Object.freeze(config);
})();
