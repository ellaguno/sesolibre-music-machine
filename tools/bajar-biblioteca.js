// Baja la biblioteca de MIDIs libres a public/biblioteca/ y escribe su catálogo.
//   · Mutopia Project (mutopiaproject.org): ~2100 obras, cada una en dominio público, CC BY o
//     CC BY-SA. Se lee su listado (10 obras por página) y se baja cada .mid o su -mids.zip
//     (obras con varios movimientos). Una petición por segundo para no cargar su servidor.
//   · Nottingham Music Database, versión limpia de jukedeck (GitHub, GPL-3.0): ~1000 tonadas
//     folclóricas británicas e irlandesas con melodía y acordes.
// Uso: node tools/bajar-biblioteca.js [--solo mutopia|nottingham]
// Se puede interrumpir y volver a correr: lo ya bajado no se pide otra vez.
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, copyFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { inflateRawSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseMidi, midiToScore, midiToDoc, writeDoc } from '../src/core/midi.js';

const DIR = 'public/biblioteca';
const solo = process.argv.includes('--solo') ? process.argv[process.argv.indexOf('--solo') + 1] : null;
const UA = { 'User-Agent': 'sesolibre-music-machine (biblioteca)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(DIR, { recursive: true });

// Datos de un MIDI para el catálogo; null si no se puede leer o no tiene notas
function info(buf) {
  try {
    const s = midiToScore(parseMidi(new Uint8Array(buf)));
    if (!s.notes.length) return null;
    const parts = new Set(s.notes.map((n) => `${n.track}:${n.ch}`)).size;
    return { s: Math.round(s.duration), n: s.notes.length, p: parts };
  } catch { return null; }
}

// Lector mínimo de .zip (directorio central + inflate)
function unzip(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) return [];
  const n = buf.readUInt16LE(e + 10);
  let p = buf.readUInt32LE(e + 16);
  const out = [];
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42), name = buf.toString('utf8', p + 46, p + 46 + nl);
    const lnl = buf.readUInt16LE(off + 26), lxl = buf.readUInt16LE(off + 28);
    const data = buf.subarray(off + 30 + lnl + lxl, off + 30 + lnl + lxl + csize);
    if (!name.endsWith('/')) out.push({ name, data: method === 8 ? inflateRawSync(data) : Buffer.from(data) });
    p += 46 + nl + xl + cl;
  }
  return out;
}

const ESTILO = {
  Medieval: 'Medieval', Renaissance: 'Renacimiento', Baroque: 'Barroco', Classical: 'Clásico', Romantic: 'Romántico',
  Modern: 'Moderno', Popular: 'Popular', Folk: 'Folclórica', Hymn: 'Himnos', Jazz: 'Jazz y ragtime', Ragtime: 'Jazz y ragtime',
  Technique: 'Estudios', Song: 'Canción', March: 'Marchas', Christmas: 'Navidad', Religious: 'Sacra', Children: 'Infantil',
};
const navidad = (t) => /christmas|noel|nöel|carol|navidad|weihnacht|advent|nativity|jingle|wenceslas|bethlehem|in dulci|adeste|stille nacht|silent night|o tannenbaum|kolęd|villancic/i.test(t);
const decode = (s) => s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/\s+/g, ' ').trim();

async function mutopia() {
  const dir = `${DIR}/mutopia`;
  mkdirSync(dir, { recursive: true });
  const listFile = `${dir}/_listado.json`;
  let rows = existsSync(listFile) ? JSON.parse(readFileSync(listFile, 'utf8')) : null;
  if (!rows) {
    rows = [];
    for (let at = 0; ; at += 10) {
      const url = `https://www.mutopiaproject.org/cgibin/make-table.cgi?startat=${at}&searchingfor=&Composer=&Instrument=&Style=&collection=&id=&solo=&recent=&timelength=&timeunit=&lilyversion=&preview=0`;
      const html = await (await fetch(url, { headers: UA })).text();
      const blocks = html.split('<table class="table-bordered result-table">').slice(1);
      for (const b of blocks) {
        const tds = [...b.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
        const txt = tds.map(decode);
        const id = +(b.match(/piece-info\.cgi\?id=(\d+)/)?.[1] ?? 0);
        const mid = b.match(/href="(https:[^"]+?\.mid)"/)?.[1] ?? null;
        const zip = b.match(/href="(https:[^"]+?-mids\.zip)"/)?.[1] ?? null;
        const lic = txt.find((t) => /Public Domain|Creative Commons|CC[- ]BY|Attribution/i.test(t)) || '';
        // Las columnas se ubican por su contenido (con o sin la imagen de muestra al inicio)
        const ci = txt.findIndex((t) => /^by /.test(t)), ii = txt.findIndex((t, j) => j > ci && /^for /.test(t));
        rows.push({
          id, title: txt[ci - 1] || '', composer: (txt[ci] || '').replace(/^by\s+/, ''), instruments: (txt[ii] || '').replace(/^for\s+/, ''),
          style: txt[ii + 2] || '', source: txt[ii + 4] || '', license: lic, mid, zip,
          page: `https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=${id}`,
        });
      }
      process.stdout.write(`\rlistado: ${rows.length}`);
      if (blocks.length < 10) break;
      await sleep(1000);
    }
    console.log();
    writeFileSync(listFile, JSON.stringify(rows));
  }
  const out = [];
  let k = 0;
  for (const r of rows) {
    k++;
    const base = `${dir}/${r.id}`;
    const files = [];
    try {
      if (r.mid) {
        const f = `${base}.mid`;
        if (!existsSync(f)) { writeFileSync(f, Buffer.from(await (await fetch(r.mid, { headers: UA })).arrayBuffer())); await sleep(1000); }
        files.push({ f, mov: null });
      } else if (r.zip) {
        const done = existsSync(`${base}-1.mid`);
        if (!done) {
          const entries = unzip(Buffer.from(await (await fetch(r.zip, { headers: UA })).arrayBuffer())).filter((e) => /\.midi?$/i.test(e.name)).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
          entries.forEach((e, i) => writeFileSync(`${base}-${i + 1}.mid`, e.data));
          await sleep(1000);
        }
        for (let i = 1; existsSync(`${base}-${i}.mid`); i++) files.push({ f: `${base}-${i}.mid`, mov: i });
      }
    } catch (e) { console.warn(`\n${r.id} ${r.title}: ${e.message}`); }
    const many = files.length > 1;
    for (const { f, mov } of files) {
      const d = info(readFileSync(f));
      if (!d) continue;
      const lic = /public domain/i.test(r.license) ? 'Dominio público' : r.license.replace(/Creative Commons /i, 'CC ').replace(/Attribution-ShareAlike/i, 'BY-SA').replace(/Attribution/i, 'BY');
      out.push({
        f: f.slice(DIR.length + 1), t: many ? `${r.title} (${mov})` : r.title, c: r.composer, i: r.instruments,
        g: navidad(`${r.title} ${r.source}`) ? 'Navidad' : (ESTILO[r.style] || r.style || 'Otros'), e: ESTILO[r.style] || r.style,
        l: lic, fu: 'Mutopia Project', u: r.page, ...d,
      });
    }
    process.stdout.write(`\rmidis: ${k}/${rows.length}`);
  }
  console.log();
  return out;
}

