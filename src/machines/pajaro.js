import * as THREE from 'three';
import { materials, mesh, rod, roundedBox, twoSided } from '../scene/materials.js';
import { rig } from '../rig/channels.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildBellows } from './neumatica.js';
import { gearGeo } from './cuerdas.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lathe = (prof, seg = 48) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), seg);

// Pájaro autómata: un mirlo en una jaula de latón sobre un pedestal torneado de tres patas.
// Abre el pico durante cada llamada, gira la cabeza, infla el pecho y sacude la cola. La base es
// una vitrina con el mecanismo a la vista: llave y barrilete de cuerda, tren de engranes,
// regulador de aspas, varillas que suben hacia el ave y el fuelle que la hace cantar.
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
    buildPedestal(g, M);
    buildMecanismo(g, M);
    const perchY = 1.32;
    buildJaula(g, M, 1.12, 0.5, 0.26, perchY);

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
      // ojo oscuro con un anillo fino y naranja alrededor (el del mirlo macho)
      const ringE = mesh(new THREE.TorusGeometry(0.0047, 0.0009, 8, 24), M.beak);
      const eye = mesh(new THREE.SphereGeometry(0.0042, 16, 12), M.eye);
      const ex = s * 0.0222, ey = 0.006, ez = 0.012;
      ringE.position.set(ex, ey, ez);
      ringE.lookAt(new THREE.Vector3(ex * 3, ey, ez + 0.01));
      eye.position.set(ex * 0.97, ey, ez);
      head.add(ringE, eye);
    }
    // Pico: mitad superior fija, inferior articulada
    // (la base queda dentro del cráneo; la boca se abre desde la comisura)
    const upperBeak = mesh(beakGeo(0.031, 0.0078, 0.0074, 1), M.beak, 'Pajaro_pico_sup');
    upperBeak.position.set(0, -0.003, 0.017);
    head.add(upperBeak);
    const jaw = new THREE.Group();
    jaw.name = 'Pajaro_pico';
    jaw.position.set(0, -0.003, 0.017);
    const lowerBeak = mesh(beakGeo(0.029, 0.007, 0.0046, -1), M.beak);
    lowerBeak.position.y = -0.0002;
    jaw.add(lowerBeak);
    rig(jaw, 'sostener', 'rot.x', { reposo: 0, activo: 0.45, ataque: 0.03, suelta: 0.06 });
    head.add(jaw);
    return g;
  },
};

// Columna torneada con anillos de latón sobre tres patas en ese, con bolas de latón.
function buildPedestal(g, M) {
  g.add(mesh(lathe([[0, 0.15], [0.03, 0.15], [0.05, 0.165], [0.056, 0.19], [0.056, 0.27], [0.046, 0.285], [0.034, 0.295], [0.03, 0.31], [0.04, 0.33], [0.05, 0.37], [0.052, 0.41], [0.044, 0.47], [0.032, 0.53], [0.027, 0.6], [0.027, 0.68], [0.031, 0.75], [0.029, 0.77], [0.04, 0.785], [0.043, 0.8], [0.034, 0.815], [0.032, 0.83], [0.05, 0.86], [0.09, 0.89], [0.13, 0.905], [0.13, 0.932], [0, 0.932]]), M.rosewood, 'Pajaro_columna'));
  for (const [y, r] of [[0.302, 0.031], [0.565, 0.0295], [0.772, 0.031], [0.822, 0.034]]) {
    const ring = mesh(new THREE.TorusGeometry(r, 0.0045, 10, 40).rotateX(Math.PI / 2), M.brass);
    ring.position.y = y;
    g.add(ring);
  }
  const drop = mesh(lathe([[0, 0.105], [0.008, 0.11], [0.014, 0.122], [0.008, 0.134], [0.02, 0.142], [0.022, 0.152], [0, 0.152]], 24), M.brass);
  g.add(drop);
  // Pata: tubo que se adelgaza hacia el pie, más alto que ancho en el arranque
  const path = new THREE.CatmullRomCurve3([V(0.035, 0.235, 0), V(0.085, 0.24, 0), V(0.14, 0.17, 0), V(0.185, 0.075, 0), V(0.235, 0.035, 0), V(0.262, 0.045, 0)]);
  const nT = 40, nR = 14, leg = new THREE.TubeGeometry(path, nT, 1, nR), P = leg.attributes.position;
  for (let i = 0; i <= nT; i++) {
    const u = i / nT, c = path.getPointAt(u), hgt = 0.03 - 0.018 * u, wid = 0.019 - 0.008 * u;
    for (let j = 0; j <= nR; j++) {
      const k = i * (nR + 1) + j;
      P.setXYZ(k, c.x + (P.getX(k) - c.x) * hgt, c.y + (P.getY(k) - c.y) * hgt, (P.getZ(k) - c.z) * wid);
    }
  }
  leg.computeVertexNormals();
  for (let k = 0; k < 3; k++) {
    const one = new THREE.Group();
    one.rotation.y = -Math.PI / 2 + (k * Math.PI * 2) / 3; // una pata al frente
    one.add(mesh(leg.clone(), M.rosewood, `Pajaro_pata_${k}`));
    const ball = mesh(new THREE.SphereGeometry(0.02, 24, 16), M.brass);
    ball.position.set(0.24, 0.02, 0);
    const cap = mesh(new THREE.SphereGeometry(0.0135, 20, 14), M.brass);
    cap.position.set(0.262, 0.045, 0);
    one.add(ball, cap);
    g.add(one);
  }
}

