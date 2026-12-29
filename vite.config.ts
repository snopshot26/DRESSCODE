import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    mode !== 'mobile' &&
      VitePWA({
        registerType: 'prompt',
        injectRegister: null,
        manifest: {
          name: 'DRESSCODE — My wardrobe',
          short_name: 'DRESSCODE',
          background_color: '#f8f6f0',
          theme_color: '#f8f6f0',
          lang: 'en',
          display: 'standalone',
          scope: '/',
          start_url: '/',
          icons: [
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/mask-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 4500000,
          globPatterns: [
            'cities.json',
            'regions.json',
            'baku.json',
            'licenses.txt',
            '**/*.{js,css,html,webp,woff2,png,svg,webmanifest}',
          ],
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: ({ request, url, sameOrigin }) =>
                sameOrigin &&
                !request.headers.has('x-dresscode-preload') &&
                (url.pathname.startsWith('/models/') || url.pathname.endsWith('.wasm')),
              handler: 'CacheFirst',
              options: { cacheName: 'dresscode-vision-v1', cacheableResponse: { statuses: [200] } },
            },
          ],
        },
      }),
  ],
  build: {
    outDir: mode === 'mobile' ? 'dist-native' : 'dist',
    target: 'es2020',
    reportCompressedSize: false,
    assetsInlineLimit: 1024,
  },
  worker: { format: 'es' },
  server: { host: '127.0.0.1', port: 5173, proxy: { '/api': 'http://127.0.0.1:4174' } },
}))
