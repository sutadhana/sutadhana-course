/* Offline support: always try the network first (so updates show at once),
   and fall back to the saved copy when there is no connection. */
const CACHE = "sutadhana-v11";
const SHELL = ["./", "index.html", "css/app.css", "js/app.js", "js/fsrs.js", "js/account.js", "js/mouth.js", "manifest.webmanifest",
  "assets/icon.svg", "assets/icon-192.png", "assets/apple-touch-icon.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === location.origin;
  const fonts = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!sameOrigin && !fonts) return;
  if (/\.mp4$/.test(url.pathname)) return;
  if (req.headers.has("range")) return;   // a recording streaming while it plays: the browser fetches its pieces itself   // the tour video streams; not kept offline
  if (/\/version\.json$/.test(url.pathname)) return;   // the update check must see the live site, never a saved copy
  // the page, its code and its data always ask the site whether they changed (the browser's own
  // 10-minute cache made the installed app keep showing an older version after an update)
  const fresh = sameOrigin && (req.mode === "navigate" || /(\/|\.html|\.js|\.css|\.json|\.webmanifest)$/.test(url.pathname));
  const get = !fresh ? fetch(req) : req.mode === "navigate" ? fetch(req.url, { cache: "no-cache", credentials: "same-origin" }) : fetch(req, { cache: "no-cache" });
  e.respondWith(
    get.then((res) => {
      if (res && (res.ok || res.type === "opaque")) {
        const copy = res.clone();
        // one saved copy of each file, always the newest: the ?v= in the address changes with every update
        caches.open(CACHE).then((c) => c.put(sameOrigin ? url.origin + url.pathname : req, copy));
      }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true })
      .then((hit) => hit || (req.mode === "navigate" ? caches.match("index.html") : undefined)))
  );
});