// Vitrina redonda con el mecanismo de cuerda.
function buildMecanismo(g, M) {
  g.add(mesh(lathe([[0, 0.93], [0.27, 0.93], [0.3, 0.936], [0.325, 0.944], [0.33, 0.952], [0.322, 0.96], [0.306, 0.964], [0, 0.964]], 72), M.rosewood, 'Pajaro_base'));
  g.add(mesh(lathe([[0, 1.086], [0.306, 1.086], [0.312, 1.092], [0.326, 1.098], [0.328, 1.108], [0.318, 1.118], [0.3, 1.12], [0, 1.12]], 72), M.rosewood, 'Pajaro_cubierta'));
  for (const [y, r] of [[0.965, 0.303], [1.085, 0.303], [1.12, 0.31]]) {
    const ring = mesh(new THREE.TorusGeometry(r, 0.0045, 10, 96).rotateX(Math.PI / 2), M.brass);
    ring.position.y = y;
    g.add(ring);
  }
  // Vidrio curvo y columnillas de latón
  const vidrio = mesh(new THREE.CylinderGeometry(0.294, 0.294, 0.122, 72, 1, true), new THREE.MeshPhysicalMaterial({ name: 'VidrioVitrina', color: 0xdfe9ea, transparent: true, opacity: 0.1, roughness: 0.03, side: THREE.DoubleSide, depthWrite: false }), 'Pajaro_vidrio');
  vidrio.position.y = 1.025;
  vidrio.castShadow = false;
  g.add(vidrio);
  const post = lathe([[0.007, 0.964], [0.007, 0.972], [0.004, 0.978], [0.0055, 1.025], [0.004, 1.072], [0.007, 1.078], [0.007, 1.086]], 16);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, p = mesh(post, M.brass);
    p.position.set(Math.cos(a) * 0.302, 0, Math.sin(a) * 0.302);
    g.add(p);
  }
  // Platina trasera con sus pilares y tornillos (acero pavonado, para que resalte el latón)
  const cy = 1.025, zp = 0.1;
  const plate = mesh(roundedBox(0.3, 0.005, 0.105, 0.012), M.darkSteel, 'Pajaro_platina');
  plate.rotation.x = Math.PI / 2;
  plate.position.set(0.075, cy, zp);
  g.add(plate);
  for (const [x, y] of [[-0.06, 0.04], [-0.06, -0.04], [0.21, 0.04], [0.21, -0.04]]) {
    const sc = mesh(new THREE.SphereGeometry(0.005, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), M.brass);
    sc.position.set(x, cy + y, zp + 0.004);
    g.add(sc);
  }
  // Tren de engranes (módulo 4 mm): cada rueda mueve el piñón del eje siguiente
  const w0 = 0.25;
  const ejes = [
    { x: 0.15, wheel: 26, z: 0.15, w: w0 },
    { pin: 12, wheel: 20, z: 0.13, w: (-w0 * 26) / 12 },
    { pin: 10, wheel: 16, z: 0.15, w: (w0 * 26 * 20) / (12 * 10) },
    { pin: 8, z: 0.17, w: (-w0 * 26 * 20 * 16) / (12 * 10 * 8) },
  ];
  // las distancias entre ejes salen de los radios primitivos
  const m = 0.004, R = (n) => (n * m) / 2;
  for (let k = 1; k < ejes.length; k++) ejes[k].x = ejes[k - 1].x - R(ejes[k - 1].wheel) - R(ejes[k].pin);
  const steelPin = M.steel;
  ejes.forEach((e, k) => {
    const ax = new THREE.Group();
    ax.name = k ? `Pajaro_eje_${k}` : 'Pajaro_llave';
    ax.position.set(e.x, cy, 0);
    const front = k ? e.z + 0.02 : 0.302;
    ax.add(rod(V(0, 0, zp), V(0, 0, front), k ? 0.003 : 0.006, steelPin, 12));
    if (e.wheel) { const wh = mesh(gearGeo(R(e.wheel), e.wheel, 0.005, k ? 4 : 5), M.brass); wh.position.z = e.z; ax.add(wh); }
    if (e.pin) { const pn = mesh(gearGeo(R(e.pin), e.pin, 0.012, 0).rotateZ(Math.PI / e.pin), steelPin); pn.position.z = ejes[k - 1].z; ax.add(pn); }
    if (k === 0) {
      // barrilete de la cuerda detrás de la primera rueda y la llave de mariposa por fuera
      const drum = mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.03, 48).rotateX(Math.PI / 2), M.brass);
      drum.position.z = 0.126;
      const sock = mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.03, 20).rotateX(Math.PI / 2), M.brass);
      sock.position.z = 0.305;
      ax.add(drum, sock);
      for (const s of [-1, 1]) {
        const ala = mesh(new THREE.TorusGeometry(0.014, 0.0042, 10, 32), M.brass);
        ala.scale.y = 0.85;
        ala.position.set(s * 0.017, 0, 0.322);
        ax.add(ala);
      }
    }
    if (k === 3) {
      // Regulador: dos aspas que frenan el tren con el aire
      for (const s of [-1, 1]) {
        const asp = mesh(new THREE.BoxGeometry(0.03, 0.013, 0.0012), M.brass);
        asp.position.set(s * 0.021, 0, 0.186);
        asp.rotation.x = s * 0.5;
        ax.add(asp);
      }
    }
    rig(ax, 'girar', 'rot.z', { velocidad: e.w });
    g.add(ax);
  });
  // Varillas que suben a la cubierta: pico, cabeza y cola
  for (let k = 0; k < 3; k++) {
    const v = new THREE.Group(), x = -0.075 - k * 0.014;
    v.name = `Pajaro_varilla_${k}`;
    v.add(rod(V(x, 0.985, 0.15), V(x, 1.088, 0.15), 0.0022, M.steel, 8));
    const peso = mesh(lathe([[0, -0.012], [0.005, -0.01], [0.0055, 0], [0.005, 0.01], [0, 0.012]], 16), M.brass);
    peso.position.set(x, 1.01 + k * 0.016, 0.15);
    v.add(peso);
    rig(v, 'golpe', 'pos.y', { reposo: 0, carga: -0.006, contacto: 0.01, ventana: 0.12 + k * 0.04, asiento: 0.12 + k * 0.05 });
    g.add(v);
  }
  // Fuelle del canto
  const bel = buildBellows({ w: 0.1, d: 0.07, h: 0.075, folds: 3, name: 'Pajaro_fuelle', amp: 0.2, max: 1 });
  bel.position.set(-0.19, 0.964, 0.07);
  g.add(bel);
}

