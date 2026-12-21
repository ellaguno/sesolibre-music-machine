import * as THREE from 'three';
import { materials, mesh } from '../scene/materials.js';
import { rig } from '../rig/channels.js';

// Piezas neumáticas compartidas: manómetro de carátula y fuelle de cuero plegado.

const SWEEP = 4.4; // radianes que recorre la aguja de 0 al máximo (≈ 252°)
let cache = null;
function shared() {
  if (cache) return cache;
  // Carátula: fondo crema, escala de 0 a 10 con marcas mayores y menores, zona roja al final
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d'), C = S / 2;
  const grd = x.createRadialGradient(C, C * 0.8, S * 0.05, C, C, C);
  grd.addColorStop(0, '#fbf7ec'); grd.addColorStop(1, '#e6dcc4');
  x.fillStyle = grd; x.fillRect(0, 0, S, S);
  const ang = (v) => -Math.PI / 2 - SWEEP / 2 + SWEEP * v; // v ∈ [0,1], 0 abajo a la izquierda
  x.lineCap = 'butt';
  x.strokeStyle = '#b3261e'; x.lineWidth = S * 0.035;
  x.beginPath(); x.arc(C, C, S * 0.37, ang(0.8), ang(1)); x.stroke();
  x.strokeStyle = '#1c1a17'; x.lineWidth = S * 0.006;
  x.beginPath(); x.arc(C, C, S * 0.4, ang(0), ang(1)); x.stroke();
  for (let k = 0; k <= 50; k++) {
    const a = ang(k / 50), major = k % 5 === 0;
    const r0 = S * (major ? 0.33 : 0.36), r1 = S * 0.4;
    x.lineWidth = S * (major ? 0.012 : 0.005);
    x.beginPath(); x.moveTo(C + r0 * Math.cos(a), C + r0 * Math.sin(a)); x.lineTo(C + r1 * Math.cos(a), C + r1 * Math.sin(a)); x.stroke();
    if (major) {
      x.fillStyle = '#1c1a17'; x.font = `bold ${S * 0.07}px Georgia, serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(String(k / 5), C + S * 0.265 * Math.cos(a), C + S * 0.265 * Math.sin(a));
    }
  }
  x.font = `italic ${S * 0.05}px Georgia, serif`; x.fillStyle = '#3b352c';
  x.fillText('kg/cm²', C, C + S * 0.16);
  x.font = `${S * 0.036}px Georgia, serif`;
  x.fillText('PRESIÓN', C, C - S * 0.15);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cache = {
    dial: new THREE.MeshPhysicalMaterial({ name: 'Caratula', map: tex, roughness: 0.35, clearcoat: 0.6 }),
    glass: new THREE.MeshPhysicalMaterial({ name: 'Vidrio', color: 0xffffff, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.14, clearcoat: 1, depthWrite: false }),
    needle: new THREE.MeshPhysicalMaterial({ name: 'Aguja', color: 0x14120f, roughness: 0.4, metalness: 0.4 }),
  };
  return cache;
}

/**
 * Manómetro de carátula de radio R, mirando a +Z, con la conexión hacia abajo.
 * La aguja se anima con la actividad de la máquina (máximo: max notas a la vez).
 */
export function buildGauge({ R, name, max = 4, metal }) {
  const M = materials(), X = shared();
  const brass = metal ?? M.brass;
  const g = new THREE.Group();
  // Caja trasera y bisel torneado (de atrás hacia adelante en Y del perfil → Z del manómetro)
  const prof = [[0, -0.38], [0.96, -0.38], [1.0, -0.34], [1.0, -0.06], [1.1, -0.04], [1.16, 0.0], [1.15, 0.06], [1.06, 0.1], [1.0, 0.08], [0.98, 0.02], [0, 0.02]];
  const body = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r * R, y * R)), 48);
  body.rotateX(Math.PI / 2);
  g.add(mesh(body, brass));
  const face = mesh(new THREE.CircleGeometry(R * 0.98, 64), X.dial, name ? `${name}_caratula` : undefined);
  face.position.z = 0.025 * R;
  g.add(face);
  // Cristal abombado
  const dome = new THREE.SphereGeometry(R * 3, 48, 8, 0, Math.PI * 2, 0, Math.asin(1 / 3));
  dome.rotateX(Math.PI / 2);
  dome.translate(0, 0, 0.1 * R - R * 3 * Math.cos(Math.asin(1 / 3)) + 0.01 * R);
  const glass = mesh(dome, X.glass);
  glass.castShadow = false;
  glass.renderOrder = 2;
  g.add(glass);
  // Aguja: punta afilada, contrapeso redondo y tapón central
  const needle = new THREE.Group();
  if (name) needle.name = `${name}_aguja`;
  needle.position.z = 0.05 * R;
  const ns = new THREE.Shape();
  ns.moveTo(0, R * 0.8); ns.lineTo(R * 0.032, 0); ns.lineTo(R * 0.02, -R * 0.13); ns.lineTo(-R * 0.02, -R * 0.13); ns.lineTo(-R * 0.032, 0); ns.lineTo(0, R * 0.8);
  needle.add(mesh(new THREE.ExtrudeGeometry(ns, { depth: 0.012 * R, bevelEnabled: false }), X.needle));
  const cw = mesh(new THREE.CylinderGeometry(R * 0.075, R * 0.075, 0.012 * R, 24), X.needle);
  cw.rotation.x = Math.PI / 2;
  cw.position.set(0, -R * 0.17, 0.006 * R);
  needle.add(cw);
  const hub = mesh(new THREE.CylinderGeometry(R * 0.06, R * 0.07, R * 0.04, 20), brass);
  hub.rotation.x = Math.PI / 2;
  hub.position.z = 0.02 * R;
  needle.add(hub);
  rig(needle, 'actividad', 'rot.z', { reposo: SWEEP / 2, amp: -SWEEP, max });
  g.add(needle);
  // Conexión: caño, tuerca hexagonal y rosca abajo
  const stem = mesh(new THREE.CylinderGeometry(R * 0.12, R * 0.12, R * 0.5, 16), brass);
  stem.position.set(0, -R * 1.2, -0.18 * R);
  const nut = mesh(new THREE.CylinderGeometry(R * 0.22, R * 0.22, R * 0.16, 6), brass);
  nut.position.set(0, -R * 1.3, -0.18 * R);
  g.add(stem, nut);
  return { group: g, needle };
}

/**
 * Fuelle de depósito: dos tablas de madera unidas por cuero plegado en acordeón (pliegues
 * hacia adentro), esquineros de latón y dos pesas sobre la tapa. Base en y = 0.
 * Respira con la actividad: amp < 0 se vacía al sonar, amp > 0 se infla.
 */
export function buildBellows({ w, d, h, folds = 4, name, amp = -0.3, max = 3 }) {
  const M = materials();
  const g = new THREE.Group();
  if (name) g.name = name;
  const board = 0.028 * Math.max(1, w / 0.4) * 0.8;
  const rr = Math.min(w, d) * 0.08;
  // Tabla de abajo
  const roundRect = (W, D, r) => {
    const s = new THREE.Shape();
    s.moveTo(-W / 2 + r, -D / 2); s.lineTo(W / 2 - r, -D / 2); s.quadraticCurveTo(W / 2, -D / 2, W / 2, -D / 2 + r);
    s.lineTo(W / 2, D / 2 - r); s.quadraticCurveTo(W / 2, D / 2, W / 2 - r, D / 2); s.lineTo(-W / 2 + r, D / 2);
    s.quadraticCurveTo(-W / 2, D / 2, -W / 2, D / 2 - r); s.lineTo(-W / 2, -D / 2 + r); s.quadraticCurveTo(-W / 2, -D / 2, -W / 2 + r, -D / 2);
    return s;
  };
  const slab = (W, D, t) => {
    const ge = new THREE.ExtrudeGeometry(roundRect(W, D, rr), { depth: t - 0.006, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2 });
    ge.rotateX(-Math.PI / 2);
    ge.translate(0, 0.003, 0);
    return ge;
  };
  const bottom = mesh(slab(w + 0.04, d + 0.04, board), M.rosewood);
  g.add(bottom);
  // Cuero: anillos de rectángulo redondeado que entran y salen; las aristas de cada pliegue
  // llevan un filete de cartón (más claro) como en los fuelles de órgano
  const pleats = new THREE.Group();
  pleats.name = `${name || 'Fuelle'}_pliegues`;
  pleats.position.y = board;
  const H = h - 2 * board, n = folds * 2, depth = Math.min(w, d) * 0.12, seg = 10;
  const ringAt = (k) => {
    const inset = k % 2 ? depth : 0, W = w - 2 * inset, D = d - 2 * inset, r = Math.max(0.004, rr - inset * 0.5);
    const pts = roundRect(W, D, r).getSpacedPoints(4 * seg * 4);
    return pts.map((p) => new THREE.Vector3(p.x, (k / n) * H, p.y));
  };
  const rings = [];
  for (let k = 0; k <= n; k++) rings.push(ringAt(k));
  const pos = [];
  const tri = (a, b, c) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let k = 0; k < n; k++) {
    const A = rings[k], B = rings[k + 1], m = A.length;
    for (let j = 0; j < m; j++) { const j2 = (j + 1) % m; tri(A[j], B[j], A[j2]); tri(A[j2], B[j], B[j2]); }
  }
  const leatherGeo = new THREE.BufferGeometry();
  leatherGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // que las caras miren hacia afuera
  {
    const P = leatherGeo.attributes.position.array;
    const a = new THREE.Vector3(P[0], P[1], P[2]), b = new THREE.Vector3(P[3], P[4], P[5]), c = new THREE.Vector3(P[6], P[7], P[8]);
    const nrm = b.clone().sub(a).cross(c.clone().sub(a));
    const out = a.clone().setY(0);
    if (nrm.dot(out) < 0) for (let t = 0; t < P.length; t += 9) for (let q = 0; q < 3; q++) { const s = P[t + 3 + q]; P[t + 3 + q] = P[t + 6 + q]; P[t + 6 + q] = s; }
  }
  leatherGeo.computeVertexNormals();
  pleats.add(mesh(leatherGeo, M.leather, name ? `${name}_cuero` : undefined));
  for (let k = 0; k <= n; k += 2) {
    const ring = new THREE.CatmullRomCurve3(rings[k], true);
    const tube = mesh(new THREE.TubeGeometry(ring, rings[k].length, 0.0035, 5, true), M.leather);
    pleats.add(tube);
  }
  rig(pleats, 'actividad', 'scale.y', { amp, max });
  g.add(pleats);
  // Tapa: sube y baja con el cuero sin deformarse; esquineros de latón y dos pesas
  const lid = new THREE.Group();
  lid.name = `${name || 'Fuelle'}_tapa_mov`;
  lid.position.y = board + H;
  lid.add(mesh(slab(w + 0.04, d + 0.04, board), M.rosewood, name ? `${name}_tapa` : undefined));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    for (const yy of [board * 0.5]) {
      const cb = mesh(new THREE.BoxGeometry(0.03, board * 0.9, 0.03), M.brass);
      cb.position.set(sx * (w / 2 + 0.01), yy, sz * (d / 2 + 0.01));
      lid.add(cb);
    }
  }
  for (const sx of [-1, 1]) {
    const weight = mesh(new THREE.CylinderGeometry(w * 0.09, w * 0.09, board * 1.4, 24), M.castIron ?? M.darkSteel);
    weight.position.set(sx * w * 0.22, board + board * 0.7, 0);
    lid.add(weight);
  }
  rig(lid, 'actividad', 'pos.y', { amp: amp * H, max }); // desplazamiento desde su lugar de reposo
  g.add(lid);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cb = mesh(new THREE.BoxGeometry(0.03, board * 0.9, 0.03), M.brass);
    cb.position.set(sx * (w / 2 + 0.01), board * 0.5, sz * (d / 2 + 0.01));
    g.add(cb);
  }
  return g;
}
