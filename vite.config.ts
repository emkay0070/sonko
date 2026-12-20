import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';
import {type AppRoute, SITE_ORIGIN} from './src/seo/routeMeta.ts';
import {applyRouteSeoToHtml} from './src/seo/staticPrerender.ts';

interface SonkoBuildInfo {
  buildId: string;
  commitSha: string;
  builtAt: string;
}

function resolveSonkoBuildInfo(): SonkoBuildInfo {
  const builtAtDate = new Date();
  const builtAt = builtAtDate.toISOString();
  const compactStamp = builtAt
    .replace(/[-:]/g, '')
    .replace('T', '-')
    .slice(2, 15); // YYMMDD-HHMMSS

  let rawSha = String(
    process.env.VERCEL_GIT_COMMIT_SHA ||
      process.env.GITHUB_SHA ||
      ''
  ).trim();

  if (!rawSha) {
    try {
      rawSha = execSync('git rev-parse --short HEAD', {
        stdio: ['ignore', 'pipe', 'ignore'],
      })
        .toString('utf8')
        .trim();
    } catch {
      rawSha = '';
    }
  }

  const commitSha = rawSha ? rawSha.slice(0, 7) : 'local';
  const explicitBuildId = String(
    process.env.SONKO_BUILD_ID || process.env.VITE_BUILD_ID || ''
  ).trim();
  const deployId = String(process.env.VERCEL_DEPLOYMENT_ID || '').trim();
  const suffix = deployId ? deployId.slice(-6) : compactStamp;
  const buildId = explicitBuildId || `${commitSha}-${suffix}`;

  return {
    buildId,
    commitSha,
    builtAt,
  };
}

const STATIC_HTML_TARGETS: Array<{ route: AppRoute; fileName: string }> = [
  { route: '/', fileName: 'index.html' },
  { route: '/play', fileName: 'play.html' },
  { route: '/how-to-play', fileName: 'how-to-play.html' },
  { route: '/about', fileName: 'about.html' },
  { route: '/privacy', fileName: 'privacy.html' },
  { route: '/terms', fileName: 'terms.html' },
  { route: '/contact', fileName: 'contact.html' },
  { route: '/404', fileName: '404.html' },
];

export default defineConfig(() => {
  const buildInfo = resolveSonkoBuildInfo();

  return {
    define: {
      __SONKO_BUILD_INFO__: JSON.stringify(buildInfo),
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'inject-adsense-head-build',
        apply: 'build',
        transformIndexHtml(html: string): string {
          const clientId = String(
            process.env.ADSENSE_CLIENT_ID || process.env.VITE_ADSENSE_CLIENT_ID || ''
          ).trim();
          if (!/^ca-pub-\d{10,20}$/.test(clientId)) {
            return html;
          }
          if (
            html.includes('name="google-adsense-account"') ||
            html.includes('pagead2.googlesyndication.com/pagead/js/adsbygoogle.js')
          ) {
            return html;
          }
          const testAttr =
            String(process.env.ADSENSE_TEST_MODE || process.env.VITE_ADSENSE_TEST_MODE || '')
              .trim()
              .toLowerCase() === 'true'
              ? ' data-adbreak-test="on"'
              : '';
          const snippet = [
            `    <meta name="google-adsense-account" content="${clientId}" />`,
            `    <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}" crossorigin="anonymous"${testAttr}></script>`,
            `    <script>window.adsbygoogle=window.adsbygoogle||[];var adBreak=adConfig=function(o){window.adsbygoogle.push(o);};</script>`,
          ].join('\n');
          return html.replace('</head>', `${snippet}\n  </head>`);
        },
      },
      {
        name: 'prerender-static-routes',
        apply: 'build',
        writeBundle(): void {
          const distDir = path.resolve(__dirname, 'dist');
          const indexFile = path.join(distDir, 'index.html');
          if (!fs.existsSync(indexFile)) {
            return;
          }
          const baseHtml = fs.readFileSync(indexFile, 'utf8');
          const resolvedOrigin = (() => {
            const raw = String(process.env.SITE_URL || process.env.VITE_SITE_URL || '').trim();
            if (raw) {
              try {
                const u = new URL(raw);
                if (u.protocol === 'http:' || u.protocol === 'https:') {
                  return u.origin;
                }
              } catch {
                // ignore invalid SITE_URL
              }
            }
            return SITE_ORIGIN;
          })();

          for (const target of STATIC_HTML_TARGETS) {
            const html = applyRouteSeoToHtml(baseHtml, target.route, resolvedOrigin);
            fs.writeFileSync(path.join(distDir, target.fileName), html, 'utf8');
          }

          // Emit un-precached build metadata for live version comparison
          fs.writeFileSync(
            path.join(distDir, 'version.json'),
            JSON.stringify(buildInfo, null, 2) + '\n',
            'utf8'
          );
        },
      },
      VitePWA({
        registerType: 'prompt',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'Sonko — Ugandan Courtyard Hopscotch',
          short_name: 'Sonko',
          description:
            'Traditional Ugandan courtyard hopscotch of stone tossing, single-foot balance, and claiming houses on sunlit red earth.',
          theme_color: '#1F100B',
          background_color: '#1F100B',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          skipWaiting: false,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          dontCacheBustURLsMatching: /^assets\/[^/]+-[a-zA-Z0-9_-]{6,}\./,
          globPatterns: ['**/*.{js,css,html,ico,png,jpg,svg,woff,woff2,txt,mp3,ogg,wav}'],
          globIgnores: ['404.html', 'version.json', 'src/assets/**', 'assets/aistudio/**'],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/ws/,
            /^\/version\.json(\?|$)/i,
            /^\/ads\.txt(\?|$)/i,
            /^\/robots\.txt(\?|$)/i,
            /^\/sitemap\.xml(\?|$)/i,
            /^\/[^?]*\.[^/?]+(\?|$)/,
          ],
          runtimeCaching: [
            {
              urlPattern: /^\/src\/assets\/images\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'sonko-courtyard-images',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 90,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          // Disabled in dev because HMR WebSockets are off in AI Studio preview (production build retains full SW)
          enabled: false,
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
