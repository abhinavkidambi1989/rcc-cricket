// Minimal service worker so the app can be installed to a home screen.
// It always goes to the network, so members never see a stale version.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
