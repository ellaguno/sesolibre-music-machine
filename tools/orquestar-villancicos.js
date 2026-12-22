// Orquesta villancicos corales de dominio público (Mutopia Project) para las máquinas.
// Los MIDI originales están en public/obras/villancicos/ y vienen en dos pentagramas
// (agudas y graves, dos voces en cada uno), sin instrumento y con todas las notas al mismo
// volumen. Aquí se separan las cuatro voces, se reparten entre instrumentos, se tocan dos
// estrofas (la segunda con el conjunto completo) y se les da dinámica.
// Uso: node tools/orquestar-villancicos.js   (escribe public/demo/<id>.mid)
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { parseMidi, midiToScore, writeMidi } from '../src/core/midi.js';

const SRC = 'public/obras/villancicos';
const PIEZAS = [
  { id: 'primera-noel', file: 'first_noel.mid', staves: [['upper'], ['lower']] },
  { id: 'villancico-willis', file: 'carol.mid', staves: [['upper'], ['lower']] },
  // Polaco a tres pentagramas: dos voces femeninas sueltas y las masculinas juntas.
  { id: 'nuz-my-dzis', file: 'Nuz_my_dzis_krzescijani.mid', voices: { S: 'women', A: 'womena' }, staves: [null, ['men']], estrofas: 3 },
];

// Valor determinista en [-1, 1] para pequeñas variaciones de dinámica.
const jitter = (k) => { const x = Math.sin(k * 12.9898) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };

function voces(score, pieza) {
  const beat = 60 / score.bpm;
  const out = { S: [], A: [], T: [], B: [] };
  const toBeat = (n) => ({ beat: n.t / beat, len: n.dur / beat, note: n.note });
  // Separa un pentagrama de dos voces: la nota más aguda de cada ataque es la voz alta, la
  // más grave la baja; una nota sola la cantan ambas.
  const split = (names, hi, lo) => {
    const ns = score.notes.filter((n) => names.includes(n.trackName));
    const groups = new Map();
    for (const n of ns) {
      const k = Math.round(n.t * 100);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(n);
    }
    for (const g of groups.values()) {
      g.sort((a, b) => b.note - a.note);
      out[hi].push(toBeat(g[0]));
      out[lo].push(toBeat(g[g.length - 1]));
    }
  };
  if (pieza.staves[0]) split(pieza.staves[0], 'S', 'A');
  if (pieza.staves[1]) split(pieza.staves[1], 'T', 'B');
  for (const [v, name] of Object.entries(pieza.voices ?? {})) {
    out[v] = score.notes.filter((n) => n.trackName === name).map(toBeat);
  }
  return out;
}

