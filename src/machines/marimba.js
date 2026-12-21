import * as THREE from 'three';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
import { rig } from '../rig/channels.js';

const isSharp = (n) => [1, 3, 6, 8, 10].includes(n % 12);
const DEG = Math.PI / 180;

// Barra de marimba: tapa plana, extremos con todo el grueso y el arco tallado por debajo
// (lo que afina la fundamental). Largo en Z, ancho en X, grueso en Y.
function barGeo(w, t, L) {
  const sh = new THREE.Shape();
  const e = 0.3 * L, deep = 0.5 * t;
  sh.moveTo(-L / 2, -t / 2);
  sh.lineTo(-L / 2, t / 2);
  sh.lineTo(L / 2, t / 2);
  sh.lineTo(L / 2, -t / 2);
  sh.lineTo(L / 2 - e * 0.35, -t / 2);
  for (let i = 1; i < 24; i++) {
    const u = i / 24, zz = (L / 2 - e * 0.35) - u * (L - e * 0.7);
    sh.lineTo(zz, -t / 2 + deep * Math.pow(Math.sin(Math.PI * u), 0.7));
  }
  sh.lineTo(-L / 2 + e * 0.35, -t / 2);
  sh.lineTo(-L / 2, -t / 2);
  const b = Math.min(0.003, t * 0.12);
  const g = new THREE.ExtrudeGeometry(sh, { depth: w - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.8, bevelSegments: 2 });
  // (u, v, e) → (e − w/2 + b, v, −u): sin espejar
  g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, -w / 2 + b, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1));
  g.computeVertexNormals();
  return g;
}

