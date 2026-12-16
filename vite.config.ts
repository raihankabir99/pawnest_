import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import sitemapPlugin from './sitemap.config';

export default defineConfig(({ command }) => ({
  // Expose the Supabase public URL and anon key to the client whether they are
  // stored under the VITE_ prefix or the unprefixed project-secret names.
  // Only these two public values are exposed; tokens and service-role keys
  // remain server-side.
  envPrefix: ['VITE_', 'SUPABASE_URL', 'SUPABASE_ANON_KEY'],
  plugins: [react(), sitemapPlugin()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    hmr: false,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
  },
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-router-dom',
      'lucide-react',
      '@supabase/supabase-js',
      'three',
      'three/examples/jsm/loaders/GLTFLoader.js',
    ],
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
