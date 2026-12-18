// Genera la obra demo original "La fragua" (sol mayor, 84 bpm): música de cámara para
// teclado, guitarra, violín, chelo y mirlo. Uso: npm run demo
import { writeFileSync, mkdirSync } from 'node:fs';
import { writeMidi } from '../src/core/midi.js';

const BPM = 84;
const prog = [
  [55, 'M'], [62, 'M'], [64, 'm'], [60, 'M'], // G D Em C
  [55, 'M'], [62, 'M'], [60, 'M'], [62, 'M'], // G D C D
  [64, 'm'], [59, 'm'], [60, 'M'], [55, 'M'], // Em Bm C G
  [57, 'm'], [62, 'M'], [55, 'M'], [55, 'M'], // Am D G G
];
const triad = (r, q) => [r, r + (q === 'M' ? 4 : 3), r + 7];
const T = {};
const add = (name, beat, len, note, vel) => (T[name] ||= []).push({ beat, len, note, vel });

// Guitarra: arpegio de dedos (patrón p-i-m-a-m-i) desde el compás 1.
prog.forEach(([r, q], bar) => {
  const [a, b, c] = triad(r, q);
  const bass = a - 12 < 40 ? a : a - 12;
  const pat = [bass, b, c, a + 12, c, b, bass + 7, c];
  pat.forEach((n, i) => add('guitarra', bar * 4 + i * 0.5, 0.9, n, i === 0 ? 0.85 : 0.6));
});

// Teclado: acordes en la mano derecha y bajo en octavas desde el compás 5.
prog.forEach(([r, q], bar) => {
  if (bar < 4) return;
  const [a, b, c] = triad(r, q);
  add('piano', bar * 4, 1.9, a - 24, 0.7);
  add('piano', bar * 4, 1.9, a - 12, 0.6);
  add('piano', bar * 4 + 2, 1.9, a - 17, 0.55);
  for (const beat of [1, 2.5, 3]) for (const n of [b + 12, c + 12, a + 24]) add('piano', bar * 4 + beat, beat === 2.5 ? 0.45 : 0.9, n, bar >= 12 ? 0.65 : 0.5);
});

// Chelo: notas largas de bajo (compases 1–8), luego contracanto.
prog.forEach(([r], bar) => {
  if (bar < 8) add('chelo', bar * 4, 3.8, r - 12 < 36 ? r : r - 12, 0.6);
});
const counter = [
  [8, 0, 2, 52], [8, 2, 2, 55], [9, 0, 2, 54], [9, 2, 2, 50], [10, 0, 1, 48], [10, 1, 1, 52], [10, 2, 2, 55],
  [11, 0, 4, 55], [12, 0, 2, 57], [12, 2, 2, 60], [13, 0, 2, 57], [13, 2, 2, 54], [14, 0, 4, 55], [15, 0, 4, 43],
];
for (const [bar, b, len, n] of counter) add('chelo', bar * 4 + b, len * 0.96, n, 0.7);

// Violín: pizzicato en el compás 3–4, melodía con arco desde el compás 5.
for (const [beat, n] of [[8, 74], [8.5, 79], [9, 83], [10, 81], [11, 79], [12, 74], [12.5, 78], [13, 81], [14, 79], [15, 78]]) add('violinPizz', beat, 0.25, n, 0.7);
const melody = [
  [4, 0, 2, 74], [4, 2, 1, 79], [4, 3, 1, 81], [5, 0, 3, 78], [5, 3, 1, 76],
  [6, 0, 1.5, 76], [6, 1.5, 0.5, 79], [6, 2, 2, 84], [7, 0, 2, 81], [7, 2, 2, 78],
  [8, 0, 1, 79], [8, 1, 1, 83], [8, 2, 2, 86], [9, 0, 2, 86], [9, 2, 1, 83], [9, 3, 1, 78],
  [10, 0, 1.5, 76], [10, 1.5, 0.5, 79], [10, 2, 2, 84], [11, 0, 4, 83],
  [12, 0, 1, 81], [12, 1, 1, 84], [12, 2, 2, 88], [13, 0, 1, 86], [13, 1, 1, 84], [13, 2, 2, 81],
  [14, 0, 2, 83], [14, 2, 1, 81], [14, 3, 1, 78], [15, 0, 4, 79],
];
for (const [bar, b, len, n] of melody) add('violin', bar * 4 + b, len * 0.95, n, 0.75);

// Mirlo: responde al violín en las pausas.
for (const [beat, n] of [[2, 77], [3.5, 74], [22.5, 79], [23.5, 76], [46.5, 79], [47.3, 77], [62, 76]]) add('mirlo', beat, 0.5, n, 0.8);

// Final: acorde de sol mayor.
const end = prog.length * 4;
for (const n of [31, 43, 67, 71, 74, 79]) add('piano', end, 3.5, n, 0.8);
for (const n of [43, 47, 50, 55, 59, 67]) add('guitarra', end + (n - 43) * 0.012, 3.5, n, 0.75);
add('chelo', end, 3.8, 43, 0.75);
add('violin', end, 3.8, 79, 0.75);
add('mirlo', end + 2, 0.5, 79, 0.7);

const bytes = writeMidi({
  bpm: BPM,
  tracks: [
    { name: 'Teclado', ch: 0, program: 0, notes: T.piano },
    { name: 'Guitarra', ch: 1, program: 25, notes: T.guitarra },
    { name: 'Violín', ch: 2, program: 40, notes: T.violin },
    { name: 'Violín pizzicato', ch: 3, program: 45, notes: T.violinPizz },
    { name: 'Chelo', ch: 4, program: 42, notes: T.chelo },
    { name: 'Mirlo', ch: 5, program: 123, notes: T.mirlo },
  ],
});
mkdirSync('public/demo', { recursive: true });
writeFileSync('public/demo/fragua.mid', bytes);
console.log(`public/demo/fragua.mid — ${Object.values(T).reduce((s, a) => s + a.length, 0)} notas`);
