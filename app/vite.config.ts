import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/** The published app may only talk to its own address, so nothing can be loaded from a CDN by accident. */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
].join('; ');

const contentSecurityPolicy: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
};

// `npm run publish-test` builds a second app, with its own name and address.
const base = process.env.APP_BASE ?? '/music-timeline/';
const name = process.env.APP_NAME ?? 'Mecoster';

export default defineConfig({
  base,
  build: { target: 'es2022' },
  plugins: [
    contentSecurityPolicy,
    VitePWA({
      // The user chooses when to update, because updating reloads the app.
      registerType: 'prompt',
      manifest: {
        name,
        short_name: name,
        description: 'Scan a card, hear a song, place it in your timeline.',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F3EBDD',
        theme_color: '#F3EBDD',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{html,js,css,json,wasm,woff2,png}'],
        clientsClaim: true,
      },
    }),
  ],
});
