import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// VITE_BASE is set by the GitHub Pages workflow (e.g. /ChessHost/). Locally and on Vercel it stays '/'.
const base = process.env.VITE_BASE || '/'

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',            // a new version waits for the organiser to refresh, never reloads mid-event
      includeAssets: ['icons/apple-touch-icon.png', 'icons/favicon-48.png'],
      manifest: {
        name: 'ChessHost',
        short_name: 'ChessHost',
        description: 'Run chess tournaments online or over the board, with pairings, results and a built-in clock.',
        theme_color: '#131313',
        background_color: '#131313',
        display: 'standalone',
        orientation: 'any',
        start_url: base,
        scope: base,
        icons: [
          { src: `${base}icons/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: `${base}icons/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: `${base}icons/icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Chess clock', url: `${base}clock`, icons: [{ src: `${base}icons/icon-192.png`, sizes: '192x192' }] },
          { name: 'Tournaments', url: `${base}tournaments`, icons: [{ src: `${base}icons/icon-192.png`, sizes: '192x192' }] },
        ],
      },
      workbox: {
        navigateFallback: `${base}index.html`,           // every page route loads the app shell, online or not
        globPatterns: ['**/*.{js,css,html,png,svg,webp,woff2}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        globIgnores: ['certificates/**'],                // big certificate artwork: cached the first time it's used instead
        runtimeCaching: [
          { urlPattern: ({ url }: { url: URL }) => url.pathname.includes('/certificates/'), handler: 'CacheFirst', options: { cacheName: 'certificate-art', expiration: { maxEntries: 12 }, cacheableResponse: { statuses: [0, 200] } } },
          { urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i, handler: 'StaleWhileRevalidate', options: { cacheName: 'google-fonts-css' } },
          { urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i, handler: 'CacheFirst', options: { cacheName: 'google-fonts-files', expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 }, cacheableResponse: { statuses: [0, 200] } } },
        ],
      },
    }),
  ],
  server: { host: true },
})
