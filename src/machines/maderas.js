import * as THREE from 'three';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
import { rig } from '../rig/channels.js';

const RANKS = [
  // instrumento, nombre en la placa, material, rango canónico
  ['flautin', 'Flautín', 'silver', [84, 102]],
  ['flauta', 'Flauta', 'silver', [72, 95]],
  ['oboe', 'Oboe', 'ebony', [60, 83]],
  ['clarinete', 'Clarinete', 'ebony', [52, 75]],
  ['fagot', 'Fagot', 'rosewood', [36, 59]],
];

// Calíope de maderas: un registro de tubos por instrumento sobre su secreto (caja de viento).
// Cada tubo tiene una tapa con bisagra que se abre mientras la nota suena; un fuelle
// central respira según el aire que se usa.
export const maderas = {
  id: 'maderas',
  name: 'Calíope de maderas',
  accepts: RANKS.map((r) => r[0]),
  canonicalNotes() {
    const out = [];
    for (const [inst, , , [a, b]] of RANKS) for (let n = a; n <= b; n++) out.push({ note: n, inst });
    return out;
  },
  place: [0, -2.2, 0],
  focus: [0, 1.0, 0],
  dist: 3.0,
  build(notes) {
    const M = materials();
    const g = new THREE.Group();
    g.name = 'Maderas';
    const ranks = RANKS.map(([inst, label, mat]) => {
      let ps = [...new Set(notes.filter((n) => n.inst === inst).map((n) => n.note))].sort((a, b) => a - b);
      if (ps.length > 24) ps = ps.filter((_, i) => i % Math.ceil(ps.length / 24) === 0);
      return { inst, label, mat: M[mat], pitches: ps };
    }).filter((r) => r.pitches.length);
    const spacing = 0.07;
    const pipeH = (n) => 0.25 + 1.1 * Math.pow(2, (36 - n) / 30);
    const pipeR = (n) => 0.016 + 0.02 * Math.pow(2, (36 - n) / 24);
    // Registros uno detrás de otro, escalonados en altura (como un órgano)
    const depth = ranks.length * 0.24;
    const widths = ranks.map((r) => (r.pitches.length - 1) * spacing);
    const W = Math.max(...widths, 0.5) + 0.4;
    ranks.forEach((rk, ri) => {
      const z = depth / 2 - ri * 0.24 - 0.12;
      const chestY = 0.45 + ri * 0.12;
      const chest = mesh(roundedBox(widths[ri] + 0.2, 0.14, 0.18, 0.015), M.rosewood, `Maderas_secreto_${rk.inst}`);
      chest.position.set(0, chestY, z);
      g.add(chest);
      // placa con el nombre del registro (latón)
      const plate = mesh(new THREE.BoxGeometry(0.16, 0.035, 0.004), M.brass);
      plate.position.set(-widths[ri] / 2 - 0.02, chestY, z + 0.092);
      g.add(plate);
      for (const a of [-1, 1]) g.add(rod(new THREE.Vector3(a * (widths[ri] / 2 + 0.06), 0, z), new THREE.Vector3(a * (widths[ri] / 2 + 0.06), chestY - 0.07, z), 0.02, M.darkSteel));
      rk.pitches.forEach((n, i) => {
        const x = -widths[ri] / 2 + i * spacing;
        const h = pipeH(n), r = Math.min(pipeR(n), spacing * 0.42);
        const base = chestY + 0.07;
        const pipe = mesh(new THREE.CylinderGeometry(r, r * 1.04, h, 20), rk.mat, `Maderas_tubo_${rk.inst}_${n}`);
        pipe.position.set(x, base + h / 2, z);
        g.add(pipe);
        // boca del tubo
        const mouth = mesh(new THREE.BoxGeometry(r * 1.1, r * 0.9, 0.004), M.rubber);
        mouth.position.set(x, base + 0.05, z + r * 0.98);
        g.add(mouth);
        // anillos de llave
        for (const f of [0.35, 0.6, 0.82]) {
          const ring = mesh(new THREE.TorusGeometry(r + 0.002, 0.0025, 6, 20), M.silver);
          ring.rotation.x = Math.PI / 2;
          ring.position.set(x, base + h * f, z);
          g.add(ring);
        }
        // tapa con bisagra en la parte trasera del tubo
        const hinge = new THREE.Group();
        hinge.name = `Maderas_tapa_${rk.inst}_${n}`;
        hinge.position.set(x, base + h + 0.003, z - r);
        const lid = mesh(new THREE.CylinderGeometry(r + 0.004, r + 0.004, 0.006, 20), M.silver);
        lid.position.z = r;
        const pad = mesh(new THREE.CylinderGeometry(r * 0.8, r * 0.8, 0.004, 16), M.leather);
        pad.position.set(0, -0.004, r);
        hinge.add(lid, pad);
        rig(hinge, 'sostener', 'rot.x', { notas: n, voces: rk.inst, reposo: 0, activo: -0.9, ataque: 0.05, suelta: 0.08 });
        g.add(hinge);
      });
    });
    // Fuelle central al frente y conducto
    const bel = new THREE.Group();
    bel.name = 'Maderas_fuelle';
    bel.position.set(W / 2 + 0.05, 0.05, 0);
    for (let k = 0; k < 7; k++) {
      const fold = mesh(new THREE.BoxGeometry(0.42 - (k % 2) * 0.04, 0.05, 0.36 - (k % 2) * 0.04), M.leather);
      fold.position.y = 0.025 + k * 0.05;
      bel.add(fold);
    }
    const lid = mesh(new THREE.BoxGeometry(0.46, 0.03, 0.4), M.rosewood);
    lid.position.y = 0.37;
    bel.add(lid);
    rig(bel, 'actividad', 'scale.y', { amp: -0.3, max: 3 });
    g.add(bel);
    g.add(rod(new THREE.Vector3(W / 2 + 0.05, 0.25, 0), new THREE.Vector3(W / 2 - 0.2, 0.5, 0), 0.03, M.brass, 16));
    return g;
  },
};
