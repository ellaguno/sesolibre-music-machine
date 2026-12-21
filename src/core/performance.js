import * as THREE from 'three';
import { aplicarEscenario } from '../scene/plataformas.js';
import { MACHINES, machineFor, buildGroup, drumVoice, layoutMachines } from '../machines/index.js';
import { windup } from '../machines/pistondrums.js';
import { RigMachine } from '../rig/animator.js';
import { resolvePart, splitInstrument, chooseArt, panOf, sendOf, GM_DRUMS } from '../audio/gm.js';

// Agrupa las notas en partes (pista + canal) y decide el instrumento de cada una.
// partInst: { claveDeParte: 'violin' | 'grupo:cuerdas' | 'perc:timbal' } elegido por el usuario.
function buildParts(score, partInst = {}) {
  const map = new Map();
  for (const n of score.notes) {
    const k = `${n.track}:${n.ch}`;
    if (!map.has(k)) map.set(k, { key: k, name: n.trackName || '', ch: n.ch, drums: n.ch === 9, program: null, notes: [] });
    const p = map.get(k);
    p.notes.push(n);
    if (p.program == null && n.program != null) p.program = n.program;
  }
  const parts = [...map.values()];
  for (const p of parts) {
    p.res = resolvePart(p);
    const o = !p.drums && partInst[p.key];
    if (o) { p.auto = p.res; p.res = o.startsWith('grupo:') ? { group: o.slice(6) } : o.startsWith('perc:') ? { perc: o.slice(5) } : { inst: o }; p.user = o; }
  }
  // Sin programa ni nombre reconocible: la pista más grave es el bajo, el resto marimba.
  const unknown = parts.filter((p) => !p.drums && !p.res);
  if (unknown.length) {
    const mean = (p) => p.notes.reduce((s, n) => s + n.note, 0) / p.notes.length;
    const lowest = unknown.reduce((a, b) => (mean(b) < mean(a) ? b : a));
    for (const p of unknown) p.res = p === lowest && mean(p) < 55 && parts.length > 1 ? { inst: 'contrabajo', art: 'pizz' } : { inst: 'marimba' };
  }
  return parts;
}

