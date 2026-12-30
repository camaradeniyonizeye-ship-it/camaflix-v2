const SHELL_CACHE = "camaflix-shell-v4";
const RUNTIME_CACHE = "camaflix-runtime-v4";
const APP_SHELL = [
  "./",
  "./index.html",
  "./movies.html",
  "./series.html",
  "./watch.html",
  "./vip.html",
  "./refer.html",
  "./about.html",
  "./privacy.html",
  "./terms.html",
  "./dmca.html",
  "./admin.html",
  "./offline.html",
  "./css/style.css",
  "./js/config.js",
  "./js/nav.js",
  "./js/atmosphere.js",
  "./js/api.js",
  "./js/trailer.js",
  "./js/comments.js",
  "./js/app.js",
  "./js/player.js",
  "./js/stream-router.js",
  "./js/admin.js",
  "./manifest.json",
  "./assets/social-card.jpg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key !== SHELL_CACHE && key !== RUNTIME_CACHE)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function catalogResponse(request, event) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request).then((response) => {
    if (!response.ok) return response;
    return cache.put(request, response.clone()).then(() => response);
  });
  if (cached) {
    event.waitUntil(network.catch(() => undefined));
    return cached;
  }
  try {
    return await network;
  } catch (error) {
    return new Response(JSON.stringify({ movies: [], series: [], titles: [], abasobanuzi: [], interpreters: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  }
}

async function shellResponse(request) {
  const cached = await caches.match(request, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(SHELL_CACHE);
      await cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    if (request.mode === "navigate") {
      const offline = await caches.match("./offline.html");
      if (offline) return offline;
    }
    return Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith("/data/catalog.json")) {
    event.respondWith(catalogResponse(request, event));
    return;
  }
  event.respondWith(shellResponse(request));
});
