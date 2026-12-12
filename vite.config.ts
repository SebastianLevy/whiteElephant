/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // P2 (SPEC §0): offline install. 'prompt' never swaps code under a running party; App offers a Reload toast.
    VitePWA({
      registerType: 'prompt',
      injectRegister: false, // main.tsx registers (production builds only)
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'White Elephant',
        short_name: 'White Elephant',
        description: 'Run a white elephant gift swap: turns, steals, frozen gifts and the final swap, all on one screen.',
        lang: 'en',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#FBF7F0',
        theme_color: '#1F4237',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  base: './',
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
  },
})
