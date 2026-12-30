import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { liveRelay } from './server/live/relay.js';

// The account server (server/, port 8787) is reached through /api on the same origin,
// so its cookies and same-origin checks just work. Keep the browser's Host header.
const api = { '/api': { target: 'http://127.0.0.1:8787', changeOrigin: false, xfwd: true } };

// The hub and each game have their own paths (/, /pore-perfect, /privacy...), so files
// are served from the site root. Hosts must send unknown paths to index.html (the account
// server does; wrangler.jsonc, vercel.json and public/.htaccess cover common hosts).
export default defineConfig({
  base: '/',
  plugins: [react(), liveRelay()],
  server: {
    host: true,
    proxy: api,
  },
  preview: {
    host: true,
    proxy: api,
  },
  build: {
    // also iPhones that stopped getting updates: the usual setting leaves out everything before iOS 16.4
    target: ['es2020', 'safari15', 'ios15', 'chrome100', 'firefox100'],
    chunkSizeWarningLimit: 2000,
  },
});