async function nottingham() {
  const dir = `${DIR}/nottingham`;
  mkdirSync(dir, { recursive: true });
  const tmp = join(tmpdir(), 'smm-nottingham');
  if (!existsSync(join(tmp, 'MIDI'))) {
    rmSync(tmp, { recursive: true, force: true });
    execFileSync('git', ['clone', '-q', '--depth', '1', 'https://github.com/jukedeck/nottingham-dataset.git', tmp]);
  }
  copyFileSync(join(tmp, 'LICENSE.md'), `${dir}/LICENSE-GPL-3.0.md`);
  const COL = { ashover: 'Ashover', hpps: 'Hornpipes', jigs: 'Jigs', morris: 'Morris', playford: 'Playford', reels: 'Reels', slip: 'Slip jigs', waltzes: 'Valses', xmas: 'Navidad' };
  const out = [];
  for (const abc of readdirSync(join(tmp, 'ABC_cleaned')).filter((f) => f.endsWith('.abc'))) {
    const stem = abc.replace('.abc', ''), col = COL[stem.replace(/[a-z]-[a-z]$/, '')] || stem;
    const text = readFileSync(join(tmp, 'ABC_cleaned', abc), 'utf8');
    for (const m of text.matchAll(/^X:\s*(\d+)[\s\S]*?^T:(.*)$/gm)) {
      const src = join(tmp, 'MIDI', `${stem}${m[1]}.mid`);
      if (!existsSync(src)) continue;
      const f = `${dir}/${stem}${m[1]}.mid`;
      // Sin nombres ni programas: la melodía va al violín (fiddle) y los acordes a la guitarra
      const doc = midiToDoc(parseMidi(new Uint8Array(readFileSync(src))));
      const withNotes = doc.tracks.filter((t) => t.notes.length);
      withNotes.forEach((t, k) => {
        const ch = t.notes[0].ch, [name, program] = k === 0 ? ['Violín', 40] : ['Guitarra', 24];
        t.name = name; t.programs = [{ tick: 0, ch, program }];
      });
      writeFileSync(f, Buffer.from(writeDoc(doc)));
      const d = info(readFileSync(f));
      if (!d) continue;
      out.push({
        f: f.slice(DIR.length + 1), t: m[2].trim(), c: 'Tradicional', i: 'Melodía y acordes',
        g: stem === 'xmas' ? 'Navidad' : 'Folclórica', e: col, l: 'GPL-3.0',
        fu: 'Nottingham Music Database (jukedeck)', u: 'https://github.com/jukedeck/nottingham-dataset', ...d,
      });
    }
  }
  return out;
}

const catFile = `${DIR}/catalogo.json`;
const prev = existsSync(catFile) ? JSON.parse(readFileSync(catFile, 'utf8')) : [];
const keep = (fu) => prev.filter((x) => !x.fu.startsWith(fu));
let cat = prev;
if (!solo || solo === 'nottingham') { const n = await nottingham(); cat = [...keep('Nottingham'), ...n]; console.log(`Nottingham: ${n.length} tonadas`); }
if (!solo || solo === 'mutopia') { const m = await mutopia(); cat = [...cat.filter((x) => !x.fu.startsWith('Mutopia')), ...m]; console.log(`Mutopia: ${m.length} archivos`); }
cat.sort((a, b) => a.t.localeCompare(b.t, 'es'));
writeFileSync(catFile, JSON.stringify(cat));
console.log(`${catFile}: ${cat.length} obras`);
