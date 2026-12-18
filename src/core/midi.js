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
