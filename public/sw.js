// Service worker de la caisse : garde la page de caisse et ses fichiers pour pouvoir ouvrir et vendre sans réseau.
// Réseau d'abord ; en cas de coupure, dernière copie connue. Les appels /api et les actions serveur ne sont jamais servis du cache.
const CACHE = "caisse-v1";
self.addEventListener("install", (e) => { self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  const utile = u.pathname.startsWith("/_next/static/") || u.pathname.startsWith("/app/caisse") || r.mode === "navigate" && u.pathname.startsWith("/app");
  if (!utile) return;
  e.respondWith(
    fetch(r).then((rep) => {
      if (rep.ok && !rep.redirected) { const copie = rep.clone(); caches.open(CACHE).then((c) => c.put(r, copie)); }
      return rep;
    }).catch(() => caches.match(r, { ignoreSearch: false }).then((c) => c || caches.match(r, { ignoreSearch: true })).then((c) => c || Response.error())),
  );
});
