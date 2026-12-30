import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // A new version waits until the app is fully closed, so it never reloads mid-game.
      registerType: 'prompt',
      workbox: { globPatterns: ['**/*.{js,css,html,json,woff2,png,svg}'] },
      manifest: {
        id: '/',
        name: 'Wordfish',
        short_name: 'Wordfish',
        description: 'A word game that reviews every guess you make.',
        display: 'standalone',
        theme_color: '#10151C',
        background_color: '#10151C',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  test: { include: ['{src,scripts,supabase}/**/*.test.ts'] },
});
