import * as THREE from 'three';
import { WOODS, woodMaps, brushedMaps, cymbalMaps, coatedHeadMaps, plumageMaps } from './textures.js';

let cache = null;
// Madera: mapas de una especie con la veta proyectada por geometría (ver applyGrain).
function wood(name, species, extra = {}) {
  const m = woodMaps(WOODS[species]);
  const mat = new THREE.MeshPhysicalMaterial({ name, ...m, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 1, clearcoat: 0.6, clearcoatRoughness: 0.18, ...extra });
  mat.userData.grain = true;
  return mat;
}
export function materials() {
  if (cache) return cache;
  const br = brushedMaps();
  const metal = (name, color, rough, extra = {}) => new THREE.MeshPhysicalMaterial({ name, color, metalness: 1, roughness: rough * 2, roughnessMap: br.roughnessMap, normalMap: br.normalMap, normalScale: new THREE.Vector2(0.25, 0.25), ...extra });
  const cym = cymbalMaps();
  const head = coatedHeadMaps();
  const plum = plumageMaps();
  cache = {
    rosewood: wood('Palisandro', 'palisandro'),
    maple: wood('Arce', 'arce', { clearcoat: 0.4 }),
    spruce: wood('Abeto', 'abeto', { clearcoat: 0.8 }),
    ebony: wood('Ebano', 'ebano', { clearcoat: 0.7 }),
    walnut: wood('Nogal', 'nogal', { clearcoat: 0.5 }),
    // Barniz de violín: arce flameado teñido, con capa de laca brillante
    varnish: wood('Barniz', 'arceFlameado', { color: 0xa04a1e, clearcoat: 1, clearcoatRoughness: 0.08 }),
    varnishDark: wood('BarnizOscuro', 'arceFlameado', { color: 0x8a3c1c, clearcoat: 1, clearcoatRoughness: 0.08 }),
    brass: metal('Laton', 0xd4a656, 0.14),
    copper: metal('Cobre', 0xc77b53, 0.16),
    steel: metal('Acero', 0xc9ccd1, 0.15),
    chrome: new THREE.MeshPhysicalMaterial({ name: 'Cromo', color: 0xf2f2f2, metalness: 1, roughness: 0.06 }),
    darkSteel: metal('AceroOscuro', 0x3a3d42, 0.25, { metalness: 0.9 }),
    paint: new THREE.MeshPhysicalMaterial({ name: 'PinturaVerde', color: 0x1f3b36, metalness: 0.2, roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.35 }),
    paintRed: new THREE.MeshPhysicalMaterial({ name: 'PinturaRoja', color: 0x7a1f1a, metalness: 0.2, roughness: 0.45, clearcoat: 0.7, clearcoatRoughness: 0.2 }),
    // Acabado de batería: laca con escamas metálicas
    sparkle: new THREE.MeshPhysicalMaterial({ name: 'LacaBateria', color: 0x6e1712, metalness: 0.55, roughness: 0.35, roughnessMap: br.roughnessMap, clearcoat: 1, clearcoatRoughness: 0.05 }),
    rubber: new THREE.MeshStandardMaterial({ name: 'Goma', color: 0x1a1a1a, roughness: 0.85 }),
    yarn: new THREE.MeshStandardMaterial({ name: 'Estambre', color: 0xb8402c, roughness: 0.95 }),
    felt: new THREE.MeshStandardMaterial({ name: 'Fieltro', color: 0xe8e0cc, roughness: 1 }),
    skin: new THREE.MeshPhysicalMaterial({ name: 'Parche', ...head, roughness: 1, normalScale: new THREE.Vector2(0.4, 0.4), sheen: 0.3, sheenRoughness: 0.7, side: THREE.DoubleSide }),
    clearHead: new THREE.MeshPhysicalMaterial({ name: 'ParcheTransparente', color: 0xf4f1ea, roughness: 0.15, transmission: 0.75, thickness: 0.002, side: THREE.DoubleSide }),
    cymbal: new THREE.MeshPhysicalMaterial({ name: 'Bronce', map: cym.map, roughnessMap: cym.roughnessMap, normalMap: cym.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), metalness: 1, roughness: 1, side: THREE.DoubleSide }),
    string: new THREE.MeshPhysicalMaterial({ name: 'Cuerda', color: 0xd8c08a, metalness: 1, roughness: 0.25 }),
    floor: new THREE.MeshPhysicalMaterial({ name: 'Piso', color: 0x0b0c0e, roughness: 0.55, metalness: 0.0, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 0.12 }),
    silver: metal('Plata', 0xdfe3e8, 0.09),
    hair: new THREE.MeshStandardMaterial({ name: 'Crin', color: 0xf3ecd8, roughness: 0.9 }),
    leather: new THREE.MeshStandardMaterial({ name: 'Cuero', color: 0x5a3622, roughness: 0.75 }),
    feather: new THREE.MeshPhysicalMaterial({ name: 'Plumaje', ...plum, roughness: 1, normalScale: new THREE.Vector2(0.5, 0.5), iridescence: 0.25, iridescenceIOR: 1.6, sheen: 0.25, sheenColor: 0x223344 }),
    beak: new THREE.MeshPhysicalMaterial({ name: 'Pico', color: 0xe8a012, roughness: 0.35, clearcoat: 0.6 }),
    birdLeg: new THREE.MeshPhysicalMaterial({ name: 'PataAve', color: 0x3b2a20, roughness: 0.6 }),
    eye: new THREE.MeshPhysicalMaterial({ name: 'Ojo', color: 0x050505, roughness: 0.02, clearcoat: 1 }),
    glass: new THREE.MeshPhysicalMaterial({ name: 'Vidrio', color: 0xffffff, roughness: 0.05, transmission: 0.9, thickness: 0.01 }),
    enamel: new THREE.MeshPhysicalMaterial({ name: 'Esmalte', color: 0xf2efe6, roughness: 0.25, clearcoat: 1 }),
    ivory: new THREE.MeshPhysicalMaterial({ name: 'Marfil', color: 0xf4efe2, roughness: 0.22, clearcoat: 0.6 }),
    keyBlack: new THREE.MeshPhysicalMaterial({ name: 'TeclaNegra', color: 0x0d0d0f, roughness: 0.25, clearcoat: 0.8 }),
    castIron: new THREE.MeshPhysicalMaterial({ name: 'Arpa', color: 0xb8923e, metalness: 0.85, roughness: 0.42, roughnessMap: br.roughnessMap }),
  };
  cache.brassOpen = twoSided(cache.brass);
  return cache;
}

