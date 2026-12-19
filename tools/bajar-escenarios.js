// Baja los HDRI de los escenarios desde Poly Haven (todos CC0) a public/escenarios/.
// Uso: node tools/bajar-escenarios.js [--res 2k|4k]
//   2k (por defecto): visor y Blender, unos 7 MB cada uno.
//   4k: solo para renders finales en Blender (public/escenarios/4k/, unos 25 MB cada uno).
// La lista de escenarios (nombre, ajustes de proyección y de luz) está en src/scene/escenarios.js.
import { mkdirSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { ESCENARIOS } from '../src/scene/escenarios.js';

const res = process.argv.includes('--res') ? process.argv[process.argv.indexOf('--res') + 1] : '2k';
const dir = res === '2k' ? 'public/escenarios' : `public/escenarios/${res}`;
mkdirSync(dir, { recursive: true });
const UA = { 'User-Agent': 'sesolibre-music-machine' };

const creditos = [];
for (const e of ESCENARIOS.filter((x) => x.hdri)) {
  const info = await (await fetch(`https://api.polyhaven.com/info/${e.hdri}`, { headers: UA })).json();
  const files = await (await fetch(`https://api.polyhaven.com/files/${e.hdri}`, { headers: UA })).json();
  const f = files.hdri?.[res]?.hdr;
  if (!f) { console.warn(`${e.hdri}: no hay ${res}`); continue; }
  const out = `${dir}/${e.hdri}.hdr`;
  creditos.push({ id: e.hdri, nombre: info.name, autores: Object.keys(info.authors || {}), licencia: 'CC0', url: `https://polyhaven.com/a/${e.hdri}` });
  if (existsSync(out) && statSync(out).size === f.size) { console.log(`${out} (ya estaba)`); continue; }
  const buf = Buffer.from(await (await fetch(f.url, { headers: UA })).arrayBuffer());
  writeFileSync(out, buf);
  console.log(`${out}  ${(buf.length / 1e6).toFixed(1)} MB`);
}
if (res === '2k') writeFileSync('public/escenarios/creditos.json', JSON.stringify(creditos, null, 1));