// Jaula de latón: barrotes, cúpula, festón, puerta con bisagras, comedero y una rama de percha.
function buildJaula(g, M, cy, ch, cr, perchY) {
  const N = 24, bars = [];
  const at = (a, r, y) => V(Math.cos(a) * r, y, Math.sin(a) * r);
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2, pts = [at(a, cr, cy), at(a, cr, cy + ch * 0.5), at(a, cr, cy + ch)];
    // cúpula en talón: abomba y luego sube hacia el remate
    for (const [r, h] of [[0.985, 0.05], [0.9, 0.115], [0.72, 0.165], [0.48, 0.195], [0.26, 0.215], [0.1, 0.245], [0.05, 0.27]]) pts.push(at(a, cr * r, cy + ch + h));
    bars.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.0027, 6));
    // festón bajo el aro de arriba
    const f = [];
    for (let j = 0; j <= 8; j++) f.push(at(a + (j / 8) * ((Math.PI * 2) / N), cr, cy + ch - 0.004 - 0.028 * Math.sin((j / 8) * Math.PI)));
    bars.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(f), 10, 0.0018, 5));
  }
  g.add(mesh(mergeGeometries(bars), M.brass, 'Pajaro_jaula'));
  for (const [y, r] of [[cy + 0.012, 0.0065], [cy + ch * 0.82, 0.0035], [cy + ch, 0.006]]) {
    const ring = mesh(new THREE.TorusGeometry(cr, r, 10, 96).rotateX(Math.PI / 2), M.brass);
    ring.position.y = y;
    g.add(ring);
  }
  // Remate torneado con la argolla para colgarla
  const top = cy + ch + 0.262;
  const fin = mesh(lathe([[0, 0], [0.018, 0], [0.024, 0.008], [0.018, 0.016], [0.009, 0.022], [0.016, 0.034], [0.018, 0.043], [0.013, 0.054], [0.006, 0.06], [0.005, 0.068], [0, 0.07]], 32), M.brass);
  fin.position.y = top;
  const arg = mesh(new THREE.TorusGeometry(0.03, 0.0042, 10, 40), M.brass);
  arg.position.y = top + 0.096;
  g.add(fin, arg);
  // Puerta: marco en arco que sigue la curva de la jaula, con bisagras y pestillo
  const a0 = 0.62, da = 0.33, rd = cr + 0.004, y0 = cy + 0.03, y1 = cy + 0.2, marco = [];
  marco.push(at(a0 - da, rd, y0), at(a0 - da, rd, (y0 + y1) / 2), at(a0 - da, rd, y1));
  for (let j = 1; j < 12; j++) { const u = (j / 12) * Math.PI; marco.push(at(a0 - da * Math.cos(u), rd, y1 + 0.075 * Math.sin(u))); }
  marco.push(at(a0 + da, rd, y1), at(a0 + da, rd, (y0 + y1) / 2), at(a0 + da, rd, y0));
  const abajo = [];
  for (let j = 0; j <= 10; j++) abajo.push(at(a0 - da + (j / 10) * 2 * da, rd, y0));
  g.add(mesh(mergeGeometries([
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(marco, false, 'centripetal'), 90, 0.0045, 8),
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(abajo), 24, 0.0045, 8),
  ]), M.brass, 'Pajaro_puerta'));
  for (const y of [y0 + 0.03, y1 - 0.02]) {
    const p = at(a0 - da, rd + 0.003, y);
    g.add(rod(V(p.x, y - 0.011, p.z), V(p.x, y + 0.011, p.z), 0.0068, M.brass, 14));
  }
  const lp = at(a0 + da, rd + 0.008, (y0 + y1) / 2);
  const knob = mesh(new THREE.SphereGeometry(0.0085, 20, 14), M.brass);
  knob.position.copy(lp);
  g.add(knob);
  // Comedero de porcelana colgado del costado
  const cup = mesh(lathe([[0, 0], [0.016, 0], [0.026, 0.01], [0.031, 0.026], [0.032, 0.036], [0.0295, 0.036], [0.028, 0.026], [0.022, 0.012], [0, 0.009]], 36), M.enamel, 'Pajaro_comedero');
  const cp = at(2.55, cr - 0.036, cy + 0.12);
  cup.position.copy(cp);
  const aro = mesh(new THREE.TorusGeometry(0.0325, 0.0022, 8, 36).rotateX(Math.PI / 2), M.brass);
  aro.position.set(cp.x, cp.y + 0.03, cp.z);
  const granos = mesh(new THREE.SphereGeometry(0.028, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.walnut);
  granos.scale.y = 0.25;
  granos.position.set(cp.x, cp.y + 0.027, cp.z);
  g.add(cup, aro, granos);
  // Percha: una rama con nudos, sujeta a los barrotes, con hojas esmaltadas
  const rama = new THREE.CatmullRomCurve3([V(-cr, perchY - 0.016, 0), V(-0.15, perchY - 0.004, 0.004), V(-0.05, perchY, 0), V(0.05, perchY, 0), V(0.14, perchY + 0.008, -0.004), V(cr, perchY + 0.03, 0)]);
  const nT = 90, nR = 12, bark = new THREE.TubeGeometry(rama, nT, 1, nR), P = bark.attributes.position;
  for (let i = 0; i <= nT; i++) {
    const u = i / nT, c = rama.getPointAt(u), lejos = Math.min(1, Math.max(0, Math.abs(c.x) - 0.035) / 0.03); // lisa donde se posa
    let r = 0.0078;
    for (const [n, h] of [[0.12, 0.004], [0.27, 0.0035], [0.72, 0.004], [0.88, 0.003]]) r += h * Math.exp(-(((u - n) / 0.012) ** 2));
    for (let j = 0; j <= nR; j++) {
      const k = i * (nR + 1) + j, rr = r * (1 + lejos * 0.09 * Math.sin((j % nR) * 2.6 + Math.sin(i * 0.4) * 1.5));
      P.setXYZ(k, c.x + (P.getX(k) - c.x) * rr, c.y + (P.getY(k) - c.y) * rr, c.z + (P.getZ(k) - c.z) * rr);
    }
  }
  bark.computeVertexNormals();
  g.add(mesh(bark, M.walnut, 'Pajaro_percha'));
  for (const s of [-1, 1]) {
    const clip = mesh(new THREE.TorusGeometry(0.0105, 0.003, 8, 24).rotateY(Math.PI / 2), M.brass);
    clip.position.set(s * (cr - 0.006), perchY + (s < 0 ? -0.0155 : 0.029), 0);
    g.add(clip);
  }
  const hoja = new THREE.MeshPhysicalMaterial({ name: 'HojaEsmaltada', color: 0x3f6b2c, roughness: 0.35, metalness: 0.25, clearcoat: 0.8, side: THREE.DoubleSide });
  for (const [u, dir, n] of [[0.12, V(0.25, 1, 0.35), 3], [0.72, V(-0.1, 1, 0.5), 2], [0.88, V(-0.55, 1, -0.3), 3]]) {
    const o = rama.getPointAt(u), d = dir.clone().normalize(), tip = o.clone().addScaledVector(d, 0.05);
    const mid = o.clone().lerp(tip, 0.5).add(V(0.004, 0, 0.004));
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([o, mid, tip]), 12, 0.0018, 6), M.walnut));
    for (let k = 0; k < n; k++) {
      const h = mesh(featherGeo(0.034 - k * 0.003, 0.02), hoja);
      h.position.copy(k === 0 ? tip : o.clone().lerp(tip, 0.75 - k * 0.2));
      const s = k % 2 ? 1 : -1;
      h.quaternion.setFromUnitVectors(V(0, 0, 1), d.clone().multiplyScalar(k === 0 ? 1 : 0.5).add(V(k ? s * 0.8 : 0, 0.1, k ? 0.4 : 0.2)).normalize());
      g.add(h);
    }
  }
}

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

