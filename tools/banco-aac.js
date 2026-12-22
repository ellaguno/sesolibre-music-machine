// Copia del banco de sonidos en AAC (.m4a) para Safari en iPhone/iPad, que no decodifica
// bien Ogg Opus: public/banco/<…>.ogg → public/banco-aac/<…>.m4a. Sólo convierte lo nuevo
// o lo que cambió. El visor la usa si el navegador no puede decodificar el .ogg.
//   node tools/banco-aac.js
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readdirSync, statSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve, dirname, relative } from 'node:path';
import { cpus } from 'node:os';

const run = promisify(execFile);
const root = resolve(import.meta.dirname, '..');
const src = join(root, 'public/banco'), dst = join(root, 'public/banco-aac');
if (!existsSync(src)) { console.log('No hay public/banco: nada que convertir.'); process.exit(0); }
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.ogg') ? [join(d, e.name)] : []));
const todo = walk(src).filter((f) => {
  const out = join(dst, relative(src, f)).replace(/\.ogg$/, '.m4a');
  return !existsSync(out) || statSync(out).mtimeMs < statSync(f).mtimeMs;
});
if (!todo.length) { console.log('Banco AAC al día.'); process.exit(0); }
let done = 0;
const worker = async () => {
  for (let f; (f = todo.pop()); ) {
    const out = join(dst, relative(src, f)).replace(/\.ogg$/, '.m4a');
    mkdirSync(dirname(out), { recursive: true });
    await run('ffmpeg', ['-v', 'error', '-y', '-i', f, '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out]);
    if (++done % 100 === 0) console.log(`  banco AAC: ${done}…`);
  }
};
const n = todo.length;
await Promise.all(Array.from({ length: Math.max(2, cpus().length) }, worker));
console.log(`Banco AAC: ${n} muestras convertidas en public/banco-aac/`);