function orquestar(pieza) {
  const score = midiToScore(parseMidi(readFileSync(`${SRC}/${pieza.file}`)));
  const V = voces(score, pieza);
  const len = Math.ceil(Math.max(...Object.values(V).flat().map((n) => n.beat + n.len)));
  const total = len * (pieza.estrofas ?? 2);
  const T = {};
  const add = (name, n, off, vel, dt = 0) => (T[name] ||= []).push({ beat: n.beat + off, len: Math.max(0.1, n.len * 0.96), note: n.note + dt, vel });
  // Dinámica: tiempos fuertes un poco más fuertes, arco de frase y crescendo hacia el final.
  const dyn = (n, off, base) => {
    const b = n.beat + off;
    const strong = Math.abs(b - Math.round(b)) < 0.01 ? 0.06 : 0;
    const phrase = 0.06 * Math.sin((b / 8) * Math.PI);
    const ending = 0.08 * Math.max(0, (b - total + 8) / 8);
    return Math.min(1, Math.max(0.25, base + strong + phrase + ending + jitter(b * 7 + n.note) * 0.03));
  };
  // Escala de la obra: las siete clases de altura más usadas, para que el glissando suene en
  // el tono (en el arpa basta con dejar los pedales como están y barrer las cuerdas)
  const hist = new Array(12).fill(0);
  for (const n of Object.values(V).flat()) hist[n.note % 12] += n.len;
  const scale = new Set(hist.map((w, pc) => [w, pc]).sort((x, y) => y[0] - x[0]).slice(0, 7).map(([, pc]) => pc));
  const gliss = (from, to, beat, dur, vel) => {
    const step = from < to ? 1 : -1, ns = [];
    for (let n = from; step > 0 ? n <= to : n >= to; n += step) if (scale.has(((n % 12) + 12) % 12)) ns.push(n);
    ns.forEach((note, k) => (T.arpa ||= []).push({ beat: beat + (k / ns.length) * dur, len: 0.9, note, vel: Math.min(1, vel + 0.12 * (k / ns.length)) }));
  };
  const estrofas = pieza.estrofas ?? 2;
  for (let e = 0; e < estrofas; e++) {
    const off = e * len, full = e === estrofas - 1, mid = e > 0;
    for (const n of V.S) add('violin', n, off, dyn(n, off, full ? 0.78 : 0.68));
    for (const n of V.A) add(mid ? 'flauta' : 'piano', n, off, dyn(n, off, mid ? 0.66 : 0.55));
    for (const n of V.T) add(mid ? 'corno' : 'piano', n, off, dyn(n, off, mid ? 0.62 : 0.52));
    for (const n of V.B) add('chelo', n, off, dyn(n, off, full ? 0.74 : 0.66));
    if (mid) {
      for (const n of V.B) add('bajo', n, off, dyn(n, off, 0.7), -12);
      for (const n of V.S) add('marimba', n, off, dyn(n, off, 0.55), 12);
    }
    // Campanitas (la máquina de balines): acentos en las notas largas de la primera estrofa
    // y la melodía completa, dos octavas arriba, en la última.
    for (const n of V.S) if (full || (e === 0 && n.len >= 1)) add('campanitas', n, off, dyn(n, off, full ? 0.62 : 0.5), 24);
    // Campanas tubulares: tañen las notas largas de la soprano en la última estrofa (en su
    // registro, do4–fa5) y el acorde final.
    if (full) for (const n of V.S) if (n.len >= 1) {
      let note = n.note;
      while (note > 77) note -= 12;
      while (note < 60) note += 12;
      add('campanas', { ...n, note, len: Math.max(n.len, 2) }, off, dyn(n, off, 0.6));
    }
    // Arpa: el acorde de las cuatro voces en cada ataque del bajo (con el bajo doblado a la
    // octava grave). En las primeras estrofas se rasguea de abajo arriba; en la última, si el
    // acorde dura un tiempo o más, se quiebra en arpegio de corcheas que sube y baja.
    for (const b of V.B) {
      const at = b.beat + 0.01;
      const sounding = (v) => V[v].find((n) => n.beat <= at && n.beat + n.len > at)?.note;
      const chord = [...new Set([b.note - 12, b.note, sounding('T'), sounding('A'), sounding('S')].filter((x) => x != null))].sort((x, y) => x - y);
      if (full && b.len >= 1) {
        const up = [...chord, ...chord.slice(1, -1).reverse()];
        for (let k = 0, t = 0; t < b.len - 0.01; k++, t += 0.5) {
          add('arpa', { beat: b.beat + t, len: 1.2, note: up[k % up.length] }, off, dyn(b, off + t, 0.5 + (k % up.length === 0 ? 0.06 : 0)));
        }
      } else {
        chord.forEach((note, k) => add('arpa', { beat: b.beat + k * 0.06, len: Math.max(0.8, b.len), note }, off, dyn(b, off, mid ? 0.5 : 0.56)));
      }
    }
    // Glissando: barrido diatónico de dos octavas que desemboca en el primer tiempo de cada
    // estrofa nueva, desde dos octavas bajo la soprano hasta su primera nota
    if (e > 0) {
      const first = V.S.reduce((m, n) => (n.beat < m.beat ? n : m));
      gliss(first.note - 24, first.note, off - 1, 1, 0.5);
    }
    if (full) {
      // El teclado acompaña con las cuatro voces y el mirlo canta en las cadencias.
      for (const v of ['S', 'A', 'T', 'B']) for (const n of V[v]) add('piano', n, off, dyn(n, off, 0.42));
    }
  }
  // Glissando final: sobre el último acorde, de lo más agudo a lo más grave
  const lastS = V.S.reduce((m, n) => (n.beat > m.beat ? n : m));
  const lastB = V.B.reduce((m, n) => (n.beat > m.beat ? n : m));
  gliss(lastS.note + 12, lastB.note - 12, total - len + lastB.beat + 0.25, 1.25, 0.46);
  // El mirlo entra en las notas largas de la soprano en la última estrofa.
  const last = (estrofas - 1) * len;
  for (const n of V.S) if (n.len >= 1.5) add('mirlo', { ...n, len: Math.min(n.len, 1.5) }, last, 0.6, 12);
  return writeMidi({
    bpm: score.bpm,
    tracks: [
      { name: 'Violín · soprano', ch: 0, program: 40, notes: T.violin },
      { name: 'Flauta · contralto', ch: 1, program: 73, notes: T.flauta ?? [] },
      { name: 'Corno · tenor', ch: 2, program: 60, notes: T.corno ?? [] },
      { name: 'Chelo · voz grave', ch: 3, program: 42, notes: T.chelo },
      { name: 'Contrabajo', ch: 4, program: 43, notes: T.bajo ?? [] },
      { name: 'Marimba', ch: 5, program: 12, notes: T.marimba ?? [] },
      { name: 'Teclado', ch: 6, program: 0, notes: T.piano },
      { name: 'Campanitas', ch: 8, program: 9, notes: T.campanitas ?? [] },
      { name: 'Campanas tubulares', ch: 10, program: 14, notes: T.campanas ?? [] },
      { name: 'Arpa', ch: 11, program: 46, notes: T.arpa ?? [] },
      { name: 'Mirlo', ch: 7, program: 123, notes: T.mirlo ?? [] },
    ].filter((t) => t.notes.length),
  });
}

mkdirSync('public/demo', { recursive: true });
for (const p of PIEZAS) {
  writeFileSync(`public/demo/${p.id}.mid`, orquestar(p));
  console.log(`public/demo/${p.id}.mid`);
}
// El Kontakion ya trae instrumentos (oboe, corno inglés, viola, chelo): se usa tal cual.
copyFileSync(`${SRC}/bortniansky-xmas-kontakion.mid`, 'public/demo/kontakion.mid');
console.log('public/demo/kontakion.mid');
