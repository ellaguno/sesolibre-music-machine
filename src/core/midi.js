// Lector y escritor mínimo de archivos MIDI estándar (SMF tipo 0 y 1).
// Sin dependencias: funciona igual en el navegador y en Node.

export function parseMidi(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let p = 0;
  const u32 = () => (data[p++] << 24 | data[p++] << 16 | data[p++] << 8 | data[p++]) >>> 0;
  const u16 = () => (data[p++] << 8) | data[p++];
  const str = (n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(data[p++]); return s; };
  const vlq = () => { let v = 0, b; do { b = data[p++]; v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };

  if (str(4) !== 'MThd') throw new Error('No es un archivo MIDI');
  const hlen = u32();
  const format = u16(), ntracks = u16(), division = u16();
  p += hlen - 6;
  if (division & 0x8000) throw new Error('MIDI con división SMPTE no soportado');

  const tracks = [];
  for (let t = 0; t < ntracks && p < data.length; t++) {
    const id = str(4), len = u32(), end = p + len;
    if (id !== 'MTrk') { p = end; continue; }
    const events = [];
    let tick = 0, status = 0, name = '';
    while (p < end) {
      tick += vlq();
      let b = data[p];
      if (b & 0x80) { status = b; p++; } // si no, running status
      const type = status & 0xf0, ch = status & 0x0f;
      if (status === 0xff) {
        const mt = data[p++], ml = vlq(), mstart = p;
        if (mt === 0x51) events.push({ tick, kind: 'tempo', usPerBeat: (data[p] << 16) | (data[p + 1] << 8) | data[p + 2] });
        else if (mt === 0x58) events.push({ tick, kind: 'timesig', num: data[p], den: 2 ** data[p + 1] });
        else if (mt === 0x59) events.push({ tick, kind: 'keysig', sf: (data[p] << 24) >> 24, mi: data[p + 1] });
        else if (mt === 0x03) name = new TextDecoder().decode(data.subarray(p, p + ml));
        p = mstart + ml;
      } else if (status === 0xf0 || status === 0xf7) {
        p += vlq();
      } else if (type === 0x90 || type === 0x80) {
        const note = data[p++], vel = data[p++];
        events.push({ tick, kind: (type === 0x90 && vel > 0) ? 'on' : 'off', ch, note, vel });
      } else if (type === 0xc0) {
        events.push({ tick, kind: 'program', ch, program: data[p++] });
      } else if (type === 0xd0) {
        p += 1;
      } else {
        p += 2; // A0, B0, E0
      }
    }
    p = end;
    tracks.push({ name, events });
  }
  return { format, division, tracks };
}

// Convierte el MIDI en notas con tiempos en segundos (respeta cambios de tempo).
export function midiToScore(midi) {
  const tempos = [];
  for (const tr of midi.tracks) for (const e of tr.events) if (e.kind === 'tempo') tempos.push(e);
  tempos.sort((a, b) => a.tick - b.tick);
  if (!tempos.length || tempos[0].tick > 0) tempos.unshift({ tick: 0, usPerBeat: 500000 });
  // Segmentos acumulados para convertir tick → segundos.
  const segs = [];
  let sec = 0;
  for (let i = 0; i < tempos.length; i++) {
    if (i > 0) sec += (tempos[i].tick - tempos[i - 1].tick) * tempos[i - 1].usPerBeat / 1e6 / midi.division;
    segs.push({ tick: tempos[i].tick, sec, spt: tempos[i].usPerBeat / 1e6 / midi.division });
  }
  const toSec = (tick) => {
    let s = segs[0];
    for (const g of segs) { if (g.tick <= tick) s = g; else break; }
    return s.sec + (tick - s.tick) * s.spt;
  };

  const notes = [];
  midi.tracks.forEach((tr, ti) => {
    const open = new Map();
    const prog = {};
    for (const e of tr.events) {
      if (e.kind === 'program') prog[e.ch] = e.program;
      if (e.kind === 'on') {
        e.program = prog[e.ch] ?? null;
        const k = e.ch * 128 + e.note;
        if (!open.has(k)) open.set(k, []);
        open.get(k).push(e);
      } else if (e.kind === 'off') {
        const st = open.get(e.ch * 128 + e.note);
        const on = st && st.shift();
        if (on) {
          const t = toSec(on.tick);
          notes.push({ t, dur: Math.max(0.03, toSec(e.tick) - t), note: on.note, vel: on.vel / 127, ch: on.ch, track: ti, trackName: tr.name, program: on.program });
        }
      }
    }
  });
  notes.sort((a, b) => a.t - b.t || a.note - b.note);
  const bpm = 60e6 / tempos[0].usPerBeat;
  const duration = notes.reduce((m, n) => Math.max(m, n.t + n.dur), 0);
  return { notes, bpm, duration, beat: 60 / bpm };
}

// --- Escritura (para generar obras demo) ---
export function writeMidi({ bpm = 120, division = 480, tracks }) {
  const out = [];
  const push = (...b) => out.push(...b);
  const u32 = (v) => push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
  const u16 = (v) => push((v >>> 8) & 255, v & 255);
  const vlq = (v, arr) => {
    const bytes = [v & 0x7f];
    while ((v >>= 7)) bytes.unshift((v & 0x7f) | 0x80);
    arr.push(...bytes);
  };
  const ascii = (s) => [...s].map((c) => c.charCodeAt(0));

  push(...ascii('MThd')); u32(6); u16(1); u16(tracks.length + 1); u16(division);
  const meta = [];
  vlq(0, meta); const us = Math.round(60e6 / bpm);
  meta.push(0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255);
  vlq(0, meta); meta.push(0xff, 0x2f, 0);
  push(...ascii('MTrk')); u32(meta.length); push(...meta);

  for (const tr of tracks) {
    // notas en beats → eventos en ticks
    const ev = [];
    for (const n of tr.notes) {
      const on = Math.round(n.beat * division), off = Math.round((n.beat + n.len) * division);
      ev.push({ tick: on, b: [0x90 | tr.ch, n.note, Math.round((n.vel ?? 0.8) * 127)] });
      ev.push({ tick: off, b: [0x80 | tr.ch, n.note, 0], off: true });
    }
    ev.sort((a, b) => a.tick - b.tick || (b.off ? 1 : 0) - (a.off ? 1 : 0));
    const body = [];
    vlq(0, body); const nm = [...new TextEncoder().encode(tr.name)]; body.push(0xff, 0x03); vlq(nm.length, body); body.push(...nm);
    if (tr.program != null) { vlq(0, body); body.push(0xc0 | tr.ch, tr.program); }
    let last = 0;
    for (const e of ev) { vlq(e.tick - last, body); body.push(...e.b); last = e.tick; }
    vlq(0, body); body.push(0xff, 0x2f, 0);
    push(...ascii('MTrk')); u32(body.length); push(...body);
  }
  return new Uint8Array(out);
}

// --- Documento editable: el MIDI en ticks, con su mapa de tempo, listo para volver a escribirse.
// Conserva pistas (mismo orden y número, así las claves pista:canal no cambian), nombres,
// cambios de programa y tempo. Se pierden controladores y pitch bend, que el visor no usa.
export function midiToDoc(midi) {
  let id = 0;
  const tempos = [], timeSigs = [], keySigs = [];
  const tracks = midi.tracks.map((tr) => {
    const open = new Map(), notes = [], programs = [];
    for (const e of tr.events) {
      if (e.kind === 'tempo') tempos.push({ tick: e.tick, usPerBeat: e.usPerBeat });
      else if (e.kind === 'timesig') timeSigs.push({ tick: e.tick, num: e.num, den: e.den });
      else if (e.kind === 'keysig') keySigs.push({ tick: e.tick, sf: e.sf, mi: e.mi });
      else if (e.kind === 'program') programs.push({ tick: e.tick, ch: e.ch, program: e.program });
      else if (e.kind === 'on') {
        const k = e.ch * 128 + e.note;
        if (!open.has(k)) open.set(k, []);
        open.get(k).push(e);
      } else if (e.kind === 'off') {
        const on = open.get(e.ch * 128 + e.note)?.shift();
        if (on) notes.push({ id: ++id, tick: on.tick, len: Math.max(1, e.tick - on.tick), note: on.note, vel: on.vel, ch: on.ch });
      }
    }
    notes.sort((a, b) => a.tick - b.tick || a.note - b.note);
    return { name: tr.name, programs, notes };
  });
  tempos.sort((a, b) => a.tick - b.tick);
  if (!tempos.length || tempos[0].tick > 0) tempos.unshift({ tick: 0, usPerBeat: 500000 });
  timeSigs.sort((a, b) => a.tick - b.tick);
  keySigs.sort((a, b) => a.tick - b.tick);
  return { division: midi.division, tempos, timeSigs, keySigs, tracks, nextId: id + 1 };
}

// Conversión ticks ↔ segundos según el mapa de tempo del documento.
export function tempoMap(doc) {
  const segs = [];
  let sec = 0;
  doc.tempos.forEach((tp, i) => {
    if (i > 0) sec += (tp.tick - doc.tempos[i - 1].tick) * doc.tempos[i - 1].usPerBeat / 1e6 / doc.division;
    segs.push({ tick: tp.tick, sec, spt: tp.usPerBeat / 1e6 / doc.division });
  });
  return {
    toSec(tick) { let s = segs[0]; for (const g of segs) { if (g.tick <= tick) s = g; else break; } return s.sec + (tick - s.tick) * s.spt; },
    toTick(sec) { let s = segs[0]; for (const g of segs) { if (g.sec <= sec) s = g; else break; } return s.tick + (sec - s.sec) / s.spt; },
  };
}

export function writeDoc(doc) {
  const out = [];
  const push = (...b) => { for (const x of b) out.push(x); };
  const u32 = (v) => push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
  const u16 = (v) => push((v >>> 8) & 255, v & 255);
  const vlq = (v, arr) => { const bytes = [v & 0x7f]; while ((v >>>= 7)) bytes.unshift((v & 0x7f) | 0x80); for (const b of bytes) arr.push(b); };
  const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
  push(...ascii('MThd')); u32(6); u16(1); u16(doc.tracks.length); u16(doc.division);
  doc.tracks.forEach((tr, ti) => {
    const ev = [];
    if (ti === 0) for (const tp of doc.tempos) ev.push({ tick: tp.tick, o: 0, b: [0xff, 0x51, 3, (tp.usPerBeat >> 16) & 255, (tp.usPerBeat >> 8) & 255, tp.usPerBeat & 255] });
    if (ti === 0) for (const ts of doc.timeSigs || []) ev.push({ tick: ts.tick, o: 0, b: [0xff, 0x58, 4, ts.num, Math.round(Math.log2(ts.den)), 24, 8] });
    if (ti === 0) for (const ks of doc.keySigs || []) ev.push({ tick: ks.tick, o: 0, b: [0xff, 0x59, 2, ks.sf & 255, ks.mi] });
    for (const p of tr.programs) ev.push({ tick: p.tick, o: 1, b: [0xc0 | p.ch, p.program] });
    for (const n of tr.notes) {
      const tick = Math.max(0, Math.round(n.tick)), len = Math.max(1, Math.round(n.len));
      ev.push({ tick, o: 3, b: [0x90 | n.ch, n.note, Math.max(1, Math.min(127, Math.round(n.vel)))] });
      ev.push({ tick: tick + len, o: 2, b: [0x80 | n.ch, n.note, 0] }); // los "off" antes que los "on" del mismo tick
    }
    ev.sort((a, b) => a.tick - b.tick || a.o - b.o);
    const body = [];
    if (tr.name) { const nm = [...new TextEncoder().encode(tr.name)]; vlq(0, body); body.push(0xff, 0x03); vlq(nm.length, body); for (const b of nm) body.push(b); }
    let last = 0;
    for (const e of ev) { vlq(e.tick - last, body); for (const b of e.b) body.push(b); last = e.tick; }
    vlq(0, body); body.push(0xff, 0x2f, 0);
    push(...ascii('MTrk')); u32(body.length);
    for (const b of body) out.push(b);
  });
  return new Uint8Array(out);
}
