import * as THREE from 'three';
import { mesh } from '../scene/materials.js';

// Piezas de mueble compartidas por varias máquinas.
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// Torneado: perfil de [radio, altura]. Se recorre siempre de abajo hacia arriba, porque al revés las
// caras quedarían mirando hacia adentro.
export const lathe = (prof, seg = 48) => {
  const p = prof[0][1] > prof[prof.length - 1][1] ? [...prof].reverse() : prof;
  return new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), seg);
};

/**
 * Tres patas en ese con bolas de latón y el remate bajo la columna. La columna va en el eje y
 * debe medir unos 0.056 m de radio entre y = 0.19 y 0.27, donde se ensamblan las patas.
 */
export function buildTripode(M, wood, name) {
  const g = new THREE.Group();
  g.name = `${name}_tripode`;
  g.add(mesh(lathe([[0, 0.105], [0.008, 0.11], [0.014, 0.122], [0.008, 0.134], [0.02, 0.142], [0.022, 0.152], [0, 0.152]], 24), M.brass));
  // Pata: tubo que se adelgaza hacia el pie, más alto que ancho en el arranque
  const path = new THREE.CatmullRomCurve3([V(0.035, 0.235, 0), V(0.085, 0.24, 0), V(0.14, 0.17, 0), V(0.185, 0.075, 0), V(0.235, 0.035, 0), V(0.262, 0.045, 0)]);
  const nT = 40, nR = 14, leg = new THREE.TubeGeometry(path, nT, 1, nR), P = leg.attributes.position;
  for (let i = 0; i <= nT; i++) {
    const u = i / nT, c = path.getPointAt(u), hgt = 0.03 - 0.018 * u, wid = 0.019 - 0.008 * u;
    for (let j = 0; j <= nR; j++) {
      const k = i * (nR + 1) + j;
      P.setXYZ(k, c.x + (P.getX(k) - c.x) * hgt, c.y + (P.getY(k) - c.y) * hgt, (P.getZ(k) - c.z) * wid);
    }
  }
  leg.computeVertexNormals();
  for (let k = 0; k < 3; k++) {
    const one = new THREE.Group();
    one.rotation.y = -Math.PI / 2 + (k * Math.PI * 2) / 3; // una pata al frente
    one.add(mesh(leg.clone(), wood, `${name}_pata_${k}`));
    const ball = mesh(new THREE.SphereGeometry(0.02, 24, 16), M.brass);
    ball.position.set(0.24, 0.02, 0);
    const cap = mesh(new THREE.SphereGeometry(0.0135, 20, 14), M.brass);
    cap.position.set(0.262, 0.045, 0);
    one.add(ball, cap);
    g.add(one);
  }
  return g;
}
