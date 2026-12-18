import * as THREE from 'three';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
import { rig } from '../rig/channels.js';

const isSharp = (n) => [1, 3, 6, 8, 10].includes(n % 12);
const DEG = Math.PI / 180;

// Marimba de levas: barras de palisandro en dos filas, resonadores de latón y un
// martillo por barra en dos ejes; volante girando en la caja de levas.
export const marimba = {
  id: 'marimba',
  name: 'Marimba de levas',
  accepts: ['marimba', 'xilofono', 'vibrafono', 'glockenspiel'],
  canonical: [48, 96],
  place: [0, 0.6, 0],
  focus: [0, 0.95, 0],
  build(notes) {
    const M = materials();
    const g = new THREE.Group();
    g.name = 'Marimba';
    let lo = Math.min(...notes.map((n) => n.note)), hi = Math.max(...notes.map((n) => n.note));
    if (hi - lo > 48) { const mid = Math.round((lo + hi) / 2); lo = mid - 24; hi = mid + 24; }
    if (isSharp(lo)) lo--;
    if (isSharp(hi)) hi++;
    const step = 0.068, bw = 0.058, th = 0.026;
    const yNat = 0.92, ySh = 0.95, zNat = 0.26, zSh = -0.26;
    const headR = 0.024, armLen = 0.36;
    const len = (n) => 0.46 * Math.pow(2, (lo - n) / 24);

    const xs = new Map();
    let k = 0;
    for (let n = lo; n <= hi; n++) if (!isSharp(n)) xs.set(n, k++ * step);
    for (let n = lo; n <= hi; n++) if (isSharp(n)) xs.set(n, (xs.get(n - 1) + xs.get(n + 1)) / 2);
    const width = (k - 1) * step;
    for (const [n, x] of xs) xs.set(n, x - width / 2);

    const axle = {};
    for (let n = lo; n <= hi; n++) {
      const sharp = isSharp(n), x = xs.get(n), L = len(n);
      const y = sharp ? ySh : yNat, z = sharp ? zSh : zNat;
      const bar = mesh(roundedBox(bw, th, L, 0.008), M.rosewood, `Marimba_barra_${n}`);
      bar.position.set(x, y, z);
      rig(bar, 'resonar', 'pos.y', { notas: n, amp: 0.0025, decay: 0.05 });
      g.add(bar);
      for (const s of [-1, 1]) {
        const post = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 8), M.steel);
        post.position.set(x, y - th / 2 - 0.015, z + s * L * 0.28);
        g.add(post);
      }
      const rl = 0.1 + 0.55 * Math.pow(2, (lo - n) / 15);
      const tube = mesh(new THREE.CylinderGeometry(bw * 0.42, bw * 0.42, rl, 24, 1, true), M.brassOpen);
      tube.position.set(x, y - th / 2 - 0.05 - rl / 2, z);
      g.add(tube);
      const cap = mesh(new THREE.CylinderGeometry(bw * 0.44, bw * 0.44, 0.012, 24), M.brass);
      cap.position.set(x, y - th / 2 - 0.05 - rl, z);
      g.add(cap);

      const dir = sharp ? 1 : -1;
      const axleZ = z - dir * armLen;
      const pivot = new THREE.Group();
      pivot.name = `Marimba_martillo_${n}`;
      pivot.position.set(x, y + th / 2 + headR, axleZ);
      const arm = rod(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, dir * armLen), 0.0045, M.maple, 10);
      const head = mesh(new THREE.SphereGeometry(headR, 24, 16), M.yarn);
      head.position.set(0, 0, dir * armLen);
      const hub = mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.022, 16), M.brass);
      hub.rotation.z = Math.PI / 2;
      pivot.add(arm, head, hub);
      const sg = sharp ? -1 : 1;
      rig(pivot, 'golpe', 'rot.x', { notas: n, reposo: sg * 10 * DEG, carga: sg * 48 * DEG, contacto: 0, ventana: 0.42, asiento: 0.22 });
      g.add(pivot);
      axle[sharp ? 'sh' : 'nat'] = { z: axleZ, y: y + th / 2 + headR };
    }

    const x0 = -width / 2 - 0.08, x1 = width / 2 + 0.08;
    for (const key of ['nat', 'sh']) {
      const a = axle[key];
      if (!a) continue;
      g.add(rod(new THREE.Vector3(x0, a.y, a.z), new THREE.Vector3(x1, a.y, a.z), 0.007, M.chrome));
      for (const x of [x0, x1]) {
        const block = mesh(new THREE.BoxGeometry(0.05, 0.06, 0.05), M.darkSteel);
        block.position.set(x, a.y, a.z);
        g.add(block);
        g.add(rod(new THREE.Vector3(x, a.y - 0.03, a.z), new THREE.Vector3(x, 0.62, a.z), 0.012, M.darkSteel));
      }
    }
    for (const [z, y] of [[zNat, yNat], [zSh, ySh]]) for (const s of [-1, 1]) {
      const rail = mesh(new THREE.BoxGeometry(width + 0.2, 0.02, 0.02), M.paint);
      rail.position.set(0, y - th / 2 - 0.045, z + s * 0.06);
      g.add(rail);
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
    const box = mesh(new THREE.BoxGeometry(0.22, 0.32, 0.8), M.paintRed);
    box.position.set(width / 2 + 0.28, 0.85, 0);
    g.add(box);
    const fly = new THREE.Group();
    fly.name = 'Marimba_volante';
    fly.position.set(width / 2 + 0.4, 0.85, 0);
    const wheel = mesh(new THREE.TorusGeometry(0.12, 0.018, 12, 40), M.brass);
    wheel.rotation.y = Math.PI / 2;
    const spokes = mesh(new THREE.BoxGeometry(0.012, 0.23, 0.016), M.brass);
    const spokes2 = spokes.clone(); spokes2.rotation.x = Math.PI / 2;
    fly.add(wheel, spokes, spokes2);
    rig(fly, 'girar', 'rot.x', { velocidad: 2.4 });
    g.add(fly);
    return g;
  },
};
