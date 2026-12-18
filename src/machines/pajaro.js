import * as THREE from 'three';
import { materials, mesh, rod } from '../scene/materials.js';
import { rig } from '../rig/channels.js';

// Pájaro autómata: ave de latón en una jaula sobre un pedestal. Abre el pico durante
// cada llamada, gira la cabeza, infla el pecho y sacude la cola; una llave de cuerda
// gira en la base y un pequeño fuelle respira.
export const pajaro = {
  id: 'pajaro',
  name: 'Pájaro autómata',
  accepts: (inst) => inst.startsWith('ave_'),
  canonicalNotes: () => [{ note: 72, inst: 'ave_blackbird' }],
  place: [1.5, 2.3, -0.35],
  focus: [0, 1.45, 0],
  dist: 1.4,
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

    // Ave
    const bird = new THREE.Group();
    bird.name = 'Pajaro_cuerpo';
    bird.position.set(0, perchY + 0.07, 0);
    rig(bird, 'golpe', 'pos.y', { reposo: 0, carga: -0.012, contacto: 0.008, ventana: 0.2, asiento: 0.15 });
    g.add(bird);
    for (const s of [-1, 1]) {
      const leg = rod(new THREE.Vector3(s * 0.018, -0.03, 0), new THREE.Vector3(s * 0.02, -0.065, 0.005), 0.003, M.darkSteel, 6);
      bird.add(leg);
    }
    const chest = new THREE.Group();
    chest.name = 'Pajaro_pecho';
    const body = mesh(new THREE.SphereGeometry(0.06, 32, 24), M.feather);
    body.scale.set(0.85, 0.8, 1.35);
    chest.add(body);
    rig(chest, 'vibrar', 'scale', { amp: 0.06, decay: 0.15 });
    bird.add(chest);
    // alas
    for (const s of [-1, 1]) {
      const wing = mesh(new THREE.SphereGeometry(0.05, 20, 12), M.brass);
      wing.scale.set(0.25, 0.6, 1.4);
      wing.position.set(s * 0.045, 0.005, -0.015);
      wing.rotation.x = 0.25;
      bird.add(wing);
    }
    // cola
    const tail = new THREE.Group();
    tail.name = 'Pajaro_cola';
    tail.position.set(0, 0.005, -0.075);
    const feathers = mesh(new THREE.BoxGeometry(0.045, 0.006, 0.11), M.brass);
    feathers.position.z = -0.05;
    tail.add(feathers);
    tail.rotation.x = -0.35;
    rig(tail, 'golpe', 'rot.x', { reposo: 0, carga: -0.25, contacto: 0.3, ventana: 0.18, asiento: 0.2 });
    bird.add(tail);
    // cabeza
    const head = new THREE.Group();
    head.name = 'Pajaro_cabeza';
    head.position.set(0, 0.05, 0.06);
    rig(head, 'mirar', 'rot.y', { amp: 0.6 });
    bird.add(head);
    const skull = mesh(new THREE.SphereGeometry(0.034, 28, 20), M.feather);
    head.add(skull);
    for (const s of [-1, 1]) {
      const eye = mesh(new THREE.SphereGeometry(0.007, 12, 10), M.ebony);
      eye.position.set(s * 0.026, 0.008, 0.016);
      head.add(eye);
    }
    const upperBeak = mesh(new THREE.ConeGeometry(0.012, 0.045, 12), M.brass);
    upperBeak.rotation.x = Math.PI / 2;
    upperBeak.position.set(0, 0.002, 0.052);
    head.add(upperBeak);
    const jaw = new THREE.Group();
    jaw.name = 'Pajaro_pico';
    jaw.position.set(0, -0.006, 0.03);
    const lowerBeak = mesh(new THREE.ConeGeometry(0.009, 0.038, 12), M.copper);
    lowerBeak.rotation.x = Math.PI / 2;
    lowerBeak.position.z = 0.019;
    jaw.add(lowerBeak);
    rig(jaw, 'sostener', 'rot.x', { reposo: 0, activo: 0.45, ataque: 0.03, suelta: 0.06 });
    head.add(jaw);
    return g;
  },
};
