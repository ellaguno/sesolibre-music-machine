import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mesh, roundedBox } from '../scene/materials.js';
import { outlineShape } from './cuerpos.js';

// Detalles de una guitarra acústica de cuerdas de acero (tipo dreadnought): pala con clavijeros
// 3 + 3, puente con pines, roseta, filete del borde y golpeador.

let mats = null;
const extra = () => (mats ||= {
  tortoise: new THREE.MeshPhysicalMaterial({ name: 'Carey', color: 0x2b1208, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15 }),
  nickel: new THREE.MeshPhysicalMaterial({ name: 'Niquel', color: 0xd9d6cf, metalness: 1, roughness: 0.18 }),
  pearl: new THREE.MeshPhysicalMaterial({ name: 'Nacar', color: 0xefe8da, roughness: 0.18, clearcoat: 1, iridescence: 0.6, iridescenceIOR: 1.4 }),
  herring: new THREE.MeshPhysicalMaterial({ name: 'Espiga', color: 0x6b4a2a, roughness: 0.4, clearcoat: 0.6 }),
});

// Extruye una figura del plano XY con grosor h hacia −Z (de z = 0 a z = −h), con bisel suave.
function slab(shape, h, bevel) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: h - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 24 });
  g.translate(0, 0, -h + bevel);
  return g;
}

/**
 * Pala inclinada hacia atrás, en coordenadas del plano de las cuerdas (origen en la cejuela,
 * Y hacia la pala, Z hacia las cuerdas). Devuelve { head, post(i) } con la punta del poste de
 * cada cuerda en coordenadas del plano.
 */
