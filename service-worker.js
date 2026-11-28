const CACHE_NAME = 'quickserve-shell-v1';
const APP_SHELL = [
    './',
    './index.html',
    './style.css',
    './script.js',
    './manifest.webmanifest',
    './icon.svg',
    './apple-touch-icon.png',
    './icon-192.png',
    './icon-512.png',
    './Images/Bola-Bola.jpg',
    './Images/Chicken.webp',
    './Images/Lumpia.jpg',
    './Images/Ngohiong.jpg',
    './Images/Rice.png',
    './Images/Siomai.webp',
    './Images/SoftDrinks.png'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(APP_SHELL))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys
                    .filter((key) => key.startsWith('quickserve-shell-') && key !== CACHE_NAME)
                    .map((key) => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const request = event.request;
    const url = new URL(request.url);

    if (request.method !== 'GET' || url.origin !== self.location.origin) {
        return;
    }

    if (url.pathname.endsWith('/api.php')) {
        return;
    }

    if (request.mode === 'navigate') {
        event.respondWith(
            fetch(request)
                .then((response) => {
                    if (response.ok) {
                        return caches.open(CACHE_NAME)
                            .then((cache) => cache.put(request, response.clone()))
                            .then(() => response)
                            .catch((error) => {
                                console.error('QuickServe page could not be cached:', error);
                                return response;
                            });
                    }
                    return response;
                })
                .catch(async () => {
                    const cachedPage = await caches.match(request);
                    return cachedPage || caches.match(new URL('./index.html', self.registration.scope));
                })
        );
        return;
    }

    event.respondWith(
        caches.match(request).then((cachedResponse) => {
            if (cachedResponse) {
                return cachedResponse;
            }

            return fetch(request).then((response) => {
                if (response.ok) {
                    return caches.open(CACHE_NAME)
                        .then((cache) => cache.put(request, response.clone()))
                        .then(() => response)
                        .catch((error) => {
                            console.error('QuickServe resource could not be cached:', error);
                            return response;
                        });
                }
                return response;
            });
        })
    );
});
