import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  publicDir: false,
  base: './',
  server: {
    port: 5175,
    strictPort: false,
    open: '/player.html',
    proxy: {
      '/ws': {
        target: 'ws://127.0.0.1:8787',
        ws: true,
        changeOrigin: true,
      },
      '/health': 'http://127.0.0.1:8787',
      '/metrics': 'http://127.0.0.1:8787',
      '/manifest': 'http://127.0.0.1:8787',
    },
  },
  build: {
    outDir: 'dist-player',
    emptyOutDir: true,
    rollupOptions: {
      input: path.resolve(__dirname, 'player.html'),
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three') || id.includes('node_modules\\three')) {
            return 'vendor-three';
          }
          if (id.includes('node_modules/zod') || id.includes('node_modules\\zod')) {
            return 'vendor-zod';
          }
          return undefined;
        },
      },
    },
  },
});
