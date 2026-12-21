import * as THREE from 'three';

// Contornos de caja de resonancia: pares (altura relativa 0..1, medio ancho relativo al largo).
export const PERFIL_VIOLIN = [
  [0, 0.06], [0.02, 0.2], [0.07, 0.27], [0.16, 0.295], [0.26, 0.28], [0.33, 0.25], [0.36, 0.17],
  [0.42, 0.13], [0.5, 0.125], [0.57, 0.15], [0.61, 0.215], [0.69, 0.23], [0.8, 0.215], [0.9, 0.16], [0.97, 0.09], [1, 0.03],
];
export const PERFIL_GUITARRA = [
  [0, 0.12], [0.03, 0.24], [0.1, 0.31], [0.2, 0.335], [0.32, 0.31], [0.44, 0.245], [0.52, 0.225],
  [0.6, 0.245], [0.72, 0.27], [0.83, 0.255], [0.92, 0.2], [0.98, 0.11], [1, 0.05],
];

// Contorno suave y simétrico, en el plano XY, de y = 0 a y = L.
export function outlineShape(L, perfil, segs = 80) {
  const right = new THREE.CatmullRomCurve3(perfil.map(([y, w]) => new THREE.Vector3(w * L, y * L, 0)), false, 'centripetal').getPoints(segs);
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  for (const p of right) shape.lineTo(p.x, p.y);
  shape.lineTo(0, L);
  for (let i = right.length - 1; i >= 0; i--) shape.lineTo(-right[i].x, right[i].y);
  shape.lineTo(0, 0);
  return shape;
}

// Caja abombada: extrusión con bisel (el bisel hace la curvatura de tapa y fondo).
export function bodyGeo(L, perfil, ribs, arch) {
  const g = new THREE.ExtrudeGeometry(outlineShape(L, perfil), {
    depth: ribs, bevelEnabled: true, bevelThickness: arch, bevelSize: arch * 0.7, bevelSegments: 5, curveSegments: 4,
  });
  g.translate(0, 0, arch);
  return g; // de z = 0 (fondo) a z = ribs + 2·arch (tapa)
}

// Efe (f-hole) del lado derecho (x hacia afuera, y hacia el mástil), de alto h: ojo de arriba
// chico que mira hacia el centro, ojo de abajo más grande hacia afuera, tallo en S que se
// ensancha al medio y las dos muescas a la altura del puente. side = −1 la refleja (lado izquierdo).
export function fHoleGeo(h, side = 1) {
  const pts = [[-0.12, 0.465], [-0.05, 0.475], [0.0, 0.42], [0.012, 0.25], [0.0, 0.05], [-0.01, -0.12], [0.01, -0.32], [0.075, -0.445], [0.16, -0.47]]
    .map(([x, y]) => new THREE.Vector3(x * h, y * h, 0));
  const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const n = 60, L = [], R = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = c.getPointAt(t), tg = c.getTangentAt(t);
    const w = h * (0.008 + 0.034 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.08) / 0.84))), 1.4));
    const nx = -tg.y, ny = tg.x;
    L.push(new THREE.Vector2(p.x + nx * w, p.y + ny * w));
    R.push(new THREE.Vector2(p.x - nx * w, p.y - ny * w));
  }
  const shapes = [new THREE.Shape([...L, ...R.reverse()])];
  const eye = (x, y, r) => { const e = new THREE.Shape(); e.absarc(x * h, y * h, r * h, 0, Math.PI * 2, false); return e; };
  shapes.push(eye(-0.12, 0.465, 0.042), eye(0.16, -0.47, 0.058));
  // Muescas: dos cortes finos a los lados del tallo, a la mitad (donde va el puente)
  const mid = c.getPointAt(0.5), tg = c.getTangentAt(0.5), nx = -tg.y, ny = tg.x;
  for (const sg of [-1, 1]) {
    const base = new THREE.Vector2(mid.x + sg * nx * h * 0.03, mid.y + sg * ny * h * 0.03);
    const tip = new THREE.Vector2(mid.x + sg * nx * h * 0.085, mid.y + sg * ny * h * 0.085);
    const half = new THREE.Vector2(tg.x, tg.y).multiplyScalar(h * 0.008);
    shapes.push(new THREE.Shape([base.clone().add(half), tip, base.clone().sub(half)]));
  }
  if (side < 0) for (const sh of shapes) {
    // reflejar en x manteniendo el sentido del contorno
    const p = sh.getPoints(48).map((q) => new THREE.Vector2(-q.x, q.y)).reverse();
    sh.curves = []; sh.setFromPoints(p);
  }
  return new THREE.ShapeGeometry(shapes, 24);
}
