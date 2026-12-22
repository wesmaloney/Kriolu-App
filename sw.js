// Kriolu PWA Service Worker
// The app's version, MAJOR.MINOR.PATCH (see VERSIONING.md), and its build number. Every release bumps the build by one
// (it names this cache, so phones pick up the new files, and it is the Android app's versionCode); the version says what
// kind of change it was. Bump both with: node bump-version.js patch|minor|major
const APP_VERSION = '0.13.3';
const CACHE_NAME = 'kriolu-v209';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-180.png',
  './icon-64.png',
  './img/antonio.webp',
  './img/antonio-64.webp',
  // The answer sheet's pictures and the sound set, so lessons look and sound right offline from the first visit
  './img/poses/cheer.webp',
  './img/poses/encourage.webp',
  './sounds/correct.mp3',
  './sounds/wrong.mp3',
  './sounds/tap.mp3',
  './sounds/heart.mp3',
  './sounds/streak.mp3',
  './sounds/levelup.mp3',
  './sounds/complete.mp3',
  './sounds/badge.mp3',
];

// Install: cache the app shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    // Fetch each file past the HTTP cache so a new build never installs a stale
    // copy, and let a missing optional file (an image) fail without blocking the
    // update; only the page itself is required.
    caches.open(CACHE_NAME).then((cache) => Promise.all(APP_SHELL.map((url) =>
      fetch(new Request(url, { cache: 'reload' }))
        .then((resp) => { if (!resp.ok) throw new Error(url + ' ' + resp.status); return cache.put(url, resp); })
        .catch((err) => { if (url === './' || url === './index.html') throw err; })
    )))
  );
  self.skipWaiting();
});

// Activate: clean up old caches — but NEVER delete the TTS audio cache, which
// stores fetched ElevenLabs audio across app versions (each clip cost credits).
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== 'kriolu-tts-audio')
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

// Fetch strategy:
// - NEVER intercept API calls (Anthropic) — always go to network
// - App files: network-first so updates arrive, fall back to cache when offline
// - Fonts/CDN: cache-first since they rarely change
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Never cache or intercept API calls
  if (url.hostname.includes('anthropic.com')) return;
  if (url.hostname.includes('elevenlabs.io')) return;
  if (url.pathname.startsWith('/api/') || url.pathname.includes('/.netlify/')) return;   // voice and tutor: always live
  // Version probes from the page must reach the server untouched
  if (url.searchParams.has('probe')) return;
  // Video clips are fetched in byte ranges, which can't be cached: leave them to the browser
  if (event.request.headers.has('range')) return;

  // Only handle GET requests
  if (event.request.method !== 'GET') return;

  // Fonts and CDN assets: cache-first
  if (url.hostname.includes('fonts.googleapis.com') || url.hostname.includes('fonts.gstatic.com')) {
    event.respondWith(
      caches.match(event.request).then((cached) =>
        cached || fetch(event.request).then((resp) => {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          return resp;
        })
      )
    );
    return;
  }

  // App files: network-first, cache fallback (offline mode)
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(event.request, { cache: 'no-cache' })
        .then((resp) => {
          if (!resp.ok) return resp;
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          return resp;
        })
        .catch(() => caches.match(event.request).then((cached) =>
          // Offline: the page itself may fall back to the app shell; a script or image must not
          // (the app shell is HTML, and handing it to a <script> would only break it)
          cached || (event.request.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
    );
  }
});

// ── DAILY REMINDER NOTIFICATIONS ──
// The page posts a message telling the SW to show a reminder. Using the SW's
// registration.showNotification() makes this the phone's REAL notification
// (appears in the system tray), not an in-page popup.
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SHOW_REMINDER') {
    self.registration.showNotification(data.title || 'Kriolu 🌊', {
      body: data.body || 'Time to practice your Kriolu! 🇨🇻',
      icon: './icon-192.png',
      badge: './icon-192.png',
      tag: 'kriolu-daily-reminder',     // replaces any prior reminder (no stacking)
      renotify: true,
      vibrate: [120, 60, 120],
      data: { url: './' },
    });
  }
});

// Tapping the notification focuses or opens the app
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('./');
    })
  );
});
