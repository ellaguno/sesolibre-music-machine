import * as THREE from 'three';
import { materials, mesh, rod, roundedBox, twoSided } from '../scene/materials.js';
import { rig } from '../rig/channels.js';

// Mapa General MIDI → pieza de la batería (la "voz" con que se filtran los actuadores).
export function drumVoice(note) {
  if (note === 35 || note === 36) return 'kick';
  if (note === 42 || note === 44) return 'hatC';
  if (note === 46) return 'hatO';
  if ([49, 52, 55, 57, 51, 53, 59].includes(note)) return 'crash';
  if ([41, 43, 45].includes(note)) return 'tomL';
  if ([47, 48, 50].includes(note)) return 'tomH';
  return 'snare';
}
// Anticipación del siseo neumático antes de cada golpe.
export const windup = (voice) => (voice === 'kick' ? 0.3 : 0.22);

function cymbalGeo(r) {
  const pts = [[0.001, 0.022], [0.02, 0.021], [0.035, 0.016], [0.05, 0.008], [r * 0.6, 0], [r, -0.012]].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(pts, 64);
}

function drumShell(r, depth, mat) {
  const M = materials();
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(r, r, depth, 48, 1, true), twoSided(mat)));
  for (const s of [-1, 1]) {
    const head = mesh(new THREE.CircleGeometry(r * 0.985, 48), M.skin);
    head.rotation.x = -s * Math.PI / 2;
    head.position.y = s * depth / 2;
    const hoop = mesh(new THREE.TorusGeometry(r, 0.008, 8, 48), M.chrome);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = s * (depth / 2 - 0.004);
    g.add(head, hoop);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const lug = mesh(new THREE.BoxGeometry(0.018, depth * 0.5, 0.02), M.chrome);
    lug.position.set(Math.cos(a) * (r + 0.008), 0, Math.sin(a) * (r + 0.008));
    lug.rotation.y = -a;
    g.add(lug);
  }
  return g;
}

