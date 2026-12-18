import * as THREE from 'three';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
import { makeHits, strikeCurve, mapStrike, ringEnvelope } from '../core/motion.js';

const isSharp = (n) => [1, 3, 6, 8, 10].includes(n % 12);
const DEG = Math.PI / 180;

// Marimba de levas: barras de palisandro en dos filas, resonadores de latón
// y un martillo por barra montado en un eje; cada martillo se carga antes de la nota.
export class CamMarimba {
  constructor(notes, { name = 'Marimba' } = {}) {
    this.name = name;
    this.kind = 'marimba';
    // Rango cromático usado (máximo 4 octavas); las notas fuera se pliegan por octavas.
    let lo = Math.min(...notes.map((n) => n.note)), hi = Math.max(...notes.map((n) => n.note));
    if (hi - lo > 48) { const mid = Math.round((lo + hi) / 2); lo = mid - 24; hi = mid + 24; }
    if (isSharp(lo)) lo--;
    if (isSharp(hi)) hi++;
    this.lo = lo; this.hi = hi;
    this.fold = (n) => { while (n < lo) n += 12; while (n > hi) n -= 12; return n; };
    this.notes = notes.map((n) => ({ ...n, note: this.fold(n.note) }));
    this.group = new THREE.Group();
    this.group.name = name;
    this.animated = [];
    this.keys = new Map();
    this.build();
  }

  build() {
    const M = materials();
    const g = this.group;
    const step = 0.068, bw = 0.058, th = 0.026;
    const yNat = 0.92, ySh = 0.95;
    const zNat = 0.26, zSh = -0.26;
    const headR = 0.024, armLen = 0.36;
    const len = (n) => 0.46 * Math.pow(2, (this.lo - n) / 24); // longitud ~ 1/sqrt(f)
    const maxLen = len(this.lo);

    // Posiciones x: naturales consecutivas, sostenidos entre vecinas.
    const xs = new Map();
    let k = 0;
    for (let n = this.lo; n <= this.hi; n++) if (!isSharp(n)) xs.set(n, k++ * step);
    for (let n = this.lo; n <= this.hi; n++) if (isSharp(n)) xs.set(n, (xs.get(n - 1) + xs.get(n + 1)) / 2);
    const width = (k - 1) * step;
    for (const [n, x] of xs) xs.set(n, x - width / 2);
    this.width = width;

    const byNote = new Map();
    for (const n of this.notes) { if (!byNote.has(n.note)) byNote.set(n.note, []); byNote.get(n.note).push(n); }

    for (let n = this.lo; n <= this.hi; n++) {
      const sharp = isSharp(n);
      const x = xs.get(n), L = len(n);
      const y = sharp ? ySh : yNat, z = sharp ? zSh : zNat;
      const bar = mesh(roundedBox(bw, th, L, 0.008), M.rosewood, `${this.name}_barra_${n}`);
      bar.position.set(x, y, z);
      g.add(bar);
      // Cordón de suspensión (dos postes con fieltro en los nodos, ~22% de cada extremo)
      for (const s of [-1, 1]) {
        const zz = z + s * L * 0.28;
        const post = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 8), M.steel);
        post.position.set(x, y - th / 2 - 0.015, zz);
        g.add(post);
      }
      // Resonador
      const rl = 0.1 + 0.55 * Math.pow(2, (this.lo - n) / 15);
      const tube = mesh(new THREE.CylinderGeometry(bw * 0.42, bw * 0.42, rl, 24, 1, true), M.brass);
      tube.material.side = THREE.DoubleSide;
      tube.position.set(x, y - th / 2 - 0.05 - rl / 2, z);
      g.add(tube);
      const cap = mesh(new THREE.CylinderGeometry(bw * 0.44, bw * 0.44, 0.012, 24), M.brass);
      cap.position.set(x, y - th / 2 - 0.05 - rl, z);
      g.add(cap);

