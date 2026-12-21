import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mesh } from '../scene/materials.js';

// Cabeza de un instrumento de arco: clavijero abierto, voluta en espiral y clavijas.
// Coordenadas del "plano de las cuerdas" de arco.js: X a lo ancho, Y a lo largo de las cuerdas
// (hacia la voluta), Z hacia arriba (las cuerdas). El origen es la cejuela a la altura de las cuerdas.

const TAU = Math.PI * 2;

// Una vuelta de la espiral como sólido: entre el borde exterior r(θ) y el interior r(θ + 2π)
// (la vuelta siguiente), con un ancho en X que puede cambiar a lo largo (w(θ)).
function spiralBand({ C, r, th0, th1, w, phi0, n = 48, x = null, rOut = null, rIn = null, slope = 1 }) {
  const P = (th, rad, x) => new THREE.Vector3(x, C.y + rad * Math.cos(phi0 + th), C.z + rad * Math.sin(phi0 + th));
  const ring = [];
  for (let i = 0; i <= n; i++) {
    const th = th0 + ((th1 - th0) * i) / n;
    const [xa, xb] = x ? x(th) : [-w(th) / 2, w(th) / 2];
    const ro = rOut ? rOut(th) : r(th), ri = rIn ? rIn(th) : r(th + TAU);
    ring.push({ op: P(th, ro, xb), om: P(th, ro, xa), ip: P(th, ri, xb * slope), im: P(th, ri, xa * slope) }); // slope < 1: el costado baja hacia el ojo
  }
  // Cada cara por separado: normales suaves a lo largo de la espiral, aristas vivas entre caras.
  const strip = (a, b, flip) => {
    const pos = [], idx = [];
    ring.forEach((q) => pos.push(...q[a].toArray(), ...q[b].toArray()));
    for (let i = 0; i < n; i++) {
      const k = i * 2;
      if (flip) idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      else idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const cap = (q, flip) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...q.op.toArray(), ...q.om.toArray(), ...q.ip.toArray(), ...q.im.toArray()], 3));
    g.setIndex(flip ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2]);
    g.computeVertexNormals();
    return g;
  };
  // Que cada cara mire hacia afuera del sólido: se revisa el primer triángulo contra la dirección esperada.
  const radial = (q) => new THREE.Vector3(0, q.op.y - C.y, q.op.z - C.z).normalize();
  const tangent = (i) => ring[Math.min(n, i + 1)].op.clone().sub(ring[Math.max(0, i - 1)].op).normalize();
  const want = [radial(ring[1]), radial(ring[1]).negate(), new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), tangent(0).negate(), tangent(n)];
  const raw = [strip('om', 'op', false), strip('im', 'ip', true), strip('op', 'ip', false), strip('om', 'im', true), cap(ring[0], false), cap(ring[n], true)];
  const parts = raw.map((g, j) => {
    const ix = g.index.array, pa = g.attributes.position;
    const v = (k) => new THREE.Vector3().fromBufferAttribute(pa, ix[k]);
    const nrm = v(1).sub(v(0)).cross(v(2).sub(v(0)));
    if (nrm.dot(want[j]) < 0) { for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } g.computeVertexNormals(); }
    return g;
  });
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
}

/**
 * opts: { wNut (ancho del mango en la cejuela), depth (alto del clavijero, del fondo del mango a
 * las cuerdas), tilt (ángulo hacia atrás), nStr, wood, ebony, strMat(i), strX(i) (X de la cuerda
 * en la cejuela), name }.
 * Devuelve { head (grupo), pegPoint(i) (dónde se enrolla la cuerda i, en coordenadas del plano) }.
 */
