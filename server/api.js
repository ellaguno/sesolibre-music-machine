// API local del visor (la usan el servidor de desarrollo de Vite y la versión de escritorio):
//   POST /api/export/<obra>/<archivo>  guarda un archivo de la exportación para Blender
//                                      (la "obra" rigs va a <datos>/rigs/)
//   POST /api/open {dir}               abre una carpeta de export/, rigs/ o renders/
//   POST /api/blend {project}          Blender arma <obra>.blend;  GET /api/blend?project=… → estado
//   GET  /api/info                     carpetas y guion de Blender en uso
import { mkdirSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, join, sep } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

// Abre una carpeta en el explorador de archivos del sistema.
function openFolderOS(dir) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
  spawn(cmd, [dir], { detached: true, stdio: 'ignore' }).unref();
}

// Blender instalado (BLENDER=/ruta, "blender" en el PATH o la ruta habitual de cada sistema).
let blenderBin;
function findBlender() {
  if (blenderBin !== undefined) return blenderBin;
  const cands = [process.env.BLENDER, 'blender'];
  if (process.platform === 'darwin') cands.push('/Applications/Blender.app/Contents/MacOS/Blender');
  if (process.platform === 'win32') {
    for (const pf of [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean)) {
      const base = join(pf, 'Blender Foundation');
      try { for (const d of readdirSync(base).sort().reverse()) cands.push(join(base, d, 'blender.exe')); } catch { /* no está */ }
    }
  }
  blenderBin = null;
  for (const bin of cands.filter(Boolean)) {
    const r = spawnSync(bin, ['--version'], { encoding: 'utf8', timeout: 60000 });
    if (r.status === 0 && /Blender/.test(r.stdout)) { blenderBin = bin; break; }
  }
  return blenderBin;
}

const safe = (s) => /^[\w.\-áéíóúñÁÉÍÓÚÑ ]+$/.test(s || '') && !s.includes('..');
const json = (o, status = 200) => ({ status, type: 'application/json', body: JSON.stringify(o) });
const parse = (b) => { try { return JSON.parse(Buffer.from(b || '').toString() || '{}'); } catch { return {}; } };

/**
 * dataDir: carpeta donde quedan export/, rigs/ y renders/ (el proyecto en desarrollo, la carpeta
 * de documentos en la app de escritorio). blenderScript: ruta de blender/render.py.
 * Devuelve handle(method, url, body) → { status, type, body } o null si la ruta no es de la API.
 */
export function createApi({ dataDir, blenderScript }) {
  const blendJobs = new Map(); // por obra: { estado: 'trabajando'|'listo'|'error', path, log }
  const exportDir = resolve(dataDir, 'export'), rigsDir = resolve(dataDir, 'rigs');

  return function handle(method, url, body) {
    const u = new URL(url, 'http://x');
    const path = u.pathname;
    if (path === '/api/info') return json({ exportDir, rigsDir, blenderScript, blender: !!findBlender() });

    if (path === '/api/open') {
      if (method !== 'POST') return json({}, 405);
      const dir = resolve(String(parse(body).dir || ''));
      const ok = ['export', 'rigs', 'renders'].some((d) => { const r = resolve(dataDir, d); return dir === r || dir.startsWith(r + sep); });
      if (!ok || !existsSync(dir)) return { status: 400, type: 'text/plain', body: 'carpeta no permitida' };
      openFolderOS(dir);
      return json({});
    }

    if (path === '/api/blend') {
      if (method === 'GET') {
        const project = u.searchParams.get('project');
        return json(blendJobs.get(project) || { estado: 'ninguno', blender: !!findBlender() });
      }
      if (method !== 'POST') return json({}, 405);
      const project = parse(body).project;
      const dir = resolve(exportDir, project || '');
      if (!safe(project) || !existsSync(join(dir, 'meta.json'))) return json({ error: 'exportación no encontrada' }, 400);
      const bin = findBlender();
      if (!bin) return json({ estado: 'sin-blender' });
      if (blendJobs.get(project)?.estado === 'trabajando') return json(blendJobs.get(project));
      const job = { estado: 'trabajando', inicio: Date.now(), log: '' };
      blendJobs.set(project, job);
      const p = spawn(bin, ['-b', '-P', blenderScript, '--', '--dir', dir, '--out', dir, '--save-blend'], { stdio: ['ignore', 'pipe', 'pipe'] });
      const keep = (d) => { job.log = (job.log + d.toString()).slice(-4000); const m = job.log.match(/\[render\] Guardado (.+\.blend)/); if (m) job.path = m[1].trim(); };
      p.stdout.on('data', keep); p.stderr.on('data', keep);
      p.on('error', (e) => { job.log += String(e); });
      const timer = setTimeout(() => p.kill(), 20 * 60 * 1000);
      p.on('close', (code) => {
        clearTimeout(timer);
        job.estado = job.path && existsSync(job.path) ? 'listo' : 'error';
        job.segundos = Math.round((Date.now() - job.inicio) / 1000);
        if (job.estado === 'error') console.warn(`[blend] ${project}: falló (código ${code})\n${job.log.slice(-1500)}`);
      });
      return json(job);
    }

    if (path.startsWith('/api/export/')) {
      if (method !== 'POST') return json({}, 405);
      const [project, file] = path.slice('/api/export/'.length).split('/').map(decodeURIComponent);
      if (!safe(project) || !safe(file)) return { status: 400, type: 'text/plain', body: 'nombre inválido' };
      const dir = project === 'rigs' ? rigsDir : resolve(exportDir, project);
      mkdirSync(dir, { recursive: true });
      const out = join(dir, file);
      writeFileSync(out, Buffer.from(body || ''));
      return json({ path: out });
    }
    return null;
  };
}

// Adaptador para servidores de Node/Connect (Vite): junta el cuerpo y responde.
export function apiMiddleware(handle) {
  return (req, res, next) => {
    if (!req.originalUrl?.startsWith('/api/') && !req.url.startsWith('/api/')) return next();
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const r = handle(req.method, req.originalUrl || req.url, Buffer.concat(chunks));
      if (!r) return next();
      res.statusCode = r.status;
      res.setHeader('content-type', r.type);
      res.end(r.body);
    });
  };
}
