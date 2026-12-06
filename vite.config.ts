import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import sitemapPlugin from './sitemap.config';

// The cloud preview reaches the dev server through a proxied hostname.
// The current preview host is passed at start-up through
// `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS` (comma separated), so no VM
// hostname is hard-coded in this tracked file.
const extraAllowedHosts = (process.env.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS ?? '')
  .split(',')
  .map((host) => host.trim())
  .filter(Boolean);

export default defineConfig(({ command }) => ({
  plugins: [react(), sitemapPlugin()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts: extraAllowedHosts,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
  },
  build: {
    target: 'es2019',
    cssCodeSplit: true,
    sourcemap: false,
    reportCompressedSize: false,
    rollupOptions: {
      output: {
        // Framework code changes far less often than app code, so it gets its
        // own long-lived chunk instead of being re-downloaded on every deploy.
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
  },
  esbuild:
    command === 'build'
      ? { drop: ['console', 'debugger'], legalComments: 'none' }
      : undefined,
}));
