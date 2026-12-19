import * as THREE from 'three';

// Nieve que cae: cada copo es una función pura del tiempo (cae a su velocidad, se mece y al
// llegar al piso vuelve a empezar arriba), así que se puede saltar a cualquier instante y
// Blender recibe exactamente los mismos copos (meta.json → nieve) para armarlos con Geometry Nodes.
//   y = base + alto · frac(p − t·v/alto)
//   x = x0 + a · sin(w·t + f)      z = z0 + a · cos(0.7·w·t + f)
const ALTO = 10;
const BOX = { x: [-13, 13], z: [-13, 10] };

function flakeSprite() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * opts: { base (altura del piso), densidad (1 ≈ 8000 copos), time: () => t }.
 * Devuelve { group, meta(), dispose() }.
 */
export function createSnow({ base = 0, densidad = 1, time }) {
  const n = Math.round(8000 * densidad);
  let s = 12345;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const F = { x: [], z: [], p: [], v: [], a: [], w: [], f: [], r: [] };
  for (let i = 0; i < n; i++) {
    F.x.push(BOX.x[0] + rnd() * (BOX.x[1] - BOX.x[0]));
    F.z.push(BOX.z[0] + rnd() * (BOX.z[1] - BOX.z[0]));
    F.p.push(rnd());
    F.v.push(0.45 + rnd() * 0.6);          // m/s: copos grandes y lentos
    F.a.push(0.05 + rnd() * 0.25);         // vaivén
    F.w.push(0.6 + rnd() * 1.4);
    F.f.push(rnd() * Math.PI * 2);
    F.r.push(rnd() < 0.3 ? 1 : 0);         // 30 % copos grandes
  }
  const group = new THREE.Group();
  group.name = 'Nieve';
  group.userData.noExport = true;
  const sprite = flakeSprite();
  const sets = [0, 1].map((big) => {
    const idx = [];
    for (let i = 0; i < n; i++) if (F.r[i] === big) idx.push(i);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(idx.length * 3), 3));
    const mat = new THREE.PointsMaterial({ name: 'Nieve', map: sprite, size: big ? 0.13 : 0.07, sizeAttenuation: true, color: 0xeef3fa, transparent: true, opacity: 0.9, depthWrite: false, alphaTest: 0.01 });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    let last = NaN;
    // Se actualiza justo antes de dibujarse, con el tiempo de la obra en ese momento
    pts.onBeforeRender = () => {
      const t = time();
      if (t === last) return;
      last = t;
      const a = geo.attributes.position.array;
      for (let k = 0; k < idx.length; k++) {
        const i = idx[k];
        const fr = F.p[i] - (t * F.v[i]) / ALTO;
        a[k * 3] = F.x[i] + F.a[i] * Math.sin(F.w[i] * t + F.f[i]);
        a[k * 3 + 1] = base + ALTO * (fr - Math.floor(fr));
        a[k * 3 + 2] = F.z[i] + F.a[i] * Math.cos(0.7 * F.w[i] * t + F.f[i]);
      }
      geo.attributes.position.needsUpdate = true;
    };
    group.add(pts);
    return pts;
  });
  const r3 = (arr) => arr.map((v) => Math.round(v * 1000) / 1000);
  return {
    group,
    // Para Blender (ejes de three.js; render.py los convierte)
    meta: () => ({ n, alto: ALTO, base, x: r3(F.x), z: r3(F.z), p: r3(F.p), v: r3(F.v), a: r3(F.a), w: r3(F.w), f: r3(F.f), grande: F.r }),
    dispose() { group.removeFromParent(); for (const p of sets) { p.geometry.dispose(); p.material.dispose(); } sprite.dispose(); },
  };
}
