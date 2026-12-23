import * as THREE from 'three';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
import { rig } from '../rig/channels.js';
import { PERFIL_VIOLIN, bodyGeo, fHoleGeo } from './cuerpos.js';

let hole = null;
// Interior oscuro que se ve por las efes (sin brillo: es un hueco, no una pieza)
const holeMat = () => (hole ||= new THREE.MeshStandardMaterial({ name: 'Hueco', color: 0x0a0604, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));
import { buildHead } from './voluta.js';
import { gearGeo } from './cuerdas.js';
import { buildTripode, lathe } from './muebles.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Cuerda (índice) y posición (semitonos sobre la cuerda al aire) de una nota: la más baja posible.
export function stringFor(opens, top, n) {
  for (let i = opens.length - 1; i >= 0; i--) if (n >= opens[i]) return { i, k: Math.min(n - opens[i], top) };
  return null;
}

/**
 * Instrumento de arco automático (violín, chelo): una fila de dedos de latón por cuerda sobre el
 * diapasón, un arco en un yugo que gira para cambiar de cuerda y se apoya mientras la nota suena,
 * y una púa por cuerda para el pizzicato.
 */
export function buildBowed(P) {
  const M = materials();
  const g = new THREE.Group();
  g.name = P.name;
  const { L, ribs, arch, scaleLen, bh, spB, spN, R, opens, K, Ktop, bowLen, base, s } = P;
  const zTop = ribs + 2 * arch;
  const yB = 0.45 * L, yN = yB + scaleLen;
  const zB = zTop + bh, zN = zTop + bh * 0.3;
  const phi = Math.atan2(zN - zB, yN - yB);
  const D = Math.hypot(yN - yB, zN - zB);
  const dEnd = 0.2 * D; // fin del diapasón, medido desde el puente
  const nStr = opens.length;
  const xs = (i, sp) => (i - (nStr - 1) / 2) * sp;
  const archZ = (x) => Math.sqrt(R * R - x * x) - R;

  // Marco del instrumento (para inclinarlo como un todo)
  const inst = new THREE.Group();
  inst.position.set(0, base, 0);
  inst.rotation.x = P.tilt ?? 0;
  g.add(inst);

  // Caja
  const body = mesh(bodyGeo(L, PERFIL_VIOLIN, ribs, arch), P.wood, `${P.name}_caja`);
  inst.add(body);
  // Efes caladas: una por lado, en espejo, con las muescas a la altura del puente
  for (const sx of [-1, 1]) {
    const f = mesh(fHoleGeo(0.2 * L, sx), holeMat(), `${P.name}_efe_${sx < 0 ? 'izq' : 'der'}`);
    f.position.set(sx * 0.088 * L, yB, zTop + 0.0006);
    f.rotation.z = -sx * 0.06; // la parte de arriba un poco hacia el centro
    inst.add(f);
  }
  const bridge = mesh(bridgeGeo(spB * (nStr + 0.6), bh, 0.005 * s, archZ), M.maple, `${P.name}_puente`);
  bridge.position.set(0, yB, zTop);
  inst.add(bridge);
  // Cordal de ébano, que se ensancha hacia el puente, con su tripa hasta el botón
  const tilt = Math.atan2(bh * 0.6, 0.3 * L), tl = 0.12 * L, wT = spB * 1.55, wB = spB * 0.8, th = 0.005 * s;
  const ts = new THREE.Shape();
  ts.moveTo(-wB, -tl); ts.quadraticCurveTo(0, -tl - wB * 0.5, wB, -tl);
  ts.bezierCurveTo(wB * 1.1, -tl * 0.2, wT, tl * 0.3, wT, tl * 0.85);
  ts.quadraticCurveTo(wT, tl, wT * 0.8, tl); ts.lineTo(-wT * 0.8, tl); ts.quadraticCurveTo(-wT, tl, -wT, tl * 0.85);
  ts.bezierCurveTo(-wT, tl * 0.3, -wB * 1.1, -tl * 0.2, -wB, -tl);
  const tail = new THREE.Group();
  tail.name = `${P.name}_cordal`;
  tail.add(mesh(new THREE.ExtrudeGeometry(ts, { depth: th * 0.5, bevelEnabled: true, bevelThickness: th * 0.4, bevelSize: th * 0.4, bevelSegments: 4, curveSegments: 16 }), M.ebony));
  for (let i = 0; i < nStr; i++) {
    // afinador fino: tornillo plateado con cabeza moleteada
    const af = mesh(lathe([[0, 0], [0.0016, 0], [0.0016, 0.006], [0.0034, 0.0065], [0.0034, 0.0095], [0, 0.0105]].map(([r, y]) => [r * s, y * s]), 16).rotateX(Math.PI / 2), M.silver);
    af.position.set(xs(i, spB * 0.62), tl * 0.62, th * 0.8);
    tail.add(af);
  }
  tail.rotation.x = tilt;
  tail.position.set(0, 0.24 * L, zTop + bh * 0.35);
  inst.add(tail);
  for (const sx of [-1, 1]) inst.add(rod(V(sx * wB * 0.5, 0.13 * L, zTop + bh * 0.16), V(sx * wB * 0.35, 0.002, zTop * 0.86), 0.0011 * s, M.rubber, 6));

  // Plano de las cuerdas: origen en el puente, y a lo largo de las cuerdas hacia la cejuela
  const plane = new THREE.Group();
  plane.position.set(0, yB, zB);
  plane.rotation.x = phi; // phi < 0: las cuerdas bajan del puente hacia la cejuela
  inst.add(plane);
  const strPt = (i, d) => {
    const t = d / D;
    return V(xs(i, spB) * (1 - t) + xs(i, spN) * t, d, archZ(xs(i, spB)) * (1 - t));
  };

  // Diapasón (trapecio de ébano) y mango
  const gap = 0.004 * s, fbTh = 0.012 * s;
  const fbShape = new THREE.Shape();
  const wE = spB * nStr * 0.62, wN = spN * nStr * 0.75;
  fbShape.moveTo(-wE, dEnd); fbShape.lineTo(wE, dEnd); fbShape.lineTo(wN, D); fbShape.lineTo(-wN, D); fbShape.lineTo(-wE, dEnd);
  const fb = mesh(new THREE.ExtrudeGeometry(fbShape, { depth: fbTh, bevelEnabled: false }), M.ebony, `${P.name}_diapason`);
  fb.position.z = -gap - fbTh - Math.abs(archZ(xs(0, spB))) * 0.3;
  plane.add(fb);
  const dBody = (L - yB) / Math.cos(plane.rotation.x);
  // Mango de lomo redondeado bajo el diapasón
  const neckT = 0.055 * L;
  const neck = mesh(roundedBox(wN * 1.7, D - dBody + 0.02 * s, neckT, neckT * 0.45), P.wood, `${P.name}_mango`);
  neck.position.set(0, (D + dBody) / 2, fb.position.z - neckT / 2);
  plane.add(neck);
  // Clavijero, voluta y clavijas (voluta.js)
  const H = buildHead({ wNut: wN * 1.7, depth: -fb.position.z + neckT, tilt: 0.3, nStr, wood: P.wood, ebony: M.ebony, name: P.name });
  H.head.position.set(0, D, 0);
  plane.add(H.head);

  // Notas de cada cuerda
  const perString = opens.map(() => []);
  const angleOf = new Map();
  const yBow = 0.07 * D;
  const bowX = (i) => xs(i, spB) * (1 - yBow / D) + xs(i, spN) * (yBow / D);
  for (let n = opens[0]; n <= opens[nStr - 1] + Ktop; n++) {
    const sf = stringFor(opens, Ktop, n);
    if (sf.i < nStr - 1 && sf.k > K) continue; // fuera del alcance de los dedos de esa cuerda
    perString[sf.i].push(n);
    angleOf.set(n, Math.asin(bowX(sf.i) / R));
  }

  // Cuerdas
  const strMat = (i) => (i >= nStr - 1 ? M.silver : i >= nStr - 2 ? M.steel : M.copper);
  for (let i = 0; i < nStr; i++) {
    const r = (0.0009 + 0.0005 * (nStr - 1 - i)) * s;
    const a = strPt(i, 0), b = strPt(i, D);
    const st = rod(a, b, r, strMat(i), 8);
    st.name = `${P.name}_cuerda_${opens[i]}`;
    rig(st, 'vibrar', 'scale.xz', { notas: perString[i].join(','), amp: 1.8, decay: P.decay ?? 0.5 });
    plane.add(st);
    // tramo puente-cordal y de la cejuela a su clavija (fijos)
    plane.add(rod(a, V(xs(i, spB * 0.62), -0.135 * L, -bh * 0.4), r, strMat(i), 6));
    plane.add(rod(b, H.pegPoint(i, xs(i, spN)), r, strMat(i), 6));
  }

  // Dedos: una fila por cuerda en un riel por encima de ella
  const railH = 0.04 * s, rest = 0.012 * s;
  for (let i = 0; i < nStr; i++) {
    const kMax = i === nStr - 1 ? Ktop : K;
    const dPizz = dEnd * 0.55;
    const r0 = strPt(i, dPizz), r1 = strPt(i, D);
    plane.add(rod(V(r0.x, r0.y, r0.z + railH), V(r1.x, r1.y, r1.z + railH), 0.0016 * s, M.darkSteel, 6));
    for (let k = 1; k <= kMax; k++) {
      const d = D * Math.pow(2, -k / 12);
      if (d < dEnd * 1.05) break;
      const p = strPt(i, d);
      const sleeve = mesh(new THREE.CylinderGeometry(0.0035 * s, 0.0035 * s, 0.012 * s, 10), M.brass);
      sleeve.rotation.x = Math.PI / 2;
      sleeve.position.set(p.x, p.y, p.z + railH);
      plane.add(sleeve);
      const f = new THREE.Group();
      f.name = `${P.name}_dedo_${opens[i] + k}`;
      f.position.set(p.x, p.y, p.z + rest);
      const shaft = mesh(new THREE.CylinderGeometry(0.0013 * s, 0.0013 * s, railH, 6), M.chrome);
      shaft.rotation.x = Math.PI / 2;
      shaft.position.z = railH / 2;
      const tip = mesh(new THREE.SphereGeometry(0.0028 * s, 10, 8), M.felt);
      f.add(shaft, tip);
      rig(f, 'sostener', 'pos.z', { notas: opens[i] + k, reposo: 0, activo: -(rest - 0.0028 * s - 0.001 * s), ataque: 0.05, suelta: 0.06 });
      plane.add(f);
    }
    // Púa del pizzicato, colgando del extremo del riel
    const pp = strPt(i, dPizz);
    const pick = new THREE.Group();
    pick.name = `${P.name}_pua_${opens[i]}`;
    pick.position.set(pp.x, pp.y, pp.z);
    const arm = mesh(new THREE.CylinderGeometry(0.0012 * s, 0.0012 * s, railH, 6), M.brass);
    arm.rotation.x = Math.PI / 2;
    arm.position.z = railH / 2;
    const tooth = mesh(new THREE.ConeGeometry(0.003 * s, 0.008 * s, 3), M.paintRed);
    tooth.rotation.x = -Math.PI / 2;
    pick.add(arm, tooth);
    const sp = spB * 0.7;
    rig(pick, 'golpe', 'pos.x', { notas: perString[i].join(','), voces: 'pizz', reposo: sp * 0.5, carga: sp * 0.9, contacto: -sp * 0.45, ventana: 0.22, asiento: 0.12 });
    plane.add(pick);
  }

  // Arco: yugo que gira alrededor del eje de las cuerdas, apoyo y arco que frota
  const pivot = new THREE.Group();
  pivot.name = `${P.name}_yugo`;
  pivot.position.set(0, yBow, -R);
  const objetivos = Object.fromEntries([...angleOf].map(([n, a]) => [n, a]));
  rig(pivot, 'carro', 'rot.y', { objetivos, voces: 'sus,stac,trem' });
  plane.add(pivot);
  const press = new THREE.Group();
  press.name = `${P.name}_apoyo`;
  press.position.z = R + 0.0018 * s;
  rig(press, 'sostener', 'pos.z', { voces: 'sus,stac,trem', reposo: 0.012 * s, activo: 0, ataque: 0.06, suelta: 0.1 });
  pivot.add(press);
  const bow = new THREE.Group();
  bow.name = `${P.name}_arco`;
  const hair = mesh(new THREE.BoxGeometry(bowLen * 0.97, 0.0015 * s, 0.006 * s), M.hair);
  hair.rotation.x = Math.PI / 2;
  const stick = new THREE.CatmullRomCurve3([V(-bowLen / 2 - 0.012 * s, 0, 0.014 * s), V(-bowLen * 0.25, 0, 0.0115 * s), V(0, 0, 0.0085 * s), V(bowLen * 0.3, 0, 0.0105 * s), V(bowLen / 2, 0, 0.0155 * s)]);
  const stickM = mesh(new THREE.TubeGeometry(stick, 60, 0.0025 * s, 10), M.rosewood);
  bow.add(hair, stickM);
  // Nuez con ojo de nácar y anillo, entorchado de plata y botón de tensión
  const frog = mesh(roundedBox(0.032 * s, 0.009 * s, 0.013 * s, 0.002 * s), M.ebony);
  frog.position.set(-bowLen / 2 + 0.02 * s, -0.0045 * s, 0.0058 * s);
  const ferr = mesh(new THREE.BoxGeometry(0.006 * s, 0.0096 * s, 0.006 * s), M.silver);
  ferr.position.set(-bowLen / 2 + 0.036 * s, 0, 0.0022 * s);
  const wrap = mesh(new THREE.CylinderGeometry(0.0031 * s, 0.0031 * s, 0.05 * s, 14).rotateZ(Math.PI / 2), M.silver);
  wrap.position.set(-bowLen / 2 + 0.064 * s, 0, 0.0128 * s);
  wrap.rotation.y = 0.022;
  const boton = mesh(new THREE.CylinderGeometry(0.0034 * s, 0.0034 * s, 0.011 * s, 8).rotateZ(Math.PI / 2), M.silver);
  boton.position.set(-bowLen / 2 - 0.016 * s, 0, 0.014 * s);
  bow.add(frog, ferr, wrap, boton);
  for (const sy of [-1, 1]) {
    const ojo = mesh(new THREE.CylinderGeometry(0.0026 * s, 0.0026 * s, 0.0004 * s, 20), M.ivory);
    ojo.position.set(-bowLen / 2 + 0.018 * s, sy * 0.0046 * s, 0.006 * s);
    bow.add(ojo);
  }
  // Punta: cabeza tallada con su placa de marfil
  const hs = new THREE.Shape();
  hs.moveTo(-0.012 * s, 0.017 * s); hs.quadraticCurveTo(-0.002 * s, 0.013 * s, -0.004 * s, 0.001 * s); hs.lineTo(0.008 * s, 0.001 * s); hs.quadraticCurveTo(0.004 * s, 0.013 * s, 0, 0.0185 * s); hs.closePath();
  const cab = mesh(new THREE.ExtrudeGeometry(hs, { depth: 0.005 * s, bevelEnabled: true, bevelThickness: 0.0008 * s, bevelSize: 0.0006 * s, bevelSegments: 2 }).translate(0, 0, -0.0025 * s).rotateX(Math.PI / 2), M.rosewood);
  cab.position.x = bowLen / 2;
  const placa = mesh(new THREE.BoxGeometry(0.013 * s, 0.006 * s, 0.001 * s), M.ivory);
  placa.position.set(bowLen / 2 + 0.002 * s, 0, 0.0004 * s);
  bow.add(cab, placa);
  rig(bow, 'arco', 'pos.x', { voces: 'sus,stac,trem', amp: bowLen * 0.3 });
  press.add(bow);
  // Yugo: un marco de acero que rodea la caja, con dos rodillos por lado que guían el arco, y que
  // baja por detrás hasta el eje. El eje de giro es la prolongación de la pica del instrumento.
  const gx = P.yokeX, back = -zB + R - 0.04 * s, zr = R + 0.003 * s, rc = 0.03 * s, rt = 0.0042 * s;
  const yDown = -(yBow + yB / Math.cos(phi)) - 0.06 * s;
  const codo = (pts) => { // tubo con las esquinas redondeadas
    const path = new THREE.CurvePath();
    let a = pts[0];
    for (let k = 1; k < pts.length - 1; k++) {
      const p = pts[k], u = p.clone().sub(pts[k - 1]).normalize(), v = pts[k + 1].clone().sub(p).normalize();
      const p0 = p.clone().addScaledVector(u, -rc), p1 = p.clone().addScaledVector(v, rc);
      path.add(new THREE.LineCurve3(a, p0)); path.add(new THREE.QuadraticBezierCurve3(p0, p, p1));
      a = p1;
    }
    path.add(new THREE.LineCurve3(a, pts[pts.length - 1]));
    return new THREE.TubeGeometry(path, 110, rt, 10);
  };
  pivot.add(mesh(codo([V(-gx, 0, zr - 0.012 * s), V(-gx, 0, back), V(gx, 0, back), V(gx, 0, zr - 0.012 * s)]), M.darkSteel, `${P.name}_marco`));
  pivot.add(mesh(codo([V(0, 0, back), V(0, yDown, back), V(0, yDown, 0)]), M.darkSteel));
  const te = mesh(new THREE.CylinderGeometry(rt * 1.7, rt * 1.7, 0.03 * s, 18).rotateZ(Math.PI / 2), M.brass);
  te.position.set(0, 0, back);
  pivot.add(te);
  for (const sx of [-1, 1]) {
    // horquilla de latón con los dos rodillos de fieltro
    const base2 = mesh(roundedBox(0.012 * s, 0.032 * s, 0.006 * s, 0.0025 * s), M.brass);
    base2.position.set(sx * gx, -0.016 * s, zr - 0.012 * s);
    pivot.add(base2);
    for (const sy of [-1, 1]) {
      const y = sy * 0.0105 * s;
      pivot.add(rod(V(sx * gx, y, zr - 0.012 * s), V(sx * gx, y, zr + 0.022 * s), 0.0013 * s, M.steel, 8));
      const rod2 = mesh(new THREE.CylinderGeometry(0.0042 * s, 0.0042 * s, 0.018 * s, 18).rotateX(Math.PI / 2), M.felt);
      rod2.position.set(sx * gx, y, zr + 0.008 * s);
      const tapa = mesh(new THREE.SphereGeometry(0.0028 * s, 12, 8), M.brass);
      tapa.position.set(sx * gx, y, zr + 0.022 * s);
      pivot.add(rod2, tapa);
    }
  }
  // Buje con la rueda dentada que mueve el motor
  const Rg = 0.032 * s, Ng = 32, Np = 9, Rp = (Rg * Np) / Ng, yG = yDown - 0.016 * s;
  pivot.add(mesh(lathe([[0.0085, 0.012], [0.013, 0.01], [0.013, -0.01], [0.0105, -0.012], [0.0105, -0.022], [0.0085, -0.022]].map(([r, y]) => [r * s, yDown + y * s]), 28), M.brass));
  const rueda = mesh(gearGeo(Rg, Ng, 0.005 * s, 5).rotateX(-Math.PI / 2), M.brass, `${P.name}_rueda`);
  rueda.position.y = yG;
  pivot.add(rueda);

  // Parte fija, en el mismo eje: la pica que carga el instrumento y el motor con su piñón
  const eje = new THREE.Group();
  eje.name = `${P.name}_pica`;
  eje.position.copy(pivot.position);
  plane.add(eje);
  const yCaja = -(yBow + yB / Math.cos(phi)), yFin = yDown - P.pica;
  eje.add(rod(V(0, yCaja - 0.008 * s, 0), V(0, yFin, 0), 0.0072 * s, M.chrome, 20));
  eje.add(mesh(lathe([[0, 0], [0.012, 0], [0.014, -0.006], [0.0115, -0.014], [0.012, -0.02], [0, -0.02]].map(([r, y]) => [r * s, yCaja - 0.012 * s + y]), 28), M.brass));
  // Silla de ébano bajo la caja: carga el instrumento y lleva la pica hasta el eje del arco
  const zEje = zB - R * Math.cos(phi) - yB * Math.tan(phi), z0 = 0.012 * s;
  const silla = mesh(roundedBox(0.05 * s, 0.012 * s, zEje + 0.016 * s - z0, 0.005 * s), M.ebony, `${P.name}_silla`);
  silla.position.set(0, -0.0045 * s, (zEje + 0.016 * s + z0) / 2);
  inst.add(silla);
  const zm = Rg + Rp, yM = yG - 0.02 * s;
  const pin = new THREE.Group();
  pin.name = `${P.name}_pinon`;
  pin.position.set(0, yG, zm);
  // en el punto de contacto (−z del piñón) debe caer un hueco frente al diente de la rueda
  pin.add(mesh(gearGeo(Rp, Np, 0.009 * s, 0).rotateX(-Math.PI / 2).rotateY(contacto(Ng, Np)), M.steel));
  rig(pin, 'carro', 'rot.y', { objetivos: Object.fromEntries([...angleOf].map(([n, a]) => [n, (-a * Ng) / Np])), voces: 'sus,stac,trem' });
  eje.add(pin);
  const motor = mesh(lathe([[0, 0.02], [0.006, 0.02], [0.006, 0.004], [0.017, 0.003], [0.02, 0], [0.02, -0.004]].map(([r, y]) => [r * s, yM + y * s]), 36), M.brass);
  const carcasa = mesh(new THREE.CylinderGeometry(0.0192 * s, 0.0192 * s, 0.046 * s, 36), M.paint, `${P.name}_motor`);
  carcasa.position.y = yM - 0.027 * s;
  const fondo = mesh(lathe([[0.02, -0.05], [0.02, -0.055], [0.015, -0.06], [0.006, -0.063], [0, -0.063]].map(([r, y]) => [r * s, yM + y * s]), 36), M.brass);
  const mot = new THREE.Group();
  mot.add(motor, carcasa, fondo);
  for (let k = 0; k < 10; k++) { // aletas de enfriamiento
    const al = mesh(new THREE.TorusGeometry(0.0195 * s, 0.0009 * s, 6, 36).rotateX(Math.PI / 2), M.paint);
    al.position.y = yM - (0.01 + k * 0.0038) * s;
    mot.add(al);
  }
  mot.position.z = zm;
  eje.add(mot);
  // Ménsula: abrazadera en la pica y otra en el motor
  const yA = yM - 0.012 * s;
  const men = mesh(roundedBox(0.012 * s, 0.007 * s, zm, 0.003 * s), M.brass);
  men.position.set(0, yA - 0.0035 * s, zm / 2);
  eje.add(men);
  for (const [z, r] of [[0, 0.0125], [zm, 0.0212]]) {
    const ab = mesh(new THREE.CylinderGeometry(r * s, r * s, 0.008 * s, 32), M.brass);
    ab.position.set(0, yA, z);
    eje.add(ab);
  }

  // Pórticos de latón que sostienen los rieles de los dedos: uno abraza el mango y otro se
  // apoya en la tapa con pies de fieltro
  const portico = (d, hw, zPie, pie) => {
    const zb = railH + 0.0045 * s;
    plane.add(rod(V(-hw, d, zb), V(hw, d, zb), 0.0028 * s, M.brass, 12));
    for (const sx of [-1, 1]) {
      plane.add(rod(V(sx * hw, d, zPie), V(sx * hw, d, zb + 0.004 * s), 0.0024 * s, M.brass, 12));
      const perilla = mesh(new THREE.SphereGeometry(0.0042 * s, 16, 12), M.brass);
      perilla.position.set(sx * hw, d, zb + 0.005 * s);
      plane.add(perilla);
      if (pie) {
        const f = mesh(new THREE.CylinderGeometry(0.0055 * s, 0.0065 * s, 0.005 * s, 20).rotateX(Math.PI / 2), M.felt);
        f.position.set(sx * hw, d, zPie + 0.0015 * s);
        plane.add(f);
      }
    }
    if (!pie) plane.add(rod(V(-hw, d, zPie), V(hw, d, zPie), 0.0028 * s, M.brass, 12));
    for (let i = 0; i < nStr; i++) { const p = strPt(i, d); plane.add(rod(V(p.x, d, p.z + railH - 0.002 * s), V(p.x, d, zb), 0.0022 * s, M.brass, 8)); }
  };
  portico(D * 0.972, wN + 0.007 * s, fb.position.z - neckT - 0.003 * s, false);
  const dP = 0.15 * D;
  portico(dP, wE + 0.009 * s, -bh - dP * Math.sin(phi) - 0.002 * s, true);

  // Dónde termina la pica, en coordenadas de la máquina, para que la reciba el soporte
  inst.updateMatrix(); plane.updateMatrix(); eje.updateMatrix();
  const aG = (y) => V(0, y, 0).applyMatrix4(eje.matrix).applyMatrix4(plane.matrix).applyMatrix4(inst.matrix);
  const apoyo = { fin: aG(yFin), dir: aG(yFin).sub(aG(yFin + 0.1)).normalize() };
  P.stand(g, inst, { M, zTop, L, base, ...apoyo });
  return g;
}

// Ángulo del piñón para que un hueco reciba al diente de la rueda en el punto de contacto (+z de
// la rueda, −z del piñón). Con rotateX(−90°) el ángulo a del engrane apunta a (cos a, 0, −sin a).
function contacto(Ng, Np) {
  const paso = (Math.PI * 2) / Np, fase = ((((-Math.PI / 2) / ((Math.PI * 2) / Ng)) % 1) + 1) % 1; // fase del diente de la rueda en +z
  const propia = (((Math.PI / 2) / paso) % 1 + 1) % 1; // fase del piñón en −z
  return (propia - 0.5 + fase) * paso;
}

// Puente de arce: pies, arco, cintura, corazón y riñones calados; arriba sigue la curva de las
// cuerdas. Los pies en el origen, el alto hacia +z.
function bridgeGeo(w, h, t, archZ) {
  const s = new THREE.Shape(), X = (f) => f * w, Y = (f) => f * h;
  s.moveTo(X(-0.5), 0); s.lineTo(X(-0.27), 0);
  s.bezierCurveTo(X(-0.27), Y(0.12), X(-0.16), Y(0.2), 0, Y(0.2));
  s.bezierCurveTo(X(0.16), Y(0.2), X(0.27), Y(0.12), X(0.27), 0);
  s.lineTo(X(0.5), 0);
  const lado = [[0.5, 0.07, 0.36, 0.09, 0.35, 0.2], [0.34, 0.3, 0.47, 0.3, 0.48, 0.4], [0.49, 0.5, 0.36, 0.48, 0.37, 0.58], [0.38, 0.68, 0.43, 0.7, 0.42, 1]];
  const yT = (x) => h + archZ(x) + 0.0006;
  for (const [a, b, c, d, e, f] of lado) s.bezierCurveTo(X(a), Y(b), X(c), Math.min(Y(d), yT(X(c))), X(e), f === 1 ? yT(X(e)) : Y(f));
  for (let k = 1; k <= 24; k++) { const x = X(0.42 - (0.84 * k) / 24); s.lineTo(x, yT(x)); }
  for (let k = lado.length - 1; k >= 0; k--) {
    const [a, b, c, d] = lado[k], p = k ? [lado[k - 1][4], lado[k - 1][5]] : [0.5, 0];
    s.bezierCurveTo(X(-c), Math.min(Y(d), yT(X(c))), X(-a), Y(b), X(-p[0]), Y(p[1]));
  }
  const cor = new THREE.Path();
  cor.moveTo(0, Y(0.4)); cor.bezierCurveTo(X(-0.12), Y(0.52), X(-0.1), Y(0.68), 0, Y(0.6)); cor.bezierCurveTo(X(0.1), Y(0.68), X(0.12), Y(0.52), 0, Y(0.4));
  s.holes.push(cor);
  for (const sx of [-1, 1]) { const r = new THREE.Path(); r.absellipse(X(sx * 0.27), Y(0.42), X(0.075), Y(0.07), 0, Math.PI * 2); s.holes.push(r); }
  const g = new THREE.ExtrudeGeometry(s, { depth: t * 0.7, bevelEnabled: true, bevelThickness: t * 0.15, bevelSize: t * 0.1, bevelSegments: 2, curveSegments: 14 });
  g.translate(0, 0, -t * 0.35);
  g.rotateX(Math.PI / 2);
  return g;
}

// Columna estriada de nogal con anillos de latón y una rótula que recibe la pica del violín.
function columnaViolin(g, M, fin, dir) {
  const c = new THREE.Group(), h = fin.y;
  c.position.z = fin.z;
  const y0 = 0.42, y1 = h - 0.13;
  const prof = [[0, 0.15], [0.03, 0.15], [0.05, 0.165], [0.056, 0.19], [0.056, 0.27], [0.046, 0.285], [0.034, 0.295], [0.032, 0.31], [0.043, 0.33], [0.049, 0.355], [0.043, 0.38], [0.034, 0.395], [0.036, 0.405]];
  for (let k = 0; k <= 24; k++) prof.push([0.036 - 0.009 * (k / 24), y0 + (y1 - y0) * (k / 24)]);
  prof.push([0.028, y1 + 0.012], [0.026, y1 + 0.02], [0.036, y1 + 0.032], [0.04, y1 + 0.045], [0.034, y1 + 0.058], [0.027, y1 + 0.066], [0.027, y1 + 0.075], [0, y1 + 0.075]);
  const col = lathe(prof, 96), P = col.attributes.position;
  for (let k = 0; k < P.count; k++) {
    const y = P.getY(k);
    if (y < y0 || y > y1) continue;
    const u = (y - y0) / (y1 - y0), borde = Math.min(1, u / 0.06, (1 - u) / 0.06), a = Math.atan2(P.getZ(k), P.getX(k));
    const f = 1 - 0.11 * Math.sqrt(Math.max(0, borde)) * Math.abs(Math.cos(a * 6)) ** 0.7;
    P.setX(k, P.getX(k) * f); P.setZ(k, P.getZ(k) * f);
  }
  col.computeVertexNormals();
  c.add(mesh(col, M.walnut, 'Violin_columna'), buildTripode(M, M.walnut, 'Violin'));
  for (const [y, r] of [[0.302, 0.033], [0.4, 0.036], [y1 + 0.016, 0.0275]]) {
    const ring = mesh(new THREE.TorusGeometry(r, 0.0045, 10, 40).rotateX(Math.PI / 2), M.brass);
    ring.position.y = y;
    c.add(ring);
  }
  // Rótula: casquillo, bola y tornillo de mariposa
  c.add(mesh(lathe([[0, y1 + 0.075], [0.026, y1 + 0.075], [0.028, y1 + 0.082], [0.02, y1 + 0.09], [0.018, y1 + 0.1], [0.027, y1 + 0.108], [0.03, h - 0.012], [0.027, h - 0.002], [0.02, h + 0.002], [0, h + 0.002]], 40), M.brass));
  const bola = mesh(new THREE.SphereGeometry(0.0255, 32, 24), M.chrome);
  bola.position.y = h;
  c.add(bola, rod(V(0.02, h - 0.01, 0), V(0.05, h - 0.01, 0), 0.0042, M.steel, 12));
  for (const sy of [-1, 1]) {
    const al = mesh(new THREE.TorusGeometry(0.0085, 0.0028, 8, 24), M.brass);
    al.position.set(0.053, h - 0.01 + sy * 0.0095, 0);
    c.add(al);
  }
  g.add(c);
  // cuello de latón sobre la pica
  const cu = mesh(lathe([[0.0108, 0], [0.018, 0.004], [0.018, 0.02], [0.0135, 0.026], [0.0108, 0.026]], 28), M.brass);
  cu.position.copy(fin).addScaledVector(dir, -0.045);
  cu.quaternion.setFromUnitVectors(V(0, 1, 0), dir.clone().negate());
  g.add(cu);
}

// Notas canónicas (todo el registro de dedos) para exportar el rig base.
export function bowedCanonical(opens, K, Ktop, inst) {
  const out = [];
  for (let n = opens[0]; n <= opens[opens.length - 1] + Ktop; n++) out.push({ note: n, inst, art: 'sus' });
  return out;
}

export const violin = {
  id: 'violin',
  name: 'Violín autómata',
  accepts: ['violin'],
  canonicalNotes: () => bowedCanonical([55, 62, 69, 76], 7, 12, 'violin'),
  row: 0, hint: -0.25,
  focus: [0, 1.25, 0.1],
  dist: 1.8,
  build() {
    return buildBowed({
      name: 'Violin', L: 0.53, ribs: 0.045, arch: 0.02, scaleLen: 0.49, bh: 0.05, spB: 0.017, spN: 0.0083, R: 0.07,
      opens: [55, 62, 69, 76], K: 7, Ktop: 12, bowLen: 0.7, base: 0.92, s: 1.5, tilt: -0.18, yokeX: 0.16, pica: 0.15, decay: 0.45,
      wood: materials().varnish,
      stand(g, inst, { M, fin, dir }) {
        columnaViolin(g, M, fin, dir);
      },
    });
  },
};

export const chelo = {
  id: 'chelo',
  name: 'Chelo autómata',
  accepts: ['chelos'],
  canonicalNotes: () => bowedCanonical([36, 43, 50, 57], 7, 12, 'chelos'),
  row: 0, hint: -0.55,
  focus: [0, 0.95, 0.15],
  dist: 2.4,
  build() {
    return buildBowed({
      name: 'Chelo', L: 0.76, ribs: 0.12, arch: 0.025, scaleLen: 0.69, bh: 0.09, spB: 0.025, spN: 0.012, R: 0.1,
      opens: [36, 43, 50, 57], K: 7, Ktop: 12, bowLen: 0.73, base: 0.38, s: 1.5, tilt: -0.28, yokeX: 0.27, pica: 0.29, decay: 0.8,
      wood: materials().varnishDark,
      stand(g, inst, { M, L, fin, dir }) {
        // La pica llega al piso, en una roseta con hule; por detrás, un caballete de dos patas
        const k = (fin.y - 0.012) / -dir.y, suelo = fin.clone().addScaledVector(dir, k);
        g.add(rod(fin, suelo, 0.0095, M.chrome, 20));
        const ros = mesh(lathe([[0, 0.03], [0.012, 0.03], [0.02, 0.024], [0.03, 0.014], [0.056, 0.009], [0.06, 0.004], [0.06, 0], [0, 0]], 40), M.brass);
        ros.position.set(suelo.x, 0, suelo.z);
        g.add(ros);
        inst.updateMatrix();
        const top = V(0, 0.8 * L, -0.012).applyMatrix4(inst.matrix), cab = top.clone().add(V(0, -0.01, -0.075));
        // almohadilla de cuero contra el fondo, brazo de latón y cabezal de nogal
        const pad = mesh(roundedBox(0.15, 0.02, 0.055, 0.01), M.leather);
        pad.position.copy(top);
        pad.rotation.x = inst.rotation.x + Math.PI / 2;
        g.add(pad, rod(top, cab, 0.011, M.brass, 18));
        const cz = mesh(roundedBox(0.15, 0.055, 0.045, 0.014), M.walnut, 'Chelo_cabezal');
        cz.position.copy(cab).add(V(0, -0.0275, 0));
        g.add(cz);
        const pata = (a, b) => {
          const len = a.distanceTo(b), p = [[0, 0], [0.013, 0], [0.016, 0.012], [0.013, 0.03], [0.019, 0.06], [0.021, len * 0.3], [0.024, len * 0.5], [0.021, len * 0.7], [0.015, len * 0.82], [0.02, len * 0.86], [0.015, len * 0.9], [0.017, len], [0, len]];
          const m = mesh(lathe(p, 32), M.walnut);
          m.position.copy(b);
          m.quaternion.setFromUnitVectors(V(0, 1, 0), a.clone().sub(b).normalize());
          return m;
        };
        const pies = [-1, 1].map((sx) => V(sx * 0.24, 0.022, cab.z - 0.24));
        pies.forEach((p, k) => {
          const a = cab.clone().add(V((k ? 1 : -1) * 0.05, -0.02, 0));
          g.add(pata(a, p));
          const taco = mesh(new THREE.SphereGeometry(0.02, 20, 14), M.brass);
          taco.position.set(p.x, 0.02, p.z);
          const anillo = mesh(new THREE.TorusGeometry(0.0165, 0.0035, 8, 28).rotateX(Math.PI / 2), M.brass);
          const d = a.clone().sub(p).normalize();
          anillo.position.copy(p).addScaledVector(d, a.distanceTo(p) * 0.82);
          anillo.quaternion.setFromUnitVectors(V(0, 1, 0), d);
          g.add(taco, anillo);
        });
        // travesaño torneado entre las patas
        const tr = [-1, 1].map((sx, k) => pies[k].clone().lerp(cab.clone().add(V(sx * 0.05, -0.02, 0)), 0.3));
        g.add(rod(tr[0], tr[1], 0.009, M.walnut, 16));
        const cu = mesh(new THREE.SphereGeometry(0.017, 20, 14), M.brass);
        cu.position.copy(tr[0]).lerp(tr[1], 0.5);
        g.add(cu);
      },
    });
  },
};
