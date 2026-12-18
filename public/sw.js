const VERSION = "moshimo-v6";
const SHELL = ["/", "/offline"];

async function precache() {
  const cache = await caches.open(VERSION);
  const assets = new Set();
  for (const path of SHELL) {
    try {
      const res = await fetch(path, { credentials: "same-origin" });
      if (!res.ok) continue;
      const html = await res.clone().text();
      await cache.put(path, res);
      for (const m of html.matchAll(/\/_next\/static\/[^"'\s)\\]+/g)) assets.add(m[0]);
    } catch {
      continue;
    }
  }
  await Promise.all(
    [...assets].map(async (a) => {
      try {
        const r = await fetch(a);
        if (r.ok) await cache.put(a, r);
      } catch {
        return;
      }
    }),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

const PRIVATE = /^\/(settings|admin|class|u\/|c\/|signin|library)/;

function cacheable(url) {
  if (url.origin !== self.location.origin) return false;
  if (PRIVATE.test(url.pathname)) return false;
  if (url.pathname.startsWith("/api/")) return false;
  if (url.pathname.startsWith("/api/auth") || url.pathname === "/api/me") return false;
  return true;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (!cacheable(url)) return;
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/_next/image") || /\.(woff2?|png|svg|ico)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(VERSION).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && req.mode === "navigate" && !url.pathname.startsWith("/w/")) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(async () => {
        const hit = await caches.match(req, { ignoreSearch: url.pathname === "/offline" });
        if (hit) return hit;
        if (req.mode === "navigate") {
          if (url.pathname === "/offline") return Response.error();
          const m = url.pathname.match(/^\/w\/([A-Za-z0-9_-]+)$/);
          return Response.redirect(m ? `/offline?w=${m[1]}` : "/offline", 302);
        }
        return Response.error();
      }),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "clear") {
    event.waitUntil(caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))));
    return;
  }
  if (data.type !== "cache-page" || typeof data.url !== "string") return;
  const url = new URL(data.url, self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(
    fetch(url.href, { credentials: "same-origin" })
      .then((res) => (res.ok ? caches.open(VERSION).then((c) => c.put(new Request(url.href), res)) : undefined))
      .catch(() => undefined),
  );
});
