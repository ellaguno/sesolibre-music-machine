import * as THREE from 'three';
import { materials, mesh, rod, roundedBox, WOOD_TILE } from '../scene/materials.js';
import { rig } from '../rig/channels.js';

const isBlack = (n) => [1, 3, 6, 8, 10].includes(n % 12);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Tecla negra: más angosta arriba que abajo y con el frente en talud.
function blackKeyGeo(w, h, l) {
  const g = new THREE.BoxGeometry(w, h, l, 1, 1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0) {
      p.setX(i, p.getX(i) * 0.74);
      if (p.getZ(i) > 0) p.setZ(i, p.getZ(i) - 0.006);
    }
  }
  g.computeVertexNormals();
  return g;
}

// Desplaza un polígono cerrado (antihorario) hacia afuera d, con inglete en las esquinas.
function offsetPoly(P, d) {
  return P.map((p, i) => {
    const a = P[(i - 1 + P.length) % P.length], b = P[(i + 1) % P.length];
    const t1 = p.clone().sub(a).normalize(), t2 = b.clone().sub(p).normalize();
    const n1 = new THREE.Vector2(t1.y, -t1.x), n2 = new THREE.Vector2(t2.y, -t2.x);
    const m = n1.clone().add(n2);
    const k = Math.min(3, 2 / Math.max(0.2, m.lengthSq()));
    return p.clone().add(m.multiplyScalar(d * k));
  });
}

