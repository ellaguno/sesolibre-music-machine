// Genera la obra demo original "Engranajes" (re menor, 104 bpm) como MIDI.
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

const marimba = [], bass = [], drums = [];
const BARS = prog.length;

// Arpegio en corcheas, en todo el tema.
prog.forEach(([r, q], bar) => {
  const [a, b, c] = triad(r, q);
  const pat = [a, b, c, a + 12, c, b, a + 12, c];
  pat.forEach((n, i) => {
    const accent = i % 2 === 0 ? 0.78 : 0.6;
    marimba.push({ beat: bar * 4 + i * 0.5, len: 0.45, note: n, vel: bar < 2 ? accent * 0.8 : accent });
  });
});

// Melodía en la segunda mitad (compases 9–16), una octava arriba.
const melody = [
  // [compás, beat, duración, nota]
  [8, 0, 1.5, 79], [8, 1.5, 0.5, 77], [8, 2, 2, 74],
  [9, 0, 1, 77], [9, 1, 1, 79], [9, 2, 2, 82],
  [10, 0, 1.5, 81], [10, 1.5, 0.5, 79], [10, 2, 1, 77], [10, 3, 1, 74],
  [11, 0, 3, 76], [11, 3, 1, 73],
  [12, 0, 1.5, 79], [12, 1.5, 0.5, 82], [12, 2, 2, 86],
  [13, 0, 1, 84], [13, 1, 1, 82], [13, 2, 2, 79],
  [14, 0, 1, 76], [14, 1, 1, 79], [14, 2, 1, 82], [14, 3, 1, 81],
  [15, 0, 2, 81], [15, 2, 0.5, 79], [15, 2.5, 0.5, 77], [15, 3, 1, 76],
];
for (const [bar, b, len, note] of melody) marimba.push({ beat: bar * 4 + b, len: len * 0.9, note, vel: 0.92 });

// Bajo desde el compás 3.
prog.forEach(([r, q], bar) => {
  if (bar < 2) return;
  const root = r - 24 + (r - 24 < 36 ? 12 : 0);
  const fifth = root + (q === 'dim' ? 6 : 7);
  const line = [[0, 0.9, root, 0.95], [1.5, 0.4, root + 12, 0.7], [2, 0.9, fifth, 0.85], [3.5, 0.45, root, 0.75]];
  for (const [b, len, note, vel] of line) bass.push({ beat: bar * 4 + b, len, note, vel });
});

// Batería (canal 10): 36 bombo, 38 caja, 42 hihat cerrado, 46 abierto, 49 platillo.
for (let bar = 0; bar < BARS; bar++) {
  const s = bar * 4;
  for (let i = 0; i < 8; i++) drums.push({ beat: s + i * 0.5, len: 0.1, note: i === 7 && bar % 4 === 3 ? 46 : 42, vel: i % 2 ? 0.45 : 0.65 });
  if (bar < 2) continue;
  drums.push({ beat: s, len: 0.1, note: 36, vel: 0.95 }, { beat: s + 2.5, len: 0.1, note: 36, vel: 0.8 });
  drums.push({ beat: s + 1, len: 0.1, note: 38, vel: 0.85 }, { beat: s + 3, len: 0.1, note: 38, vel: 0.9 });
  if (bar === 2 || bar === 8) drums.push({ beat: s, len: 0.1, note: 49, vel: 0.9 });
  if (bar % 4 === 3) [3.25, 3.5, 3.75].forEach((b, k) => drums.push({ beat: s + b, len: 0.1, note: 38, vel: 0.55 + k * 0.12 }));
}

// Final: acorde y platillo.
const end = BARS * 4;
for (const n of [62, 65, 69, 74]) marimba.push({ beat: end, len: 3, note: n, vel: 0.95 });
bass.push({ beat: end, len: 3, note: 38, vel: 1 });
drums.push({ beat: end, len: 0.1, note: 36, vel: 1 }, { beat: end, len: 0.1, note: 49, vel: 1 });

const bytes = writeMidi({
  bpm: BPM,
  tracks: [
    { name: 'Marimba', ch: 0, notes: marimba },
    { name: 'Bajo', ch: 1, notes: bass },
    { name: 'Bateria', ch: 9, notes: drums },
  ],
});
mkdirSync('public/demo', { recursive: true });
writeFileSync('public/demo/engranajes.mid', bytes);
console.log(`public/demo/engranajes.mid — ${marimba.length + bass.length + drums.length} notas`);
