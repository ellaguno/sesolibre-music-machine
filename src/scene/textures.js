import * as THREE from 'three';

// Texturas procedurales de materiales: color, rugosidad y mapa de normales generados en canvas.
// Todo es periódico (se repite sin costuras) y determinista; viaja en el GLB como PNG, así que
// Blender recibe exactamente lo mismo que el visor.

// ---------------------------------------------------------------- ruido periódico

function hash2(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

// Ruido de valor que se repite cada (px, py) celdas.
function vnoise(x, y, px, py, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = fade(x - xi), fy = fade(y - yi);
  const m = (a, p) => ((a % p) + p) % p;
  const x0 = m(xi, px), x1 = m(xi + 1, px), y0 = m(yi, py), y1 = m(yi + 1, py);
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed), c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
}
// Ruido fractal periódico en [0,1]² (fu, fv: frecuencia base en cada eje; enteros para que repita).
function fbm(u, v, fu, fv, oct, seed) {
  let s = 0, a = 0.5, norm = 0;
  for (let o = 0; o < oct; o++) {
    const k = 1 << o;
    s += a * vnoise(u * fu * k, v * fv * k, fu * k, fv * k, seed + o * 17);
    norm += a; a *= 0.5;
  }
  return s / norm;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- utilidades de canvas

function toTexture(w, h, data, { srgb }) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const img = g.createImageData(w, h);
  img.data.set(data);
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

// Mapa de normales (tangente) a partir de una altura en [0,1], con bordes periódicos.
function normalFromHeight(w, h, H, strength) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = H[y * w + ((x - 1 + w) % w)], r = H[y * w + ((x + 1) % w)];
    const d = H[((y - 1 + h) % h) * w + x], u = H[((y + 1) % h) * w + x];
    let nx = (l - r) * strength, ny = (d - u) * strength, nz = 1;
    const len = Math.hypot(nx, ny, nz);
    nx /= len; ny /= len; nz /= len;
    const i = (y * w + x) * 4;
    out[i] = (nx * 0.5 + 0.5) * 255; out[i + 1] = (ny * 0.5 + 0.5) * 255; out[i + 2] = (nz * 0.5 + 0.5) * 255; out[i + 3] = 255;
  }
  return out;
}

function makeMaps(w, h, fn, { normal = 3, rough = [0.3, 0.5] } = {}) {
  const col = new Uint8ClampedArray(w * h * 4), rgh = new Uint8ClampedArray(w * h * 4), H = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = fn(x / w, y / h);
    const i = (y * w + x) * 4;
    col[i] = s.r; col[i + 1] = s.g; col[i + 2] = s.b; col[i + 3] = 255;
    const r = (rough[0] + (rough[1] - rough[0]) * s.rough) * 255;
    rgh[i] = 0; rgh[i + 1] = r; rgh[i + 2] = 0; rgh[i + 3] = 255; // glTF: rugosidad en el canal G
    H[y * w + x] = s.height;
  }
  return {
    map: toTexture(w, h, col, { srgb: true }),
    roughnessMap: toTexture(w, h, rgh, { srgb: false }),
    normalMap: normal ? toTexture(w, h, normalFromHeight(w, h, H, normal), { srgb: false }) : null,
  };
}

// ---------------------------------------------------------------- maderas

// Especies: color de madera temprana y tardía, anillos por tile, deformación, poro y figura.
export const WOODS = {
  palisandro: { early: [124, 60, 36], late: [78, 34, 22], rings: 34, warp: 4, wild: 0.8, pores: 0.3, streaks: 0.3, seed: 11 },
  arce:       { early: [214, 176, 128], late: [176, 128, 82], rings: 18, warp: 2.5, wild: 0.5, pores: 0.12, streaks: 0, seed: 5 },
  arceFlameado: { early: [205, 150, 92], late: [160, 98, 52], rings: 16, warp: 2, wild: 0.4, pores: 0.1, streaks: 0, flame: 0.45, seed: 23 },
  abeto:      { early: [232, 204, 156], late: [176, 128, 76], rings: 44, warp: 0.6, wild: 0.15, pores: 0, streaks: 0, seed: 3 },
  ebano:      { early: [30, 24, 21], late: [12, 10, 9], rings: 30, warp: 3, wild: 0.6, pores: 0.25, streaks: 0.3, seed: 31 },
  nogal:      { early: [104, 70, 46], late: [58, 36, 24], rings: 20, warp: 4, wild: 0.8, pores: 0.45, streaks: 0.2, seed: 41 },
};

