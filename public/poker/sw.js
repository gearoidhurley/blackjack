// Offline support for the poker trainer. It works like blackjack's ../sw.js, but
// keeps its own copies, so that each app can be installed and updated alone.
//
//  - The page: try the network first (so you get updates), and use the saved
//    copy when you're offline.
//  - Built files (named after their contents, so they never change) and icons:
//    use the saved copy if there is one, otherwise fetch and save it.
const CACHE = 'poker-v1';

/** Saves everything a page needs, so that it opens offline from then on. */
async function savePage(cache, response) {
  const html = await response.clone().text();
  const linked = [...html.matchAll(/(?:src|href)="(\.\.?\/[^"]+)"/g)].map((m) => m[1]);
  const save = async (url) => (await cache.match(url)) ?? (await cache.add(url), await cache.match(url));
  for (const script of linked.filter((url) => url.endsWith('.js'))) {
    // The coach runs in a worker, which the page only loads when it is needed.
    const code = await (await save(script)).clone().text();
    for (const m of code.matchAll(/coach\.worker-[\w-]+\.js/g)) linked.push(`../assets/${m[0]}`);
  }
  await Promise.all([...new Set(linked)].map(save));
  // Last, so that a saved page always has all its files.
  await cache.put('./', response);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      await savePage(await caches.open(CACHE), await fetch('./', { cache: 'no-cache' }));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith('poker-') && name !== CACHE) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    const answer = (async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request);
        // If a file fails to save, the older page and its files stay as they were.
        if (response.ok) event.waitUntil(savePage(cache, response.clone()).catch(() => {}));
        return response;
      } catch {
        return (await cache.match('./')) ?? Response.error();
      }
    })();
    // Keeps the event open until the line above has asked for more time.
    event.waitUntil(answer.catch(() => {}));
    event.respondWith(answer);
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const saved = await cache.match(request);
      if (saved) return saved;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    })(),
  );
});
