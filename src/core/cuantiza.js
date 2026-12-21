// Del MIDI a una partitura escribible: compases, pentagramas, acordes, silencios y ligaduras.
// Sin dependencias: lo dibuja src/partitura.js con VexFlow y se puede probar en Node.
//
// Unidad de tiempo: la semicorchea (u = division / 4 ticks). Cada pentagrama tiene una sola
// voz: en cada ataque suena un acorde que dura hasta el siguiente ataque o hasta que se suelta,
// y los huecos son silencios. Las duraciones se parten en figuras con puntillo o ligadas
// respetando los tiempos del compás, como se escribirían a mano.

import { midiToDoc, parseMidi, tempoMap } from './midi.js';

const FIG = { 16: 'w', 12: 'hd', 8: 'h', 6: 'qd', 4: 'q', 3: '8d', 2: '8', 1: '16' };
const ORDER = [16, 12, 8, 6, 4, 3, 2, 1];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const KEY_NAMES = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const SHARP = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
const FLAT = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'];

// Armadura: la del MIDI o, si no trae, la tonalidad mayor cuyas notas cubren más duración.
function keyOf(doc, notes) {
  if (doc.keySigs?.length) return doc.keySigs[0].sf;
  const h = new Array(12).fill(0);
  for (const n of notes) h[n.note % 12] += n.len;
  let best = 0, bestV = -1;
  for (let sf = -6; sf <= 6; sf++) {
    const tonic = (((sf * 7) % 12) + 12) % 12;
    const v = MAJOR.reduce((s, d) => s + h[(tonic + d) % 12], 0) + (sf === 0 ? 1e-6 : 0);
    if (v > bestV) { bestV = v; best = sf; }
  }
  return best;
}

export const keyName = (sf) => KEY_NAMES[sf + 7];
export function pitchName(n, sf) {
  const name = (sf < 0 ? FLAT : SHARP)[n % 12];
  return `${name}/${Math.floor(n / 12) - 1}`;
}

// Compases (en semicorcheas) según los cambios de compás del MIDI, hasta cubrir `end`.
function measuresOf(doc, u, end) {
  const sigs = (doc.timeSigs?.length ? doc.timeSigs : [{ tick: 0, num: 4, den: 4 }]).map((s) => ({ at: Math.round(s.tick / u), num: s.num, den: s.den }));
  if (sigs[0].at > 0) sigs.unshift({ at: 0, num: 4, den: 4 });
  const out = [];
  let at = 0, si = 0;
  while (at < end || !out.length) {
    while (si + 1 < sigs.length && sigs[si + 1].at <= at) si++;
    const { num, den } = sigs[si];
    const len = Math.max(1, Math.round((num * 16) / den));
    out.push({ s: at, e: at + len, num, den, beat: den === 8 && num % 3 === 0 ? 6 : 16 / den });
    at += len;
  }
  return out;
}

// Parte una duración que empieza en p (dentro del compás) en figuras escribibles.
function split(p, L, beat) {
  const out = [];
  while (L > 0) {
    const inBeat = p % beat;
    let v = 1;
    for (const c of ORDER) {
      if (c > L) continue;
      const base = c === 12 || c === 6 || c === 3 ? (c / 3) * 2 : c;
      if (p % Math.min(base, beat) !== 0) continue;
      if (inBeat && c > beat - inBeat) continue; // a contratiempo no se cruza el tiempo
      v = c; break;
    }
    out.push(v); p += v; L -= v;
  }
  return out;
}

