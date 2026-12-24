import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';

function manifestPersistencePlugin(): Plugin {
  return {
    name: 'manifest-persistence',
    configureServer(server) {
      console.log('[manifest-persistence] registered');
      server.middlewares.use((req, res, next) => {
        if (req.url?.includes('/api/manifest') && req.method === 'POST') {
          console.log('[manifest-persistence] POST', req.url);
        } else {
          return next();
        }
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            const target = path.resolve(__dirname, 'public/assets/parts/manifest.json');
            fs.writeFileSync(target, JSON.stringify(parsed, null, 2), 'utf-8');
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true }));
          } catch (err) {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: String(err) }));
          }
        });
      });
    },
  };
}

export default defineConfig(({ mode }) => mode === 'runtime' ? {
  publicDir: false,
  build: {
    outDir: 'dist-runtime',
    lib: { entry: 'src/engine/procedural/runtime.ts', formats: ['es'], fileName: () => 'runtime.js' },
    rollupOptions: { external: ['three', 'zod'] },
  },
} : {
  plugins: [react(), tailwindcss(), manifestPersistencePlugin()],
  build: {
    rollupOptions: {
      input: {
        editor: path.resolve(__dirname, 'index.html'),
        hairPreview: path.resolve(__dirname, 'hair-preview.html'),
        hairmeshPreview: path.resolve(__dirname, 'hairmesh-preview.html'),
        bodyPreview: path.resolve(__dirname, 'body-preview.html'),
        headPreview: path.resolve(__dirname, 'head-preview.html'),
      },
    },
  },
  server: {
    port: 5173,
  },
});
