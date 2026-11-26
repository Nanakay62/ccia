import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

function dynamicTenantManifestPlugin(): Plugin {
  const knownChurches: Record<string, { name: string; shortName: string; themeColor: string; logoUrl?: string }> = {
    'calvary-crystal': {
      name: 'Calvary Crystal Church',
      shortName: 'Calvary Crystal',
      themeColor: '#1e4620',
    },
    'grace-hq': {
      name: 'Grace Assembly International (HQ)',
      shortName: 'Grace HQ',
      themeColor: '#1E3A8A',
    },
    'grace-legon': {
      name: 'Grace Assembly — Legon Branch',
      shortName: 'Grace Legon',
      themeColor: '#0f4c81',
    },
  };

  return {
    name: 'dynamic-tenant-manifest',
    configureServer(server) {
      server.middlewares.use('/api/manifest', (req, res) => {
        const url = new URL(req.url || '/', 'http://localhost');
        const slug = (url.searchParams.get('slug') || 'calvary-crystal').toLowerCase();
        const tenant = knownChurches[slug] || {
          name: slug
            .split('-')
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' '),
          shortName: slug.slice(0, 12),
          themeColor: '#1E3A8A',
        };

        const manifest = {
          name: tenant.name,
          short_name: tenant.shortName,
          description: `${tenant.name} — Offline-first double-entry church accounting PWA`,
          start_url: `/c/${slug}`,
          scope: '/',
          display: 'standalone',
          theme_color: tenant.themeColor,
          background_color: '#ffffff',
          icons: [
            { src: tenant.logoUrl || '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: tenant.logoUrl || '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          ],
        };

        res.setHeader('Content-Type', 'application/manifest+json');
        res.end(JSON.stringify(manifest));
      });
    },
  };
}

export default defineConfig({
  worker: {
    format: 'es',
  },
  plugins: [
    dynamicTenantManifestPlugin(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'robots.txt', 'apple-touch-icon.png'],
      manifest: {
        name: 'Calvary Crystal Church Accounting',
        short_name: 'CalvaryCrystal',
        description: 'Offline-first double-entry accounting PWA for church financial administration',
        theme_color: '#1e3a8a',
        background_color: '#ffffff',
        display: 'standalone',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff2,wasm}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'source-sans-3-fonts-cache',
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 60 * 60 * 24 * 365, // 1 year offline cache
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^https:\/\/.*supabase\.co\/.*/i,
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
  server: {
    port: 3000,
  },
});
