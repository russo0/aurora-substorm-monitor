import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { HUXT_FORECAST_PAGE, HUXT_VIDEO_URL, getHuxtStatus } from './src/utils/huxtStatus.js';
import magnetometers from './api/magnetometers.js';

function magnetometerDevelopmentApi() {
  return {
    name: 'magnetometer-development-api',
    configureServer(server) {
      server.middlewares.use('/api/magnetometers', async (request, response) => {
        if (request.method !== 'GET') {
          response.writeHead(405, { Allow: 'GET' });
          response.end();
          return;
        }
        const adapter = {
          setHeader: (name, value) => response.setHeader(name, value),
          status(code) { response.statusCode = code; return this; },
          json(value) {
            response.setHeader('Content-Type', 'application/json; charset=utf-8');
            response.end(JSON.stringify(value));
          },
        };
        await magnetometers(request, adapter);
      });
    },
  };
}

function huxtStatusDevelopmentApi() {
  return {
    name: 'huxt-status-development-api',
    configureServer(server) {
      server.middlewares.use('/api/huxt-status', async (request, response) => {
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.setHeader('Cache-Control', 'no-store');

        if (request.method !== 'GET') {
          response.statusCode = 405;
          response.setHeader('Allow', 'GET');
          response.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }

        try {
          response.end(JSON.stringify(await getHuxtStatus()));
        } catch (error) {
          response.statusCode = 502;
          response.end(JSON.stringify({
            available: false,
            sourceUrl: HUXT_VIDEO_URL,
            forecastPage: HUXT_FORECAST_PAGE,
            checkedAt: new Date().toISOString(),
            error: error instanceof Error ? error.message : 'Unable to check the HUXt source',
          }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    huxtStatusDevelopmentApi(),
    magnetometerDevelopmentApi(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Monitor de Subtempestade de Aurora',
        short_name: 'Aurora Monitor',
        description: 'Dashboard para monitorar subtempestades de aurora ao vivo no Ártico.',
        lang: 'pt-BR',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#183153',
        theme_color: '#32FF8F',
        icons: [
          {
            src: '/icon-192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png'
          }
        ]
      },
      workbox: {
        clientsClaim: true,
        skipWaiting: true,
        cleanupOutdatedCaches: true,
        // Só o "casco" do app entra no precache. Imagens grandes (favicon,
        // og-image, logos) ficam de fora para não custar vários MB a cada
        // visitante; só os ícones do manifesto são mantidos.
        globPatterns: [
          '**/*.{js,css,html,webmanifest}',
          'icon-192.png',
          'icon-512.png'
        ],
        // As rotas /api/* nunca devem cair no index.html do service worker.
        navigateFallbackDenylist: [/^\/api\//],
        // Dados da NOAA e do Worker devem sempre vir da rede.
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/(?!app\.ivebeentolapland\.space).*$/,
            handler: 'NetworkOnly',
          }
        ]
      }
    })
  ]
});
