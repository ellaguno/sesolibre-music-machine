import * as THREE from 'three';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
import { rig } from '../rig/channels.js';

const isSharp = (n) => [1, 3, 6, 8, 10].includes(n % 12);
const DEG = Math.PI / 180;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const lathe = (prof, seg = 28) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), seg);
// Pieza torneada con el eje a lo largo de Z (el torno de three gira alrededor de Y)
const latheZ = (prof, seg) => lathe(prof, seg).rotateX(Math.PI / 2);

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
      (nodes[(sharp ? 'sh' : 'nat') + '_res'] ||= []).push({ x, z, rr, yTop: y - th / 2 - 0.05 });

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
      // casquillo de latón donde el mango entra en la cabeza, y collarín junto al buje
      const ferr = mesh(new THREE.CylinderGeometry(0.0058, 0.0048, 0.014, 12), M.brass);
      ferr.rotation.x = Math.PI / 2;
      ferr.position.set(0, 0, dir * (armLen - headR - 0.005));
      const collar = mesh(new THREE.CylinderGeometry(0.0068, 0.0068, 0.01, 12), M.brass);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0, dir * 0.016);
      head.scale.set(1, 0.92, 1); // la lana se aplasta un poco donde golpea
      pivot.add(arm, head, hub, ferr, collar);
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
        // Chumacera: base de hierro, tapa de latón atornillada y engrasador
        const base = mesh(roundedBox(0.05, 0.022, 0.044, 0.004), M.darkSteel);
        base.position.set(x, a.y - 0.02, a.z);
        const cap = mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.034, 20, 1, false, -Math.PI / 2, Math.PI), M.brass);
        cap.rotation.z = Math.PI / 2;
        cap.position.set(x, a.y - 0.009, a.z);
        const oiler = mesh(lathe([[0, 0], [0.004, 0], [0.004, 0.012], [0.007, 0.014], [0.007, 0.02], [0, 0.022]], 12), M.brass);
        oiler.position.set(x, a.y + 0.006, a.z);
        g.add(base, cap, oiler);
        for (const dz of [-0.017, 0.017]) {
          const bolt = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.006, 6), M.chrome);
          bolt.position.set(x, a.y - 0.007, a.z + dz);
          g.add(bolt);
        }
        // Columna torneada desde el larguero del bastidor
        const h = a.y - 0.031 - 0.625;
        const col = mesh(lathe([[0, 0], [0.026, 0], [0.026, 0.012], [0.017, 0.02], [0.014, 0.05], [0.011, h * 0.5], [0.013, h - 0.04], [0.019, h - 0.02], [0.019, h], [0, h]], 24), M.darkSteel);
        col.position.set(x, 0.625, a.z);
        g.add(col);
      }
    }
    // Cordón por los nodos de cada fila, sobre rieles de madera con pernos entre barras
    for (const row of [nodes.nat, nodes.sh].filter(Boolean)) {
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
    // Riel de los resonadores: pletina de latón por fuera de cada fila; cada tubo cuelga de un
    // zuncho con su escuadra, y el riel baja a los caballetes en los extremos
    for (const key of ['nat_res', 'sh_res']) {
      const row = nodes[key];
      if (!row) continue;
      const sgn = Math.sign(row[0].z), rMax = Math.max(...row.map((r) => r.rr));
      const ry = Math.min(...row.map((r) => r.yTop)) - 0.035, rz = row[0].z + sgn * (rMax + 0.01);
      const rail = mesh(new THREE.BoxGeometry(2 * ex, 0.022, 0.004), M.brass);
      rail.position.set(0, ry, rz);
      g.add(rail);
      for (const r of row) {
        const band = mesh(new THREE.TorusGeometry(r.rr + 0.0012, 0.0016, 6, 28), M.brass);
        band.rotation.x = Math.PI / 2;
        band.position.set(r.x, ry, r.z);
        const gap = Math.abs(rz - r.z) - r.rr;
        const br = mesh(new THREE.BoxGeometry(0.008, 0.018, gap), M.brass);
        br.position.set(r.x, ry, r.z + sgn * (r.rr + gap / 2));
        g.add(band, br);
      }
      for (const sx of [-1, 1]) g.add(rod(V3(sx * ex, ry, rz), V3(sx * ex, frameY + 0.03, rz), 0.006, M.brass, 10));
    }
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
    // Unidad de levas junto al bastidor: dos bastidores de hierro en A sostienen el árbol de levas
    // (a lo largo de Z); un motor lo mueve por correa desde atrás y el volante de rayos va al frente.
    const cx = ex + 0.27, ay = 0.86;
    const unit = new THREE.Group();
    unit.name = 'Marimba_levas';
    unit.position.set(cx, 0, 0);
    g.add(unit);
    const plinth = mesh(roundedBox(0.42, 0.05, 1.2, 0.012), M.walnut);
    plinth.position.set(0, 0.03, -0.08);
    unit.add(plinth);
    const aSh = new THREE.Shape();
    aSh.moveTo(-0.17, 0.055); aSh.lineTo(0.17, 0.055); aSh.lineTo(0.17, 0.085); aSh.lineTo(0.05, ay - 0.03);
    aSh.quadraticCurveTo(0, ay + 0.045, -0.05, ay - 0.03); aSh.lineTo(-0.17, 0.085); aSh.closePath();
    const aHole = new THREE.Path();
    aHole.moveTo(-0.11, 0.12); aHole.lineTo(0.11, 0.12); aHole.lineTo(0.03, ay - 0.13); aHole.quadraticCurveTo(0, ay - 0.1, -0.03, ay - 0.13); aHole.closePath();
    aSh.holes.push(aHole);
    for (const z of [-0.3, 0.3]) {
      const fg = new THREE.ExtrudeGeometry(aSh, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 10 });
      fg.translate(0, 0, -0.011);
      const fr = mesh(fg, M.darkSteel);
      fr.position.z = z;
      const boss = mesh(latheZ([[0.012, -0.028], [0.034, -0.028], [0.034, 0.028], [0.012, 0.028]], 28), M.darkSteel);
      boss.position.set(0, ay, z);
      const cap = mesh(latheZ([[0.012, 0.028], [0.03, 0.028], [0.026, 0.036], [0.012, 0.036]], 24), M.brass);
      cap.position.set(0, ay, z);
      cap.scale.z = Math.sign(z);
      const ft = mesh(roundedBox(0.38, 0.012, 0.06, 0.004), M.darkSteel);
      ft.position.set(0, 0.061, z);
      unit.add(fr, boss, cap, ft);
    }
    // tirantes entre los bastidores
    for (const [x, y] of [[-0.13, 0.16], [0.13, 0.16], [0, ay - 0.16]]) unit.add(rod(V3(x, y, -0.3), V3(x, y, 0.3), 0.007, M.chrome, 10));
    // Árbol de levas, volante y polea: todo gira junto
    const fly = new THREE.Group();
    fly.name = 'Marimba_volante';
    fly.position.set(0, ay, 0);
    unit.add(fly);
    fly.add(rod(V3(0, 0, -0.47), V3(0, 0, 0.45), 0.011, M.chrome, 14));
    // levas en forma de pera, desfasadas como una escalera
    const camSh = new THREE.Shape();
    for (let i = 0; i <= 48; i++) {
      const t = (i / 48) * Math.PI * 2, r = 0.042 + 0.034 * Math.pow(Math.max(0, Math.cos(t)), 2.5);
      if (i === 0) camSh.moveTo(r * Math.cos(t), r * Math.sin(t)); else camSh.lineTo(r * Math.cos(t), r * Math.sin(t));
    }
    const camG = new THREE.ExtrudeGeometry(camSh, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2 });
    camG.translate(0, 0, -0.007);
    const nCam = 7;
    for (let i = 0; i < nCam; i++) {
      const z = -0.22 + (0.44 * i) / (nCam - 1);
      const cam = mesh(camG, i % 2 ? M.brass : M.darkSteel);
      cam.rotation.z = (i * 2 * Math.PI) / nCam;
      cam.position.z = z;
      const hub = mesh(latheZ([[0.011, -0.016], [0.02, -0.016], [0.02, 0.016], [0.011, 0.016]], 18), M.brass);
      hub.position.z = z;
      fly.add(cam, hub);
    }
    // Volante: llanta roja de hierro, seis rayos curvos y maza torneada
    const fz = 0.42, Rr = 0.185;
    const rim = mesh(latheZ([[Rr - 0.026, -0.022], [Rr, -0.022], [Rr + 0.004, -0.016], [Rr + 0.004, 0.016], [Rr, 0.022], [Rr - 0.026, 0.022], [Rr - 0.03, 0]], 64), M.paintRed);
    rim.position.z = fz;
    fly.add(rim);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, b = a + 0.32;
      const c = new THREE.QuadraticBezierCurve3(V3(0.03 * Math.cos(a), 0.03 * Math.sin(a), fz), V3(0.1 * Math.cos(a + 0.22), 0.1 * Math.sin(a + 0.22), fz), V3((Rr - 0.025) * Math.cos(b), (Rr - 0.025) * Math.sin(b), fz));
      fly.add(mesh(new THREE.TubeGeometry(c, 16, 0.008, 8), M.paintRed));
    }
    const hubF = mesh(latheZ([[0.011, fz - 0.035], [0.034, fz - 0.03], [0.04, fz - 0.012], [0.04, fz + 0.012], [0.034, fz + 0.03], [0.011, fz + 0.035]], 28), M.brass);
    fly.add(hubF);
    const nut = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 6), M.chrome);
    nut.rotation.x = Math.PI / 2;
    nut.position.z = fz + 0.041;
    fly.add(nut);
    // polea grande atrás
    const pz = -0.43, Rp = 0.075;
    const vPul = (R) => [[0.011, -0.018], [R, -0.018], [R, -0.012], [R - 0.008, -0.004], [R - 0.008, 0.004], [R, 0.012], [R, 0.018], [0.011, 0.018]];
    const pul = mesh(latheZ(vPul(Rp), 40), M.darkSteel);
    pul.position.z = pz;
    fly.add(pul);
    rig(fly, 'girar', 'rot.z', { velocidad: 2.4 });
    // Motor eléctrico con aletas sobre el zócalo, polea chica y correa de cuero
    const my = 0.2, mr = 0.025;
    const motor = mesh(latheZ([[0, -0.6], [0.05, -0.6], [0.062, -0.59], [0.062, -0.47], [0.05, -0.46], [0.02, -0.46], [0.02, -0.455], [0, -0.455]], 32), M.paint);
    motor.position.set(0, my, 0);
    unit.add(motor);
    for (let i = 0; i < 8; i++) {
      const fin = mesh(new THREE.TorusGeometry(0.062, 0.003, 4, 32), M.paint);
      fin.position.set(0, my, -0.585 + i * 0.016);
      unit.add(fin);
    }
    const mfoot = mesh(roundedBox(0.14, 0.12, 0.12, 0.01), M.paint);
    mfoot.position.set(0, (0.055 + my - 0.04) / 2 + 0.01, -0.53);
    mfoot.scale.y = (my - 0.04 - 0.055) / 0.12 + 0.2;
    unit.add(mfoot);
    const mpul = new THREE.Group();
    mpul.name = 'Marimba_polea_motor';
    mpul.position.set(0, my, pz);
    mpul.add(mesh(latheZ(vPul(mr + 0.008), 24), M.darkSteel));
    mpul.add(rod(V3(0, 0, 0.03), V3(0, 0, -0.03), 0.006, M.chrome, 8));
    rig(mpul, 'girar', 'rot.z', { velocidad: 2.4 * Rp / mr });
    unit.add(mpul);
    const beltPts = [];
    for (let i = 0; i <= 24; i++) { const t = (i / 24) * Math.PI; beltPts.push(V3((Rp - 0.006) * Math.cos(t), ay + (Rp - 0.006) * Math.sin(t), pz)); }
    for (let i = 0; i <= 24; i++) { const t = Math.PI + (i / 24) * Math.PI; beltPts.push(V3((mr + 0.002) * Math.cos(t), my + (mr + 0.002) * Math.sin(t), pz)); }
    unit.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(beltPts, true, 'centripetal'), 120, 0.005, 6, true), M.leather));
    return g;
  },
};
