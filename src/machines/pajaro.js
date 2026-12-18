import * as THREE from 'three';
import { materials, mesh, rod, twoSided } from '../scene/materials.js';
import { rig } from '../rig/channels.js';

// Pájaro autómata: ave de latón en una jaula sobre un pedestal. Abre el pico durante
// cada llamada, gira la cabeza, infla el pecho y sacude la cola; una llave de cuerda
// gira en la base y un pequeño fuelle respira.
export const pajaro = {
  id: 'pajaro',
  name: 'Pájaro autómata',
  accepts: (inst) => inst.startsWith('ave_'),
  canonicalNotes: () => [{ note: 72, inst: 'ave_blackbird' }],
  row: 0, hint: 0.45,
  focus: [0, 1.4, 0], // el ave en la percha
  dist: 0.85,
  build() {
    const M = materials();
    const g = new THREE.Group();
    g.name = 'Pajaro';
    // Pedestal
    g.add(rod(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1.0, 0), 0.04, M.ebony, 24));
    const foot = mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.05, 40), M.ebony);
    foot.position.y = 0.025;
    g.add(foot);
    const plinth = mesh(new THREE.CylinderGeometry(0.3, 0.32, 0.12, 48), M.rosewood, 'Pajaro_base');
    plinth.position.y = 1.06;
    g.add(plinth);
    const trim = mesh(new THREE.TorusGeometry(0.31, 0.01, 8, 64), M.brass);
    trim.rotation.x = Math.PI / 2;
    trim.position.y = 1.12;
    g.add(trim);
    // Llave de cuerda
    const key = new THREE.Group();
    key.name = 'Pajaro_llave';
    key.position.set(0.33, 1.06, 0);
    const shaft = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 10).rotateZ(Math.PI / 2), M.brass);
    shaft.position.x = 0.02;
    const bow = mesh(new THREE.TorusGeometry(0.035, 0.008, 8, 24), M.brass);
    bow.rotation.y = Math.PI / 2;
    bow.position.x = 0.05;
    key.add(shaft, bow);
    rig(key, 'girar', 'rot.x', { velocidad: 0.6 });
    g.add(key);
    // Fuelle pequeño a un lado
    const bel = new THREE.Group();
    bel.name = 'Pajaro_fuelle';
    bel.position.set(-0.2, 1.12, 0.1);
    for (let k = 0; k < 4; k++) {
      const f = mesh(new THREE.BoxGeometry(0.1 - (k % 2) * 0.01, 0.015, 0.07), M.leather);
      f.position.y = 0.008 + k * 0.015;
      bel.add(f);
    }
    rig(bel, 'actividad', 'scale.y', { amp: 0.6, max: 1 });
    g.add(bel);

    // Jaula
    const cy = 1.12, ch = 0.5, cr = 0.26;
    for (let k = 0; k < 20; k++) {
      const a = (k / 20) * Math.PI * 2;
      g.add(rod(new THREE.Vector3(Math.cos(a) * cr, cy, Math.sin(a) * cr), new THREE.Vector3(Math.cos(a) * cr, cy + ch, Math.sin(a) * cr), 0.003, M.brass, 6));
      // meridianos de la cúpula
      const pts = [];
      for (let j = 0; j <= 10; j++) {
        const phi = (j / 10) * Math.PI / 2;
        pts.push(new THREE.Vector3(Math.cos(a) * cr * Math.cos(phi), cy + ch + cr * 0.8 * Math.sin(phi), Math.sin(a) * cr * Math.cos(phi)));
      }
      if (k % 2 === 0) g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.003, 6), M.brass));
    }
    for (const y of [cy + 0.01, cy + ch * 0.5, cy + ch]) {
      const ring = mesh(new THREE.TorusGeometry(cr, 0.005, 8, 64), M.brass);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      g.add(ring);
    }
    const hook = mesh(new THREE.TorusGeometry(0.04, 0.007, 8, 24), M.brass);
    hook.position.y = cy + ch + cr * 0.8 + 0.04;
    g.add(hook);
    // Percha
    const perchY = cy + 0.2;
    g.add(rod(new THREE.Vector3(-cr, perchY, 0), new THREE.Vector3(cr, perchY, 0), 0.008, M.rosewood, 10));

    // Ave: mirlo (Turdus merula) macho, de plumaje negro, pico y anillo ocular naranjas.
    const bird = new THREE.Group();
    bird.name = 'Pajaro_cuerpo';
    bird.position.set(0, perchY + 0.062, 0);
    rig(bird, 'golpe', 'pos.y', { reposo: 0, carga: -0.012, contacto: 0.008, ventana: 0.2, asiento: 0.15 });
    g.add(bird);
    // Patas con dedos que abrazan la percha (tres adelante, uno atrás)
    for (const s of [-1, 1]) {
      const hip = new THREE.Vector3(s * 0.016, -0.03, 0.004), knee = new THREE.Vector3(s * 0.017, -0.05, -0.004), foot = new THREE.Vector3(s * 0.017, -0.062, 0.002);
      bird.add(rod(hip, knee, 0.0035, M.feather, 6), rod(knee, foot, 0.0022, M.birdLeg, 6));
      for (const [dx, dz] of [[-0.6, 1], [0, 1.15], [0.6, 1], [0, -0.9]]) {
        const tip = new THREE.Vector3(foot.x + dx * 0.006, foot.y - 0.008, foot.z + dz * 0.012);
        bird.add(rod(foot, tip, 0.0013, M.birdLeg, 5));
      }
    }
    // Cuerpo: gota (pecho redondo, se afina hacia la cola)
    const chest = new THREE.Group();
    chest.name = 'Pajaro_pecho';
    const bodyGeo = new THREE.SphereGeometry(0.05, 40, 28);
    const pp = bodyGeo.attributes.position;
    for (let k = 0; k < pp.count; k++) {
      const x = pp.getX(k), y = pp.getY(k), z = pp.getZ(k);
      const back = Math.max(0, -z / 0.05);           // 0 al frente, 1 atrás
      const sq = 1 - 0.45 * back * back;
      const belly = y < 0 ? 1.05 : 0.95;
      pp.setXYZ(k, x * 0.82 * sq, y * 0.85 * sq * belly + back * 0.012, z * 1.45);
    }
    bodyGeo.computeVertexNormals();
    chest.add(mesh(bodyGeo, M.feather));
    chest.rotation.x = -0.3; // postura erguida
    rig(chest, 'vibrar', 'scale', { amp: 0.06, decay: 0.15 });
    bird.add(chest);
    // Alas plegadas: capas de plumas (cobertoras cortas arriba, primarias largas abajo)
    for (const s of [-1, 1]) {
      const wing = new THREE.Group();
      wing.position.set(s * 0.034, 0.016, 0.018);
      wing.rotation.set(-0.3, s * -0.1, 0);
      for (let r = 0; r < 3; r++) {
        const n = 6 - r, len = 0.04 + r * 0.03;
        for (let k = 0; k < n; k++) {
          const f = mesh(featherGeo(len, 0.016 - r * 0.002), twoSided(M.feather));
          f.position.set(s * 0.003 * (2 - r), -0.005 * r - k * 0.002, -k * 0.008);
          f.rotation.set(0, Math.PI, s * (1.35 - 0.05 * r)); // de canto contra el costado
          wing.add(f);
        }
      }
      bird.add(wing);
    }
    // Cola: abanico de rectrices
    const tail = new THREE.Group();
    tail.name = 'Pajaro_cola';
    tail.position.set(0, -0.004, -0.06);
    for (let k = 0; k < 7; k++) {
      const a = (k - 3) * 0.07;
      const f = mesh(featherGeo(0.1, 0.018), twoSided(M.feather));
      f.rotation.set(0, Math.PI + a, 0);
      f.position.set(Math.sin(a) * 0.004, 0.0006 * Math.abs(k - 3), 0);
      tail.add(f);
    }
    tail.rotation.x = -0.12;
    rig(tail, 'golpe', 'rot.x', { reposo: 0, carga: -0.25, contacto: 0.3, ventana: 0.18, asiento: 0.2 });
    bird.add(tail);
    // Cabeza
    const head = new THREE.Group();
    head.name = 'Pajaro_cabeza';
    head.position.set(0, 0.052, 0.05);
    rig(head, 'mirar', 'rot.y', { amp: 0.6 });
    bird.add(head);
    const skull = mesh(new THREE.SphereGeometry(0.027, 32, 24), M.feather);
    skull.scale.set(0.92, 0.95, 1.12);
    head.add(skull);
    const neck = mesh(new THREE.SphereGeometry(0.03, 24, 16), M.feather);
    neck.scale.set(0.85, 1, 0.9);
    neck.position.set(0, -0.022, -0.012);
    head.add(neck);
    for (const s of [-1, 1]) {
      const ringE = mesh(new THREE.TorusGeometry(0.0062, 0.0018, 8, 20), M.beak);
      const eye = mesh(new THREE.SphereGeometry(0.0055, 16, 12), M.eye);
      const ex = s * 0.0215, ey = 0.006, ez = 0.012;
      ringE.position.set(ex, ey, ez);
      ringE.lookAt(new THREE.Vector3(ex * 3, ey, ez + 0.01));
      eye.position.set(ex * 0.97, ey, ez);
      head.add(ringE, eye);
    }
    // Pico: mitad superior fija, inferior articulada
    const upperBeak = mesh(beakGeo(0.032, 0.0085, 0.006, 1), M.beak);
    upperBeak.position.set(0, -0.001, 0.022);
    head.add(upperBeak);
    const jaw = new THREE.Group();
    jaw.name = 'Pajaro_pico';
    jaw.position.set(0, -0.003, 0.02);
    const lowerBeak = mesh(beakGeo(0.028, 0.0075, 0.004, -1), M.beak);
    lowerBeak.position.z = 0.002;
    jaw.add(lowerBeak);
    rig(jaw, 'sostener', 'rot.x', { reposo: 0, activo: 0.45, ataque: 0.03, suelta: 0.06 });
    head.add(jaw);
    return g;
  },
};