export function buildPerformance(score, bank, overrides, partInst, escenario) {
  bank.resetRoundRobin();
  const parts = buildParts(score, partInst);
  const beat = score.beat;

  // 1) Cada nota: instrumento, articulación y muestra (una sola vez, para que el round robin sea estable).
  const recs = [];
  for (const p of parts) {
    for (const n of p.notes) {
      if (p.drums) { recs.push({ n, part: p, inst: 'bateria', voice: drumVoice(n.note) }); continue; }
      const r = p.res;
      if (r.perc) { recs.push({ n, part: p, inst: 'percusion', art: r.perc }); continue; }
      const inst = r.group ? splitInstrument(r.group, n.note) : r.inst;
      const art = bank.ok ? chooseArt(bank, inst, r.art, n.dur, beat) : r.art;
      recs.push({ n, part: p, inst, art });
    }
  }
  recs.sort((a, b) => a.n.t - b.n.t || a.n.note - b.n.note);
  for (const r of recs) {
    if (r.inst === 'bateria') continue;
    r.pick = bank.pick(r.inst, r.art, r.n.note, r.n.vel);
    if (r.pick && r.inst.startsWith('ave_')) r.soundDur = Math.min(2.5, r.pick.length / r.pick.rate);
  }

  // 2) Máquinas: cada una recibe las notas de los instrumentos que acepta.
  const byMachine = new Map();
  for (const r of recs) {
    const def = machineFor(r.inst);
    if (!def) continue;
    r.machine = def.id;
    if (!byMachine.has(def.id)) byMachine.set(def.id, []);
    byMachine.get(def.id).push({ t: r.n.t, dur: r.n.dur, vel: r.n.vel, note: r.n.note, inst: r.inst, art: r.art, voice: r.voice, soundDur: r.soundDur });
  }
  const root = new THREE.Group();
  root.name = 'Maquinas';
  const instruments = [];
  const machines = new Map();
  const built = [];
  for (const def of MACHINES) {
    const notes = byMachine.get(def.id);
    if (!notes?.length) continue;
    built.push({ def, notes, group: buildGroup(def, notes, overrides) });
  }
  layoutMachines(built);
  const plataformas = aplicarEscenario(built, escenario);
  for (const { def, notes, group } of built) {
    root.add(group);
    const m = new RigMachine(group, notes, def);
    m.fromArtist = !!overrides?.get(def.id);
    if (def.attach) m.attachExtra(def.attach(m));
    instruments.push(m);
    machines.set(def.id, m);
  }
  root.updateMatrixWorld(true);
  for (const m of instruments) {
    m.focus = m.group.localToWorld(m.focusLocal.clone());
    m.dist = m.def.dist ?? 2.4;
  }

  // 3) Eventos de audio, con el panorama de la máquina que toca cada nota.
  const events = [];
  for (const r of recs) {
    const m = r.machine ? machines.get(r.machine) : null;
    events.push(...noteEvents(r, bank, m ? m.panOf(r.n.note) : panOf(r.inst)));
  }

  // Sonidos propios de las piezas extra (lanzamiento y caída de los balines).
  for (const m of instruments) for (const e of m.extra?.events || []) events.push({ ...e, pan: m.panOf(e.note) });

  // Crujidos de madera cuando un carro hace un recorrido largo.
  if (bank.has('mecanica', 'crujido')) {
    for (const m of instruments) {
      for (const a of m.acts) {
        if (a.p.accion !== 'carro') continue;
        for (let i = 1; i < a.hits.length; i++) {
          const d = Math.abs((a.p.objetivos.get(a.hits[i].note) ?? 0) - (a.p.objetivos.get(a.hits[i - 1].note) ?? 0));
          if (d < 0.25) continue;
          const pk = bank.pick('mecanica', 'crujido', 60, Math.min(0.9, 0.35 + d * 0.5));
          if (pk) events.push({ t: a.hits[i - 1].t + 0.08, dur: 0.5, vel: 0.5, pan: m.panOf(a.hits[i].note), ...pk, send: sendOf('mecanica'), gainMul: 0.4 });
        }
      }
    }
  }
  events.sort((a, b) => a.t - b.t);

  // Resumen de partes para la interfaz
  const summary = parts.map((p) => {
    const r = p.res;
    let what;
    if (p.drums) what = 'Batería';
    else if (r.group) what = r.group === 'cuerdas' ? 'Cuerdas (violines, violas, chelos, contrabajo)' : 'Metales (trompeta, corno, trombón, tuba)';
    else if (r.perc) what = bank.instrument('percusion')?.arts[r.perc]?.name || r.perc;
    else what = bank.instrument(r.inst)?.name || r.inst;
    const ms = [...new Set(recs.filter((x) => x.part === p && x.machine).map((x) => machines.get(x.machine)?.def.name))].filter(Boolean);
    return { key: p.key, name: p.name || `Pista ${p.key}`, what, notes: p.notes.length, machines: ms, drums: p.drums, user: p.user || null };
  });

  return {
    score, instruments, root, events, duration: score.duration + 3, parts: summary, plataformas,
    files: [...new Set(events.filter((e) => e.file).map((e) => e.file))],
    update(t) { for (const i of instruments) i.update(t); },
    // Una nota suelta de una parte, resuelta como las de la obra (instrumento, articulación,
    // muestra, paneo de su máquina): la usa el editor MIDI para que suene al tocarla.
    preview(key, note, vel, dur = 0.5) {
      const p = parts.find((x) => x.key === key);
      if (!p) return null;
      const n = { t: 0, dur, vel, note };
      let r;
      if (p.drums) r = { n, inst: 'bateria', voice: drumVoice(note) };
      else if (p.res.perc) r = { n, inst: 'percusion', art: p.res.perc };
      else {
        const inst = p.res.group ? splitInstrument(p.res.group, note) : p.res.inst;
        r = { n, inst, art: bank.ok ? chooseArt(bank, inst, p.res.art, dur, beat) : p.res.art };
      }
      if (r.inst !== 'bateria') {
        r.pick = bank.pick(r.inst, r.art, note, vel);
        if (r.pick && r.inst.startsWith('ave_')) r.soundDur = Math.min(2.5, r.pick.length / r.pick.rate);
      }
      const def = machineFor(r.inst);
      const m = def && instruments.find((i) => i.def?.id === def.id);
      return noteEvents(r, bank, m?.panOf ? m.panOf(note) : panOf(r.inst));
    },
    animated() { return instruments.flatMap((i) => i.animated); },
  };
}

/**
 * Eventos de audio de una nota ya resuelta (r: { n: {t, dur, vel, note}, inst, art, voice, pick,
 * machine }). Lo usan la obra completa y el taller, que toca notas sueltas.
 */
export function noteEvents(r, bank, pan) {
  const events = [];
  const push = (pick, family, extra = {}) => events.push({ t: r.n.t, dur: r.n.dur, vel: r.n.vel, pan, ...pick, send: sendOf(family), ...extra });
  const n = r.n;
  if (r.inst === 'bateria') {
    const v = r.voice;
    if (v === 'kick') {
      events.push({ t: n.t, key: 'drum:kick', vel: n.vel, pan });
      const pk = bank.pick('percusion', 'bombo_orq', 60, n.vel * 0.6);
      if (pk) push(pk, 'percusion', { gainMul: 0.45 });
    } else if (v === 'hatC' || v === 'hatO') {
      events.push({ t: n.t, key: `drum:${v}`, vel: n.vel, pan });
    } else {
      const piece = GM_DRUMS[n.note];
      const pk = piece && bank.pick('percusion', piece, 60, n.vel);
      if (pk) push(pk, 'percusion');
      else events.push({ t: n.t, key: `drum:${v}`, vel: n.vel, pan });
    }
    if (v !== 'hatC' && v !== 'hatO') events.push({ t: n.t - windup(v), key: 'mech:hiss', vel: 0.25 + 0.25 * n.vel, pan });
    return events;
  }
  if (r.pick) { push(r.pick, bank.instrument(r.inst)?.family); return events; }
  // Sin banco: respaldo sintético para marimba y bajo
  if (r.inst === 'contrabajo' || r.inst === 'guitarra') events.push({ t: n.t, key: `bass:${n.note}`, vel: n.vel * (r.inst === 'guitarra' ? 0.7 : 1), pan });
  else if (r.machine === 'marimba') events.push({ t: n.t, key: `mar:${n.note}`, vel: n.vel, pan });
  return events;
}
