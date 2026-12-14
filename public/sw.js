/* NexOS service worker: instant cached app-shell startup plus task-reminder push notifications. */
const CACHE = 'nexos-shell-v541';
const PRECACHE_URLS = [
  '/',
  '/enterprise',
  '/enterprise.css?v=5.4.1',
  '/enterprise.js?v=5.4.1',
  '/style.css?v=5.4.1',
  '/design.css?v=5.4.1',
  '/lib/frontend/push-client.js?v=5.4.1',
  '/lib/frontend/adaptive.js?v=5.4.1',
  '/lib/frontend/focus-session.js?v=5.4.1',
  '/lib/frontend/onboarding.js?v=5.4.1',
  '/lib/frontend/attach.js?v=5.4.1',
  '/lib/frontend/chat-tasks.js?v=5.4.1',
  '/lib/frontend/habits.js?v=5.4.1',
  '/lib/frontend/workspace-context.js?v=5.4.1',
  '/lib/frontend/derail.js?v=5.4.1',
  '/lib/frontend/study.js?v=5.4.1',
  '/app.js?v=5.4.1',
  '/lib/frontend/ui.js?v=5.4.1',
  '/manifest.json?v=5.4.1',
  '/docs/icons/favicon.svg',
  '/docs/icons/favicon.ico',
  '/docs/icons/favicon-16x16.png',
  '/docs/icons/favicon-32x32.png',
  '/docs/icons/apple-touch-icon.png',
  '/docs/icons/nexos-icon-192.png',
  '/docs/icons/nexos-icon-512.png',
  '/docs/icons/nexos-icon-maskable-512.png',
];
const APP_SHELL_ROUTES = new Set(['/', '/classic', '/classic/', '/enterprise', '/enterprise/', '/enterprise.html']);
const CACHE_FIRST_ASSETS = new Set(PRECACHE_URLS.filter((url) => url !== '/' && url !== '/enterprise'));

async function cacheSuccessfulResponse(request, response) {
  if (!response || !response.ok || response.type !== 'basic') return response;
  const cache = await caches.open(CACHE);
  await cache.put(request, response.clone());
  return response;
}

self.addEventListener('install', (event) => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  // Best-effort precache: bypass stale HTTP disk caches so shell upgrades install fresh bytes.
  await Promise.all(PRECACHE_URLS.map(async (url) => {
    try {
      const response = await fetch(new Request(url, { cache: 'reload' }));
      if (response && response.ok && response.type === 'basic') await cache.put(url, response);
    } catch (_) {}
  }));
  await self.skipWaiting();
})()));

self.addEventListener('activate', (event) => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter((key) => key.startsWith('nexos-shell-') && key !== CACHE).map((key) => caches.delete(key)));
  await self.clients.claim();
})()));

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Never cache authentication, workspace, AI, or notification API responses.
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate' && APP_SHELL_ROUTES.has(url.pathname)) {
    // Return the installed app shell immediately; refresh its HTML quietly for the next launch.
    const refresh = fetch(req, { cache: 'no-cache' }).then((response) => cacheSuccessfulResponse(req, response));
    event.waitUntil(refresh.then(() => undefined).catch(() => undefined));
    event.respondWith((async () => {
      const entRoute = url.pathname === '/enterprise' || url.pathname === '/enterprise/';
      const shellKey = entRoute ? '/enterprise' : '/';
      const cached = await caches.match(req) || await caches.match(shellKey);
      if (cached) return cached;
      try { return await refresh; }
      catch (error) {
        const fallback = await caches.match(shellKey);
        if (fallback) return fallback;
        throw error;
      }
    })());
    return;
  }

  // Static assets (including versioned JS/CSS) are served from cache before the network.
  if (CACHE_FIRST_ASSETS.has(url.pathname + url.search)) {
    event.respondWith((async () => {
      const cached = await caches.match(req);
      if (cached) return cached;
      const response = await fetch(req);
      return cacheSuccessfulResponse(req, response);
    })());
    return;
  }

  // Other same-origin resources retain the previous network-first/offline-fallback behaviour.
  event.respondWith((async () => {
    try {
      const response = await fetch(req);
      return await cacheSuccessfulResponse(req, response);
    } catch (error) {
      const fallback = await caches.match(req) || (req.mode === 'navigate' ? await caches.match('/') : null);
      if (fallback) return fallback;
      throw error;
    }
  })());
});

self.addEventListener('push', (event) => {
  let data = {}; try { data = event.data ? event.data.json() : {}; } catch (_) {}
  const title = typeof data.title === 'string' ? data.title : 'NexOS reminder';
  const body = typeof data.body === 'string' ? data.body : 'You have an update in NexOS.';
  const target = typeof data.url === 'string' && /^\/(?!\/)/.test(data.url) ? data.url : '/';
  event.waitUntil(self.registration.showNotification(title, { body, icon: '/docs/icons/nexos-icon-192.png', badge: '/docs/icons/nexos-icon-192.png', tag: typeof data.tag === 'string' ? data.tag : 'nexos-notification', data: { url: target, taskId: data.taskId || null }, renotify: false }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const relativeUrl = event.notification.data && event.notification.data.url;
  const target = new URL(typeof relativeUrl === 'string' && /^\/(?!\/)/.test(relativeUrl) ? relativeUrl : '/', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
        if ('navigate' in client && client.url !== target) await client.navigate(target);
        await client.focus();
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});
