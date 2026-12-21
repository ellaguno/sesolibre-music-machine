import * as THREE from 'three';
import { materials, mesh, rod, roundedBox, twoSided } from '../scene/materials.js';
import { rig } from '../rig/channels.js';
import { buildGauge } from './neumatica.js';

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

// Platillo: perfil denso (la textura torneada se mapea por radio) con campana, arco y borde fino.
function cymbalGeo(r) {
  const pts = [];
  const bellR = r * 0.2, N = 48;
  for (let i = 0; i <= N; i++) {
    const x = Math.max(0.001, (i / N) * r);
    let y;
    if (x < bellR) y = 0.04 - 0.024 * Math.sin((x / bellR) * Math.PI / 2) ** 2;                  // campana
    else y = 0.016 * (1 - (x - bellR) / (r - bellR)) ** 1.6 - 0.006 * ((x - bellR) / (r - bellR)) ** 2; // arco
    pts.push(new THREE.Vector2(x, y));
  }
  return new THREE.LatheGeometry(pts, 96);
}

// Parche: casquete muy poco abombado cuyo borde queda en y = 0; al escalarlo en y se flexiona.
function headGeo(r, sag) {
  const Rs = (r * r + sag * sag) / (2 * sag), th = Math.asin(r / Rs);
  const g = new THREE.SphereGeometry(Rs, 64, 8, 0, Math.PI * 2, 0, th);
  g.translate(0, -(Rs - sag), 0);
  return g;
}

/**
 * Tambor: casco, aros con brida, receptores y tensores con cabeza en T, parche granulado
 * (arriba) que se flexiona con cada golpe y parche resonante (abajo).
 * opts: name, voces, shell (material), lugs, kick (aros de madera con garras), snare (bordonera).
 */
