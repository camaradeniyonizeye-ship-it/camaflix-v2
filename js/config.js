(function () {
  const config = {
    siteUrl: "https://camaflixfilms.example",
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
    tvModeKey: "camaflix.tv-mode"
  };

  window.CAMAFLIX_CONFIG = Object.freeze(config);
})();