// Variante de doble cara (para tubos abiertos, campanas, platillos), sin tocar el material original.
const sided = new Map();
export function twoSided(mat) {
  if (!sided.has(mat)) { const m = mat.clone(); m.side = THREE.DoubleSide; m.name = mat.name + '2C'; sided.set(mat, m); }
  return sided.get(mat);
}

// Ayudas de geometría.
export function mesh(geo, mat, name) {
  if (mat?.userData?.grain) applyGrain(geo);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true;
  if (name) m.name = name;
  return m;
}

// Cilindro entre dos puntos.
export function rod(a, b, r, mat, seg = 16) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

export function roundedBox(w, h, d, r = 0.01, seg = 3) {
  // Caja con aristas redondeadas sin depender de addons.
  const shape = new THREE.Shape();
  const x = -w / 2, y = -d / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y); shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + d - r); shape.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  shape.lineTo(x + r, y + d); shape.quadraticCurveTo(x, y + d, x, y + d - r);
  shape.lineTo(x, y + r); shape.quadraticCurveTo(x, y, x + r, y);
  const bev = Math.min(r, h / 3);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: h - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev * 0.8, bevelSegments: seg, curveSegments: seg });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -h / 2 + bev, 0);
  geo.computeVertexNormals();
  // UV a lo largo de la barra para la veta
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getZ(i) / d + 0.5 + pos.getY(i) * 2);
  return geo;
}

// Proyección de veta: UV en metros, con la veta a lo largo del eje más largo de la pieza.
// Cada cara se proyecta según su normal dominante (como una caja), y cada geometría recibe un
// desplazamiento propio para que dos tablas iguales no muestren la misma veta.
export const WOOD_TILE = [0.6, 0.15]; // metros que cubre un tile de textura (a lo largo, a través)
export function applyGrain(geo) {
  if (geo.userData.grain) return;
  geo.userData.grain = true;
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  if (!pos || !nor) return;
  geo.computeBoundingBox();
  const size = new THREE.Vector3();
  geo.boundingBox.getSize(size);
  const axes = ['x', 'y', 'z'];
  const along = axes.reduce((a, b) => (size[b] > size[a] ? b : a));
  let h = 0;
  for (const ch of geo.uuid) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const ou = (h % 997) / 997, ov = ((h >>> 10) % 991) / 991;
  const uv = new Float32Array(pos.count * 2);
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i); n.fromBufferAttribute(nor, i);
    const an = { x: Math.abs(n.x), y: Math.abs(n.y), z: Math.abs(n.z) };
    const dom = axes.reduce((a, b) => (an[b] > an[a] ? b : a));
    let a1, a2;
    if (dom !== along) { a1 = along; a2 = axes.find((k) => k !== along && k !== dom); }
    else { const rest = axes.filter((k) => k !== dom); a1 = rest[0]; a2 = rest[1]; } // testa
    uv[i * 2] = p[a1] / WOOD_TILE[0] + ou;
    uv[i * 2 + 1] = p[a2] / WOOD_TILE[1] + ov;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