function drumShell(r, depth, opts) {
  const M = materials();
  const { name, voces, lugs = 8 } = opts;
  const g = new THREE.Group();
  const shellMat = opts.shell ?? M.sparkle;
  g.add(mesh(new THREE.CylinderGeometry(r, r, depth, 64, 1, true), twoSided(shellMat)));
  // borde de apoyo (canto interior de madera)
  for (const s of [-1, 1]) {
    const edge = mesh(new THREE.TorusGeometry(r - 0.003, 0.003, 6, 64), M.maple);
    edge.rotation.x = Math.PI / 2;
    edge.position.y = s * (depth / 2 - 0.002);
    g.add(edge);
  }
  const hoopH = opts.kick ? 0.035 : 0.016;
  const hoopMat = opts.kick ? M.maple : M.chrome;
  for (const s of [-1, 1]) {
    // Parche (con collar que asoma por debajo del aro)
    const hg = new THREE.Group();
    hg.name = s > 0 ? `${name}_parche` : `${name}_parche_inferior`;
    hg.position.y = s * depth / 2;
    if (s < 0) hg.rotation.x = Math.PI;
    const front = opts.kick && s > 0; // en el bombo, el parche "superior" es el frontal, con boca
    const head = front
      ? mesh(new THREE.RingGeometry(r * 0.22, r * 0.99, 64, 1).rotateX(-Math.PI / 2), M.skin)
      : mesh(headGeo(r * 0.99, 0.003), s > 0 || opts.kick ? M.skin : M.clearHead);
    hg.add(head);
    const collar = mesh(new THREE.TorusGeometry(r * 0.995, 0.004, 6, 64), M.skin);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = -0.002;
    hg.add(collar);
    if (!front) rig(hg, 'oscilar', 'scale.y', { voces, amp: s > 0 ? 2.2 : 1.2, freq: opts.kick ? 7 : 11, decay: opts.kick ? 0.25 : 0.14 });
    g.add(hg);
    // Aro con brida
    const hoop = opts.kick
      ? mesh(new THREE.CylinderGeometry(r + 0.012, r + 0.012, hoopH, 64, 1, true), twoSided(hoopMat))
      : mesh(new THREE.TorusGeometry(r + 0.004, 0.006, 8, 64), hoopMat);
    if (!opts.kick) hoop.rotation.x = Math.PI / 2;
    hoop.position.y = s * (depth / 2 + (opts.kick ? hoopH / 2 - 0.006 : 0.004));
    g.add(hoop);
    if (!opts.kick) {
      const flange = mesh(new THREE.CylinderGeometry(r + 0.011, r + 0.011, hoopH, 64, 1, true), twoSided(M.chrome));
      flange.position.y = s * (depth / 2 + hoopH / 2 - 0.004);
      g.add(flange);
    }
  }
  // Receptores (tubo con extremos redondeados) y tensores arriba y abajo
  const lugLen = Math.min(depth * 0.55, 0.12), rr = r + 0.016;
  for (let i = 0; i < lugs; i++) {
    const a = (i / lugs) * Math.PI * 2 + Math.PI / lugs;
    const cx = Math.cos(a), cz = Math.sin(a);
    const lug = mesh(new THREE.CapsuleGeometry(0.009, lugLen - 0.018, 4, 10), M.chrome);
    lug.position.set(cx * rr, 0, cz * rr);
    g.add(lug);
    for (const s of [-1, 1]) {
      const y0 = s * (lugLen / 2 - 0.004), y1 = s * (depth / 2 + hoopH + 0.004);
      g.add(rod(new THREE.Vector3(cx * rr, y0, cz * rr), new THREE.Vector3(cx * rr, y1, cz * rr), 0.0028, M.chrome, 8));
      const tee = mesh(opts.kick ? new THREE.BoxGeometry(0.05, 0.008, 0.008) : new THREE.CylinderGeometry(0.0055, 0.0055, 0.008, 6), M.chrome);
      tee.position.set(cx * rr, y1, cz * rr);
      if (opts.kick) tee.rotation.y = -a;
      g.add(tee);
      if (opts.kick) { // garra sobre el aro de madera
        const claw = mesh(new THREE.BoxGeometry(0.016, 0.03, 0.022), M.chrome);
        claw.position.set(cx * (r + 0.016), s * (depth / 2 + hoopH - 0.012), cz * (r + 0.016));
        claw.rotation.y = -a;
        g.add(claw);
      }
    }
  }
  // Placa con el nombre
  const badge = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.002, 20), M.brass);
  badge.rotation.z = Math.PI / 2;
  badge.scale.set(1, 1, 0.6);
  badge.position.set(-(r + 0.001), 0, 0);
  g.add(badge);
  // Bordonera: alambres bajo el parche inferior y su palanca
  if (opts.snare) {
    for (let k = 0; k < 18; k++) {
      const x = (k / 17 - 0.5) * r * 0.9;
      g.add(rod(new THREE.Vector3(x, -depth / 2 - 0.004, -r * 0.75), new THREE.Vector3(x, -depth / 2 - 0.004, r * 0.75), 0.0007, M.steel, 4));
    }
    const strainer = mesh(new THREE.BoxGeometry(0.03, 0.04, 0.022), M.chrome);
    strainer.position.set(0, 0, r + 0.02);
    const lever = mesh(new THREE.BoxGeometry(0.008, 0.045, 0.01), M.chrome);
    lever.position.set(0.012, 0.012, r + 0.034);
    lever.rotation.z = 0.3;
    g.add(strainer, lever);
  }
  return g;
}

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const lathe = (prof, seg = 24) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), seg);

// Cilindro neumático de tirantes: camisa de latón entre dos culatas cuadradas unidas por
// cuatro varillas con tuercas, y las tomas de aire con su espiga. Eje y, de 0 a len.
function airCylinder(len, R, M) {
  const g = new THREE.Group();
  const barrel = mesh(new THREE.CylinderGeometry(R, R, len - 0.03, 28), M.brass);
  barrel.position.y = len / 2;
  g.add(barrel);
  const c = R * 1.25;
  for (const y of [0.012, len - 0.012]) {
    const cap = mesh(roundedBox(c * 2, 0.026, c * 2, 0.004), M.darkSteel);
    cap.position.y = y;
    g.add(cap);
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    g.add(rod(V3(a * c * 0.78, -0.004, b * c * 0.78), V3(a * c * 0.78, len + 0.004, b * c * 0.78), 0.0022, M.chrome, 6));
    for (const y of [-0.004, len + 0.004]) {
      const nut = mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.005, 6), M.chrome);
      nut.position.set(a * c * 0.78, y, b * c * 0.78);
      g.add(nut);
    }
  }
  for (const y of [0.012, len - 0.012]) {
    const hex = mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.008, 6), M.brass);
    hex.rotation.x = Math.PI / 2;
    hex.position.set(0, y, c + 0.004);
    const barb = mesh(lathe([[0.004, 0], [0.0055, 0.004], [0.0042, 0.006], [0.0055, 0.01], [0.004, 0.014]], 10), M.brass);
    barb.rotation.x = Math.PI / 2;
    barb.position.set(0, y, c + 0.008);
    g.add(hex, barb);
  }
  return g;
}

