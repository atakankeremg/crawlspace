import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  build: {
    chunkSizeWarningLimit: 600,
    // Third-party license notices, served next to the app (MIT/ISC dependencies require them).
    license: { fileName: 'third-party-licenses.md' },
    rolldownOptions: {
      output: {
        // Vendor code changes rarely; splitting it means an app update re-downloads ~130 KB, not 1 MB.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 30 },
            { name: 'firestore', test: /node_modules[\\/](@firebase[\\/](firestore|webchannel-wrapper)|re2js)[\\/]/, priority: 20 },
            { name: 'firebase', test: /node_modules[\\/](@firebase|firebase|idb|tslib)[\\/]/, priority: 10 },
          ],
        },
      },
    },
  },
  plugins: [
    react(),
    // The app shell is precached so Crawlspace opens with no signal at all.
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        id: '/',
        name: 'Crawlspace: offline field reports',
        short_name: 'Crawlspace',
        description: 'Turn rough site notes into complete work reports on-device with Gemini Nano. Works with no signal.',
        theme_color: '#14181d',
        background_color: '#f6f5f1',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        categories: ['business', 'productivity', 'utilities'],
        shortcuts: [
          { name: 'Quick note', short_name: 'Quick note', url: '/?quick=1', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
          { name: 'Jobs', short_name: 'Jobs', url: '/jobs', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
          { name: 'Follow-ups', short_name: 'Follow-ups', url: '/follow-ups', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
        ],
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Latin font files are precached so the app looks the same offline; other scripts load on demand.
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,webmanifest}', 'assets/*-latin-wght-normal-*.woff2', 'assets/*-latin-ext-wght-normal-*.woff2'],
        navigateFallback: '/index.html',
        // Firebase reserved paths (auth handler, init.json) must reach the network.
        navigateFallbackDenylist: [/^\/__\//],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
});
