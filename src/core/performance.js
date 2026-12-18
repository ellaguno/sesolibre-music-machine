import * as THREE from 'three';
import { CamMarimba } from '../instruments/marimba.js';
import { RailBass } from '../instruments/railbass.js';
import { PistonDrums, drumVoice } from '../instruments/pistondrums.js';
import { resolvePart, splitInstrument, chooseArt, panOf, sendOf, GM_DRUMS } from '../audio/gm.js';

const MALLETS = new Set(['marimba', 'xilofono', 'vibrafono', 'glockenspiel']);

// Agrupa las notas en partes (pista + canal) y decide el instrumento de cada una.
function buildParts(score) {
  const map = new Map();
  for (const n of score.notes) {
    const k = `${n.track}:${n.ch}`;
    if (!map.has(k)) map.set(k, { key: k, name: n.trackName || '', ch: n.ch, drums: n.ch === 9, program: null, notes: [] });
    const p = map.get(k);
    p.notes.push(n);
    if (p.program == null && n.program != null) p.program = n.program;
  }
  const parts = [...map.values()];
  for (const p of parts) p.res = resolvePart(p);
  // Sin programa ni nombre reconocible: la pista más grave es el bajo, el resto marimba (comportamiento original).
  const unknown = parts.filter((p) => !p.drums && !p.res);
  if (unknown.length) {
    const mean = (p) => p.notes.reduce((s, n) => s + n.note, 0) / p.notes.length;
    const lowest = unknown.reduce((a, b) => (mean(b) < mean(a) ? b : a));
    for (const p of unknown) p.res = p === lowest && mean(p) < 55 && parts.length > 1 ? { inst: 'contrabajo', art: 'pizz' } : { inst: 'marimba' };
  }
  return parts;
}

const label = (bank, id) => bank.instrument(id)?.name || id;

export function buildPerformance(score, bank) {
  bank.resetRoundRobin();
  const parts = buildParts(score);
  const beat = score.beat;

  // --- Máquinas ---
  const drumNotes = parts.filter((p) => p.drums).flatMap((p) => p.notes);
  const bassPart = parts.find((p) => p.res?.inst === 'contrabajo');
  const malletNotes = parts.filter((p) => MALLETS.has(p.res?.inst)).flatMap((p) => p.notes);

  const instruments = [];
  const root = new THREE.Group();
  root.name = 'Maquinas';
  const place = (inst, x, z, ry) => {
    inst.group.position.set(x, 0, z);
    inst.group.rotation.y = ry;
    root.add(inst.group);
    instruments.push(inst);
    return inst;
  };
  const marimba = malletNotes.length ? place(new CamMarimba(malletNotes), 0, 0.5, 0) : null;
  const bass = bassPart ? place(new RailBass(bassPart.notes), -2.5, -0.3, 0.5) : null;
  const drums = drumNotes.length ? place(new PistonDrums(drumNotes), 2.6, -0.4, -0.5) : null;

  // --- Eventos de audio ---
  const events = [];
  const sampled = (n, inst, art, pan, family, extra = {}) => {
    const pick = bank.pick(inst, art, n.note, n.vel);
    if (!pick) return false;
    events.push({ t: n.t, dur: n.dur, vel: n.vel, pan, ...pick, send: sendOf(family), ...extra });
    return true;
  };

  for (const p of parts) {
    if (p.drums) continue;
    for (const n of p.notes) {
      const r = p.res;
      const inst = r.group ? splitInstrument(r.group, n.note) : r.inst;
      let pan = panOf(inst);
      // Lo que toca una máquina suena desde donde está la máquina.
      if (marimba && MALLETS.has(inst)) pan = marimba.panOf(n.note);
      if (bass && p === bassPart) pan = bass.panOf(n.note);
      const family = bank.instrument(inst)?.family;
      if (r.perc) { sampled(n, 'percusion', r.perc, pan, 'percusion'); continue; }
      const art = chooseArt(bank, inst, r.art, n.dur, beat);
      if (bank.ok && sampled(n, inst, art, pan, family)) continue;
      // Respaldo sintético (sin banco)
      if (inst === 'contrabajo') events.push({ t: n.t, key: `bass:${bass ? bass.pitches[bass.stringOf(n.note)] : n.note}`, vel: n.vel, pan });
      else events.push({ t: n.t, key: `mar:${marimba ? marimba.fold(n.note) : n.note}`, vel: n.vel, pan });
    }
  }

  if (drums) {
    for (const n of drums.notes) {
      const pan = drums.panOf(n.note);
      const v = n.voice;
      // Bombo: golpe sintético con cuerpo de bombo de concierto; hi-hat sintético; lo demás, muestras reales.
      if (v === 'kick') {
        events.push({ t: n.t, key: 'drum:kick', vel: n.vel, pan });
        if (bank.ok) sampled({ ...n, vel: n.vel * 0.6 }, 'percusion', 'bombo_orq', pan, 'percusion', { gainMul: 0.45 });
      } else if (v === 'hatC' || v === 'hatO') {
        events.push({ t: n.t, key: `drum:${v}`, vel: n.vel, pan });
      } else {
        const piece = GM_DRUMS[n.note];
        if (!(bank.ok && piece && sampled(n, 'percusion', piece, pan, 'percusion'))) events.push({ t: n.t, key: `drum:${v}`, vel: n.vel, pan });
      }
      if (v !== 'hatC' && v !== 'hatO') events.push({ t: drums.windupTime(n), key: 'mech:hiss', vel: 0.25 + 0.25 * n.vel, pan });
    }
  }

  // Crujidos del carro del bajo en los saltos largos (textura de maquinaria).
  if (bass && bank.has('mecanica', 'crujido')) {
    const ns = bass.sortedNotes;
    for (let i = 1; i < ns.length; i++) {
      const jump = Math.abs(ns[i].string - ns[i - 1].string);
      if (jump >= 3) sampled({ t: ns[i - 1].t + 0.08, note: 60, vel: 0.35 + 0.05 * jump, dur: 0.5 }, 'mecanica', 'crujido', bass.panOf(ns[i].note), 'mecanica', { gainMul: 0.4 });
    }
  }
  events.sort((a, b) => a.t - b.t);

  const duration = score.duration + 3;
  root.updateMatrixWorld(true);
  for (const inst of instruments) inst.focus = inst.group.localToWorld(inst.focusLocal.clone());

  // Resumen de partes para la interfaz
  const summary = parts.map((p) => {
    const r = p.res;
    let what;
    if (p.drums) what = 'Batería de pistones';
    else if (r.group) what = r.group === 'cuerdas' ? 'Cuerdas (violines, violas, chelos, contrabajo)' : 'Metales (trompeta, corno, trombón, tuba)';
    else if (r.perc) what = label(bank, 'percusion');
    else what = label(bank, r.inst);
    const machine = p.drums ? 'drums' : p === bassPart ? 'bass' : MALLETS.has(r.inst) ? 'marimba' : null;
    return { name: p.name || `Pista ${p.key}`, what, notes: p.notes.length, machine };
  });

  return {
    score, instruments, root, events, duration, parts: summary,
    files: [...new Set(events.filter((e) => e.file).map((e) => e.file))],
    update(t) { for (const i of instruments) i.update(t); },
    animated() { return instruments.flatMap((i) => i.animated); },
  };
}

export { drumVoice };
