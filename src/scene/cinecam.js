import * as THREE from 'three';
import { smoothstep } from '../core/motion.js';

// Cámara de "director": planos con cortes secos cada dos compases,
// eligiendo la máquina más activa de cada tramo. Es función pura de t.
export const CINE_FOV = 32;

export function createCineCam(perf) {
  const beat = perf.score.beat;
  const shotLen = beat * 8; // dos compases de 4/4
  const n = Math.max(1, Math.ceil(perf.duration / shotLen));
  const insts = perf.instruments;
  const center = new THREE.Vector3(0, 0.8, 0);
  const shots = [];
  const kinds = ['foco', 'bajo', 'foco', 'orbita', 'foco', 'cenital', 'foco', 'general'];
  for (let i = 0; i < n; i++) {
    const t0 = i * shotLen, t1 = t0 + shotLen;
    // Actividad relativa: notas del tramo frente al promedio de esa máquina (así la batería,
    // que siempre toca mucho, no se queda con todos los planos), evitando repetir la anterior.
    let best = null, bestCount = -1;
    const prev = shots.length ? shots[shots.length - 1].inst : null;
    const recent = shots.slice(-3).map((s) => s.inst);
    insts.forEach((inst) => {
      const c = inst.notes.filter((x) => x.t >= t0 && x.t < t1).length;
      if (!c) return;
      const avg = Math.max(1, inst.notes.length / n);
      const score = (c / avg) * (inst === prev ? 0.35 : recent.includes(inst) ? 0.7 : 1) * (1 + 0.05 * Math.min(c, 6));
      if (score > bestCount) { bestCount = score; best = inst; }
    });
    if (!best) { best = insts[0]; bestCount = 0; }
    let kind = i === 0 ? 'general' : i === n - 1 ? 'final' : kinds[(i - 1) % kinds.length];
    if (bestCount <= 0 && kind !== 'final') kind = 'general';
    shots.push({ t0, t1, kind, inst: best, seed: i });
  }
  // Con fuegos artificiales: los planos donde estalla el más fuerte se vuelven un plano
  // abierto y bajo que mira hacia arriba (escenario abajo, fuegos arriba). Uno de cada ~3.
  const bursts = perf.fireworks?.bursts || [];
  if (bursts.length) {
    const cands = shots.map((s, i) => {
      const inShot = bursts.filter((b) => b.t >= s.t0 + 0.3 && b.t < s.t1 - 0.8);
      return { i, score: inShot.reduce((a, b) => a + b.strength, 0) };
    }).filter((c) => c.score > 0 && c.i > 0 && c.i < shots.length - 1).sort((a, b) => b.score - a.score);
    const max = Math.max(1, Math.round(shots.length / 3));
    const used = new Set();
    for (const c of cands) {
      if (used.size >= max) break;
      if (used.has(c.i - 1) || used.has(c.i + 1)) continue;
      used.add(c.i);
      shots[c.i].kind = 'fuegos';
    }
  }
  const sky = bursts.length > 0;

  const tmp = new THREE.Vector3();
  function frontOf(inst) {
    const d = new THREE.Vector3(0, 0, 1).applyQuaternion(inst.group.quaternion);
    return d;
  }

  function at(t) {
    const s = shots[Math.min(shots.length - 1, Math.max(0, Math.floor(t / shotLen)))];
    const p = smoothstep((t - s.t0) / (s.t1 - s.t0) * 0.85 + 0.075);
    const pos = new THREE.Vector3(), target = new THREE.Vector3();
    const side = s.seed % 2 ? 1 : -1;
    switch (s.kind) {
      case 'general':
        pos.set(-7 + 4 * p, 3.4 - 0.4 * p, 10.5 - 0.8 * p);
        target.copy(center);
        break;
      case 'final':
        pos.set(0, 2.8 + 3 * p, 8 + 5 * p);
        target.copy(center);
        if (sky) { pos.y = 1.6 + 1.2 * p; target.set(0, 3.4, -3); } // el remate de fuegos en cuadro
        break;
      case 'fuegos':
        pos.set(side * (2.5 - 3 * p), 1.3 + 0.3 * p, 11.5 - 1.2 * p);
        target.set(side * 0.6, 3.7, -4);
        break;
      case 'orbita': {
        const a = -0.6 + 1.2 * p * side;
        pos.set(Math.sin(a) * 8.5, 3.8, Math.cos(a) * 8.5);
        target.copy(center);
        break;
      }
      case 'cenital': {
        const f = s.inst.focus;
        const a = 0.4 * p * side;
        pos.set(f.x + Math.sin(a) * 0.8, f.y + s.inst.dist * 1.1, f.z + s.inst.dist * 0.5 + Math.cos(a) * 0.3);
        target.copy(f);
        break;
      }
      case 'bajo': {
        const f = s.inst.focus, fr = frontOf(s.inst);
        const right = tmp.set(fr.z, 0, -fr.x);
        pos.copy(f).addScaledVector(fr, s.inst.dist - 0.4 * p).addScaledVector(right, side * (1.2 - 0.6 * p));
        // Ángulo bajo pero por encima de la superficie de trabajo, rasante sobre la máquina
        // (más abajo se veía sólo la parte inferior de mesas y teclados).
        pos.y = f.y + 0.1 + 0.05 * p;
        target.copy(f).add(new THREE.Vector3(0, 0.05, 0));
        break;
      }
      default: { // foco
        const f = s.inst.focus, fr = frontOf(s.inst);
        const right = new THREE.Vector3(fr.z, 0, -fr.x);
        // Todo escala con la distancia propia de la máquina (2.4 m es la referencia), para que
        // las pequeñas, como el pájaro, tengan un acercamiento a su medida.
        const k = s.inst.dist / 2.4;
        const d = s.inst.dist - 0.6 * k * p;
        pos.copy(f).addScaledVector(fr, d).addScaledVector(right, side * k * (0.9 - 1.4 * p));
        pos.y = f.y + k * (0.6 - 0.2 * p);
        target.copy(f);
      }
    }
    return { pos, target, fov: CINE_FOV };
  }

  return { shots, at, apply(cam, t) { const r = at(t); cam.position.copy(r.pos); cam.lookAt(r.target); if (cam.fov !== r.fov) { cam.fov = r.fov; cam.updateProjectionMatrix(); } } };
}
