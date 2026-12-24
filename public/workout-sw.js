// Lets a trainee open a running workout again without a connection. It keeps one screen, /offline, and the static files
// that screen needs. Both are the same for everyone: pages, answers and pictures of an account are never kept here. The
// workout itself is read by that screen from this device's storage (src/lib/device.ts).
//
// The network always comes first, so nothing old is shown while there is a connection. Every workout opened online
// replaces the kept screen, so it does not outlive a new version of the application for long.
// To retire it: replace this file with one that deletes the caches and calls registration.unregister().
const NAME = "or-offline-";
const SCREEN = "/offline";
const isStatic = (path) => path.startsWith("/_next/static/");
let turn = Promise.resolve();

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

async function keep(loaded) {
  // Without cookies: the screen cannot contain anything of the account.
  const response = await fetch(SCREEN, { credentials: "omit", cache: "no-store" });
  if (!response.ok || response.redirected) return;
  const html = await response.clone().text();
  const files = new Set([...html.matchAll(/\/_next\/static\/[^"'\\\s<>)]+/g)].map((m) => m[0]));
  for (const path of loaded) if (typeof path === "string" && isStatic(path)) files.add(path);
  const name = NAME + crypto.randomUUID();
  try {
    const cache = await caches.open(name);
    await cache.addAll(files);
    await cache.put(SCREEN, response);
  } catch (error) {
    await caches.delete(name);
    throw error;
  }
  for (const old of await caches.keys()) if (old.startsWith(NAME) && old !== name) await caches.delete(old);
}

self.addEventListener("message", (event) => {
  if (event.origin !== self.location.origin || !Array.isArray(event.data?.keep)) return;
  // One at a time. A failed attempt leaves the earlier screen in place.
  turn = turn.then(() => keep(event.data.keep)).catch(() => {});
  event.waitUntil(turn);
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const page = request.mode === "navigate";
  const url = new URL(request.url);
  if (request.method !== "GET" || (!page && !(url.origin === location.origin && isStatic(url.pathname)))) return;
  event.respondWith(fetch(request).catch(async (error) => {
    const kept = await caches.match(page ? SCREEN : request, { ignoreVary: true });
    if (kept) return kept;
    throw error;
  }));
});
