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

// Efe (f-hole) estilizada como ranura delgada en forma de S.
export function fHoleGeo(h, w) {
  const c = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-w, -h / 2, 0), new THREE.Vector3(-w * 0.2, -h * 0.25, 0), new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(w * 0.2, h * 0.25, 0), new THREE.Vector3(w, h / 2, 0),
  ]);
  return new THREE.TubeGeometry(c, 24, h * 0.035, 6);
}
