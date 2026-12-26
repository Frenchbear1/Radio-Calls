import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const day = 86_400

export default defineConfig({
  build: { target: 'es2022', chunkSizeWarningLimit: 1100 },
  plugins: [
    react(),
    VitePWA({
      // The page asks before swapping versions, so nobody is reloaded mid-call.
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: '/', name: 'Radio Calls', short_name: 'Radio Calls', description: 'Practice aviation radio calls out loud, on the chart.',
        start_url: '/', scope: '/', display: 'standalone', orientation: 'any', background_color: '#f3f5ec', theme_color: '#f3f5ec', categories: ['education', 'navigation'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [{ name: 'Drills', url: '/#/drills' }, { name: 'Scenarios', url: '/#/scenarios' }],
      },
      workbox: {
        globPatterns: ['index.html', 'assets/*.{js,css}', 'assets/*latin-{400,700,wght}-normal*.woff2', 'icons/*.{svg,png}'],
        maximumFileSizeToCacheInBytes: 4_000_000,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          // Voice clips never change under a given name. Range support lets Safari play them from the cache.
          // The list of clips grows with each release: ask for the newest, keep the last one for offline.
          { urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname === '/voice/manifest.json', handler: 'NetworkFirst', options: { cacheName: 'voice-list', networkTimeoutSeconds: 4, matchOptions: { ignoreSearch: true }, cacheableResponse: { statuses: [200] } } },
          { urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/voice/'), handler: 'CacheFirst',
            options: { cacheName: 'voice', rangeRequests: true, cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 4000, purgeOnQuotaError: true } } },
          { urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/data/'), handler: 'StaleWhileRevalidate', options: { cacheName: 'data', cacheableResponse: { statuses: [200] } } },
          // Chart tiles you've already looked at. FAA charts change every 56 days.
          { urlPattern: ({ url }) => url.hostname.endsWith('arcgis.com') || url.hostname.endsWith('arcgisonline.com'), handler: 'StaleWhileRevalidate',
            options: { cacheName: 'charts', cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 1500, maxAgeSeconds: 56 * day, purgeOnQuotaError: true } } },
        ],
      },
    }),
  ],
})
