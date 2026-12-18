// Genera la obra demo original "Engranajes" (re menor, 104 bpm), versión orquestal.
// Uso: npm run demo
import { writeFileSync, mkdirSync } from 'node:fs';
import { writeMidi } from '../src/core/midi.js';

const BPM = 104;
// Acordes por compás (raíz MIDI de la tríada en la octava 4 y calidad).
const prog = [
  [62, 'm'], [58, 'M'], [65, 'M'], [60, 'M'], // Dm Bb F C
  [62, 'm'], [58, 'M'], [65, 'M'], [60, 'M'],
  [67, 'm'], [58, 'M'], [62, 'm'], [57, 'M'], // Gm Bb Dm A
  [67, 'm'], [58, 'M'], [64, 'dim'], [57, 'M'], // Gm Bb Edim A
];
const triad = (r, q) => [r, r + (q === 'M' ? 4 : 3), r + (q === 'dim' ? 6 : 7)];
const BARS = prog.length;
const T = {};
const add = (name, beat, len, note, vel) => (T[name] ||= []).push({ beat, len, note, vel });

// Marimba: arpegio en corcheas todo el tema.
prog.forEach(([r, q], bar) => {
  const [a, b, c] = triad(r, q);
  [a, b, c, a + 12, c, b, a + 12, c].forEach((n, i) => add('marimba', bar * 4 + i * 0.5, 0.45, n, (i % 2 === 0 ? 0.74 : 0.56) * (bar < 2 ? 0.85 : 1)));
});

// Melodía (compases 9–16): flauta y luego trompeta.
const melody = [
  [8, 0, 1.5, 79], [8, 1.5, 0.5, 77], [8, 2, 2, 74],
  [9, 0, 1, 77], [9, 1, 1, 79], [9, 2, 2, 82],
  [10, 0, 1.5, 81], [10, 1.5, 0.5, 79], [10, 2, 1, 77], [10, 3, 1, 74],
  [11, 0, 3, 76], [11, 3, 1, 73],
  [12, 0, 1.5, 79], [12, 1.5, 0.5, 82], [12, 2, 2, 86],
  [13, 0, 1, 84], [13, 1, 1, 82], [13, 2, 2, 79],
  [14, 0, 1, 76], [14, 1, 1, 79], [14, 2, 1, 82], [14, 3, 1, 81],
  [15, 0, 2, 81], [15, 2, 0.5, 79], [15, 2.5, 0.5, 77], [15, 3, 1, 76],
];
for (const [bar, b, len, note] of melody) {
  if (bar < 12) add('flauta', bar * 4 + b, len * 0.95, note, 0.8);
  else {
    add('trompeta', bar * 4 + b, len * 0.92, note - 12, 0.85);
    add('flauta', bar * 4 + b, len * 0.95, note, 0.55);
  }
}

// Bajo (contrabajo pulsado) desde el compás 3.
const bassRoot = (r) => { const x = r - 24; return x < 36 ? x + 12 : x; };
prog.forEach(([r, q], bar) => {
  if (bar < 2) return;
  const root = bassRoot(r), fifth = root + (q === 'dim' ? 6 : 7);
  for (const [b, len, note, vel] of [[0, 0.9, root, 0.95], [1.5, 0.4, root + 12, 0.7], [2, 0.9, fifth, 0.85], [3.5, 0.45, root, 0.75]]) add('bajo', bar * 4 + b, len, note, vel);
  // Fagot en staccato doblando el bajo (compases 9–12)
  if (bar >= 8 && bar < 12) for (const b of [0, 1.5, 2, 3.5]) add('fagot', bar * 4 + b, 0.2, (b === 1.5 ? root + 12 : b === 2 ? fifth : root) + 12, 0.7);
});

// Cuerdas sostenidas (compases 5–16): un acorde por compás repartido en registros.
prog.forEach(([r, q], bar) => {
  if (bar < 4) return;
  const [a, b, c] = triad(r, q);
  const voicing = [a - 12, c - 12, b, a + 12];
  const v = bar < 8 ? 0.45 : bar < 12 ? 0.6 : 0.75;
  for (const n of voicing) add('cuerdas', bar * 4, 3.9, n, v);
});

