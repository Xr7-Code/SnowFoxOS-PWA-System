// Service Worker: App-Shell und statische Dateien offline verfügbar machen.
// YouTube, Radio und externe Suchdienste brauchen weiterhin eine Verbindung.

const CACHE = "snowfox-shell-v1.0.1";
const PRECACHE = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/tokens.css",
  "css/base.css",
  "css/shell.css",
  "css/components.css",
  "css/apps.css",
  "js/main.js",
  "js/core/util.js",
  "js/core/store.js",
  "js/core/db.js",
  "js/core/theme.js",
  "js/core/ui.js",
  "js/core/icons.js",
  "js/core/router.js",
  "js/core/yt.js",
  "js/core/playlists.js",
  "js/core/player.js",
  "js/core/palette.js",
  "js/core/backup.js",
  "js/apps/index.js",
  "js/apps/helpers.js",
  "js/apps/home.js",
  "js/apps/music.js",
  "js/apps/videos.js",
  "js/apps/library.js",
  "js/apps/notes.js",
  "js/apps/tasks.js",
  "js/apps/focus.js",
  "js/apps/learn.js",
  "js/apps/reader.js",
  "js/apps/tools.js",
  "js/apps/vault.js",
  "js/apps/settings.js",
  "data/channels.js",
  "data/videos.js",
  "data/music.js",
  "data/decks.js",
  "data/tips.js",
  "assets/fonts/InterVariable.woff2",
  "assets/fonts/JetBrainsMono-Regular.woff2",
  "assets/fonts/JetBrainsMono-Medium.woff2",
  "assets/fonts/JetBrainsMono-Bold.woff2",
  "assets/img/fox.png",
  "assets/img/fox.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-192.png",
  "icons/icon-maskable-512.png",
  "icons/apple-touch-icon.png",
  "icons/favicon-16.png",
  "icons/favicon-32.png",
  "icons/favicon.ico",
  "icons/og.png",
  "icons/apps/home-96.png",
  "icons/apps/music-96.png",
  "icons/apps/videos-96.png",
  "icons/apps/library-96.png",
  "icons/apps/notes-96.png",
  "icons/apps/tasks-96.png",
  "icons/apps/focus-96.png",
  "icons/apps/learn-96.png",
  "icons/apps/reader-96.png",
  "icons/apps/tools-96.png",
  "icons/apps/vault-96.png",
  "icons/apps/settings-96.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      const results = await Promise.allSettled(PRECACHE.map((url) => cache.add(url)));
      const failed = PRECACHE.filter((_, index) => results[index].status === "rejected");
      if (failed.length) console.warn("[SnowFox SW] Nicht vorgeladen:", failed);
    })
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE);
          return (await cache.match(request)) || (await cache.match("index.html")) || (await cache.match("./"));
        })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      }).catch(async () => {
        const cache = await caches.open(CACHE);
        return (await cache.match(request)) || Response.error();
      });
    })
  );
});