/**
 * Mapas de una tabla de madera. u (horizontal, 1024 px) va a lo largo de la veta; un tile
 * representa unos 60 × 15 cm (ver WOOD_TILE en materials.js).
 */
export function woodMaps(spec) {
  const S = { flame: 0, ...spec };
  const W = 1024, Hh = 256;
  return makeMaps(W, Hh, (u, v) => {
    // Anillos: coordenada a través de la veta, deformada por ruido grande (catedrales, ondas)
    const big = fbm(u, v, 2, 1, 3, S.seed) - 0.5;
    const mid = fbm(u, v, 6, 2, 3, S.seed + 3) - 0.5;
    let ring = v * S.rings + big * S.warp * 2 + mid * S.wild * 1.5;
    // Pequeña ondulación a lo largo de la veta
    ring += Math.sin(2 * Math.PI * (u * 3 + big)) * 0.15 * S.wild;
    const t = ring - Math.floor(ring);
    const late = smooth(0.55, 0.85, t) * (1 - smooth(0.92, 1.0, t)); // madera tardía, banda oscura
    // Variación de tono a gran escala y vetas oscuras (palisandro)
    const tone = 0.88 + 0.24 * fbm(u, v, 3, 2, 4, S.seed + 7);
    const streak = S.streaks ? smooth(0.62, 0.8, fbm(u, v, 4, 12, 3, S.seed + 9)) * S.streaks : 0;
    // Poros: trazos finos alargados en la dirección de la veta
    const pn = fbm(u, v, 64, 96, 2, S.seed + 13);
    const pore = S.pores ? smooth(0.68, 0.8, pn) * S.pores : 0;
    // Figura flameada (arce de violín): bandas transversales que cambian de brillo
    const flame = S.flame ? (Math.sin(2 * Math.PI * (u * 28 + (fbm(u, v, 4, 2, 2, S.seed + 5) - 0.5) * 3)) * 0.5 + 0.5) * S.flame : 0;
    const k = tone * (1 - 0.35 * pore) * (1 - 0.55 * streak) * (1 - 0.25 * flame + 0.12 * flame);
    const mix = (i) => (S.early[i] * (1 - late) + S.late[i] * late) * k;
    return {
      r: mix(0), g: mix(1), b: mix(2),
      rough: Math.min(1, 0.35 + 0.4 * late + 0.6 * pore),
      height: 0.6 - 0.15 * late - 0.5 * pore - 0.1 * streak,
    };
  }, { normal: 2.5 });
}

// ---------------------------------------------------------------- metales

// Metal cepillado: rayas finas en una dirección (u), para rugosidad y normales.
export function brushedMaps(seed = 3) {
  return makeMaps(512, 512, (u, v) => {
    const line = fbm(u, v, 2, 256, 2, seed);
    const blot = fbm(u, v, 3, 3, 3, seed + 4);
    return { r: 255, g: 255, b: 255, rough: 0.3 + 0.5 * line + 0.2 * blot, height: line * 0.6 + blot * 0.1 };
  }, { normal: 1.2 });
}

/**
 * Platillo de bronce torneado y martillado. Para LatheGeometry: u da la vuelta, v va del
 * centro (0) al borde (1). Ranuras de torno concéntricas, marcas de martillo, campana pulida
 * y una zona sin tornear junto al borde.
 */