// Pizzicato de cuerdas en contratiempo (compases 5–8).
prog.forEach(([r, q], bar) => {
  if (bar < 4 || bar >= 8) return;
  const [a, b, c] = triad(r, q);
  for (const [beat, n] of [[0.5, b], [1.5, c], [2.5, b], [3.5, a + 12]]) add('pizz', bar * 4 + beat, 0.2, n, 0.65);
});

// Cornos: acordes a blancas en el clímax (compases 13–16).
prog.forEach(([r, q], bar) => {
  if (bar < 12) return;
  const [a, b, c] = triad(r, q);
  for (const half of [0, 2]) for (const n of [a - 12, c - 12, b]) add('cornos', bar * 4 + half, 1.9, n, 0.7);
});

// Mirlo: llamadas en la introducción y respondiendo a la melodía.
for (const [beat, n] of [[1, 74], [2.5, 77], [5, 72], [6.5, 79], [42, 76], [43, 74], [58, 79], [59, 77], [65, 74]]) add('mirlo', beat, 0.5, n, 0.8);

// Batería (canal 10): 36 bombo, 38 caja, 42 hihat cerrado, 46 abierto, 49 platillo, 54 pandero.
const drums = [];
for (let bar = 0; bar < BARS; bar++) {
  const s = bar * 4;
  for (let i = 0; i < 8; i++) drums.push({ beat: s + i * 0.5, len: 0.1, note: i === 7 && bar % 4 === 3 ? 46 : 42, vel: i % 2 ? 0.45 : 0.65 });
  if (bar < 2) continue;
  drums.push({ beat: s, len: 0.1, note: 36, vel: 0.95 }, { beat: s + 2.5, len: 0.1, note: 36, vel: 0.8 });
  drums.push({ beat: s + 1, len: 0.1, note: 38, vel: 0.85 }, { beat: s + 3, len: 0.1, note: 38, vel: 0.9 });
  if (bar >= 8) drums.push({ beat: s + 1, len: 0.1, note: 54, vel: 0.5 }, { beat: s + 3, len: 0.1, note: 54, vel: 0.55 });
  if (bar === 2 || bar === 8 || bar === 12) drums.push({ beat: s, len: 0.1, note: 49, vel: 0.9 });
  if (bar % 4 === 3) [3.25, 3.5, 3.75].forEach((b, k) => drums.push({ beat: s + b, len: 0.1, note: 38, vel: 0.55 + k * 0.12 }));
}

// Final: acorde de re menor para todos.
const end = BARS * 4;
for (const n of [62, 65, 69, 74]) add('marimba', end, 3, n, 0.95);
add('bajo', end, 3, 38, 1);
for (const n of [50, 57, 65, 74]) add('cuerdas', end, 4, n, 0.9);
for (const n of [50, 57, 62]) add('cornos', end, 3.5, n, 0.85);
add('trompeta', end, 3.5, 74, 0.8);
add('flauta', end, 3.5, 86, 0.6);
add('mirlo', end + 1.5, 0.5, 76, 0.7);
drums.push({ beat: end, len: 0.1, note: 36, vel: 1 }, { beat: end, len: 0.1, note: 49, vel: 1 });

const bytes = writeMidi({
  bpm: BPM,
  tracks: [
    { name: 'Marimba', ch: 0, program: 12, notes: T.marimba },
    { name: 'Contrabajo', ch: 1, program: 32, notes: T.bajo },
    { name: 'Cuerdas', ch: 2, program: 48, notes: T.cuerdas },
    { name: 'Cuerdas pizzicato', ch: 3, program: 45, notes: T.pizz },
    { name: 'Flauta', ch: 4, program: 73, notes: T.flauta },
    { name: 'Trompeta', ch: 5, program: 56, notes: T.trompeta },
    { name: 'Cornos', ch: 6, program: 60, notes: T.cornos },
    { name: 'Fagot', ch: 7, program: 70, notes: T.fagot },
    { name: 'Mirlo', ch: 8, program: 123, notes: T.mirlo },
    { name: 'Bateria', ch: 9, notes: drums },
  ],
});
mkdirSync('public/demo', { recursive: true });
writeFileSync('public/demo/engranajes.mid', bytes);
console.log(`public/demo/engranajes.mid — ${Object.values(T).reduce((s, a) => s + a.length, 0) + drums.length} notas`);
