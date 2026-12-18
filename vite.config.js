import { defineConfig } from 'vite';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, join, sep } from 'node:path';
import { spawn } from 'node:child_process';

// Abre una carpeta en el explorador de archivos del sistema.
function openFolder(dir) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
  spawn(cmd, [dir], { detached: true, stdio: 'ignore' }).unref();
}

// Durante el desarrollo, "Exportar para Blender" escribe directo en ./export/<proyecto>/
function exportEndpoint() {
  return {
    name: 'export-endpoint',
    configureServer(server) {
      // "Abrir carpeta": sólo carpetas dentro de export/, rigs/ o renders/ del proyecto.
      server.middlewares.use('/api/open', (req, res) => {
        if (req.method !== 'POST') { res.statusCode = 405; return res.end(); }
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          let dir;
          try { dir = resolve(JSON.parse(Buffer.concat(chunks).toString()).dir || ''); } catch { dir = ''; }
          const ok = ['export', 'rigs', 'renders'].some((d) => dir === resolve(d) || dir.startsWith(resolve(d) + sep));
          if (!ok || !existsSync(dir)) { res.statusCode = 400; return res.end('carpeta no permitida'); }
          openFolder(dir);
          res.end('{}');
        });
      });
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