// Batería de pistones neumáticos: cada pistón se retrae antes del golpe y dispara.
export const pistondrums = {
  id: 'bateria',
  name: 'Batería de pistones',
  accepts: ['bateria'],
  place: [3.4, 0.9, -0.6],
  focus: [0.1, 0.8, 0],
  build(notes) {
    const M = materials();
    const g = new THREE.Group();
    g.name = 'Bateria';
    const used = new Set(notes.map((n) => n.voice));
    const plate = mesh(roundedBox(2.4, 0.04, 1.4, 0.02), M.darkSteel, 'Bateria_base');
    plate.position.set(0.05, 0.02, 0);
    g.add(plate);

    // Bombo y su mazo horizontal
    const kr = 0.3, kd = 0.36, ky = kr + 0.06, kx = -0.65;
    const hold = new THREE.Group();
    hold.name = 'Bateria_bombo_cuerpo';
    hold.position.set(kx, ky, 0.1);
    const kick = drumShell(kr, kd, M.paintRed);
    kick.rotation.x = Math.PI / 2;
    hold.add(kick);
    rig(hold, 'oscilar', 'pos.z', { voces: 'kick', amp: 0.004, freq: 9, decay: 0.12 });
    g.add(hold);
    for (const s of [-1, 1]) g.add(rod(new THREE.Vector3(kx + s * 0.22, 0.04, 0.3), new THREE.Vector3(kx + s * 0.18, ky - 0.1, 0.18), 0.01, M.chrome));
    const backZ = 0.1 - kd / 2;
    const kbody = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.26, 24), M.brass);
    kbody.rotation.x = Math.PI / 2;
    kbody.position.set(kx, ky - 0.05, backZ - 0.42);
    g.add(kbody);
    g.add(rod(new THREE.Vector3(kx, 0.04, backZ - 0.42), new THREE.Vector3(kx, ky - 0.1, backZ - 0.42), 0.02, M.darkSteel));
    const beater = new THREE.Group();
    beater.name = 'Bateria_mazo_bombo';
    const bshaft = mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.36, 12), M.chrome);
    bshaft.rotation.x = Math.PI / 2;
    bshaft.position.z = -0.18;
    const bhead = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 24), M.felt);
    bhead.rotation.x = Math.PI / 2;
    bhead.position.z = -0.025;
    beater.add(bshaft, bhead);
    beater.position.set(kx, ky - 0.05, backZ - 0.002);
    rig(beater, 'golpe', 'pos.z', { voces: 'kick', reposo: -0.07, carga: -0.17, contacto: 0, ventana: 0.32, asiento: 0.12 });
    g.add(beater);

    // Pórtico de pistones verticales
    const gx = 0.1, gz = -0.5, gy = 1.6;
    g.add(rod(new THREE.Vector3(gx, 0.04, gz), new THREE.Vector3(gx, gy, gz), 0.03, M.paint));
    const beam = mesh(new THREE.BoxGeometry(1.1, 0.06, 0.06), M.paint);
    beam.position.set(gx, gy, gz);
    g.add(beam);
    const drumsV = [{ key: 'snare', x: 0.02, z: 0.05, r: 0.18, d: 0.14, top: 0.72, mat: M.chrome }];
    if (used.has('tomH')) drumsV.push({ key: 'tomH', x: -0.32, z: -0.3, r: 0.14, d: 0.16, top: 0.96, mat: M.paintRed });
    if (used.has('tomL')) drumsV.push({ key: 'tomL', x: 0.38, z: -0.25, r: 0.17, d: 0.2, top: 0.82, mat: M.paintRed });
    for (const d of drumsV) {
      const h = new THREE.Group();
      h.name = `Bateria_${d.key}_cuerpo`;
      h.position.set(d.x, d.top - d.d / 2, d.z);
      h.add(drumShell(d.r, d.d, d.mat));
      rig(h, 'resonar', 'pos.y', { voces: d.key, amp: 0.003, decay: 0.05 });
      g.add(h);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.3;
        g.add(rod(new THREE.Vector3(d.x + Math.cos(a) * 0.2, 0.04, d.z + Math.sin(a) * 0.2), new THREE.Vector3(d.x, d.top - d.d - 0.02, d.z), 0.008, M.chrome));
      }
      const bodyY = d.top + 0.28;
      g.add(rod(new THREE.Vector3(d.x, gy, gz), new THREE.Vector3(d.x, gy, d.z), 0.018, M.paint));
      g.add(rod(new THREE.Vector3(d.x, bodyY + 0.23, d.z), new THREE.Vector3(d.x, gy, d.z), 0.014, M.darkSteel));
      const body = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 24), M.brass);
      body.position.set(d.x, bodyY + 0.11, d.z);
      g.add(body);
      for (const y of [bodyY + 0.225, bodyY - 0.005]) {
        const cap = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 24), M.darkSteel);
        cap.position.set(d.x, y, d.z);
        g.add(cap);
      }
      const rodG = new THREE.Group();
      rodG.name = `Bateria_piston_${d.key}`;
      const shaft = mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.3, 12), M.chrome);
      shaft.position.y = 0.15;
      const tip = mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.035, 20), M.felt);
      tip.position.y = 0.0175;
      rodG.add(shaft, tip);
      rodG.position.set(d.x, d.top + 0.002, d.z);
      rig(rodG, 'golpe', 'pos.y', { voces: d.key, reposo: 0.05, carga: 0.14, contacto: 0, ventana: 0.26, asiento: 0.1 });
      g.add(rodG);
      const hose = new THREE.CatmullRomCurve3([new THREE.Vector3(d.x + 0.03, bodyY + 0.2, d.z), new THREE.Vector3(d.x + 0.12, bodyY + 0.3, d.z - 0.05), new THREE.Vector3(d.x + 0.1, bodyY + 0.45, d.z - 0.3)]);
      g.add(mesh(new THREE.TubeGeometry(hose, 20, 0.007, 8), M.rubber));
    }

    // Brazo giratorio con baqueta
    const swingArm = (name, pos, len, dirAngle, voces, rest, wound, contact) => {
      const pivot = new THREE.Group();
      pivot.position.copy(pos);
      pivot.rotation.y = dirAngle;
      const inner = new THREE.Group();
      inner.name = `Bateria_brazo_${name}`;
      inner.add(rod(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, len), 0.006, M.maple, 10));
      const tipS = mesh(new THREE.SphereGeometry(0.014, 16, 12), M.maple);
      tipS.position.z = len;
      const hub = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.05, 16), M.darkSteel);
      hub.rotation.z = Math.PI / 2;
      inner.add(tipS, hub);
      rig(inner, 'golpe', 'rot.x', { voces, reposo: rest, carga: wound, contacto: contact, ventana: 0.24, asiento: 0.08 });
      pivot.add(inner);
      g.add(pivot);
    };

    // Hi-hat: el superior se abre en las notas abiertas y vibra con cada golpe
    const hx = 0.72, hz = 0.2, hy = 0.92, hr = 0.17;
    g.add(rod(new THREE.Vector3(hx, 0.04, hz), new THREE.Vector3(hx, hy + 0.12, hz), 0.009, M.chrome));
    const lower = mesh(cymbalGeo(hr), twoSided(M.cymbal));
    lower.rotation.x = Math.PI;
    lower.position.set(hx, hy, hz);
    g.add(lower);
    const upper = new THREE.Group();
    upper.name = 'Bateria_hihat_superior';
    upper.position.set(hx, hy + 0.006, hz);
    rig(upper, 'sostener', 'pos.y', { voces: 'hatO', activo: 0.03, ataque: 0.08, suelta: 0.06 });
    const upperW = new THREE.Group();
    upperW.name = 'Bateria_hihat_vibra';
    upperW.add(mesh(cymbalGeo(hr), twoSided(M.cymbal)));
    rig(upperW, 'oscilar', 'rot.z', { voces: 'hatC,hatO', amp: 0.02, freq: 5, decay: 0.25 });
    upper.add(upperW);
    g.add(upper);
    const hb = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.18, 20), M.brass);
    hb.position.set(hx, 0.2, hz);
    g.add(hb);
    swingArm('hihat', new THREE.Vector3(hx - 0.42, hy + 0.05, hz + 0.02), 0.3, Math.PI / 2, 'hatC,hatO', -0.2, -0.75, 0.09);
    g.add(rod(new THREE.Vector3(hx - 0.42, 0.04, hz + 0.02), new THREE.Vector3(hx - 0.42, hy + 0.03, hz + 0.02), 0.012, M.darkSteel));

    // Platillo con doble bamboleo
    const cx = 0.95, cz = -0.3, cy = 1.35, cr = 0.24;
    g.add(rod(new THREE.Vector3(cx, 0.04, cz), new THREE.Vector3(cx, cy - 0.02, cz), 0.01, M.chrome));
    const crash = new THREE.Group();
    crash.position.set(cx, cy, cz);
    crash.rotation.x = 0.25;
    const w1 = new THREE.Group(); w1.name = 'Bateria_platillo_a';
    const w2 = new THREE.Group(); w2.name = 'Bateria_platillo_b';
    rig(w1, 'oscilar', 'rot.x', { voces: 'crash', amp: 0.12, freq: 2.2, decay: 1.2 });
    rig(w2, 'oscilar', 'rot.z', { voces: 'crash', amp: 0.06, freq: 1.7, decay: 1.4 });
    w2.add(mesh(cymbalGeo(cr), twoSided(M.cymbal)));
    w1.add(w2); crash.add(w1);
    g.add(crash);
    swingArm('platillo', new THREE.Vector3(cx, cy + 0.1, cz + 0.62), 0.42, Math.PI, 'crash', -0.1, -0.8, 0.35);
    g.add(rod(new THREE.Vector3(cx, 0.04, cz + 0.62), new THREE.Vector3(cx, cy + 0.08, cz + 0.62), 0.014, M.darkSteel));
    return g;
  },
};
