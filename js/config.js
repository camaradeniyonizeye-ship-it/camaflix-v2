(function () {
  const config = {
    siteUrl: "https://camaflixfilms.example",
    MEDIA_CDN_URL: "",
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
      url: "https://YOUR-PROJECT-REF.supabase.co",
      anonKey: "YOUR_SUPABASE_ANON_KEY"
    },
    tables: {
      movies: "movies",
      series: "series",
      episodes: "episodes",
      profiles: "profiles",
      referrals: "referrals"
    },
    mirrors: [
      { id: "movie-mirror-1", type: "movie", label: "Mirror 1", field: "video_url" },
      { id: "movie-mirror-2", type: "movie", label: "Mirror 2", field: "video_url_2" },
      { id: "series-mirror-1", type: "series", label: "Mirror 1", field: "video_url" },
      { id: "series-mirror-2", type: "series", label: "Mirror 2", field: "video_url_2" }
    ],
    cacheTTL: 6 * 60 * 60 * 1000,
    cacheKey: "camaflix.catalog.v2",
    continueWatchingKey: "camaflix.continue-watching.v1",
    watchlistKey: "camaflix.watchlist.v1",
    dataSaverKey: "camaflix.data-saver",
    theaterModeKey: "camaflix.theater-mode",
    tvModeKey: "camaflix.tv-mode"
  };

  window.CAMAFLIX_CONFIG = Object.freeze(config);
})();