// Marimba de levas: barras de palisandro en dos filas, resonadores de latón y un
// martillo por barra en dos ejes; volante girando en la caja de levas.
export const marimba = {
  id: 'marimba',
  name: 'Marimba de levas',
  accepts: ['marimba', 'xilofono', 'vibrafono', 'glockenspiel'],
  canonical: [48, 96],
  row: 0, hint: 0,
  focus: [0, 0.95, 0],
  build(notes) {
    const M = materials();
    const g = new THREE.Group();
    g.name = 'Marimba';
    let lo = Math.min(...notes.map((n) => n.note)), hi = Math.max(...notes.map((n) => n.note));
    if (hi - lo > 48) { const mid = Math.round((lo + hi) / 2); lo = mid - 24; hi = mid + 24; }
    if (isSharp(lo)) lo--;
    if (isSharp(hi)) hi++;
    const step = 0.068;
    const frac = (n) => Math.min(1, Math.max(0, (n - lo) / Math.max(1, hi - lo)));
    const bwOf = (n) => 0.064 - 0.022 * frac(n); // las barras graves son más anchas
    const thOf = (n) => 0.027 - 0.007 * frac(n);
    const th = 0.027;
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
    const nodes = {};
    for (let n = lo; n <= hi; n++) {
      const sharp = isSharp(n), x = xs.get(n), L = len(n);
      const y = sharp ? ySh : yNat, z = sharp ? zSh : zNat;
      const bw = bwOf(n), tb = thOf(n);
      const bar = mesh(barGeo(bw, tb, L), M.rosewood, `Marimba_barra_${n}`);
      bar.position.set(x, y, z);
      rig(bar, 'resonar', 'pos.y', { notas: n, amp: 0.0025, decay: 0.05 });
      g.add(bar);
      // Puntos nodales (22.4 % desde cada extremo): por ahí pasa el cordón que la sostiene
      (nodes[sharp ? 'sh' : 'nat'] ||= []).push({ x, y, z, L, n });
      // Resonador: un cuarto de la longitud de onda, cerrado abajo; diámetro según la barra
      const f = 440 * Math.pow(2, (n - 69) / 12);
      const rl = Math.min(0.66, 343 / (4 * f)) + 0.02;
      const rr = bw * 0.4;
      const tube = mesh(new THREE.CylinderGeometry(rr, rr, rl, 28, 1, true), M.brassOpen);
      tube.position.set(x, y - th / 2 - 0.05 - rl / 2, z);
      g.add(tube);
      const cap = mesh(new THREE.CylinderGeometry(rr * 1.04, rr * 1.04, 0.01, 28), M.brass);
      cap.position.set(x, y - th / 2 - 0.05 - rl, z);
      g.add(cap);
      const lip = mesh(new THREE.TorusGeometry(rr, 0.0022, 6, 28), M.brass);
      lip.rotation.x = Math.PI / 2;
      lip.position.set(x, y - th / 2 - 0.05, z);
      g.add(lip);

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
    // Cordón por los nodos de cada fila, sobre rieles de madera con pernos entre barras
    for (const row of Object.values(nodes)) {
      row.sort((a, b) => a.x - b.x);
      for (const sgn of [-1, 1]) {
        const pts = row.map((b) => new THREE.Vector3(b.x, b.y - 0.002, b.z + sgn * (0.5 - 0.224) * b.L));
        const ends = [pts[0].clone().add(new THREE.Vector3(-0.06, 0, 0)), pts[pts.length - 1].clone().add(new THREE.Vector3(0.06, 0, 0))];
        const path = [ends[0], ...pts, ends[1]];
        g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path, false, 'centripetal'), path.length * 4, 0.0016, 6), M.string));
        const railPts = path.map((p) => p.clone().add(new THREE.Vector3(0, -th / 2 - 0.03, 0)));
        for (let i = 0; i < railPts.length - 1; i++) {
          const a = railPts[i], b = railPts[i + 1];
          const seg = mesh(new THREE.BoxGeometry(a.distanceTo(b) + 0.024, 0.024, 0.024), M.ebony);
          seg.position.copy(a.clone().add(b).multiplyScalar(0.5));
          seg.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
          g.add(seg);
        }
        for (let i = 0; i < pts.length - 1; i++) {
          const m = pts[i].clone().add(pts[i + 1]).multiplyScalar(0.5);
          const pin = mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.045, 6), M.brass);
          pin.position.set(m.x, m.y - th / 2 - 0.0, m.z);
          g.add(pin);
        }
      }
    }
    // Bastidor de madera: caballetes en los extremos con ruedas, travesaños y larguero bajo
    const frameY = 0.6, ex = width / 2 + 0.12;
    const endShape = new THREE.Shape();
    endShape.moveTo(-0.42, 0.1); endShape.lineTo(-0.36, frameY - 0.03); endShape.lineTo(0.36, frameY - 0.03); endShape.lineTo(0.42, 0.1);
    endShape.lineTo(0.3, 0.1);
    endShape.quadraticCurveTo(0, 0.42, -0.3, 0.1); // arco calado entre las patas
    endShape.lineTo(-0.42, 0.1);
    for (const sx of [-1, 1]) {
      const pg = new THREE.ExtrudeGeometry(endShape, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 16 });
      pg.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, -0.0175, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1));
      const panel = mesh(pg, M.rosewood, sx < 0 ? 'Marimba_caballete' : undefined);
      panel.position.x = sx * ex;
      g.add(panel);
      const top = mesh(roundedBox(0.07, 0.06, 1.36, 0.012), M.rosewood);
      top.position.set(sx * ex, frameY, 0);
      g.add(top);
      const foot = mesh(roundedBox(0.08, 0.05, 1.0, 0.012), M.rosewood);
      foot.position.set(sx * ex, 0.085, 0);
      g.add(foot);
      for (const sz of [-1, 1]) {
        const wheel = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.022, 20), M.rubber);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(sx * ex, 0.03, sz * 0.44);
        const fork = mesh(new THREE.BoxGeometry(0.034, 0.03, 0.034), M.chrome);
        fork.position.set(sx * ex, 0.058, sz * 0.44);
        g.add(wheel, fork);
      }
    }
    for (const sz of [-1, 1]) {
      const str = mesh(roundedBox(2 * ex, 0.05, 0.04, 0.01), M.rosewood);
      str.position.set(0, frameY, sz * 0.62);
      g.add(str);
    }
    const low = mesh(roundedBox(2 * ex, 0.045, 0.045, 0.01), M.rosewood);
    low.position.set(0, 0.16, 0);
    g.add(low);
    const box = mesh(roundedBox(0.22, 0.32, 0.8, 0.02), M.rosewood, 'Marimba_levas');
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