export function cymbalMaps(seed = 19) {
  const N = 1024;
  const dents = [];
  let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 420; i++) dents.push([rnd(), 0.22 + rnd() * 0.74, 0.004 + rnd() * 0.008, 0.012 + rnd() * 0.02]);
  // Rejilla de golpes para búsqueda rápida (u da la vuelta: se envuelve)
  const G = 32, grid = Array.from({ length: G * G }, () => []);
  for (const d of dents) {
    const [du, dv, rv, ru] = d;
    for (let gu = Math.floor((du - ru) * G); gu <= Math.floor((du + ru) * G); gu++) {
      for (let gv = Math.max(0, Math.floor((dv - rv) * G)); gv <= Math.min(G - 1, Math.floor((dv + rv) * G)); gv++) {
        grid[((gu % G) + G) % G + gv * G].push(d);
      }
    }
  }
  return makeMaps(N, N, (u, v) => {
    const bell = v < 0.2;
    const lathe = bell ? 0 : 0.5 + 0.5 * Math.sin(v * 2 * Math.PI * 170 + fbm(u, v, 8, 4, 2, seed) * 2);
    const fine = fbm(u, v, 4, 512, 1, seed + 2);
    let dent = 0;
    const cell = grid[Math.min(G - 1, Math.floor(u * G)) + Math.min(G - 1, Math.floor(v * G)) * G];
    for (const [du, dv, rv, ru] of cell) {
      let x = u - du; x -= Math.round(x);
      const q = (x / ru) ** 2 + ((v - dv) / rv) ** 2;
      if (q < 1) dent = Math.max(dent, (1 - q) ** 2);
    }
    const edgeBand = smooth(0.9, 0.95, v); // borde sin tornear, más oscuro
    const ox = 0.92 + 0.08 * fbm(u, v, 6, 6, 3, seed + 6); // pátina
    const shade = (bell ? 1.05 : 0.9 + 0.12 * lathe) * ox * (1 - 0.12 * edgeBand) * (1 - 0.22 * dent);
    return {
      r: 214 * shade, g: 168 * shade, b: 86 * shade,
      rough: bell ? 0.1 : 0.18 + 0.18 * lathe + 0.15 * fine + 0.2 * edgeBand + 0.25 * dent,
      height: 0.5 + 0.25 * lathe * (bell ? 0 : 1) - 0.6 * dent,
    };
  }, { normal: 6 });
}

// ---------------------------------------------------------------- parches y plumas

// Parche granulado (tipo "coated"): blanco cálido con textura de arena fina.
export function coatedHeadMaps(seed = 29) {
  return makeMaps(512, 512, (u, v) => {
    const grain = fbm(u, v, 128, 128, 2, seed);
    const mottle = fbm(u, v, 6, 6, 3, seed + 1);
    const k = 0.9 + 0.08 * mottle + 0.04 * grain;
    return { r: 236 * k, g: 230 * k, b: 214 * k, rough: 0.55 + 0.35 * grain, height: grain };
  }, { normal: 1.5 });
}

// Plumaje: bárbulas oblicuas y bordes de pluma superpuestas (escamas) para el cuerpo del ave.
export function plumageMaps(base = [22, 20, 22], seed = 37) {
  return makeMaps(512, 512, (u, v) => {
    // filas escalonadas de plumas
    const rows = 22, row = Math.floor(v * rows), off = (row % 2) * 0.5 + hash2(row, 0, seed) * 0.3;
    const cu = (u * 16 + off) % 1, cv = v * rows - row;
    const edge = smooth(0.7, 1, Math.hypot((cu - 0.5) * 1.2, cv * 0.9));
    const barbs = 0.5 + 0.5 * Math.sin((cu * 2 - cv) * 2 * Math.PI * 9);
    const tone = 0.85 + 0.3 * fbm(u, v, 5, 5, 3, seed);
    const k = tone * (1 - 0.15 * edge) * (0.94 + 0.06 * barbs);
    return { r: base[0] * k, g: base[1] * k, b: base[2] * k, rough: 0.45 + 0.3 * edge + 0.1 * barbs, height: 1 - edge * 0.8 + barbs * 0.15 };
  }, { normal: 2 });
}