      // Martillo: pivote en el eje delantero (naturales) o trasero (sostenidos).
      const dir = sharp ? 1 : -1; // hacia dónde apunta el brazo en z
      const axleZ = z - dir * (armLen);
      const pivot = new THREE.Group();
      pivot.name = `${this.name}_martillo_${n}`;
      pivot.position.set(x, y + th / 2 + headR, axleZ);
      const arm = rod(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, dir * armLen), 0.0045, M.maple, 10);
      const head = mesh(new THREE.SphereGeometry(headR, 24, 16), M.yarn);
      head.position.set(0, 0, dir * armLen);
      const hub = mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.022, 16), M.brass);
      hub.rotation.z = Math.PI / 2;
      pivot.add(arm, head, hub);
      g.add(pivot);
      this.animated.push(pivot, bar);

      const notes = byNote.get(n) || [];
      const { hits, times } = makeHits(notes);
      this.keys.set(n, { bar, pivot, hits, times, baseY: y, sign: sharp ? -1 : 1 });
      this.axleZ = this.axleZ || {};
      this.axleZ[sharp ? 'sh' : 'nat'] = { z: axleZ, y: y + th / 2 + headR };
    }

    // Ejes y soportes
    const x0 = -width / 2 - 0.08, x1 = width / 2 + 0.08;
    for (const key of ['nat', 'sh']) {
      const a = this.axleZ[key];
      g.add(rod(new THREE.Vector3(x0, a.y, a.z), new THREE.Vector3(x1, a.y, a.z), 0.007, M.chrome));
      for (const x of [x0, x1]) {
        const block = mesh(new THREE.BoxGeometry(0.05, 0.06, 0.05), M.darkSteel);
        block.position.set(x, a.y, a.z);
        g.add(block);
        g.add(rod(new THREE.Vector3(x, a.y - 0.03, a.z), new THREE.Vector3(x, 0.62, a.z), 0.012, M.darkSteel));
      }
    }
    // Rieles bajo las barras y bastidor
    for (const [z, y] of [[zNat, yNat], [zSh, ySh]]) {
      for (const s of [-1, 1]) {
        const rail = mesh(new THREE.BoxGeometry(width + 0.2, 0.02, 0.02), M.paint);
        rail.position.set(0, y - 0.026 / 2 - 0.045, z + s * 0.06);
        g.add(rail);
      }
    }
    const frameY = 0.6;
    for (const sx of [-1, 1]) {
      const side = mesh(new THREE.BoxGeometry(0.06, 0.06, 1.36), M.paint);
      side.position.set(sx * (width / 2 + 0.1), frameY, 0);
      g.add(side);
    }
    for (const sz of [-1, 1]) {
      const str = mesh(new THREE.BoxGeometry(width + 0.26, 0.05, 0.05), M.paint);
      str.position.set(0, frameY, sz * 0.62);
      g.add(str);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * (width / 2 + 0.1), z = sz * 0.6;
      g.add(rod(new THREE.Vector3(x, 0.05, z), new THREE.Vector3(x, frameY, z), 0.022, M.darkSteel));
      const foot = mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.05, 20), M.rubber);
      foot.position.set(x, 0.025, z);
      g.add(foot);
    }
    // Caja de levas con volante (motor) en el extremo derecho
    const box = mesh(new THREE.BoxGeometry(0.22, 0.32, 0.8), M.paintRed);
    box.position.set(width / 2 + 0.28, 0.85, 0);
    g.add(box);
    this.flywheel = new THREE.Group();
    this.flywheel.name = `${this.name}_volante`;
    this.flywheel.position.set(width / 2 + 0.4, 0.85, 0);
    const wheel = mesh(new THREE.TorusGeometry(0.12, 0.018, 12, 40), M.brass);
    wheel.rotation.y = Math.PI / 2;
    const spokes = mesh(new THREE.BoxGeometry(0.012, 0.23, 0.016), M.brass);
    const spokes2 = spokes.clone(); spokes2.rotation.x = Math.PI / 2;
    this.flywheel.add(wheel, spokes, spokes2);
    g.add(this.flywheel);
    this.animated.push(this.flywheel);

    this.focusLocal = new THREE.Vector3(0, 0.95, 0);
    this.xs = xs;
  }

  update(t) {
    for (const [, k] of this.keys) {
      if (!k.hits.length) { k.pivot.rotation.x = k.sign * 10 * DEG; continue; }
      const u = strikeCurve(k.hits, k.times, t, { W: 0.42, settle: 0.22 });
      k.pivot.rotation.x = k.sign * mapStrike(u, 10 * DEG, 48 * DEG, 0);
      k.bar.position.y = k.baseY - 0.0025 * ringEnvelope(k.hits, k.times, t, 0.05);
    }
    this.flywheel.rotation.x = t * 2.4;
  }

  panOf(note) { return Math.max(-1, Math.min(1, (this.group.position.x + this.xs.get(this.fold(note))) / 3.5)); }
}
