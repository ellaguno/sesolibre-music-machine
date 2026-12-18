import * as THREE from 'three';

// Texturas procedurales en canvas (se exportan en el GLB como PNG).
function canvasTex(w, h, draw, { srgb = true, repeat = [1, 1] } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(...repeat);
  tex.anisotropy = 8;
  return tex;
}

// Ruido barato y determinista.
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function woodTexture(base = [118, 58, 32], seed = 7) {
  return canvasTex(512, 128, (g, w, h) => {
    const r = rng(seed);
    const img = g.createImageData(w, h);
    const phases = Array.from({ length: 6 }, () => r() * 10);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = y / h * 18 + Math.sin(x / w * 6 + phases[0]) * 1.5 + Math.sin(x / w * 23 + phases[1]) * 0.35 + Math.sin(y / h * 3 + x / w * 2 + phases[2]) * 0.8;
        const ring = 0.5 + 0.5 * Math.sin(v * Math.PI);
        const fine = (Math.sin(x * 0.9 + y * 7.3 + phases[3]) * 0.5 + 0.5) * 0.08;
        const k = 0.72 + ring * 0.28 - fine;
        const i = (y * w + x) * 4;
        img.data[i] = base[0] * k; img.data[i + 1] = base[1] * k; img.data[i + 2] = base[2] * k; img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  });
}

function brushedTexture(seed = 3) {
  return canvasTex(256, 256, (g, w, h) => {
    const r = rng(seed);
    g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      const y = r() * h, l = 20 + r() * 120, x = r() * w, c = 100 + r() * 60;
      g.strokeStyle = `rgba(${c},${c},${c},0.35)`; g.lineWidth = 0.6;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y); g.stroke();
    }
  }, { srgb: false, repeat: [2, 2] });
}

let cache = null;
export function materials() {
  if (cache) return cache;
  const brushed = brushedTexture();
  cache = {
    rosewood: new THREE.MeshPhysicalMaterial({ name: 'Palisandro', map: woodTexture([120, 52, 30], 11), roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25 }),
    maple: new THREE.MeshPhysicalMaterial({ name: 'Arce', map: woodTexture([196, 150, 98], 5), roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
    brass: new THREE.MeshPhysicalMaterial({ name: 'Laton', color: 0xd4a656, metalness: 1, roughness: 0.28, roughnessMap: brushed }),
    copper: new THREE.MeshPhysicalMaterial({ name: 'Cobre', color: 0xc77b53, metalness: 1, roughness: 0.32, roughnessMap: brushed }),
    steel: new THREE.MeshPhysicalMaterial({ name: 'Acero', color: 0xc9ccd1, metalness: 1, roughness: 0.3, roughnessMap: brushed }),
    chrome: new THREE.MeshPhysicalMaterial({ name: 'Cromo', color: 0xf2f2f2, metalness: 1, roughness: 0.08 }),
    darkSteel: new THREE.MeshPhysicalMaterial({ name: 'AceroOscuro', color: 0x3a3d42, metalness: 0.9, roughness: 0.45, roughnessMap: brushed }),
    paint: new THREE.MeshPhysicalMaterial({ name: 'PinturaVerde', color: 0x1f3b36, metalness: 0.2, roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.35 }),
    paintRed: new THREE.MeshPhysicalMaterial({ name: 'PinturaRoja', color: 0x7a1f1a, metalness: 0.2, roughness: 0.45, clearcoat: 0.7, clearcoatRoughness: 0.2 }),
    rubber: new THREE.MeshStandardMaterial({ name: 'Goma', color: 0x1a1a1a, roughness: 0.85 }),
    yarn: new THREE.MeshStandardMaterial({ name: 'Estambre', color: 0xb8402c, roughness: 0.95 }),
    felt: new THREE.MeshStandardMaterial({ name: 'Fieltro', color: 0xe8e0cc, roughness: 1 }),
    skin: new THREE.MeshPhysicalMaterial({ name: 'Parche', color: 0xece4d2, roughness: 0.6, sheen: 0.4, sheenRoughness: 0.6 }),
    cymbal: new THREE.MeshPhysicalMaterial({ name: 'Bronce', color: 0xc9a14a, metalness: 1, roughness: 0.22, roughnessMap: brushed }),
    string: new THREE.MeshPhysicalMaterial({ name: 'Cuerda', color: 0xd8c08a, metalness: 1, roughness: 0.25 }),
    floor: new THREE.MeshPhysicalMaterial({ name: 'Piso', color: 0x0b0c0e, roughness: 0.55, metalness: 0.0, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 0.12 }),
    ebony: new THREE.MeshPhysicalMaterial({ name: 'Ebano', color: 0x15110f, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.2 }),
    silver: new THREE.MeshPhysicalMaterial({ name: 'Plata', color: 0xdfe3e8, metalness: 1, roughness: 0.18 }),
    hair: new THREE.MeshStandardMaterial({ name: 'Crin', color: 0xf3ecd8, roughness: 0.9 }),
    leather: new THREE.MeshStandardMaterial({ name: 'Cuero', color: 0x5a3622, roughness: 0.75 }),
    feather: new THREE.MeshPhysicalMaterial({ name: 'Plumaje', color: 0xb98a3c, metalness: 0.85, roughness: 0.35, iridescence: 0.4 }),
    glass: new THREE.MeshPhysicalMaterial({ name: 'Vidrio', color: 0xffffff, roughness: 0.05, transmission: 0.9, thickness: 0.01 }),
    enamel: new THREE.MeshPhysicalMaterial({ name: 'Esmalte', color: 0xf2efe6, roughness: 0.25, clearcoat: 1 }),
    varnish: new THREE.MeshPhysicalMaterial({ name: 'Barniz', color: 0x8c3b12, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.15, sheen: 0.4, sheenColor: 0xd27a2c }),
    varnishDark: new THREE.MeshPhysicalMaterial({ name: 'BarnizOscuro', color: 0x5a220c, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.15, sheen: 0.4, sheenColor: 0xb0562a }),
    spruce: new THREE.MeshPhysicalMaterial({ name: 'Abeto', map: woodTexture([222, 186, 128], 3), roughness: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.2 }),
    ivory: new THREE.MeshPhysicalMaterial({ name: 'Marfil', color: 0xf4efe2, roughness: 0.22, clearcoat: 0.6 }),
    keyBlack: new THREE.MeshPhysicalMaterial({ name: 'TeclaNegra', color: 0x0d0d0f, roughness: 0.25, clearcoat: 0.8 }),
    castIron: new THREE.MeshPhysicalMaterial({ name: 'Arpa', color: 0xb8923e, metalness: 0.85, roughness: 0.42 }),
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