export function buildHead({ wNut, depth: dP, tilt = 0.3, nStr = 4, wood, ebony, name }) {
  const head = new THREE.Group();
  head.name = `${name}_cabeza`;
  head.rotation.x = -tilt;
  const lP = 2.2 * dP;                    // largo del clavijero
  const R0 = 0.76 * dP;                   // radio exterior de la voluta: sobresale del clavijero
  const w0 = wNut, w1 = 0.82 * wNut;      // ancho del clavijero en la cejuela y al final
  const t = 0.16 * w0, tb = 0.18 * dP;    // grueso de paredes y fondo
  const taper = (y) => 1 - (1 - w1 / w0) * Math.min(1, Math.max(0, y / lP));

  // Clavijero: canal en U, abierto arriba, que se angosta hacia la voluta
  const sh = new THREE.Shape();
  sh.moveTo(-w0 / 2, -dP); sh.lineTo(w0 / 2, -dP); sh.lineTo(w0 / 2, 0); sh.lineTo(w0 / 2 - t, 0);
  sh.lineTo(w0 / 2 - t, -dP + tb); sh.lineTo(-w0 / 2 + t, -dP + tb); sh.lineTo(-w0 / 2 + t, 0); sh.lineTo(-w0 / 2, 0); sh.lineTo(-w0 / 2, -dP);
  const box = new THREE.ExtrudeGeometry(sh, { depth: lP, bevelEnabled: true, bevelThickness: 0.06 * t, bevelSize: 0.06 * t, bevelSegments: 2, steps: 8 });
  // (x, y, z) del perfil → (−x, z, y): sin espejar (determinante +1), así las caras no quedan al revés
  box.applyMatrix4(new THREE.Matrix4().set(-1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1));
  const p = box.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), u = Math.min(1, Math.max(0, y / lP));
    p.setX(i, p.getX(i) * taper(y));
    // Los cachetes bajan hacia la voluta
    if (p.getZ(i) > -dP / 2) p.setZ(i, p.getZ(i) - 0.18 * dP * u * u);
  }
  box.computeVertexNormals();
  head.add(mesh(box, wood, `${name}_clavijero`));

  // Voluta: espiral logarítmica de 2¼ vueltas que arranca del fondo del clavijero, sube por el
  // frente y se enrosca hacia atrás. Cada vuelta interior queda un poco más hundida (más angosta)
  // y el ojo del centro sobresale apenas, como en una voluta tallada.
  const C = new THREE.Vector3(0, lP, -dP + R0);
  const turns = 2.25, k = Math.log(1 / 0.22) / (turns * TAU);
  const r = (th) => R0 * Math.exp(-k * th);
  const phi0 = -Math.PI / 2;
  const smooth = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
  // Vuelta exterior con estrías: núcleo un poco hundido, dos bordes y un lomo central a ras.
  const W0 = (th) => w1 * (1 + 0.22 * smooth(0, 0.7 * Math.PI, th));
  const sh0 = (th) => r(th) * 0.93;
  const shell = (fa, fb) => ({ C, r, phi0, th0: 0, th1: TAU, n: 72, rOut: r, rIn: (th) => r(th) * 0.88, x: (th) => [fa * W0(th) / 2, fb * W0(th) / 2] });
  const bands = [
    spiralBand({ C, r, phi0, th0: 0, th1: TAU, w: W0, rOut: sh0, n: 72, slope: 0.8 }),
    spiralBand(shell(-1, -0.74)), spiralBand(shell(0.74, 1)), spiralBand(shell(-0.24, 0.24)),
    // Cada vuelta interior, más angosta: desde el costado se ve el escalón de la espiral
    spiralBand({ C, r, phi0, th0: TAU, th1: 2 * TAU, w: () => w1 * 0.95, n: 56, slope: 0.78 }),
    spiralBand({ C, r, phi0, th0: 2 * TAU, th1: turns * TAU, w: () => w1 * 0.72, n: 20, slope: 0.8 }),
  ];
  head.add(mesh(mergeGeometries(bands), wood, `${name}_voluta`));
  const eyeR = r(turns * TAU) * 1.15;
  const eye = new THREE.CylinderGeometry(eyeR, eyeR, w1 * 0.8, 24);
  eye.rotateZ(Math.PI / 2);
  eye.translate(0, C.y, C.z);
  head.add(mesh(eye, wood, `${name}_ojo`));

  // Cejuela de ébano
  const nut = mesh(new THREE.BoxGeometry(w0 * 1.02, 0.12 * dP, 0.22 * dP), ebony, `${name}_cejuela`);
  nut.position.set(0, -0.04 * dP, -0.11 * dP + 0.004 * dP);
  head.add(nut);

  // Clavijas: dos por lado, alternadas (las graves del lado de las cuerdas graves). Orden desde la
  // cejuela como en un violín: 2ª, 3ª, 1ª, 4ª cuerda.
  const order = nStr === 4 ? [1, 2, 0, 3] : Array.from({ length: nStr }, (_, i) => i);
  const zPeg = -0.48 * dP;
  const pegY = {};
  order.forEach((i, j) => { pegY[i] = lP * (0.2 + (0.62 * j) / Math.max(1, nStr - 1)); });
  const shaftR = 0.085 * dP;
  for (let i = 0; i < nStr; i++) {
    const side = i < nStr / 2 ? -1 : 1;   // cuerdas graves (X negativa) a la izquierda
    const y = pegY[i], wy = w0 * taper(y);
    const peg = new THREE.Group();
    peg.name = `${name}_clavija_${i}`;
    peg.position.set(0, y, zPeg);
    // Espiga cónica que cruza el clavijero y asoma del otro lado
    const shaft = new THREE.CylinderGeometry(shaftR * 0.7, shaftR * 1.15, wy * 1.25, 14);
    shaft.rotateZ(side * Math.PI / 2);
    peg.add(mesh(shaft, ebony));
    // Collar y cabeza (pala ovalada para el pulgar, con un botón al final)
    const collar = new THREE.CylinderGeometry(shaftR * 1.9, shaftR * 1.6, 0.09 * dP, 18);
    collar.rotateZ(Math.PI / 2);
    collar.translate(side * (wy / 2 + 0.07 * dP), 0, 0);
    peg.add(mesh(collar, ebony));
    const neckP = new THREE.CylinderGeometry(shaftR * 1.1, shaftR * 1.4, 0.1 * dP, 14);
    neckP.rotateZ(Math.PI / 2);
    neckP.translate(side * (wy / 2 + 0.16 * dP), 0, 0);
    peg.add(mesh(neckP, ebony));
    // Pala: óvalo plano cuyas caras miran a lo largo del instrumento
    const thumb = new THREE.SphereGeometry(1, 24, 16);
    thumb.scale(0.2 * dP, 0.075 * dP, 0.27 * dP);
    thumb.translate(side * (wy / 2 + 0.34 * dP), 0, 0);
    peg.add(mesh(thumb, ebony));
    const knob = new THREE.SphereGeometry(shaftR * 0.95, 14, 10);
    knob.translate(side * (wy / 2 + 0.55 * dP), 0, 0);
    peg.add(mesh(knob, ebony));
    head.add(peg);
  }
  // Punto donde se enrolla cada cuerda (sobre la espiga, cerca del lado de su cuerda), en el plano
  const pegPoint = (i, x) => { head.updateMatrix(); return new THREE.Vector3(x * 0.7, pegY[i], zPeg + shaftR).applyMatrix4(head.matrix); };
  return { head, pegPoint, lP, R0 };
}
