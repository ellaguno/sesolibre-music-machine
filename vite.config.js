import { defineConfig } from 'vite';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, join, sep } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

// Abre una carpeta en el explorador de archivos del sistema.
function openFolder(dir) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
  spawn(cmd, [dir], { detached: true, stdio: 'ignore' }).unref();
}

// Blender instalado (BLENDER=/ruta o "blender" en el PATH): se busca una vez.
let blenderBin;
function findBlender() {
  if (blenderBin !== undefined) return blenderBin;
  const bin = process.env.BLENDER || 'blender';
  const r = spawnSync(bin, ['--version'], { encoding: 'utf8', timeout: 60000 });
  blenderBin = r.status === 0 && /Blender/.test(r.stdout) ? bin : null;
  return blenderBin;
}
// Trabajos de "generar .blend" por obra: { estado: 'trabajando'|'listo'|'error', path, log }
const blendJobs = new Map();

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
      // Después de exportar: Blender arma la escena completa (render.py --save-blend) y la guarda
      // como export/<obra>/<obra>.blend, lista para abrir con doble clic.
      //   POST /api/blend {project} → arranca;  GET /api/blend?project=… → estado
      server.middlewares.use('/api/blend', (req, res) => {
        res.setHeader('content-type', 'application/json');
        const send = (o, code = 200) => { res.statusCode = code; res.end(JSON.stringify(o)); };
        const safe = (s) => /^[\w.\-áéíóúñÁÉÍÓÚÑ ]+$/.test(s || '') && !s.includes('..');
        if (req.method === 'GET') {
          const project = new URL(req.url, 'http://x').searchParams.get('project');
          return send(blendJobs.get(project) || { estado: 'ninguno', blender: !!findBlender() });
        }
        if (req.method !== 'POST') return send({}, 405);
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          let project;
          try { project = JSON.parse(Buffer.concat(chunks).toString()).project; } catch { project = ''; }
          const dir = resolve('export', project || '');
          if (!safe(project) || !existsSync(join(dir, 'meta.json'))) return send({ error: 'exportación no encontrada' }, 400);
          const bin = findBlender();
          if (!bin) return send({ estado: 'sin-blender' });
          if (blendJobs.get(project)?.estado === 'trabajando') return send(blendJobs.get(project));
          const job = { estado: 'trabajando', inicio: Date.now(), log: '' };
          blendJobs.set(project, job);
          const p = spawn(bin, ['-b', '-P', resolve('blender/render.py'), '--', '--dir', dir, '--out', dir, '--save-blend'], { stdio: ['ignore', 'pipe', 'pipe'] });
          const keep = (d) => { job.log = (job.log + d.toString()).slice(-4000); const m = job.log.match(/\[render\] Guardado (.+\.blend)/); if (m) job.path = m[1]; };
          p.stdout.on('data', keep); p.stderr.on('data', keep);
          const timer = setTimeout(() => p.kill(), 20 * 60 * 1000);
          p.on('close', (code) => {
            clearTimeout(timer);
            job.estado = job.path && existsSync(job.path) ? 'listo' : 'error';
            job.segundos = Math.round((Date.now() - job.inicio) / 1000);
            if (job.estado === 'error') console.warn(`[blend] ${project}: falló (código ${code})\n${job.log.slice(-1500)}`);
          });
          send(job);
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
