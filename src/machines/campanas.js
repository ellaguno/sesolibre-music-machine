import * as THREE from 'three';
import { rig } from '../rig/channels.js';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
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

const lathe = (prof, seg = 24) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), seg);
const T = (x, y, z) => B2T([x, y, z]);

// Placa "Campanas" para la corona
let plateMat = null;
function nameplate() {
  if (plateMat) return plateMat;
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, 96); gr.addColorStop(0, '#ecd08a'); gr.addColorStop(0.5, '#c99a45'); gr.addColorStop(1, '#a87a30');
  x.fillStyle = gr; x.fillRect(0, 0, 512, 96);
  x.strokeStyle = '#5a3d12'; x.lineWidth = 4; x.strokeRect(8, 8, 496, 80);
  x.fillStyle = '#3a2508'; x.font = 'italic bold 52px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('Campanas tubulares', 256, 52);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return (plateMat = new THREE.MeshPhysicalMaterial({ name: 'Placa', map: t, metalness: 0.8, roughness: 0.3, clearcoat: 0.4 }));
}

// Materiales del visor sobre el modelo de Sculta, y la estructura nueva: columnas torneadas
// sobre pies con ruedas, ménsulas, corona de nogal con placa, apagador de fieltro con su
// pedal y solenoides de bobina.
function finish(g) {
  const M = materials();
  const tubeMat = new THREE.MeshPhysicalMaterial({ name: 'CromoCampana', color: 0xd8dbe0, metalness: 1, roughness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.08 });
  const hideMat = new THREE.MeshPhysicalMaterial({ name: 'CueroMartillo', color: 0x8a5a32, roughness: 0.7, sheen: 0.4, sheenRoughness: 0.6, sheenColor: 0xc9a27a });
  const remap = { acero: tubeMat, laton: M.brass, acero_oscuro: M.darkSteel, cuero: hideMat };
  g.traverse((o) => {
    if (!o.isMesh) return;
    const m = remap[o.material?.name];
    if (m) o.material = /riel|eje|gancho/.test(o.name) ? M.chrome : m;
  });

  const FX = C.FRAME_X, YM = (C.AXLE_Y.front + C.AXLE_Y.back) / 2, TOPZ = C.RAIL_Z.back + 0.05;
  const add = (o) => (g.add(o), o);
  for (const sx of [-1, 1]) {
    const x = sx * FX;
    // Columna torneada
    const H = TOPZ - 0.1;
    const col = add(mesh(lathe([[0, 0], [0.04, 0], [0.04, 0.014], [0.026, 0.04], [0.02, 0.08], [0.017, 0.1], [0.017, H - 0.08], [0.022, H - 0.05], [0.026, H - 0.03], [0.026, H], [0, H]], 24), M.darkSteel));
    col.position.copy(T(x, YM, 0.1));
    for (const z of [0.32, 1.0, 1.7]) {
      const ring = add(mesh(new THREE.TorusGeometry(0.019, 0.004, 8, 24), M.brass));
      ring.rotation.x = Math.PI / 2;
      ring.position.copy(T(x, YM, z));
    }
    const fin = add(mesh(lathe([[0, 0], [0.03, 0], [0.036, 0.02], [0.022, 0.045], [0.028, 0.06], [0, 0.09]], 20), M.brass));
    fin.position.copy(T(x, YM, TOPZ));
    // Pie con dos ruedas
    const foot = add(mesh(roundedBox(0.06, 0.05, 0.74, 0.012), M.darkSteel));
    foot.position.copy(T(x, YM, 0.075));
    const knee = add(mesh(lathe([[0, 0], [0.05, 0], [0.034, 0.03], [0.022, 0.05], [0, 0.05]], 20), M.darkSteel));
    knee.position.copy(T(x, YM, 0.1));
    for (const dy of [-0.33, 0.33]) {
      const p = T(x, YM + dy, 0.04);
      const fork = add(mesh(roundedBox(0.034, 0.045, 0.02, 0.004), M.chrome));
      fork.position.copy(p).add(new THREE.Vector3(0, 0.01, 0));
      const wheel = add(mesh(new THREE.TorusGeometry(0.024, 0.01, 10, 24), M.rubber));
      wheel.rotation.y = Math.PI / 2;
      wheel.position.copy(p).add(new THREE.Vector3(0, -0.005, 0));
      const hub = add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.022, 14), M.chrome));
      hub.rotation.z = Math.PI / 2;
      hub.position.copy(wheel.position);
    }
    // Ménsulas a rieles y ejes, con abrazadera en la columna
    for (const [y, z] of [[0, C.RAIL_Z.front], [C.Y_BACK, C.RAIL_Z.back], [C.AXLE_Y.front, C.TOP_FRONT - 0.045], [C.AXLE_Y.back, C.TOP_BACK - 0.045]]) {
      add(rod(T(x, YM, z), T(x, y, z), 0.008, M.darkSteel, 10));
      add(rod(T(x, YM, z - 0.07), T(x, (y + YM) / 2, z), 0.005, M.darkSteel, 8));
      const cl = add(mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.028, 16), M.darkSteel));
      cl.position.copy(T(x, YM, z));
      const cap = add(mesh(new THREE.SphereGeometry(0.012, 12, 8), M.brass));
      cap.position.copy(T(x, y, z));
    }
  }
  // Travesaño bajo y corona de nogal con placa
  add(rod(T(-FX, YM, 0.32), T(FX, YM, 0.32), 0.014, M.darkSteel, 16));
  const crown = add(mesh(roundedBox(2 * FX + 0.06, 0.07, 0.035, 0.008), M.walnut));
  crown.position.copy(T(0, YM, TOPZ - 0.005));
  for (const dz of [-0.04, 0.04]) {
    const mold = add(mesh(roundedBox(2 * FX + 0.08, 0.012, 0.045, 0.004), M.walnut));
    mold.position.copy(T(0, YM, TOPZ - 0.005 + dz));
  }
  const plate = add(mesh(new THREE.PlaneGeometry(0.42, 0.055), nameplate()));
  plate.position.copy(T(0, YM - 0.0185, TOPZ - 0.005));

  // Apagador: barra de nogal forrada de fieltro entre las dos filas, con pedal abajo
  const DZ = 1.8, DY = (0 + C.Y_BACK) / 2;
  const damper = add(mesh(roundedBox(2 * FX - 0.06, 0.03, 0.03, 0.006), M.walnut));
  damper.position.copy(T(0, DY, DZ));
  for (const dy of [-0.017, 0.017]) {
    const felt = add(mesh(new THREE.BoxGeometry(2 * FX - 0.1, 0.022, 0.006), M.felt));
    felt.position.copy(T(0, DY + dy, DZ));
  }
  for (const sx of [-1, 1]) {
    const x = sx * (FX - 0.035);
    add(rod(T(x, DY, DZ), T(sx * FX, YM, DZ + 0.02), 0.006, M.darkSteel, 8));
    add(rod(T(x, DY, DZ), T(x, YM - 0.05, 0.14), 0.004, M.chrome, 8));
    const spring = add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 60 }, (_, k) => { const a = k * 0.9; return T(x + Math.cos(a) * 0.009, DY + Math.sin(a) * 0.009, DZ + 0.05 + k * 0.0018); })), 120, 0.0012, 5), M.steel));
    spring.castShadow = false;
  }
  add(rod(T(-FX + 0.035, YM - 0.05, 0.14), T(FX - 0.035, YM - 0.05, 0.14), 0.007, M.darkSteel, 10));
  const pedal = add(mesh(roundedBox(0.12, 0.012, 0.2, 0.004), M.brass));
  pedal.position.copy(T(0, YM - 0.15, 0.13));
  pedal.rotation.x = 0.15;
  add(rod(T(0, YM - 0.05, 0.14), T(0, YM - 0.1, 0.135), 0.008, M.darkSteel, 8));
  for (let k = 0; k < 5; k++) {
    const rib = add(mesh(new THREE.BoxGeometry(0.1, 0.003, 0.006), M.rubber));
    rib.position.copy(T(0, YM - 0.2 + k * 0.025, 0.142 - k * 0.0037));
  }

  // Solenoides de bobina sobre cada martillo: cuerpo de cobre entre placas de acero
  for (const n of C.notes()) {
    const t = C.tube(n), ay = t.axle[1], z = t.strikeZ;
    const p = T(t.x, ay + t.side * 0.012, z + 0.042);
    const coil = add(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.036, 20), M.copper));
    coil.position.copy(p);
    for (const dz of [-0.02, 0.02]) {
      const pl = add(mesh(roundedBox(0.034, 0.005, 0.034, 0.003), M.darkSteel));
      pl.position.copy(p).add(new THREE.Vector3(0, dz, 0));
    }
    for (const a of [-1, 1]) for (const b of [-1, 1]) add(rod(p.clone().add(new THREE.Vector3(a * 0.013, -0.02, b * 0.013)), p.clone().add(new THREE.Vector3(a * 0.013, 0.02, b * 0.013)), 0.0015, M.chrome, 6));
    const plunger = add(mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.03, 10), M.chrome));
    plunger.position.copy(p).add(new THREE.Vector3(0, -0.03, 0));
    for (const a of [-1, 1]) {
      const term = add(mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.008, 8), M.brass));
      term.position.copy(p).add(new THREE.Vector3(a * 0.008, 0.025, 0));
    }
  }
}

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
    // Lo demás (rieles, ganchos, ejes) queda fijo; la estructura y los solenoides del modelo
    // se reemplazan por piezas más detalladas
    const FRAME = /^Campanas_(pie|poste|mensula|perilla|travesano|solenoide)_/;
    for (const o of [...byName.values()]) { take(o.name); if (!FRAME.test(o.name)) g.add(o); }
    finish(g);
    return g;
  },
};