// Pluma: lámina lanceolada con raquis central levemente arqueada; la base en el origen y la
// punta hacia +z.
function featherGeo(len, wid) {
  const sh = new THREE.Shape();
  sh.moveTo(0, 0);
  sh.bezierCurveTo(wid * 0.6, len * 0.15, wid * 0.55, len * 0.75, 0.0, len);
  sh.bezierCurveTo(-wid * 0.45, len * 0.75, -wid * 0.5, len * 0.15, 0, 0);
  const g = new THREE.ShapeGeometry(sh, 10);
  g.rotateX(Math.PI / 2); // al plano XZ, punta hacia +z
  const p = g.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), z = p.getZ(k);
    p.setY(k, -Math.abs(x) * 0.25 + (z / len) ** 2 * len * -0.08);
  }
  g.computeVertexNormals();
  return g;
}

// Media mandíbula: cono aplanado y curvo (dir 1 arriba, -1 abajo), punta hacia +z.
function beakGeo(len, wid, hgt, dir) {
  const g = new THREE.ConeGeometry(1, 1, 16, 6, false, 0, Math.PI);
  g.rotateX(Math.PI / 2);                     // punta hacia +z
  g.rotateZ(dir > 0 ? 0 : Math.PI);           // media mitad hacia arriba o abajo
  const p = g.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const z = p.getZ(k) + 0.5;                // 0 base, 1 punta
    p.setXYZ(k, p.getX(k) * wid, p.getY(k) * hgt - dir * z * z * hgt * 0.5, z * len);
  }
  g.computeVertexNormals();
  return g;
}
