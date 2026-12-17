import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  // Mapped drives (this project lives on Z:) reject Windows ReadDirectoryChangesW
  // with UNKNOWN / errno -4094. Force polling for every chokidar instance Vite
  // creates, including the dependency optimizer, before those watchers start.
  if (process.env.DISABLE_HMR !== 'true') {
    process.env.CHOKIDAR_USEPOLLING = 'true';
    if (!process.env.CHOKIDAR_INTERVAL) {
      process.env.CHOKIDAR_INTERVAL = '1000';
    }
  }

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      cors: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr:
        process.env.DISABLE_HMR === 'true'
          ? false
          : {
              // Same port as the page URL so LAN clients (e.g. http://192.168.x.x:3000) keep WS on :3000.
              clientPort: 3000,
            },
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      // Otherwise poll: native fs.watch crashes on the Z: share.
      watch:
        process.env.DISABLE_HMR === 'true'
          ? null
          : {
              usePolling: true,
              interval: 1000,
            },
    },
    build: {
      rollupOptions: {
        output: {
          // Rolldown (Vite 8) expects a function — same vendor buckets as manual chunk map.
          manualChunks(id) {
            if (!id.includes('node_modules')) {
              return undefined;
            }
            if (
              id.includes('/react-dom/') ||
              id.includes('/react/') ||
              id.includes('/react-router-dom/') ||
              id.includes('/react-router/')
            ) {
              return 'vendor-react';
            }
            if (id.includes('/motion/') || id.includes('/motion-dom/') || id.includes('/framer-motion/')) {
              return 'vendor-motion';
            }
            if (id.includes('/@tanstack/react-query/') || id.includes('/@tanstack/query-core/')) {
              return 'vendor-query';
            }
            if (id.includes('/@stripe/stripe-js/') || id.includes('/@stripe/react-stripe-js/')) {
              return 'vendor-stripe';
            }
            if (id.includes('/leaflet/') || id.includes('/react-leaflet/')) {
              return 'vendor-leaflet';
            }
            return undefined;
          },
        },
      },
    },
  };
});
