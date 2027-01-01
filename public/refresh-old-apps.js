// Runs in the service worker of every new version. Apps from before `src/updates.ts` wait until
// all their windows are closed, and can't be told to do anything else. So a new version that finds
// one of them doesn't wait: it takes over and loads the app again. Even during a game, but only
// once, and games are saved. All later versions decide for themselves when to update.

/** A text in the main script of every app that updates itself: `NOTE` in `src/updates.ts`. */
const MARK = 'wordfish-after-update';
/** An empty cache, which is still there if the browser stops this script for a moment. */
const FLAG = 'wordfish-refresh';

self.addEventListener('install', (event) => {
  event.waitUntil(
    takeOver().catch(() => {
      // Then the old app waits as before.
    }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(refresh());
});

async function takeOver() {
  if (!self.registration.active || !(await isOldAppSaved())) return;
  await caches.open(FLAG);
  // Only happens once the new version is downloaded.
  self.skipWaiting();
}

async function refresh() {
  if (!(await caches.delete(FLAG))) return;
  for (const page of await self.clients.matchAll({ type: 'window' })) {
    // Waiting for it would take forever, because pages load only after this.
    page.navigate(page.url).catch(() => {});
  }
}

/** Looks through the saved versions. Whatever is older than the running one is already deleted. */
async function isOldAppSaved() {
  for (const name of await caches.keys()) {
    if (!name.includes('precache')) continue;
    const cache = await caches.open(name);
    for (const request of await cache.keys()) {
      if (new URL(request.url).pathname !== '/index.html') continue;
      const page = await (await cache.match(request)).text();
      const [script] = page.match(/\/assets\/index-[\w-]+\.js/) ?? [];
      const saved = script && (await cache.match(script, { ignoreSearch: true }));
      // A version that is still being downloaded may not have its script yet.
      if (saved && !(await saved.text()).includes(MARK)) return true;
    }
  }
  return false;
}