// Baqueta torneada a lo largo de +z, con oliva en la punta
function stickGeo(len) {
  return lathe([[0, 0], [0.0072, 0.002], [0.0075, len * 0.55], [0.0058, len * 0.82], [0.0034, len * 0.95], [0.0055, len * 0.975], [0.0045, len * 0.995], [0, len]], 14).rotateX(Math.PI / 2);
}

// Batería de pistones neumáticos: cada pistón se retrae antes del golpe y dispara.
export const pistondrums = {
  id: 'bateria',
  name: 'Batería de pistones',
  accepts: ['bateria'],
  row: 1, hint: 0.8,
  focus: [0.1, 0.8, 0],
  build(notes) {
    const M = materials();
    const g = new THREE.Group();
    g.name = 'Bateria';
    const used = new Set(notes.map((n) => n.voice));
    const Y0 = 0.04;

    // Cubierta de acero sobre un marco de ángulo remachado, con patas niveladoras
    const plate = mesh(roundedBox(2.4, 0.024, 1.4, 0.006), M.darkSteel, 'Bateria_base');
    plate.position.set(0.05, Y0 - 0.012, 0);
    g.add(plate);
    for (const [w, d, x, z] of [[2.44, 0.04, 0.05, 0.7], [2.44, 0.04, 0.05, -0.7], [0.04, 1.44, -1.17, 0], [0.04, 1.44, 1.27, 0]]) {
      const fr = mesh(roundedBox(w, 0.05, d, 0.004), M.paint);
      fr.position.set(x, Y0 - 0.02, z);
      g.add(fr);
    }
    const rivet = new THREE.SphereGeometry(0.0055, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
    for (let k = 0; k <= 16; k++) for (const z of [0.68, -0.68]) {
      const rv = mesh(rivet, M.chrome);
      rv.position.set(-1.12 + k * 0.1475, Y0, z);
      g.add(rv);
    }
    for (const x of [-1.15, 1.25]) for (const z of [-0.68, 0.68]) {
      const ft = mesh(lathe([[0, 0], [0.04, 0], [0.04, 0.012], [0.012, 0.016], [0.012, 0.025], [0, 0.025]], 18), M.rubber);
      ft.position.set(x, -0.025, z);
      g.add(ft);
    }

    // Trípode: pies con regatón, tirantes al collar y tubo con mordaza de mariposa
    const tripod = (x, z, topY, spread = 0.22, legH = 0.28) => {
      const hub = Y0 + legH;
      g.add(mesh(lathe([[0.0145, Y0 + 0.08], [0.0145, hub + 0.06], [0.011, hub + 0.07], [0.011, topY], [0, topY]], 16), M.chrome).translateX(x).translateZ(z));
      for (const yy of [hub, Y0 + 0.11]) {
        const col = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.022, 16), M.chrome);
        col.position.set(x, yy, z);
        g.add(col);
      }
      const clutch = mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.03, 14), M.chrome);
      clutch.position.set(x, hub + 0.07, z);
      const wing = mesh(new THREE.BoxGeometry(0.04, 0.012, 0.004), M.chrome);
      wing.position.set(x + 0.024, hub + 0.07, z);
      g.add(clutch, wing);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.5, fx = x + Math.cos(a) * spread, fz = z + Math.sin(a) * spread;
        g.add(rod(V3(x + Math.cos(a) * 0.02, hub, z + Math.sin(a) * 0.02), V3(fx, Y0 + 0.012, fz), 0.0075, M.chrome, 10));
        g.add(rod(V3(x + Math.cos(a) * 0.02, Y0 + 0.11, z + Math.sin(a) * 0.02), V3(x + Math.cos(a) * spread * 0.55, Y0 + 0.012 + (legH - 0.012) * 0.45, z + Math.sin(a) * spread * 0.55), 0.004, M.chrome, 8));
        const tip = mesh(new THREE.SphereGeometry(0.012, 12, 8), M.rubber);
        tip.scale.y = 0.6;
        tip.position.set(fx, Y0 + 0.007, fz);
        g.add(tip);
      }
    };

    // Columna de hierro con brida y remate (para brazos y pórtico)
    const post = (x, z, h, r = 0.022) => {
      const p = mesh(lathe([[0, 0], [r * 2.6, 0], [r * 2.6, 0.012], [r * 1.4, 0.03], [r, 0.06], [r, h - 0.03], [r * 1.35, h - 0.015], [r * 1.35, h], [0, h]], 20), M.paint);
      p.position.set(x, Y0, z);
      g.add(p);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
        const b = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.008, 6), M.chrome);
        b.position.set(x + Math.cos(a) * r * 2, Y0 + 0.016, z + Math.sin(a) * r * 2);
        g.add(b);
      }
    };

    // Bombo sobre sus espuelas y su mazo horizontal
    const kr = 0.3, kd = 0.36, ky = kr + 0.06, kx = -0.65;
    const hold = new THREE.Group();
    hold.name = 'Bateria_bombo_cuerpo';
    hold.position.set(kx, ky, 0.1);
    const kick = drumShell(kr, kd, { name: 'Bateria_bombo', voces: 'kick', lugs: 10, kick: true });
    kick.rotation.x = Math.PI / 2;
    hold.add(kick);
    rig(hold, 'oscilar', 'pos.z', { voces: 'kick', amp: 0.004, freq: 9, decay: 0.12 });
    g.add(hold);
    for (const s of [-1, 1]) {
      const sp = new THREE.CatmullRomCurve3([V3(kx + s * 0.25, ky - 0.12, 0.22), V3(kx + s * 0.3, ky - 0.2, 0.3), V3(kx + s * 0.34, Y0 + 0.012, 0.36)]);
      g.add(mesh(new THREE.TubeGeometry(sp, 16, 0.009, 8), M.chrome));
      const bk = mesh(roundedBox(0.03, 0.05, 0.02, 0.005), M.chrome);
      bk.position.set(kx + s * 0.245, ky - 0.11, 0.2);
      g.add(bk);
      const tip = mesh(new THREE.SphereGeometry(0.013, 12, 8), M.rubber);
      tip.position.set(kx + s * 0.34, Y0 + 0.008, 0.36);
      g.add(tip);
    }
    // cuna de apoyo trasera
    const cradle = mesh(roundedBox(0.36, 0.04, 0.08, 0.01), M.walnut);
    cradle.position.set(kx, Y0 + 0.02, 0.1 - kd / 2 + 0.06);
    g.add(cradle);
    const backZ = 0.1 - kd / 2;
    const kcyl = airCylinder(0.26, 0.04, M);
    kcyl.rotation.x = Math.PI / 2;
    kcyl.position.set(kx, ky - 0.05, backZ - 0.55);
    g.add(kcyl);
    const kpost = mesh(roundedBox(0.06, ky - 0.05 - Y0 - 0.05, 0.06, 0.008), M.paint);
    kpost.position.set(kx, Y0 + (ky - 0.05 - Y0 - 0.05) / 2, backZ - 0.42);
    g.add(kpost);
    const kfoot = mesh(roundedBox(0.16, 0.012, 0.16, 0.004), M.paint);
    kfoot.position.set(kx, Y0 + 0.006, backZ - 0.42);
    g.add(kfoot);
    const beater = new THREE.Group();
    beater.name = 'Bateria_mazo_bombo';
    const bshaft = mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.36, 12), M.chrome);
    bshaft.rotation.x = Math.PI / 2;
    bshaft.position.z = -0.2;
    const bhead = mesh(lathe([[0, 0], [0.04, 0], [0.045, 0.006], [0.045, 0.044], [0.04, 0.05], [0, 0.05]], 24), M.felt);
    bhead.rotation.x = -Math.PI / 2;
    bhead.position.z = 0;
    const bcol = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.02, 14), M.chrome);
    bcol.rotation.x = Math.PI / 2;
    bcol.position.z = -0.06;
    beater.add(bshaft, bhead, bcol);
    beater.position.set(kx, ky - 0.05, backZ - 0.002);
    rig(beater, 'golpe', 'pos.z', { voces: 'kick', reposo: -0.07, carga: -0.17, contacto: 0, ventana: 0.32, asiento: 0.12 });
    g.add(beater);

    // Pórtico: dos columnas y una viga en I remachada, con el tubo de aire a lo largo
    const gx = 0.1, gz = -0.5, gy = 1.6, x0 = gx - 0.6, x1 = gx + 0.55;
    post(x0, gz, gy - Y0 - 0.06, 0.026);
    post(x1, gz, gy - Y0 - 0.06, 0.026);
    const bl = x1 - x0 + 0.1, bxm = (x0 + x1) / 2;
    for (const [hh, ww, yy] of [[0.012, 0.07, gy + 0.034], [0.056, 0.012, gy], [0.012, 0.07, gy - 0.034]]) {
      const b = mesh(new THREE.BoxGeometry(bl, hh, ww), M.paint);
      b.position.set(bxm, yy, gz);
      g.add(b);
    }
    for (let k = 0; k <= 12; k++) for (const s of [-1, 1]) {
      const rv = mesh(rivet, M.chrome);
      rv.rotation.x = s > 0 ? 0 : Math.PI;
      rv.position.set(x0 - 0.04 + (k / 12) * (bl - 0.02), gy + s * 0.04, gz + 0.022);
      g.add(rv);
    }
    for (const x of [x0, x1]) for (const s of [-1, 1]) {
      const gus = new THREE.Shape(); gus.moveTo(0, 0); gus.lineTo(s * 0.12, 0); gus.lineTo(0, -0.12); gus.closePath();
      const gm = mesh(new THREE.ExtrudeGeometry(gus, { depth: 0.008, bevelEnabled: false }), M.paint);
      gm.position.set(x, gy - 0.04, gz - 0.004);
      g.add(gm);
    }
    const airY = gy + 0.06, airZ = gz - 0.03;
    g.add(rod(V3(x0 - 0.02, airY, airZ), V3(x1 + 0.02, airY, airZ), 0.012, M.copper, 14));

    // Tanque de aire (calderín) con su manómetro, detrás a la derecha
    const tx = 1.12, tz = -0.6;
    const tank = mesh(lathe([[0, 0.02], [0.08, 0.02], [0.11, 0.05], [0.12, 0.1], [0.12, 0.5], [0.11, 0.55], [0.08, 0.58], [0.02, 0.6], [0, 0.6]], 32), M.paintRed);
    tank.position.set(tx, Y0, tz);
    g.add(tank);
    for (const yy of [0.14, 0.46]) {
      const band = mesh(new THREE.TorusGeometry(0.122, 0.005, 8, 40), M.brass);
      band.rotation.x = Math.PI / 2;
      band.position.set(tx, Y0 + yy, tz);
      g.add(band);
    }
    const gauge = buildGauge({ R: 0.06, name: 'Bateria', max: 4 });
    gauge.group.position.set(tx, Y0 + 0.72, tz + 0.02);
    g.add(gauge.group);
    g.add(rod(V3(tx, Y0 + 0.6, tz), V3(tx, Y0 + 0.66, tz + 0.02), 0.008, M.brass, 10));
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V3(tx + 0.02, Y0 + 0.6, tz), V3(tx + 0.1, Y0 + 0.9, tz + 0.02), V3(x1 + 0.03, airY - 0.2, airZ), V3(x1 + 0.02, airY, airZ)]), 30, 0.008, 8), M.rubber));

    const drumsV = [{ key: 'snare', x: 0.02, z: 0.05, r: 0.18, d: 0.14, top: 0.72, mat: M.chrome }];
    if (used.has('tomH')) drumsV.push({ key: 'tomH', x: -0.32, z: -0.3, r: 0.14, d: 0.16, top: 0.96, mat: M.paintRed });
    if (used.has('tomL')) drumsV.push({ key: 'tomL', x: 0.38, z: -0.25, r: 0.17, d: 0.2, top: 0.82, mat: M.paintRed });
    for (const d of drumsV) {
      const h = new THREE.Group();
      h.name = `Bateria_${d.key}_cuerpo`;
      h.position.set(d.x, d.top - d.d / 2, d.z);
      h.add(drumShell(d.r, d.d, { name: `Bateria_${d.key}`, voces: d.key, lugs: d.key === 'snare' ? 10 : 8, snare: d.key === 'snare', shell: d.key === 'snare' ? M.brass : M.sparkle }));
      rig(h, 'resonar', 'pos.y', { voces: d.key, amp: 0.003, decay: 0.05 });
      g.add(h);
      // Trípode con canasta: tres brazos con puntas de goma bajo el aro
      const bY = d.top - d.d - 0.03;
      tripod(d.x, d.z, bY, 0.24, Math.min(0.3, bY * 0.4));
      const bh = mesh(new THREE.CylinderGeometry(0.02, 0.016, 0.03, 16), M.chrome);
      bh.position.set(d.x, bY, d.z);
      g.add(bh);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.2, ex = d.x + Math.cos(a) * d.r * 0.92, ez = d.z + Math.sin(a) * d.r * 0.92;
        const arm = new THREE.CatmullRomCurve3([V3(d.x, bY, d.z), V3(d.x + Math.cos(a) * d.r * 0.55, bY + 0.005, d.z + Math.sin(a) * d.r * 0.55), V3(ex, bY + 0.03, ez), V3(ex, d.top - d.d + 0.02, ez)]);
        g.add(mesh(new THREE.TubeGeometry(arm, 20, 0.0045, 6), M.chrome));
        const rb = mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.02, 10), M.rubber);
        rb.position.set(ex, d.top - d.d + 0.02, ez);
        g.add(rb);
      }
      // Pluma desde la viga, cilindro colgado de su horquilla y manguera al tubo de aire
      const cylY = d.top + 0.27, cylL = 0.24;
      const boom = mesh(roundedBox(0.035, 0.035, Math.abs(d.z - gz) + 0.04, 0.004), M.paint);
      boom.position.set(d.x, gy - 0.055, (d.z + gz) / 2);
      g.add(boom);
      g.add(rod(V3(d.x, cylY + cylL, d.z), V3(d.x, gy - 0.075, d.z), 0.01, M.darkSteel, 10));
      const clev = mesh(roundedBox(0.03, 0.025, 0.02, 0.004), M.darkSteel);
      clev.position.set(d.x, cylY + cylL + 0.015, d.z);
      g.add(clev);
      const cyl = airCylinder(cylL, 0.032, M);
      cyl.position.set(d.x, cylY, d.z);
      g.add(cyl);
      const gland = mesh(lathe([[0.006, 0], [0.016, 0], [0.016, 0.01], [0.012, 0.016], [0.006, 0.016]], 16), M.chrome);
      gland.rotation.x = Math.PI;
      gland.position.set(d.x, cylY, d.z);
      g.add(gland);
      const rodG = new THREE.Group();
      rodG.name = `Bateria_piston_${d.key}`;
      const shaft = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 12), M.chrome);
      shaft.position.y = 0.17;
      const tip = mesh(lathe([[0, 0], [0.022, 0], [0.026, 0.006], [0.026, 0.03], [0.02, 0.036], [0, 0.036]], 20), M.felt);
      const coll = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.014, 6), M.chrome);
      coll.position.y = 0.043;
      rodG.add(shaft, tip, coll);
      rodG.position.set(d.x, d.top + 0.002, d.z);
      rig(rodG, 'golpe', 'pos.y', { voces: d.key, reposo: 0.05, carga: 0.14, contacto: 0, ventana: 0.26, asiento: 0.1 });
      g.add(rodG);
      const c = 0.032 * 1.25 + 0.018;
      for (const yy of [cylY + 0.012, cylY + cylL - 0.012]) {
        const hose = new THREE.CatmullRomCurve3([V3(d.x, yy, d.z + c), V3(d.x + 0.06, yy + 0.04, d.z + c + 0.03), V3(d.x + 0.09, airY - 0.12, (d.z + airZ) / 2), V3(d.x + 0.05, airY, airZ)]);
        g.add(mesh(new THREE.TubeGeometry(hose, 24, 0.0055, 8), M.rubber));
      }
      const tee = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.03, 12), M.brass);
      tee.rotation.z = Math.PI / 2;
      tee.position.set(d.x + 0.05, airY, airZ);
      g.add(tee);
    }

    // Brazo giratorio con baqueta, sobre un actuador rotativo de latón
    const swingArm = (name, pos, len, dirAngle, voces, rest, wound, contact) => {
      const pivot = new THREE.Group();
      pivot.position.copy(pos);
      pivot.rotation.y = dirAngle;
      const act = mesh(lathe([[0, -0.03], [0.03, -0.03], [0.034, -0.024], [0.034, 0.024], [0.03, 0.03], [0, 0.03]], 24), M.brass);
      act.rotation.z = Math.PI / 2;
      act.position.x = -0.05;
      pivot.add(act);
      const inner = new THREE.Group();
      inner.name = `Bateria_brazo_${name}`;
      inner.add(mesh(stickGeo(len), M.maple));
      const hub = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.04, 16), M.darkSteel);
      hub.rotation.z = Math.PI / 2;
      const clamp = mesh(roundedBox(0.022, 0.03, 0.03, 0.004), M.chrome);
      clamp.position.z = 0.02;
      inner.add(hub, clamp);
      rig(inner, 'golpe', 'rot.x', { voces, reposo: rest, carga: wound, contacto: contact, ventana: 0.24, asiento: 0.08 });
      pivot.add(inner);
      g.add(pivot);
    };

    // Hi-hat sobre su trípode; el superior se abre en las notas abiertas y vibra con cada golpe
    const hx = 0.72, hz = 0.2, hy = 0.92, hr = 0.17;
    tripod(hx, hz, hy - 0.03, 0.24, 0.3);
    g.add(rod(V3(hx, hy - 0.04, hz), V3(hx, hy + 0.12, hz), 0.0045, M.chrome, 8));
    const cupL = mesh(lathe([[0.004, 0], [0.026, 0.0], [0.03, 0.012], [0.02, 0.03], [0.006, 0.034]], 20), M.chrome);
    cupL.position.set(hx, hy - 0.045, hz);
    g.add(cupL);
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
    const clutchH = mesh(lathe([[0.004, 0.04], [0.014, 0.04], [0.014, 0.07], [0.004, 0.07]], 14), M.chrome);
    upperW.add(clutchH);
    rig(upperW, 'oscilar', 'rot.z', { voces: 'hatC,hatO', amp: 0.02, freq: 5, decay: 0.25 });
    upper.add(upperW);
    g.add(upper);
    const hcyl = airCylinder(0.16, 0.026, M);
    hcyl.position.set(hx, Y0 + 0.36, hz);
    g.add(hcyl);
    post(hx - 0.42, hz + 0.02, hy + 0.0 - Y0, 0.016);
    swingArm('hihat', V3(hx - 0.42, hy + 0.05, hz + 0.02), 0.3, Math.PI / 2, 'hatC,hatO', -0.2, -0.75, 0.09);

    // Platillo de choque sobre trípode alto, con inclinador y doble bamboleo
    const cx = 0.95, cz = -0.3, cy = 1.35, cr = 0.24;
    tripod(cx, cz, cy - 0.06, 0.28, 0.34);
    const tilter = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.035, 14), M.chrome);
    tilter.rotation.z = Math.PI / 2;
    tilter.position.set(cx, cy - 0.055, cz);
    const wing2 = mesh(new THREE.BoxGeometry(0.004, 0.012, 0.04), M.chrome);
    wing2.position.set(cx + 0.024, cy - 0.055, cz);
    g.add(tilter, wing2);
    g.add(rod(V3(cx, cy - 0.055, cz), V3(cx, cy + 0.03, cz), 0.0045, M.chrome, 8));
    const crash = new THREE.Group();
    crash.position.set(cx, cy, cz);
    crash.rotation.x = 0.25;
    const w1 = new THREE.Group(); w1.name = 'Bateria_platillo_a';
    const w2 = new THREE.Group(); w2.name = 'Bateria_platillo_b';
    rig(w1, 'oscilar', 'rot.x', { voces: 'crash', amp: 0.12, freq: 2.2, decay: 1.2 });
    rig(w2, 'oscilar', 'rot.z', { voces: 'crash', amp: 0.06, freq: 1.7, decay: 1.4 });
    w2.add(mesh(cymbalGeo(cr), twoSided(M.cymbal)));
    for (const yy of [-0.012, 0.045]) {
      const felt = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 16), M.felt);
      felt.position.y = yy;
      w2.add(felt);
    }
    const wn = mesh(new THREE.BoxGeometry(0.04, 0.012, 0.004), M.chrome);
    wn.position.y = 0.058;
    w2.add(wn);
    w1.add(w2); crash.add(w1);
    g.add(crash);
    post(cx, cz + 0.62, cy + 0.08 - Y0, 0.018);
    swingArm('platillo', V3(cx, cy + 0.1, cz + 0.62), 0.42, Math.PI, 'crash', -0.1, -0.8, 0.35);
    return g;
  },
};