export function buildHeadstock({ s, wNeck, zFace, M, name }) {
  const X = extra();
  const head = new THREE.Group();
  head.name = `${name}_pala`;
  head.position.set(0, 0, zFace);
  head.rotation.x = -0.24;
  const Lh = 0.19 * s, W = 0.088 * s, Wt = 0.084 * s, th = 0.015 * s;
  // Contorno: arranca con el ancho del mango, se abre y termina con esquinas apenas redondeadas
  const sh = new THREE.Shape();
  const r = 0.008 * s;
  sh.moveTo(-wNeck / 2, -0.004 * s);
  sh.lineTo(wNeck / 2, -0.004 * s);
  sh.bezierCurveTo(wNeck / 2 + 0.004 * s, 0.012 * s, W / 2, 0.016 * s, W / 2, 0.034 * s);
  sh.lineTo(Wt / 2, Lh - r);
  sh.quadraticCurveTo(Wt / 2, Lh, Wt / 2 - r, Lh);
  sh.lineTo(-Wt / 2 + r, Lh);
  sh.quadraticCurveTo(-Wt / 2, Lh, -Wt / 2, Lh - r);
  sh.lineTo(-W / 2, 0.034 * s);
  sh.bezierCurveTo(-W / 2, 0.016 * s, -wNeck / 2 - 0.004 * s, 0.012 * s, -wNeck / 2, -0.004 * s);
  head.add(mesh(slab(sh, th, 0.0016 * s), M.rosewood, `${name}_pala_madera`));
  // Chapa de la cara (palisandro oscuro, como el resto de la pala pero lustrada)
  // Chapa lacada: misma ébano pero con la veta casi lisa, que refleja limpio
  const lacquer = M.ebony.clone();
  lacquer.name = 'EbanoLacado';
  lacquer.normalScale = new THREE.Vector2(0.08, 0.08);
  lacquer.clearcoat = 1; lacquer.clearcoatRoughness = 0.05;
  lacquer.color = new THREE.Color(0x8a8078);
  const veneer = mesh(new THREE.ShapeGeometry(sh, 24), lacquer, `${name}_pala_chapa`);
  veneer.position.z = 0.0003 * s;
  veneer.scale.set(0.97, 1, 1);
  head.add(veneer);

  // Clavijeros: 3 por lado. Las graves (cuerdas 0-2) del lado izquierdo (X negativa),
  // la 6ª y la 1ª junto a la cejuela.
  const rows = [0.3, 0.53, 0.76].map((f) => f * Lh);
  const postX = W / 2 - 0.017 * s;
  const posts = [];
  const housings = [], shafts = [], bushes = [], buttons = [], postGeos = [], holes = [], wraps = [[], []];
  // Botón en "keystone": angosto junto al eje y ancho afuera, con canto redondeado
  const ks = new THREE.Shape();
  {
    const a = 0.0042 * s, b = 0.0078 * s, L = 0.017 * s, rr = 0.003 * s;
    ks.moveTo(0, -a); ks.lineTo(L - rr, -b); ks.quadraticCurveTo(L, -b, L, -b + rr);
    ks.lineTo(L, b - rr); ks.quadraticCurveTo(L, b, L - rr, b); ks.lineTo(0, a); ks.closePath();
  }
  const keyGeo = new THREE.ExtrudeGeometry(ks, { depth: 0.0022 * s, bevelEnabled: true, bevelThickness: 0.0009 * s, bevelSize: 0.0012 * s, bevelSegments: 3, curveSegments: 8 });
  keyGeo.translate(0, 0, -0.0011 * s);
  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? -1 : 1;
    const row = i < 3 ? i : 5 - i;
    const y = rows[row], x = side * postX;
    // Poste con su agujero y la cuerda enrollada (2-3 vueltas, de arriba hacia la cara)
    const p = new THREE.CylinderGeometry(0.0028 * s, 0.003 * s, th + 0.017 * s, 14);
    p.rotateX(Math.PI / 2);
    p.translate(x, y, (0.017 * s - th) / 2);
    postGeos.push(p);
    const cap = new THREE.SphereGeometry(0.0029 * s, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    cap.scale(1, 0.35, 1); cap.rotateX(Math.PI / 2);
    cap.translate(x, y, 0.017 * s);
    postGeos.push(cap);
    const hole = new THREE.CylinderGeometry(0.0009 * s, 0.0009 * s, 0.0062 * s, 8);
    hole.rotateZ(Math.PI / 2);
    hole.translate(x, y, 0.0115 * s);
    holes.push(hole);
    const turns = i < 3 ? 2.2 : 3.2, rw = i < 3 ? 0.0009 : 0.0005;
    const pts = [];
    for (let k = 0; k <= 48; k++) {
      const a = (k / 48) * turns * Math.PI * 2 * side + Math.PI;
      pts.push(new THREE.Vector3(x + Math.cos(a) * 0.0034 * s, y + Math.sin(a) * 0.0034 * s, (0.0112 - (k / 48) * 0.0052) * s));
    }
    wraps[i < 4 ? 0 : 1].push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, rw * s, 5));
    // Buje roscado con arandela
    const bu = new THREE.CylinderGeometry(0.0048 * s, 0.0052 * s, 0.0028 * s, 6);
    bu.rotateX(Math.PI / 2);
    bu.translate(x, y, 0.0016 * s);
    bushes.push(bu);
    const wa = new THREE.CylinderGeometry(0.0064 * s, 0.0064 * s, 0.0007 * s, 20);
    wa.rotateX(Math.PI / 2);
    wa.translate(x, y, 0.0004 * s);
    bushes.push(wa);
    // Clavijero sellado en el dorso: caja redondeada, tapa abombada sobre el engranaje y tornillo
    const hb = roundedBox(0.0125 * s, 0.009 * s, 0.018 * s, 0.003 * s); // (x, grosor, y) antes de girar
    hb.rotateX(Math.PI / 2);
    hb.translate(x + side * 0.003 * s, y, -th - 0.0045 * s);
    housings.push(hb);
    const dome = new THREE.SphereGeometry(0.0078 * s, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.scale(1, 0.32, 1); dome.rotateX(-Math.PI / 2);
    dome.translate(x, y, -th - 0.009 * s);
    housings.push(dome);
    const scr = new THREE.SphereGeometry(0.0016 * s, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    scr.rotateX(-Math.PI / 2);
    scr.translate(x - side * 0.0062 * s, y + 0.0098 * s, -th);
    housings.push(scr);
    const ferr = new THREE.CylinderGeometry(0.0034 * s, 0.003 * s, 0.004 * s, 14);
    ferr.rotateZ(Math.PI / 2);
    ferr.translate(x + side * 0.0125 * s, y, -th - 0.005 * s);
    housings.push(ferr);
    // Eje y espiga del botón
    const sf = new THREE.CylinderGeometry(0.0019 * s, 0.0019 * s, 0.012 * s, 10);
    sf.rotateZ(Math.PI / 2);
    sf.translate(side * (W / 2 + 0.0035 * s), y, -th - 0.005 * s);
    shafts.push(sf);
    const shank = new THREE.CylinderGeometry(0.0032 * s, 0.0026 * s, 0.004 * s, 12);
    shank.rotateZ(Math.PI / 2);
    shank.translate(side * (W / 2 + 0.0105 * s), y, -th - 0.005 * s);
    shafts.push(shank);
    const bt = keyGeo.clone();
    if (side < 0) bt.rotateZ(Math.PI); // cara plana hacia el frente y el dorso: se toma con dos dedos
    bt.translate(side * (W / 2 + 0.0122 * s), y, -th - 0.005 * s);
    buttons.push(bt);
    posts[i] = new THREE.Vector3(x - side * 0.0026 * s, y, 0.008 * s);
  }
  head.add(mesh(mergeGeometries(postGeos), X.nickel, `${name}_postes`));
  head.add(mesh(mergeGeometries(holes), new THREE.MeshStandardMaterial({ color: 0x060606, roughness: 1 })));
  head.add(mesh(mergeGeometries(wraps[0]), M.copper, `${name}_vueltas_entorchadas`));
  head.add(mesh(mergeGeometries(wraps[1]), X.nickel, `${name}_vueltas`));
  head.add(mesh(mergeGeometries(bushes), X.nickel, `${name}_bujes`));
  head.add(mesh(mergeGeometries(housings.map((g) => (g.index ? g.toNonIndexed() : g))), X.nickel, `${name}_clavijeros`));
  head.add(mesh(mergeGeometries(shafts), X.nickel));
  head.add(mesh(mergeGeometries(buttons), X.pearl, `${name}_botones`));
  const post = (i) => { head.updateMatrix(); return posts[i].clone().applyMatrix4(head.matrix); };
  return { head, post };
}

