// Versión web para un hosting estático (Apache / cPanel, etc.): compila con rutas relativas,
// así funciona en la raíz del dominio o en cualquier subcarpeta, y empaqueta todo en un .zip.
//   npm run build:web            → web/sesolibre-music-machine-web.zip
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync, mkdirSync, statSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const out = join(root, 'dist-web');
const zipDir = join(root, 'web');
const zip = join(zipDir, 'sesolibre-music-machine-web.zip');

if (!existsSync(join(root, 'public/banco/banco.json'))) {
  console.warn('Aviso: no hay banco de sonidos (public/banco). La versión web sonará con sonido sintético.\n' +
    '       Para incluirlo: python3 tools/build_bank.py');
}
if (!existsSync(join(root, 'public/escenarios/creditos.json'))) {
  console.warn('Aviso: no hay escenarios HDRI (public/escenarios). Sólo estará el teatro oscuro.\n' +
    '       Para incluirlos: npm run escenarios');
}
if (existsSync(join(root, 'public/banco/banco.json'))) execFileSync('node', [join(root, 'tools/banco-aac.js')], { cwd: root, stdio: 'inherit' });
rmSync(out, { recursive: true, force: true });
execFileSync('npx', ['vite', 'build', '--base', './', '--outDir', out, '--emptyOutDir'], { cwd: root, stdio: 'inherit' });
// Lista de modelos de artista (public/maquinas/<id>.glb) para que el visor sólo pida esos
const maq = join(root, 'public/maquinas');
const ids = existsSync(maq) ? readdirSync(maq).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4)) : [];
mkdirSync(join(out, 'maquinas'), { recursive: true });
writeFileSync(join(out, 'maquinas/lista.json'), JSON.stringify(ids));
mkdirSync(zipDir, { recursive: true });
rmSync(zip, { force: true });
execFileSync('zip', ['-r', '-q', '-9', zip, '.'], { cwd: out, stdio: 'inherit' });

const size = (d) => readdirSync(d, { withFileTypes: true }).reduce((a, e) => a + (e.isDirectory() ? size(join(d, e.name)) : statSync(join(d, e.name)).size), 0);
const mb = (b) => `${(b / 1048576).toFixed(1)} MB`;
console.log(`\nListo: ${zip} (${mb(statSync(zip).size)}; ${mb(size(out))} sin comprimir)`);
console.log('Súbelo con el Administrador de archivos de cPanel a la carpeta donde quieras el visor');
console.log('(public_html o una subcarpeta) y usa "Extraer". Incluye .htaccess (archivo oculto).');
