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
    let best = null, bestCount = -1;
    insts.forEach((inst, k) => {
      const c = inst.notes.filter((x) => x.t >= t0 && x.t < t1).length * (k === (i % insts.length) ? 1.15 : 1);
      if (c > bestCount) { bestCount = c; best = inst; }
    });
    let kind = i === 0 ? 'general' : i === n - 1 ? 'final' : kinds[(i - 1) % kinds.length];
    if (bestCount <= 0 && kind !== 'final') kind = 'general';
    shots.push({ t0, t1, kind, inst: best, seed: i });
  }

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
        pos.set(-5.5 + 3 * p, 2.6 - 0.3 * p, 8.2 - 0.6 * p);
        target.copy(center);
        break;
      case 'final':
        pos.set(0, 2.2 + 2.5 * p, 6 + 4 * p);
        target.copy(center);
        break;
      case 'orbita': {
        const a = -0.6 + 1.2 * p * side;
        pos.set(Math.sin(a) * 6.5, 3.2, Math.cos(a) * 6.5);
        target.copy(center);
        break;
      }
      case 'cenital': {
        const f = s.inst.focus;
        const a = 0.4 * p * side;
        pos.set(f.x + Math.sin(a) * 0.8, f.y + 2.6, f.z + 1.2 + Math.cos(a) * 0.3);
        target.copy(f);
        break;
      }
      case 'bajo': {
        const f = s.inst.focus, fr = frontOf(s.inst);
        const right = tmp.set(fr.z, 0, -fr.x);
        pos.copy(f).addScaledVector(fr, 2.3 - 0.4 * p).addScaledVector(right, side * (1.2 - 0.6 * p));
        pos.y = 0.35;
        target.copy(f).add(new THREE.Vector3(0, 0.15, 0));
        break;
      }
      default: { // foco
        const f = s.inst.focus, fr = frontOf(s.inst);
        const right = new THREE.Vector3(fr.z, 0, -fr.x);
        const d = 2.4 - 0.6 * p;
        pos.copy(f).addScaledVector(fr, d).addScaledVector(right, side * (0.9 - 1.4 * p));
        pos.y = f.y + 0.6 - 0.2 * p;
        target.copy(f);
      }
    }
    return { pos, target, fov: CINE_FOV };
  }

  return { shots, at, apply(cam, t) { const r = at(t); cam.position.copy(r.pos); cam.lookAt(r.target); if (cam.fov !== r.fov) { cam.fov = r.fov; cam.updateProjectionMatrix(); } } };
}
