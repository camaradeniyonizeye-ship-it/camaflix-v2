const SHELL_CACHE = "camaflix-shell-v6";
const RUNTIME_CACHE = "camaflix-runtime-v6";
const OFFLINE_URL = "/offline.html";
const APP_SHELL = [
  "/index.html",
  "/movies.html",
  "/series.html",
  "/watch.html",
  "/vip.html",
  "/refer.html",
  "/about.html",
  "/privacy.html",
  "/terms.html",
  "/dmca.html",
  "/admin.html",
  "/offline.html",
  "/css/style.css",
  "/js/config.js",
  "/js/nav.js",
  "/js/atmosphere.js",
  "/js/api.js",
  "/js/trailer.js",
  "/js/comments.js",
  "/js/app.js",
  "/js/player.js",
  "/js/stream-router.js",
  "/js/admin.js",
  "/manifest.json",
  "/assets/social-card.jpg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => Promise.all(APP_SHELL.map((path) => cache.add(path).catch(() => undefined))))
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

function emptyCatalogResponse() {
  return new Response(JSON.stringify({ movies: [], series: [], titles: [], abasobanuzi: [], interpreters: [] }), {
    status: 200,
    headers: { "Content-Type": "application/json" }
  });
}

async function catalogResponse(request, event) {
  try {
    const cache = await caches.open(RUNTIME_CACHE);
    const cached = await cache.match(request);
    const network = fetch(event.request).then(async (response) => {
      if (response.ok) {
        await cache.put(request, response.clone()).catch(() => undefined);
      }
      return response;
    });
    if (cached) {
      event.waitUntil(network.catch(() => undefined));
      return cached;
    }
    return await network;
  } catch (error) {
    return emptyCatalogResponse();
  }
}

async function offlineResponse(request) {
  if (request.mode === "navigate") {
    const cached = await caches.match(OFFLINE_URL).catch(() => undefined);
    if (cached) return cached;
    try {
      const response = await fetch(OFFLINE_URL);
      if (response.ok) return response;
    } catch (error) {
      return new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
  }
  return new Response("Service unavailable", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

async function shellResponse(request, event) {
  const navigation = request.mode === "navigate";
  if (!navigation) {
    const cached = await caches.match(request, { ignoreSearch: true }).catch(() => undefined);
    if (cached) return cached;
  }
  try {
    const response = await fetch(event.request);
    if (response.ok) {
      const cache = await caches.open(SHELL_CACHE);
      await cache.put(request, response.clone()).catch(() => undefined);
    }
    return response;
  } catch (error) {
    const cached = await caches.match(request, { ignoreSearch: true }).catch(() => undefined);
    if (cached) return cached;
    return fetch(event.request).catch(() => offlineResponse(request));
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith("/data/catalog.json")) {
    event.respondWith(catalogResponse(request, event).catch(() => emptyCatalogResponse()));
    return;
  }
  event.respondWith(shellResponse(request, event).catch(() => offlineResponse(request)));
});
