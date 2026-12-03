import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// BASE_PATH: subpasta onde o app é publicado (ex.: /silver-bullet/ no GitHub Pages). Local: raiz.
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  plugins: [
    VitePWA({
      // "prompt": a versão nova só entra quando o usuário aceita (nada some no meio do uso).
      registerType: 'prompt',
      pwaAssets: { config: true, overrideManifestIcons: true },
      manifest: {
        name: 'Bullet Journal',
        short_name: 'Bullet Journal',
        description: 'Bullet journal minimalista com entrada rápida: tarefas, eventos e notas.',
        lang: 'pt-BR',
        start_url: base,
        scope: base,
        id: base,
        display: 'standalone',
        orientation: 'any',
        background_color: '#EDE8DF',
        theme_color: '#EDE8DF',
        categories: ['productivity', 'lifestyle'],
      },
      workbox: {
        // Sem "webmanifest": o plugin já inclui o manifest; repetir faz o Workbox recusar a lista inteira.
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
        navigateFallback: `${base}index.html`,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'google-fonts-css' },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.gstatic.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-files',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: { enabled: false },
      // PWA_DEBUG=1 npm run build → service worker com logs do Workbox no console.
      mode: process.env.PWA_DEBUG ? 'development' : 'production',
    }),
  ],
});
