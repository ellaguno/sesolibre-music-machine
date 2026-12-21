// Publica la versión web en GitHub Pages: compila (npm run build:web), agrega el dominio propio
// (CNAME) y sube dist-web como único commit de la rama gh-pages (se reemplaza en cada
// publicación, así la rama no acumula historia de 130 MB por versión).
//   npm run pages                       → compila y publica
//   npm run pages -- --sin-build        → publica dist-web tal como está
//   npm run pages -- --dominio otro.com → otro dominio ("" para usar <usuario>.github.io)
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] ?? '' : d; };
const dominio = opt('--dominio', 'maquina.sesolibre.com');
const git = (cwd, ...a) => execFileSync('git', a, { cwd, stdio: 'inherit' });
const remote = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: root }).toString().trim();

if (!args.includes('--sin-build')) execFileSync('node', [join(root, 'tools/build-web.js')], { cwd: root, stdio: 'inherit' });
const src = join(root, 'dist-web');
if (!existsSync(join(src, 'index.html'))) throw new Error('No hay dist-web/index.html: corre npm run build:web');

const dir = mkdtempSync(join(tmpdir(), 'smm-pages-'));
try {
  cpSync(src, dir, { recursive: true });
  rmSync(join(dir, '.htaccess'), { force: true });      // sólo sirve en Apache
  writeFileSync(join(dir, '.nojekyll'), '');            // servir tal cual, sin Jekyll
  if (dominio) writeFileSync(join(dir, 'CNAME'), dominio + '\n');
  git(dir, 'init', '-q', '-b', 'gh-pages');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', `Versión web publicada ${new Date().toISOString().slice(0, 10)}`);
  git(dir, 'push', '-q', '-f', remote, 'gh-pages');
  console.log(`\nPublicado en la rama gh-pages de ${remote}`);
  console.log(dominio ? `Dirección: https://${dominio}/ (en unos minutos)` : 'Dirección: https://<usuario>.github.io/<repo>/');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