/**
 * Puente de panza con seis pines, en coordenadas de la caja (tapa en z = zTop).
 * saddleY: posición del hueso; pinX(i): X de cada pin. Devuelve { group, pin(i) } (cabeza del pin).
 */
export function buildBridge({ s, zTop, saddleY, pinX, M, name }) {
  const X = extra();
  const g = new THREE.Group();
  g.name = `${name}_puente`;
  const W = 0.152 * s, D = 0.029 * s, h = 0.0085 * s;
  const sh = new THREE.Shape();
  // Alas que se adelgazan hacia los extremos y una panza hacia la cola (Y negativa)
  sh.moveTo(-W / 2, 0.006 * s);
  sh.quadraticCurveTo(-W / 2 - 0.002 * s, -0.004 * s, -W / 2 + 0.006 * s, -0.007 * s);
  sh.bezierCurveTo(-0.045 * s, -0.012 * s, -0.035 * s, -D * 0.72, 0, -D * 0.72);
  sh.bezierCurveTo(0.035 * s, -D * 0.72, 0.045 * s, -0.012 * s, W / 2 - 0.006 * s, -0.007 * s);
  sh.quadraticCurveTo(W / 2 + 0.002 * s, -0.004 * s, W / 2, 0.006 * s);
  sh.bezierCurveTo(W / 4, 0.009 * s, -W / 4, 0.009 * s, -W / 2, 0.006 * s);
  const geo = slab(sh, h, 0.0012 * s);
  geo.translate(0, 0, h);
  const br = mesh(geo, M.ebony, `${name}_puente_madera`);
  br.position.set(0, saddleY + 0.002 * s, zTop);
  g.add(br);
  // Pines: cabeza abombada con un punto de nácar
  const pinY = saddleY - 0.012 * s;
  const heads = [], dots = [];
  for (let i = 0; i < 6; i++) {
    const hd = new THREE.SphereGeometry(0.0034 * s, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    hd.rotateX(Math.PI / 2);
    hd.translate(pinX(i), pinY, zTop + h);
    heads.push(hd);
    const dt = new THREE.CircleGeometry(0.0011 * s, 12);
    dt.translate(pinX(i), pinY, zTop + h + 0.0034 * s + 0.0001);
    dots.push(dt);
  }
  g.add(mesh(mergeGeometries(heads), M.ebony, `${name}_pines`));
  g.add(mesh(mergeGeometries(dots), X.pearl));
  const pin = (i) => new THREE.Vector3(pinX(i), pinY, zTop + h + 0.0025 * s);
  return { group: g, pin, h };
}

// Roseta de anillos concéntricos alrededor de la boca.
export function buildRosette({ R, y, z, M, name }) {
  const X = extra();
  const g = new THREE.Group();
  g.name = `${name}_roseta`;
  const rings = [[1.0, 1.035, M.ebony], [1.035, 1.06, M.ivory], [1.06, 1.08, M.ebony], [1.1, 1.24, X.herring], [1.24, 1.26, M.ebony], [1.26, 1.28, M.ivory], [1.3, 1.33, M.ebony]];
  rings.forEach(([a, b, mat], k) => {
    const ring = mesh(new THREE.RingGeometry(R * a, R * b, 72), mat);
    ring.position.set(0, y, z + 0.0002 + k * 0.00002);
    g.add(ring);
  });
  return g;
}

// Filete del borde de la tapa (marfil) con una línea negra por dentro, y el del fondo.
export function buildBinding({ L, perfil, zTop, s, M, name }) {
  const pts = outlineShape(L, perfil, 120).getPoints().map((p) => new THREE.Vector2(p.x, p.y));
  // quitar duplicados consecutivos
  const P = pts.filter((p, i) => i === 0 || p.distanceTo(pts[i - 1]) > 1e-5);
  const offset = (d) => P.map((p, i) => {
    const a = P[(i - 1 + P.length) % P.length], b = P[(i + 1) % P.length];
    const t = b.clone().sub(a).normalize();
    return p.clone().add(new THREE.Vector2(t.y, -t.x).multiplyScalar(d)); // normal hacia afuera (contorno antihorario)
  });
  const tube = (pp, z, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pp.map((p) => new THREE.Vector3(p.x, p.y, z)), true), 360, r, 6, true);
  const g = new THREE.Group();
  g.name = `${name}_filete`;
  g.add(mesh(tube(offset(0.0006 * s), zTop - 0.0015 * s, 0.0026 * s), M.ivory, `${name}_filete_tapa`));
  g.add(mesh(tube(offset(-0.0045 * s), zTop + 0.0003 * s, 0.0008 * s), M.ebony));
  g.add(mesh(tube(offset(0.0006 * s), 0.0015 * s, 0.0024 * s), M.ivory, `${name}_filete_fondo`));
  return g;
}

