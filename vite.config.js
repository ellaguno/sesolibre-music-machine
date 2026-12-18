import { defineConfig } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

// Durante el desarrollo, "Exportar para Blender" escribe directo en ./export/<proyecto>/
function exportEndpoint() {
  return {
    name: 'export-endpoint',
    configureServer(server) {
      server.middlewares.use('/api/export/', (req, res) => {
        if (req.method !== 'POST') { res.statusCode = 405; return res.end(); }
        const [project, file] = req.url.replace(/^\//, '').split('/').map(decodeURIComponent);
        const safe = (s) => /^[\w.\-áéíóúñÁÉÍÓÚÑ ]+$/.test(s || '') && !s.includes('..');
        if (!safe(project) || !safe(file)) { res.statusCode = 400; return res.end('nombre inválido'); }
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          // "rigs" va al repositorio (rigs/), lo demás a export/<proyecto>/
          const dir = project === 'rigs' ? resolve('rigs') : resolve('export', project);
          mkdirSync(dir, { recursive: true });
          const path = join(dir, file);
          writeFileSync(path, Buffer.concat(chunks));
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ path }));
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [exportEndpoint()],
  server: { port: 5178 },
});
