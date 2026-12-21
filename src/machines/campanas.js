import * as THREE from 'three';
import { rig } from '../rig/channels.js';
import * as C from './campanas-layout.js';

// Blender/Sculta (X, Y fondo, Z arriba) → three.js (X, Y arriba, Z hacia el público)
const B2T = ([x, y, z]) => new THREE.Vector3(x, z, -y);
const DEG = Math.PI / 180;
const SWING = ['tubo', 'tapa', 'collar', 'argolla'];
const HAMMER = ['cubo', 'brazo', 'cabeza'];

/**
 * Campanas tubulares: 18 tubos de acero (do4–fa5) cuelgan de dos rieles, las naturales al frente
 * y las alteradas atrás. Cada tubo tiene su martillo de cuero movido por un solenoide: se carga,
 * pega en el collar de latón justo a tiempo y el tubo se mece colgado de su argolla.
 * El modelo se hace con Sculta (tools/sculta-campanas.js → public/modelos/campanas.glb); aquí
 * sólo se arman los pivotes y el rig, por el nombre de cada pieza.
 */
export const campanas = {
  id: 'campanas',
  name: 'Campanas tubulares',
  accepts: ['campanas'],
  canonical: [C.LO, C.HI],
  row: 2, hint: -0.4,
  focus: [0, 1.55, 0],
  dist: 3.5,
  haze: 0.5,
  model: 'campanas.glb',
  build() {
    const g = new THREE.Group();
    g.name = 'Campanas';
    const src = campanas.modelScene;
    if (!src) {
      console.warn('Campanas tubulares: falta public/modelos/campanas.glb (npm run modelo:campanas)');
      return g;
    }
    const byName = new Map();
    src.clone(true).traverse((o) => { if (o.isMesh) byName.set(o.name, o); });
    const take = (name) => {
      const o = byName.get(name);
      byName.delete(name);
      if (o) { o.castShadow = true; o.receiveShadow = true; }
      return o;
    };
    // Pivote en p (ejes de Blender) con las piezas dadas colgando de él, en su lugar
    const pivot = (name, p, parts, n) => {
      const pv = new THREE.Group();
      pv.name = name;
      pv.position.copy(B2T(p));
      for (const k of parts) {
        const o = take(`Campanas_${k}_${n}`);
        if (!o) continue;
        o.position.sub(pv.position);
        pv.add(o);
      }
      g.add(pv);
      return pv;
    };
    for (const n of C.notes()) {
      const t = C.tube(n);
      // Péndulo físico colgado de un extremo: f = √(3g / 2L) / 2π
      const freq = Math.sqrt((3 * 9.81) / (2 * t.L)) / (2 * Math.PI);
      const tube = pivot(`Campanas_campana_${n}`, t.hang, SWING, n);
      rig(tube, 'oscilar', 'rot.x', { notas: n, amp: (t.back ? -1 : 1) * 0.035, freq, decay: 2.5 });
      const ham = pivot(`Campanas_martillo_${n}`, t.axle, HAMMER, n);
      const s = t.back ? -1 : 1; // los de atrás giran al revés
      rig(ham, 'golpe', 'rot.x', { notas: n, reposo: s * 12 * DEG, carga: s * 50 * DEG, contacto: 0, ventana: 0.3, asiento: 0.18 });
    }
    // Lo demás (estructura, rieles, ganchos, solenoides) queda fijo
    for (const o of [...byName.values()]) { take(o.name); g.add(o); }
    return g;
  },
};
