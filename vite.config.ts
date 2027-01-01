import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

/** Modes that play duels against a server on this computer. */
const DUEL_MODES = ['duels', 'duels-test'];

export default defineConfig(async ({ mode }) => ({
  plugins: [
    // Loaded only when needed, because it starts a database.
    DUEL_MODES.includes(mode) &&
      (await import('./supabase/local/duelServer.ts')).duelServer({
        isTest: mode === 'duels-test',
      }),
    react(),
    tailwindcss(),
    VitePWA({
      // A new version waits until `src/updates.ts` lets it start, so it never reloads mid-game.
      registerType: 'prompt',
      injectRegister: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,json,woff2,png,svg,webp}'],
        importScripts: ['refresh-old-apps.js'],
        // The browser keeps it together with the service worker.
        globIgnores: ['refresh-old-apps.js'],
      },
      manifest: {
        id: '/',
        name: 'Wordfish',
        short_name: 'Wordfish',
        description: 'A word game that reviews every guess you make.',
        display: 'standalone',
        theme_color: '#06132D',
        background_color: '#06132D',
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
}));