// Un pentagrama: sus notas → por compás, una lista de figuras { s, d, fig, keys[], rest, tie }.
function writeStaff(notes, measures) {
  const bars = measures.map(() => []);
  let ni = 0;
  const sorted = notes.slice().sort((a, b) => a.s - b.s);
  const active = [];
  measures.forEach((m, mi) => {
    while (ni < sorted.length && sorted[ni].s < m.e) active.push(sorted[ni++]);
    const segs = [];
    for (let k = active.length - 1; k >= 0; k--) {
      const n = active[k];
      if (n.e <= m.s) { active.splice(k, 1); continue; }
      segs.push({ s: Math.max(n.s, m.s) - m.s, e: Math.min(n.e, m.e) - m.s, note: n.note, cont: n.s < m.s, goes: n.e > m.e, id: n.id });
    }
    const onsets = [...new Set(segs.map((g) => g.s))].sort((a, b) => a - b);
    const len = m.e - m.s, out = bars[mi];
    const rest = (a, b) => {
      if (b <= a) return;
      if (a === 0 && b === len) { out.push({ s: 0, d: len, fig: 'w', keys: [], rest: true, whole: true }); return; }
      let p = a;
      for (const d of split(a, b - a, m.beat)) { out.push({ s: p, d, fig: FIG[d], keys: [], rest: true }); p += d; }
    };
    let cur = 0;
    onsets.forEach((o, i) => {
      const chord = segs.filter((g) => g.s === o);
      const next = i + 1 < onsets.length ? onsets[i + 1] : len;
      const end = Math.min(next, Math.max(...chord.map((g) => g.e)));
      rest(cur, o);
      const keys = [...new Set(chord.map((g) => g.note))].sort((a, b) => a - b);
      const goes = end === len && chord.some((g) => g.goes);
      const pieces = split(o, end - o, m.beat);
      let p = o;
      pieces.forEach((d, k) => {
        out.push({ s: p, d, fig: FIG[d], keys, rest: false, tie: k < pieces.length - 1 || goes, cont: k > 0 || chord.every((g) => g.cont), ids: chord.map((g) => g.id) });
        p += d;
      });
      cur = end;
    });
    rest(cur, len);
  });
  return bars;
}

/**
 * Lee el MIDI y arma la partitura.
 * names: { 'pista:canal': 'Nombre visible' } (los de las partes del visor).
 * Devuelve { u, key, measures, parts: [{ key, name, staves: [{ clef, bars }] }], reduction, toUnit(t) }.
 */
export function buildScore(bytes, names = {}) {
  const doc = midiToDoc(parseMidi(bytes));
  const u = doc.division / 4;
  const tm = tempoMap(doc);
  const all = [];
  const byPart = new Map();
  doc.tracks.forEach((tr, ti) => {
    for (const n of tr.notes) {
      if (n.ch === 9) continue; // la batería no va en pentagrama
      const s = Math.round(n.tick / u), e = Math.max(s + 1, Math.round((n.tick + n.len) / u));
      const q = { s, e, note: n.note, id: n.id, len: n.len };
      const k = `${ti}:${n.ch}`;
      if (!byPart.has(k)) byPart.set(k, { key: k, name: names[k] || tr.name || `Pista ${ti + 1}`, notes: [] });
      byPart.get(k).notes.push(q);
      all.push(q);
    }
  });
  const end = all.reduce((m, n) => Math.max(m, n.e), 1);
  const measures = measuresOf(doc, u, end);
  const sf = keyOf(doc, all);
  const staffsFor = (notes, forceGrand) => {
    const lo = Math.min(...notes.map((n) => n.note)), hi = Math.max(...notes.map((n) => n.note));
    const mean = notes.reduce((s, n) => s + n.note, 0) / notes.length;
    if (forceGrand || (lo < 53 && hi > 67 && notes.length > 24)) {
      return [
        { clef: 'treble', bars: writeStaff(notes.filter((n) => n.note >= 60), measures) },
        { clef: 'bass', bars: writeStaff(notes.filter((n) => n.note < 60), measures) },
      ];
    }
    return [{ clef: mean >= 57 ? 'treble' : 'bass', bars: writeStaff(notes, measures) }];
  };
  const parts = [...byPart.values()].sort((a, b) => {
    const m = (p) => p.notes.reduce((s, n) => s + n.note, 0) / p.notes.length;
    return m(b) - m(a); // de agudo a grave, como en una partitura de orquesta
  }).map((p) => ({ key: p.key, name: p.name, staves: staffsFor(p.notes) }));
  return {
    u, key: sf, keySpec: keyName(sf), measures, parts,
    reduction: all.length ? { key: '*', name: 'Reducción', staves: staffsFor(all, true) } : null,
    toUnit: (t) => tm.toTick(t) / u,
    toSec: (unit) => tm.toSec(unit * u),
  };
}