// Golpeador de carey en forma de lágrima, del lado de los agudos de la boca, hacia el puente.
export function buildPickguard({ R, y, z, name }) {
  const X = extra();
  const sh = new THREE.Shape();
  const a0 = THREE.MathUtils.degToRad(25), a1 = THREE.MathUtils.degToRad(-95);
  const R1 = R * 1.34;
  const p0 = new THREE.Vector2(R1 * Math.cos(a0), R1 * Math.sin(a0));
  const p1 = new THREE.Vector2(R1 * Math.cos(a1), R1 * Math.sin(a1));
  sh.moveTo(p0.x, p0.y);
  sh.absarc(0, 0, R1, a0, a1, true);
  // Punta redondeada hacia el puente (−Y) y lomo por el lado de los agudos (+X)
  sh.bezierCurveTo(p1.x + R * 0.05, -R * 1.9, R * 0.55, -R * 2.35, R * 1.15, -R * 2.2);
  sh.bezierCurveTo(R * 1.75, -R * 2.05, R * 1.95, -R * 1.2, R * 1.85, -R * 0.4);
  sh.bezierCurveTo(R * 1.75, R * 0.25, p0.x + R * 0.35, p0.y + R * 0.15, p0.x, p0.y);
  const pg = mesh(new THREE.ShapeGeometry(sh, 32), X.tortoise, `${name}_golpeador`);
  pg.position.set(0, y, z + 0.0004);
  return pg;
}

