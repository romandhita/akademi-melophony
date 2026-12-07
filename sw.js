/**
 * ============================================================================
 * AKADEMI MELOPHONY — SERVICE WORKER PWA (PAKET 2)
 * Lokasi file di repo: sw.js (di folder paling luar / root)
 *
 * Memungkinkan Akademi Melophony di-install ke Layar Utama HP (Android/iOS)
 * seperti aplikasi asli, sambil selalu mengambil data terbaru (network-first)
 * agar sinkronisasi Supabase Real-Time antar HP tetap instan.
 * ============================================================================
 */

const CACHE_NAME = 'melophony-pwa-v1';
const CORE_ASSETS = ['/', '/index.html', '/manifest.json', '/icon.svg'];

// Tahap Install: simpan aset dasar
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

// Tahap Activate: bersihkan cache versi lama
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// Tahap Fetch: Network-First (selalu utamakan data terbaru, fallback cache jika offline)
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = req.url;

  // Jangan pernah cache request selain GET, API Gemini, atau Supabase Real-Time
  if (
    req.method !== 'GET' ||
    url.includes('/api/') ||
    url.includes('/.netlify/functions/') ||
    url.includes('supabase.co')
  ) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((networkRes) => {
        if (networkRes && networkRes.status === 200 && url.startsWith(self.location.origin)) {
          const cloned = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, cloned)).catch(() => {});
        }
        return networkRes;
      })
      .catch(() => caches.match(req))
  );
});
