import * as THREE from 'three';
import { CamMarimba } from '../instruments/marimba.js';
import { RailBass } from '../instruments/railbass.js';
import { PistonDrums } from '../instruments/pistondrums.js';

// Asigna las pistas de la partitura a máquinas y arma la "actuación":
// instrumentos en escena + lista de eventos de sonido.
export function buildPerformance(score) {
  const drumNotes = score.notes.filter((n) => n.ch === 9);
  const pitched = score.notes.filter((n) => n.ch !== 9);
  // Agrupa por pista y detecta la más grave como bajo.
  const byTrack = new Map();
  for (const n of pitched) { if (!byTrack.has(n.track)) byTrack.set(n.track, []); byTrack.get(n.track).push(n); }
  let bassTrack = null, lowest = Infinity;
  for (const [tr, ns] of byTrack) {
    const mean = ns.reduce((s, n) => s + n.note, 0) / ns.length;
    if (mean < lowest) { lowest = mean; bassTrack = tr; }
  }
  if (lowest >= 55 || byTrack.size < 2) bassTrack = null;
  const bassNotes = bassTrack == null ? [] : byTrack.get(bassTrack);
  const melodic = pitched.filter((n) => n.track !== bassTrack);

  const instruments = [];
  const root = new THREE.Group();
  root.name = 'Maquinas';
  const place = (inst, x, z, ry) => {
    inst.group.position.set(x, 0, z);
    inst.group.rotation.y = ry;
    root.add(inst.group);
    instruments.push(inst);
  };
  if (melodic.length) place(new CamMarimba(melodic), 0, 0.5, 0);
  if (bassNotes.length) place(new RailBass(bassNotes), -2.5, -0.3, 0.5);
  if (drumNotes.length) place(new PistonDrums(drumNotes), 2.6, -0.4, -0.5);

  // Eventos de audio (incluye la capa mecánica).
  const events = [];
  for (const inst of instruments) {
    for (const n of inst.notes) {
      const pan = inst.panOf(n.note);
      if (inst.kind === 'marimba') events.push({ t: n.t, key: `mar:${n.note}`, vel: n.vel, pan });
      else if (inst.kind === 'bass') events.push({ t: n.t, key: `bass:${inst.pitches[n.string]}`, vel: n.vel, pan });
      else {
        events.push({ t: n.t, key: `drum:${n.voice}`, vel: n.vel, pan });
        if (n.voice !== 'hatC' && n.voice !== 'hatO') events.push({ t: inst.windupTime(n), key: 'mech:hiss', vel: 0.25 + 0.25 * n.vel, pan });
      }
    }
  }
  events.sort((a, b) => a.t - b.t);

  const duration = score.duration + 2.5;
  root.updateMatrixWorld(true);
  for (const inst of instruments) inst.focus = inst.group.localToWorld(inst.focusLocal.clone());

  return {
    score, instruments, root, events, duration,
    update(t) { for (const i of instruments) i.update(t); },
    animated() { return instruments.flatMap((i) => i.animated); },
  };
}
