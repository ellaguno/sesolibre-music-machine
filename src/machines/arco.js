import * as THREE from 'three';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
import { rig } from '../rig/channels.js';
import { PERFIL_VIOLIN, bodyGeo, fHoleGeo } from './cuerpos.js';

let hole = null;
// Interior oscuro que se ve por las efes (sin brillo: es un hueco, no una pieza)
const holeMat = () => (hole ||= new THREE.MeshStandardMaterial({ name: 'Hueco', color: 0x0a0604, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));
import { buildHead } from './voluta.js';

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
  const bridge = mesh(new THREE.BoxGeometry(spB * (nStr + 0.6), bh, 0.005 * s), M.maple);
  bridge.position.set(0, yB, zTop + bh / 2);
  inst.add(bridge);
  // Cordal y botón
  const tail = mesh(roundedBox(spB * 3, 0.006 * s, 0.24 * L, 0.003 * s), M.ebony);
  tail.rotation.x = Math.PI / 2 + Math.atan2(bh * 0.6, 0.3 * L);
  tail.position.set(0, 0.24 * L, zTop + bh * 0.35);
  inst.add(tail);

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
    plane.add(rod(a, V(xs(i, spB * 0.55), -0.2 * L, -bh * 0.75), r, strMat(i), 6));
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
  const hair = mesh(new THREE.BoxGeometry(bowLen, 0.0015 * s, 0.006 * s), M.hair);
  hair.rotation.x = Math.PI / 2;
  const stick = new THREE.CatmullRomCurve3([V(-bowLen / 2, 0, 0.004 * s), V(0, 0, 0.012 * s), V(bowLen / 2, 0, 0.004 * s)]);
  const stickM = mesh(new THREE.TubeGeometry(stick, 40, 0.0028 * s, 8), M.rosewood);
  const frog = mesh(new THREE.BoxGeometry(0.03 * s, 0.01 * s, 0.018 * s), M.ebony);
  frog.position.set(-bowLen / 2 + 0.02 * s, 0, 0.006 * s);
  const tipB = mesh(new THREE.BoxGeometry(0.012 * s, 0.006 * s, 0.014 * s), M.ivory);
  tipB.position.set(bowLen / 2, 0, 0.006 * s);
  bow.add(hair, stickM, frog, tipB);
  rig(bow, 'arco', 'pos.x', { voces: 'sus,stac,trem', amp: bowLen * 0.3 });
  press.add(bow);
  // Yugo: guías a los lados que rodean la caja y bajan al eje bajo el instrumento
  const gx = P.yokeX, back = -zB + R - 0.04 * s, zr = R + 0.008 * s;
  for (const sx of [-1, 1]) {
    const roller = mesh(new THREE.CylinderGeometry(0.005 * s, 0.005 * s, 0.03 * s, 12), M.brass);
    roller.position.set(sx * gx, 0, zr + 0.006 * s);
    pivot.add(roller);
    pivot.add(rod(V(sx * gx, 0, zr), V(sx * gx, 0, back), 0.003 * s, M.darkSteel, 8));
  }
  const yDown = -(yBow + yB / Math.cos(phi)) - 0.06 * s;
  pivot.add(rod(V(-gx, 0, back), V(gx, 0, back), 0.004 * s, M.darkSteel, 8));
  pivot.add(rod(V(0, 0, back), V(0, yDown, back), 0.004 * s, M.darkSteel, 8));
  pivot.add(rod(V(0, yDown, back), V(0, yDown, 0), 0.004 * s, M.darkSteel, 8));
  const hub = mesh(new THREE.CylinderGeometry(0.012 * s, 0.012 * s, 0.02 * s, 16), M.brass);
  hub.position.set(0, yDown, 0);
  pivot.add(hub);
  const servo = mesh(new THREE.BoxGeometry(0.05 * s, 0.035 * s, 0.04 * s), M.paintRed);
  servo.position.set(0, yDown - 0.028 * s, 0);
  servo.position.add(pivot.position); // el servo es fijo: cuelga del plano, no del yugo
  plane.add(servo);
  P.stand(g, inst, { M, zTop, L, base });
  return g;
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
      opens: [55, 62, 69, 76], K: 7, Ktop: 12, bowLen: 0.7, base: 0.92, s: 1.5, tilt: -0.18, yokeX: 0.16, decay: 0.45,
      wood: materials().varnish,
      stand(g, inst, { M, base }) {
        const foot = mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.04, 40), M.ebony);
        foot.position.y = 0.02;
        g.add(foot, rod(V(0, 0.04, -0.12), V(0, base + 0.25, -0.12), 0.025, M.brass, 16));
        g.add(rod(V(0, base + 0.25, -0.12), V(0, base + 0.25, 0.0), 0.015, M.brass, 12));
        const cradle = mesh(new THREE.TorusGeometry(0.06, 0.008, 8, 24, Math.PI), M.brass);
        cradle.position.set(0, base - 0.02, 0.05);
        cradle.rotation.set(Math.PI / 2, 0, Math.PI);
        g.add(cradle, rod(V(0, 0.04, -0.12), V(0, base - 0.02, 0.0), 0.012, M.brass, 12));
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
      opens: [36, 43, 50, 57], K: 7, Ktop: 12, bowLen: 0.73, base: 0.38, s: 1.5, tilt: -0.28, yokeX: 0.27, decay: 0.8,
      wood: materials().varnishDark,
      stand(g, inst, { M, base, zTop }) {
        // Pica al suelo y un soporte en la espalda
        g.add(rod(V(0, 0.01, 0.12), V(0, base + 0.02, zTop * 0.5 - 0.02), 0.008, M.chrome, 10));
        const plate = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.015, 24), M.rubber);
        plate.position.set(0, 0.0075, 0.12);
        g.add(plate);
        g.add(rod(V(0, 0, -0.45), V(0, base + 0.4, -0.12), 0.02, M.darkSteel, 12));
        const foot = mesh(new THREE.BoxGeometry(0.4, 0.03, 0.25), M.darkSteel);
        foot.position.set(0, 0.015, -0.45);
        g.add(foot);
      },
    });
  },
};