// Pata torneada: perfil de revolución con anillos, que se adelgaza hacia la rueda.
function turnedLeg(h) {
  const prof = [[0, 0], [0.026, 0], [0.026, 0.012], [0.02, 0.03], [0.024, 0.06], [0.021, 0.08], [0.026, 0.5], [0.034, 0.78], [0.03, 0.82], [0.038, 0.86], [0.038, 0.92], [0.044, 0.95], [0.044, 1], [0, 1]];
  return new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y * h)), 28);
}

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
      const k3 = mesh(black ? blackKeyGeo(bw, 0.012, len) : roundedBox(ww - 0.0012, 0.02, len, 0.002), black ? M.keyBlack : M.ivory);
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

    // Regleta frente a las teclas
    const slip = mesh(roundedBox(width + 0.12, 0.032, 0.014, 0.004), M.rosewood, 'Piano_regleta');
    slip.position.set(0, keyY - 0.016, zFront + 0.009);
    g.add(slip);

    // Cuerdas, martillos y apagadores
    const strY = keyY + 0.1, zStrike = pivZ - 0.07;
    const sLen = (n) => Math.min(1.55, 0.09 + 1.45 * Math.pow(2, (lo - n) / 19));
    const backZ = (n) => zStrike + 0.05 - sLen(n);
    const plateY = strY - 0.012;
    const zFrontEdge = zStrike + 0.11;
    // Contorno de cola (antihorario en el plano x, −z)
    const outline = [];
    outline.push(new THREE.Vector2(-width / 2 - 0.08, -zFrontEdge), new THREE.Vector2(width / 2 + 0.08, -zFrontEdge));
    const bent = []; // un punto por octava: siguiendo cada tecla blanca el contorno ondula (mi-fa y si-do saltan un semitono)
    for (let n = hi; n >= lo; n -= 1) if (n === hi || n === lo || n % 12 === 6) bent.push(new THREE.Vector2(xs.get(n) + (n === hi ? 0.08 : 0), -(backZ(n) - 0.07)));
    outline.push(...new THREE.CatmullRomCurve3(bent.map((q) => new THREE.Vector3(q.x, q.y, 0)), false, 'centripetal').getSpacedPoints(90).map((q) => new THREE.Vector2(q.x, q.y))); // costado curvo sin facetas
    outline.push(new THREE.Vector2(-width / 2 - 0.08, -(backZ(lo) - 0.07)));
    const flat = (shape, depth, bevel) => new THREE.ExtrudeGeometry(shape, bevel ? { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6 } : { depth, bevelEnabled: false });
    const lay = (m, y) => { m.rotation.x = -Math.PI / 2; m.position.y = y; return m; };
    // Arpa de hierro con ventanas sobre la tabla armónica
    const plateShape = new THREE.Shape(offsetPoly(outline, -0.012));
    const winFr = [[0.02, 0.29], [0.33, 0.58], [0.62, 0.8]];
    const noteAt = (f) => { const n = Math.round(lo + (hi - lo) * f); return isBlack(n) ? n - 1 : n; };
    const zF = zStrike - 0.15;
    for (const [fa, fb] of winFr) {
      const na = noteAt(fa);
      let nb = noteAt(fb);
      while (nb > na && backZ(nb) + 0.11 > zF - 0.1) nb--; // la ventana solo llega hasta donde la cuerda es larga
      if (isBlack(nb)) nb--;
      const top = [];
      for (let n = na; n <= nb; n++) if (n === na || n === nb || n % 6 === 0) top.push(new THREE.Vector2(xs.get(n), -(backZ(n) + 0.11)));
      if (top.length < 3) continue;
      const pts = [new THREE.Vector2(xs.get(na) + 0.02, -zF), new THREE.Vector2(xs.get(nb) - 0.02, -zF)];
      for (let j = top.length - 1; j >= 0; j--) pts.push(new THREE.Vector2(top[j].x + (j === top.length - 1 ? -0.02 : j === 0 ? 0.02 : 0), top[j].y));
      // redondear la ventana con una curva suave por los puntos
      // (centrípeta y cerrada: no se pasa de largo en las esquinas aunque los puntos estén muy desparejos)
      const curve = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(q.x, q.y, 0)), true, 'centripetal', 0.5);
      plateShape.holes.push(new THREE.Path(curve.getPoints(90).map((q) => new THREE.Vector2(q.x, q.y))));
    }
    g.add(lay(mesh(flat(plateShape, 0.01, 0.004), M.castIron, 'Piano_arpa'), plateY - 0.014));
    // Barras del arpa entre las ventanas, en relieve y dentro del contorno
    for (const f of [0.31, 0.6, 0.82]) {
      const n = noteAt(f);
      const a = V(xs.get(n), plateY + 0.004, zStrike - 0.02), b = V(xs.get(n) - 0.03, plateY + 0.004, backZ(n) + 0.06);
      const bar = mesh(new THREE.BoxGeometry(0.024, 0.01, a.distanceTo(b)), M.castIron);
      bar.position.copy(a.clone().add(b).multiplyScalar(0.5));
      bar.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      g.add(bar);
    }
    // Tabla armónica de abeto
    g.add(lay(mesh(flat(new THREE.Shape(offsetPoly(outline, -0.005)), 0.008), M.spruce, 'Piano_tabla'), plateY - 0.09));
    // Aro continuo de palisandro alrededor de la tabla
    const rimShape = new THREE.Shape(offsetPoly(outline, 0.03));
    rimShape.holes.push(new THREE.Path([...outline].reverse()));
    const rimG = flat(rimShape, 0.125, 0.004);
    {
      // Veta que corre a lo largo del aro (en los costados) y del contorno (arriba), sin saltos
      const P = rimG.attributes.position, N = rimG.attributes.normal, uv = new Float32Array(P.count * 2);
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), y = P.getY(i), z = P.getZ(i), along = (x + y) / WOOD_TILE[0];
        const side = Math.abs(N.getZ(i)) < 0.7;
        uv[i * 2] = along; uv[i * 2 + 1] = (side ? z : (y - x) * 0.5) / WOOD_TILE[1];
      }
      rimG.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      rimG.userData.grain = true;
    }
    g.add(lay(mesh(rimG, M.rosewood, 'Piano_aro'), plateY - 0.11));

    // Tapa de concierto: tablero con el contorno del aro, abisagrado en el costado recto (el de
    // los graves) y abierto sobre su vara. Lleva la solapa delantera doblada sobre sí misma.
    {
      const rimTop = plateY - 0.11 + 0.129, TH = 0.018, ANG = 0.66;
      const lidOut = offsetPoly(outline, 0.03);
      const hingeX = Math.min(...lidOut.map((q) => q.x));
      const lid = new THREE.Group();
      lid.name = 'Piano_tapa';
      lid.position.set(hingeX, rimTop + 0.004, 0);
      lid.rotation.z = ANG;
      const lidG = flat(new THREE.Shape(lidOut), TH, 0.003);
      g.add(lid);
      const board = lay(mesh(lidG, M.rosewood, 'Piano_tapa_tablero'), 0);
      board.position.x = -hingeX;
      lid.add(board);
      // junta de la solapa y sus bisagras
      const zFold = zStrike - 0.06;
      const xsAt = (zz) => { const ys = lidOut.filter((q) => Math.abs(q.y + zz) < 0.06).map((q) => q.x); return ys.length ? Math.max(...ys) : width / 2; };
      const foldW = xsAt(zFold) - hingeX;
      const seam = mesh(new THREE.BoxGeometry(foldW - 0.01, 0.002, 0.003), new THREE.MeshStandardMaterial({ color: 0x0a0604, roughness: 1 }));
      seam.position.set(foldW / 2, TH + 0.0035, zFold);
      lid.add(seam);
      for (const f of [0.2, 0.5, 0.8]) {
        const kn = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 10), M.brass);
        kn.rotation.z = Math.PI / 2;
        kn.position.set(foldW * f, TH + 0.006, zFold);
        lid.add(kn);
      }
      // bisagras del costado recto, a lo largo del aro
      const z0 = -Math.max(...lidOut.map((q) => q.y)), z1 = -Math.min(...lidOut.map((q) => q.y));
      for (const f of [0.15, 0.5, 0.85]) {
        const zz = z1 + (z0 - z1) * f;
        const kn = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 12), M.brass);
        kn.rotation.x = Math.PI / 2;
        kn.position.set(hingeX, rimTop + 0.004, zz);
        g.add(kn);
        for (const [dy, rz] of [[-0.012, 0], [0.012, ANG]]) {
          const leaf = mesh(new THREE.BoxGeometry(0.03, 0.002, 0.066), M.brass);
          leaf.rotation.z = rz;
          leaf.position.set(hingeX + 0.015 * Math.cos(rz), rimTop + 0.004 + (dy > 0 ? 0.015 * Math.sin(rz) + 0.004 : -0.003), zz);
          g.add(leaf);
        }
      }
      // Vara: desde el canto del costado curvo hasta la cara inferior de la tapa
      const zStick = zStrike - 0.42;
      const xb = xsAt(zStick) - 0.045;
      const d = (xb - hingeX) * 1.02;
      const top = V(hingeX + d * Math.cos(ANG) + 0.004 * Math.sin(ANG), rimTop + 0.004 + d * Math.sin(ANG) - 0.004 * Math.cos(ANG), zStick);
      const bot = V(xb, rimTop, zStick);
      const stick = mesh(new THREE.CylinderGeometry(0.0085, 0.0105, top.distanceTo(bot), 14), M.rosewood, 'Piano_vara');
      stick.position.copy(top.clone().add(bot).multiplyScalar(0.5));
      stick.quaternion.setFromUnitVectors(V(0, 1, 0), top.clone().sub(bot).normalize());
      g.add(stick);
      const cup = mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.008, 18), M.brass);
      cup.position.set(xb, rimTop + 0.003, zStick);
      g.add(cup);
      const socket = mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.006, 18), M.brass);
      socket.position.set(d, -0.003, zStick);
      lid.add(socket);
    }
    // Patas torneadas con rueda de latón: dos al frente y una en la cola, todas bajo la caja
    const legH = plateY - 0.11 - 0.045;
    for (const [x, z] of [[-width / 2 - 0.03, zStrike + 0.04], [width / 2 + 0.03, zStrike + 0.04], [-width / 2 + 0.04, backZ(lo) + 0.12]]) {
      const leg = mesh(turnedLeg(legH), M.rosewood);
      leg.position.set(x, 0.045, z);
      g.add(leg);
      const wheel = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.016, 20), M.brass);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.022, z + 0.012);
      const fork = mesh(new THREE.BoxGeometry(0.03, 0.03, 0.03), M.brass);
      fork.position.set(x, 0.04, z);
      g.add(wheel, fork);
    }

    for (let n = lo; n <= hi; n++) {
      const x = xs.get(n);
      // Clavija de afinar al frente (bloque de clavijas, en dos filas) y enganche atrás
      const zPin = zStrike + 0.06 + ((n - lo) % 2) * 0.016;
      const st = rod(V(x, strY, zPin), V(x, strY, backZ(n)), n < lo + 20 ? 0.0016 : 0.0008, n < lo + 20 ? M.copper : M.steel, 6);
      st.name = `Piano_cuerda_${n}`;
      rig(st, 'vibrar', 'scale.xz', { notas: n, amp: 1.5, decay: 0.9 });
      g.add(st);
      const pin = mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.026, 8), M.chrome);
      pin.position.set(x, strY - 0.004, zPin + 0.003);
      g.add(pin);
      const hitch = mesh(new THREE.CylinderGeometry(0.0014, 0.0014, 0.014, 6), M.chrome);
      hitch.position.set(x, strY - 0.004, backZ(n) - 0.003);
      g.add(hitch);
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
      // Cabeza de madera con el fieltro debajo, sobre la cuerda
      const felt = mesh(new THREE.BoxGeometry(0.0105, 0.004, 0.018), M.felt);
      felt.position.y = 0.002;
      const blk = mesh(roundedBox(0.0105, 0.014, 0.02, 0.002), M.rosewood);
      blk.position.y = 0.011;
      const wire = mesh(new THREE.CylinderGeometry(0.001, 0.001, 0.05, 4), M.chrome);
      wire.position.y = 0.042;
      dmp.add(felt, blk, wire);
      rig(dmp, 'sostener', 'pos.y', { notas: n, reposo: 0, activo: 0.014, ataque: 0.02, suelta: 0.09 });
      g.add(dmp);
    }
    // Riel de martillos y riel de apagadores
    g.add(rod(V(-width / 2 - 0.03, strY - 0.05, zStrike + 0.1), V(width / 2 + 0.03, strY - 0.05, zStrike + 0.1), 0.007, M.darkSteel, 10));
    g.add(rod(V(-width / 2 - 0.03, strY + 0.07, zStrike - 0.04), V(width / 2 + 0.03, strY + 0.07, zStrike - 0.04), 0.006, M.darkSteel, 10));
    return g;
  },
};