/**
 * Mango de perfil en C cargado desde la cejuela hasta la caja, que al llegar a ella crece en
 * un talón hasta el fondo. Coordenadas del plano de las cuerdas: Y a lo largo, la cara de
 * apoyo del diapasón en z = zf, el mango hacia −Z.
 * widthAt(d): ancho; depthAt(d): profundidad bajo zf; narrowAt(d): 0 perfil en C, 1 talón en V.
 */
export function buildNeck({ d0, d1, zf, widthAt, depthAt, narrowAt, n = 90, m = 24 }) {
  const pos = [];
  const ring = (d) => {
    const w = widthAt(d) / 2, h = depthAt(d), k = narrowAt(d);
    const pts = [];
    for (let j = 0; j <= m; j++) {
      const a = Math.PI * j / m; // 0 → π: del canto derecho por el lomo al izquierdo
      const sa = Math.sin(a);
      // Lomo en C (semielipse algo llena); en el talón la sección se cierra hacia abajo
      const x = w * Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.8) * (1 - 0.55 * k * sa);
      const z = zf - h * Math.pow(sa, 0.85 - 0.35 * k);
      pts.push(new THREE.Vector3(x, d, z));
    }
    return pts;
  };
  const rings = [];
  for (let i = 0; i <= n; i++) rings.push(ring(d0 + (d1 - d0) * i / n));
  const tri = (a, b, c) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let i = 0; i < n; i++) {
    const A = rings[i], B = rings[i + 1];
    for (let j = 0; j < m; j++) { tri(A[j], A[j + 1], B[j]); tri(B[j], A[j + 1], B[j + 1]); }
    // cara de apoyo (queda bajo el diapasón) para que el sólido cierre
    tri(A[0], B[0], A[m]); tri(A[m], B[0], B[m]);
  }
  for (const [R, flip] of [[rings[0], false], [rings[n], true]]) {
    const c = R.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / R.length);
    for (let j = 0; j < m; j++) flip ? tri(c, R[j + 1], R[j]) : tri(c, R[j], R[j + 1]);
    flip ? tri(c, R[0], R[m]) : tri(c, R[m], R[0]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // Orientación: que la cara del lomo en el medio mire hacia −Z
  const mid = Math.floor(n / 2), P = g.attributes.position;
  const idx = (mid * (m * 2 + 2) + (m / 2) * 2) * 9;
  const v = (k) => new THREE.Vector3(P.array[idx + k * 3], P.array[idx + k * 3 + 1], P.array[idx + k * 3 + 2]);
  if (v(1).sub(v(0)).cross(v(2).sub(v(0))).z > 0) {
    for (let t = 0; t < P.count; t += 3) for (let c = 0; c < 3; c++) { const a = P.array[(t + 1) * 3 + c]; P.array[(t + 1) * 3 + c] = P.array[(t + 2) * 3 + c]; P.array[(t + 2) * 3 + c] = a; }
  }
  g.computeVertexNormals();
  return g;
}
