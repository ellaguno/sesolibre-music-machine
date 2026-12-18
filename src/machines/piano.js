import * as THREE from 'three';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
import { rig } from '../rig/channels.js';

const isBlack = (n) => [1, 3, 6, 8, 10].includes(n % 12);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Teclado de martinetes: un piano de cola sin caja, con el teclado hacia el público.
// Cada tecla baja, su martillo de fieltro sube a la cuerda y el apagador se levanta
// mientras la nota suena. Arpa de hierro dorado y tabla de abeto a la vista.
export const piano = {
  id: 'piano',
  name: 'Teclado de martinetes',
  accepts: ['piano'],
  canonical: [21, 108],
  row: 1, hint: 0,
  focus: [0, 0.85, 0.1],
  dist: 2.6,
  build(notes) {
    const M = materials();
    const g = new THREE.Group();
    g.name = 'Piano';
    let lo = Math.min(...notes.map((n) => n.note)), hi = Math.max(...notes.map((n) => n.note));
    lo = Math.max(21, Math.floor(lo / 12) * 12); // octavas completas, de do a si
    hi = Math.min(108, Math.ceil((hi + 1) / 12) * 12 - 1);
    if (hi - lo < 35) { const mid = (lo + hi) / 2; lo = Math.max(21, Math.round(mid - 18)); lo -= lo % 12; hi = lo + 35; }
    const ww = 0.0235, wl = 0.15, bw = 0.0137, bl = 0.095;
    const keyY = 0.72, zFront = 0.3;
    const xs = new Map();
    let k = 0;
    for (let n = lo; n <= hi; n++) if (!isBlack(n)) xs.set(n, k++ * ww);
    for (let n = lo; n <= hi; n++) if (isBlack(n)) xs.set(n, xs.get(n - 1) + ww / 2);
    const width = (k - 1) * ww;
    for (const [n, x] of xs) xs.set(n, x - width / 2);
    const pivZ = zFront - wl; // las teclas giran en su extremo trasero

    // Teclas
    for (let n = lo; n <= hi; n++) {
      const black = isBlack(n), x = xs.get(n);
      const key = new THREE.Group();
      key.name = `Piano_tecla_${n}`;
      key.position.set(x, keyY, pivZ);
      const len = black ? bl : wl;
      const k3 = mesh(roundedBox(black ? bw : ww - 0.0012, black ? 0.012 : 0.02, len, 0.002), black ? M.keyBlack : M.ivory);
      k3.position.set(0, black ? 0.016 : 0, wl - len / 2 - (black ? 0 : 0));
      if (black) k3.position.z = wl - 0.055 - len / 2;
      key.add(k3);
      rig(key, 'sostener', 'rot.x', { notas: n, reposo: 0, activo: 0.07, ataque: 0.03, suelta: 0.07 });
      g.add(key);
    }
    // Lecho del teclado y bloques laterales
    const bed = mesh(roundedBox(width + 0.12, 0.03, wl + 0.06, 0.006), M.rosewood, 'Piano_lecho');
    bed.position.set(0, keyY - 0.03, zFront - wl / 2 - 0.02);
    g.add(bed);
    for (const sx of [-1, 1]) {
      const cheek = mesh(roundedBox(0.05, 0.07, wl + 0.06, 0.01), M.rosewood);
      cheek.position.set(sx * (width / 2 + 0.05), keyY, zFront - wl / 2 - 0.02);
      g.add(cheek);
    }

    // Cuerdas, martillos y apagadores
    const strY = keyY + 0.1, zStrike = pivZ - 0.07;
    const sLen = (n) => Math.min(1.55, 0.09 + 1.45 * Math.pow(2, (lo - n) / 19));
    const backZ = (n) => zStrike + 0.05 - sLen(n);
    const plateY = strY - 0.012;
    // Arpa de hierro y tabla armónica (contorno de cola)
    const outline = [];
    outline.push(V(-width / 2 - 0.08, 0, zStrike + 0.09), V(width / 2 + 0.08, 0, zStrike + 0.09));
    for (let n = hi; n >= lo; n -= 1) outline.push(V(xs.get(n) + (n === hi ? 0.08 : 0), 0, backZ(n) - 0.07));
    outline.push(V(-width / 2 - 0.08, 0, backZ(lo) - 0.07));
    const shp = new THREE.Shape(outline.map((p) => new THREE.Vector2(p.x, -p.z)));
    const plate = mesh(new THREE.ExtrudeGeometry(shp, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 }), M.castIron, 'Piano_arpa');
    plate.rotation.x = -Math.PI / 2;
    plate.position.y = plateY - 0.016;
    g.add(plate);
    const board = mesh(new THREE.ExtrudeGeometry(shp, { depth: 0.01, bevelEnabled: false }), M.spruce);
    board.rotation.x = -Math.PI / 2;
    board.position.y = plateY - 0.09;
    g.add(board);
    // Aro: pared baja de palisandro que rodea la tabla
    const rimPts = outline.filter((_, k) => k < 2 || k % 3 === 0 || k === outline.length - 1);
    for (let k = 0; k < rimPts.length; k++) {
      const a = rimPts[k], b = rimPts[(k + 1) % rimPts.length];
      const len = a.distanceTo(b);
      if (len < 1e-4) continue;
      const wall = mesh(new THREE.BoxGeometry(len + 0.03, 0.13, 0.03), M.rosewood, k === 0 ? 'Piano_aro' : undefined);
      wall.position.set((a.x + b.x) / 2, plateY - 0.045, (a.z + b.z) / 2);
      wall.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
      g.add(wall);
    }
    // Patas
    for (const p of [V(-width / 2 - 0.02, 0, zStrike + 0.05), V(width / 2 + 0.02, 0, zStrike + 0.05), V(-width / 4, 0, backZ(lo) + 0.1)]) {
      g.add(rod(V(p.x, 0.03, p.z), V(p.x, plateY - 0.11, p.z), 0.035, M.rosewood, 16));
      const caster = mesh(new THREE.SphereGeometry(0.03, 12, 8), M.brass);
      caster.position.set(p.x, 0.03, p.z);
      g.add(caster);
    }
    // Barras de refuerzo del arpa
    for (const f of [0.25, 0.5, 0.75]) {
      const n = Math.round(lo + (hi - lo) * f);
      g.add(rod(V(xs.get(n), plateY, zStrike + 0.04), V(xs.get(n) - 0.15 * f, plateY, backZ(lo) * (0.4 + 0.5 * f)), 0.012, M.castIron, 10));
    }

    for (let n = lo; n <= hi; n++) {
      const x = xs.get(n);
      const st = rod(V(x, strY, zStrike + 0.05), V(x, strY, backZ(n)), n < lo + 20 ? 0.0016 : 0.0008, n < lo + 20 ? M.copper : M.steel, 6);
      st.name = `Piano_cuerda_${n}`;
      rig(st, 'vibrar', 'scale.xz', { notas: n, amp: 1.5, decay: 0.9 });
      g.add(st);
      const pin = mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.014, 6), M.chrome);
      pin.position.set(x, strY + 0.005, backZ(n) - 0.012);
      g.add(pin);
      // Martillo: mango horizontal hacia atrás, cabeza de fieltro bajo la cuerda
      const ham = new THREE.Group();
      ham.name = `Piano_martillo_${n}`;
      const shankL = 0.1, headH = 0.022;
      ham.position.set(x, strY - 0.05, zStrike + shankL);
      ham.add(rod(V(0, 0, 0), V(0, 0, -shankL), 0.0018, M.maple, 6));
      const head = mesh(new THREE.BoxGeometry(0.011, headH, 0.018), M.felt);
      head.position.set(0, headH / 2 - 0.004, -shankL);
      const core = mesh(new THREE.BoxGeometry(0.0115, 0.008, 0.012), M.maple);
      core.position.set(0, -0.004, -shankL);
      ham.add(head, core);
      const up = Math.asin((0.05 - headH + 0.004 - 0.0015) / shankL);
      rig(ham, 'golpe', 'rot.x', { notas: n, reposo: 0, carga: -0.08, contacto: up, ventana: 0.18, asiento: 0.1 });
      g.add(ham);
      // Apagador: bloque de fieltro sobre la cuerda que sube mientras suena
      const dmp = new THREE.Group();
      dmp.name = `Piano_apagador_${n}`;
      dmp.position.set(x, strY + 0.002, zStrike - 0.04);
      const felt = mesh(new THREE.BoxGeometry(0.012, 0.012, 0.02), M.felt);
      felt.position.y = 0.006;
      const wire = mesh(new THREE.CylinderGeometry(0.001, 0.001, 0.05, 4), M.chrome);
      wire.position.y = 0.037;
      dmp.add(felt, wire);
      rig(dmp, 'sostener', 'pos.y', { notas: n, reposo: 0, activo: 0.014, ataque: 0.02, suelta: 0.09 });
      g.add(dmp);
    }
    // Riel de martillos y riel de apagadores
    g.add(rod(V(-width / 2 - 0.03, strY - 0.05, zStrike + 0.1), V(width / 2 + 0.03, strY - 0.05, zStrike + 0.1), 0.007, M.darkSteel, 10));
    g.add(rod(V(-width / 2 - 0.03, strY + 0.07, zStrike - 0.04), V(width / 2 + 0.03, strY + 0.07, zStrike - 0.04), 0.006, M.darkSteel, 10));
    return g;
  },
};
