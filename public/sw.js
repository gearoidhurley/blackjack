// Offline support (a "service worker": a small script the browser keeps
// running for this site, which can answer requests from a saved copy).
//
//  - The page itself: try the network first (so you get updates), and use the
//    saved copy when you're offline.
//  - Built files (assets/…, named after their contents, so they never change),
//    card pictures and icons: use the saved copy if there is one, otherwise
//    fetch and save it.
//
// When installed it saves the page and everything the page loads straight
// away, so the app works offline from then on.
const CACHE = 'blackjack-v2';

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const response = await fetch('./', { cache: 'no-cache' });
      const html = await response.clone().text();
      await cache.put('./', response);
      // Everything the page links to: scripts, styles, icons, manifest.
      const linked = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1]);
      // Files the code loads later (e.g. the simulator's background worker).
      for (const script of linked.filter((url) => url.endsWith('.js'))) {
        try {
          const code = await (await fetch(script)).text();
          for (const m of code.matchAll(/[\w-]+\.worker-[\w-]+\.js/g)) linked.push(`./assets/${m[0]}`);
        } catch {
          // Offline during install: these get saved the first time they're used instead.
        }
      }
      const cards = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'].flatMap((rank) =>
        ['clubs', 'diamonds', 'hearts', 'spades'].map((suit) => `./cards/traditional/${rank}-${suit}.svg`),
      );
      await Promise.allSettled([...new Set([...linked, './manifest.webmanifest', ...cards])].map((url) => cache.add(url)));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Only its own old copies: other apps on this address keep theirs here too.
      for (const name of await caches.keys()) if (name.startsWith('blackjack-') && name !== CACHE) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // The poker trainer has its own offline script (poker/sw.js). Until that takes
    // over, on the first visit, save its page separately from this one.
    const page = new URL(request.url).pathname.includes('/poker/') ? './poker/' : './';
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const response = await fetch(request);
          if (response.ok) await cache.put(page, response.clone());
          return response;
        } catch {
          return (await cache.match(page)) ?? Response.error();
        }
      })(),
    );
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