// Media mandíbula cerrada (dir 1 arriba, -1 abajo), base en el origen y punta hacia +z.
// Secciones de media elipse sobre el filo (tomio) que se afinan hacia la punta; el filo baja
// en curva (la mandíbula de arriba cae un poco sobre la de abajo, como en el mirlo).
function beakGeo(len, wid, hgt, dir) {
  const nU = 18, nA = 14, rings = [];
  const edge = (u) => -0.35 * hgt * u * u;               // filo que baja hacia la punta
  for (let i = 0; i <= nU; i++) {
    const u = i / nU, taper = Math.pow(1 - u, 0.85);
    const w = wid * taper * (1 - 0.15 * u), h = hgt * Math.pow(1 - u, 1.1) * (dir > 0 ? 1 + 0.25 * Math.sin(Math.PI * u) : 1);
    const ring = [];
    for (let k = 0; k <= nA; k++) {
      const a = (k / nA) * Math.PI;                      // de un lado del filo al otro por arriba (o abajo)
      ring.push(new THREE.Vector3(Math.cos(a) * w, edge(u) + dir * Math.sin(a) * h, u * len));
    }
    rings.push(ring);
  }
  const pos = [];
  const tri = (a, b, c) => { if (dir < 0) [b, c] = [c, b]; pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); };
  for (let i = 0; i < nU; i++) for (let k = 0; k < nA; k++) {
    const a = rings[i][k], b = rings[i][k + 1], c = rings[i + 1][k], d = rings[i + 1][k + 1];
    tri(a, c, b); tri(b, c, d);
  }
  // filo (cara plana entre las dos mandíbulas) y tapa de la base
  for (let i = 0; i < nU; i++) {
    const a = rings[i][0], b = rings[i][nA], c = rings[i + 1][0], d = rings[i + 1][nA];
    tri(a, b, c); tri(b, d, c);
  }
  const r0 = rings[0], c0 = new THREE.Vector3(0, edge(0) + dir * hgt * 0.4, 0);
  for (let k = 0; k < nA; k++) tri(c0, r0[k], r0[k + 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // orientar las caras hacia afuera: la primera cara del arco debe mirar hacia arriba (o abajo)
  const P = g.attributes.position.array;
  const n = new THREE.Vector3(P[3] - P[0], P[4] - P[1], P[5] - P[2]).cross(new THREE.Vector3(P[6] - P[0], P[7] - P[1], P[8] - P[2]));
  const mid = new THREE.Vector3(P[0], P[1], P[2]).setZ(0).setY(P[1] - edge(0));
  if (n.dot(mid) < 0) for (let t = 0; t < P.length; t += 9) for (let q = 0; q < 3; q++) { const x = P[t + 3 + q]; P[t + 3 + q] = P[t + 6 + q]; P[t + 6 + q] = x; }
  g.computeVertexNormals();
  return g;
}
