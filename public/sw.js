/* Populated by the production build. Never cache the Vite development server. */
const VERSION = "__BUILD_VERSION__";
const ASSETS = /* __PRECACHE_ASSETS__ */ [];
const PREFIX = `pixel-beads:${encodeURIComponent(self.registration.scope)}:`;
const CACHE_NAME = PREFIX + VERSION;
const APP_SHELL = new URL('./index.html', self.registration.scope).href;
const URLS = new Set(ASSETS.map(asset => new URL(asset.url, self.registration.scope).href));

function activeCacheName() {
  if (!self.registration.active) return Promise.resolve(null);
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => { channel.port1.close(); resolve(null); }, 1500);
    channel.port1.onmessage = event => {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(typeof event.data === 'string' && event.data.startsWith(PREFIX) ? event.data : null);
    };
    self.registration.active.postMessage({ type: 'PIXEL_BEADS_CACHE_NAME' }, [channel.port2]);
  });
}

async function installBundle() {
  if (!ASSETS.length) throw new Error('Offline cache requires a production build.');
  const cache = await caches.open(CACHE_NAME);
  try {
    // Verify downloaded bytes before installing, including lazy conversion workers.
    // A partial or inconsistent deployment leaves the previous version untouched.
    await Promise.all(ASSETS.map(async asset => {
      const url = new URL(asset.url, self.registration.scope).href;
      const response = await fetch(new Request(url, { cache: 'reload', credentials: 'same-origin' }));
      if (!response.ok) throw new Error(`Precache failed: ${asset.url}`);
      const bytes = await response.clone().arrayBuffer();
      const hash = await crypto.subtle.digest('SHA-256', bytes);
      const revision = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
      if (revision !== asset.revision) throw new Error(`Precache integrity failed: ${asset.url}`);
      await cache.put(url, response);
    }));
    // Repeated deployments while a tab stays open retain just its active bundle
    // and this newest complete bundle. Unknown older worker versions are kept.
    const active = await activeCacheName();
    if (active) {
      const names = await caches.keys();
      await Promise.all(names.filter(name => name.startsWith(PREFIX) && name !== CACHE_NAME && name !== active).map(name => caches.delete(name)));
    }
  } catch (error) {
    await caches.delete(CACHE_NAME);
    throw error;
  }
}

self.addEventListener('install', event => {
  // Deliberately do not skipWaiting: existing tabs keep a consistent old bundle.
  event.waitUntil(installBundle());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(PREFIX) && name !== CACHE_NAME).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'PIXEL_BEADS_CACHE_NAME') event.ports[0]?.postMessage(CACHE_NAME);
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const requestURL = url.origin + url.pathname;
  const shellNavigation = event.request.mode === 'navigate' && (url.pathname === scope.pathname || requestURL === APP_SHELL);
  if (!shellNavigation && !URLS.has(requestURL)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(shellNavigation ? APP_SHELL : requestURL);
    if (cached) return cached;
    return fetch(event.request);
  })());
});
