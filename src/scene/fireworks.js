import * as THREE from 'three';
import { clamp } from '../core/motion.js';

// Fuegos artificiales sincronizados: cada estallido cae exactamente sobre un acento de la
// música (acordes fuertes, golpes de bombo o platillo, el final). El cohete sale antes, lo
// justo para llegar arriba en el instante de la nota. Todo es función pura del tiempo,
// calculado de forma analítica (sin simulación): igual al tocar, al saltar y al capturar.
//
// En el visor son puntos (THREE.Points) con estelas; en Blender, render.py los rehace con
// sistemas de partículas a partir de meta.json → fireworks.bursts.

const FLIGHT = 1.05;   // s de vuelo del cohete
const DRAG = 2.2;      // frenado del aire (1/s)
const GRAV = 2.4;      // caída (m/s²; menor que la real: se ve más lento y elegante)
const TRAIL = 4;       // muestras por partícula (cabeza + estela)
const TRAIL_DT = 0.035;
const BLENDER = (v) => [v.x, -v.z, v.y];

// Generador determinista (mismos fuegos en cada carga)
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const TYPES = {
  peonia:  { n: 160, life: 2.0, spread: 3.8, shape: 'esfera', twinkle: 0 },
  anillo:  { n: 110, life: 1.8, spread: 3.4, shape: 'anillo', twinkle: 0 },
  sauce:   { n: 130, life: 3.2, spread: 3.3, shape: 'esfera', twinkle: 0.6, gold: true, grav: 1.6 },
  palmera: { n: 40,  life: 2.5, spread: 4.2, shape: 'esfera', twinkle: 0.2, trail: 1.8 },
  crisant: { n: 170, life: 1.6, spread: 3.1, shape: 'esfera', twinkle: 0.9 },
};
const GOLD = new THREE.Color(1.0, 0.68, 0.3);

// Elige los instantes: grupos de notas que empiezan juntas, puntuados por fuerza; los más
// fuertes con un mínimo de separación, unos 1 cada ~2.4 s, más un remate al final.
export function pickBursts(perf, colors, opts = {}) {
  const onsets = [];
  for (const m of perf.instruments) for (const n of m.notes) onsets.push({ t: n.t, vel: n.vel, note: n.note, kind: m.kind });
  onsets.sort((a, b) => a.t - b.t);
  const clusters = [];
  for (const o of onsets) {
    const c = clusters[clusters.length - 1];
    if (c && o.t - c.t < 0.05) c.items.push(o);
    else clusters.push({ t: o.t, items: [o] });
  }
  for (const c of clusters) {
    let sum = 0, max = 0, best = c.items[0], drum = 0;
    for (const o of c.items) {
      sum += o.vel; if (o.vel > max) { max = o.vel; best = o; }
      if (o.kind === 'bateria' && [35, 36, 49, 52, 55, 57].includes(o.note)) drum += 0.8;
    }
    c.score = Math.min(sum, 4) + 2 * max + drum;
    c.lead = best;
    c.pitch = c.items.reduce((a, o) => a + o.note, 0) / c.items.length;
  }
  const dur = perf.score.duration;
  const want = Math.max(2, Math.round((dur / 2.4) * (opts.density ?? 1)));
  const chosen = [];
  const cand = clusters.filter((c) => c.t >= FLIGHT + 0.15).sort((a, b) => b.score - a.score);
  for (const c of cand) {
    if (chosen.length >= want) break;
    if (chosen.some((x) => Math.abs(x.t - c.t) < 0.9)) continue;
    chosen.push(c);
  }
  // Remate: el último acento fuerte de la obra lanza una ráfaga
  const lastStrong = [...clusters].reverse().find((c) => c.t > dur - 4 && c.score >= 2);
  const finale = lastStrong ? lastStrong.t : null;
  chosen.sort((a, b) => a.t - b.t);

  const R = rng(9137 + Math.round(dur * 100));
  const names = Object.keys(TYPES);
  const bursts = [];
  const add = (c, k, isFinale) => {
    const typeName = isFinale ? names[(k + 1) % names.length] : c.lead.kind === 'bateria' && R() < 0.5 ? 'sauce' : names[Math.floor(R() * names.length)];
    const T = TYPES[typeName];
    const x = (R() * 2 - 1) * 6.5;
    const y = 5.6 + R() * 2.0;
    const z = -7 - R() * 2.5;
    const strength = clamp(c.score / 6, 0.55, 1.15) * (isFinale ? 1.15 : 1);
    const base = new THREE.Color(colors[c.lead.kind] || '#ffffff');
    // colores saturados y brillantes: el color de la máquina que manda en ese acento
    const hsl = {}; base.getHSL(hsl);
    const col = T.gold ? GOLD.clone() : new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s + 0.35), 0.6);
    const second = R() < 0.35 ? new THREE.Color().setHSL((hsl.h + 0.5) % 1, 0.85, 0.62) : null;
    const seed = Math.floor(R() * 1e9);
    bursts.push({
      t: c.t + (isFinale ? k * 0.12 : 0), type: typeName, pos: new THREE.Vector3(x, y, z),
      from: new THREE.Vector3(x * 0.85 + (R() - 0.5), 0.2, z + 1.5),
      color: col, second, strength, seed,
      n: Math.round(T.n * (0.7 + 0.3 * strength)), life: T.life * (0.85 + 0.25 * strength),
      speed: T.spread * strength * DRAG, // v0 tal que la distancia final ≈ spread
      grav: T.grav ?? GRAV, twinkle: T.twinkle, trail: T.trail ?? 1, shape: T.shape,
    });
  };
  chosen.forEach((c) => { if (finale === null || Math.abs(c.t - finale) > 0.5) add(c, 0, false); });
  if (finale !== null) {
    const fc = clusters.find((c) => c.t === finale);
    for (let k = 0; k < 4; k++) add(fc, k, true);
  }
  // Direcciones de cada partícula (fijas por estallido)
  for (const b of bursts) {
    const r = rng(b.seed);
    const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 1.2 - 0.6 + Math.PI / 2 * 0.0, r() * Math.PI, r() * 1.2 - 0.6));
    b.dirs = [];
    for (let i = 0; i < b.n; i++) {
      let d;
      if (b.shape === 'anillo') {
        const a = (i / b.n) * Math.PI * 2;
        d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.95 + 0.1 * r()).applyQuaternion(tilt);
      } else {
        // esfera uniforme (Fibonacci con un poco de ruido)
        const yy = 1 - (2 * (i + 0.5)) / b.n, rr = Math.sqrt(1 - yy * yy), ph = i * 2.399963 + r() * 0.3;
        d = new THREE.Vector3(Math.cos(ph) * rr, yy, Math.sin(ph) * rr).multiplyScalar(0.85 + 0.25 * r());
      }
      b.dirs.push({ d, c: b.second && i % 2 ? 1 : 0, ph: r() * 6.28, k: 0.8 + 0.4 * r() });
    }
  }
  return bursts;
}

// Posición de una partícula dt segundos después del estallido (frenado exponencial + gravedad)
function particlePos(out, b, p, dt) {
  const k = DRAG * p.k;
  const e = (1 - Math.exp(-k * dt)) / k;
  out.copy(b.pos).addScaledVector(p.d, b.speed * e);
  out.y -= (b.grav / k) * (dt - e);
  return out;
}
// Posición del cohete con u ∈ [0,1] del vuelo (sube rápido y frena arriba)
function rocketPos(out, b, u) {
  const s = 1 - (1 - u) * (1 - u);
  out.lerpVectors(b.from, b.pos, s);
  out.x += Math.sin(u * 9 + b.seed) * 0.04 * (1 - u);
  return out;
}

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.8)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function attachFireworks(perf, colors, opts = {}) {
  const bursts = pickBursts(perf, colors, opts);
  const group = new THREE.Group();
  group.name = 'Fuegos';
  group.userData.noExport = true; // en Blender se rehacen con partículas
  if (!bursts.length) return null;
  const maxN = Math.max(...bursts.map((b) => b.n));
  const SLOTS = 10;
  const ROCKET = 24;
  const cap = SLOTS * (maxN * TRAIL + ROCKET);
  const pos = new Float32Array(cap * 3), col = new Float32Array(cap * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.PointsMaterial({ size: 0.26, map: dotTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 12;
  group.add(points);
  // Destellos: luces que iluminan el escenario un instante (sólo en el visor)
  const flashes = [0, 1].map(() => { const l = new THREE.PointLight(0xffffff, 0, 30, 1.2); group.add(l); return l; });
  // Fogonazo del estallido: un sprite grande que dura una décima
  const flashMat = new THREE.SpriteMaterial({ map: mat.map, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true, fog: false });
  const flashSprites = [0, 1, 2].map(() => { const s = new THREE.Sprite(flashMat.clone()); s.visible = false; group.add(s); return s; });

  const P = new THREE.Vector3(), C = new THREE.Color(), W = new THREE.Color(1, 0.95, 0.85);
  const hash = (a) => { const x = Math.sin(a * 127.1) * 43758.5453; return x - Math.floor(x); };
  const intensity = opts.intensity ?? 1;

  function update(t) {
    let v = 0;
    const put = (p, r, g, bl) => { pos[v * 3] = p.x; pos[v * 3 + 1] = p.y; pos[v * 3 + 2] = p.z; col[v * 3] = r; col[v * 3 + 1] = g; col[v * 3 + 2] = bl; v++; };
    const live = bursts.filter((b) => t >= b.t - FLIGHT && t <= b.t + b.life + 0.2);
    live.sort((a, b) => b.t - a.t);
    let fl = 0, fs = 0;
    for (const b of live.slice(0, SLOTS)) {
      const dt = t - b.t;
      if (dt < 0) {
        // cohete: cabeza brillante y estela de chispas
        const u = 1 + dt / FLIGHT;
        for (let j = 0; j < ROCKET; j++) {
          const uu = u - j * 0.01;
          if (uu < 0) break;
          rocketPos(P, b, uu);
          const f = (1 - j / ROCKET) ** 1.5 * (j === 0 ? 4 : 1.6) * intensity;
          const fl2 = j > 0 ? 0.6 + 0.4 * hash(j * 3.1 + t * 40) : 1;
          put(P, f * fl2, f * 0.75 * fl2, f * 0.45 * fl2);
        }
        continue;
      }
      // estallido
      const lifeU = dt / b.life;
      const fade = clamp(1 - lifeU) ** 1.6;
      const whiteMix = clamp(dt / 0.14);
      for (let i = 0; i < b.n; i++) {
        const p = b.dirs[i];
        const base = p.c ? b.second : b.color;
        let br = fade * (dt < 0.06 ? 2.2 : 1.35) * intensity;
        if (b.twinkle && lifeU > 0.35) br *= 1 - b.twinkle * 0.8 * (hash(i * 7.3 + Math.floor(t * 18)) > 0.5 ? 1 : 0);
        for (let j = 0; j < TRAIL; j++) {
          const tdt = dt - j * TRAIL_DT * b.trail;
          if (tdt < 0) break;
          particlePos(P, b, p, tdt);
          const f = br * (1 - j / TRAIL) * (j ? 0.55 : 1);
          C.copy(W).lerp(base, whiteMix).multiplyScalar(f * 2.2);
          put(P, C.r, C.g, C.b);
        }
      }
      // destello y fogonazo de los estallidos más recientes
      if (dt < 0.6 && fl < flashes.length) {
        const L = flashes[fl++];
        L.position.copy(b.pos);
        L.color.copy(b.color).lerp(W, 0.4);
        L.intensity = 400 * Math.exp(-dt / 0.15) * b.strength * intensity;
      }
      if (dt < 0.18 && fs < flashSprites.length) {
        const S = flashSprites[fs++];
        S.visible = true;
        S.position.copy(b.pos);
        const k = 1 - dt / 0.18;
        S.scale.setScalar(1.2 + 2.5 * b.strength * (1 - k * 0.5));
        S.material.color.copy(W).lerp(b.color, 0.3).multiplyScalar(2.5 * k * intensity);
      }
    }
    for (; fl < flashes.length; fl++) flashes[fl].intensity = 0;
    for (; fs < flashSprites.length; fs++) flashSprites[fs].visible = false;
    geo.setDrawRange(0, v);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }

  perf.root.add(group);
  const baseUpdate = perf.update.bind(perf);
  perf.update = (t) => { baseUpdate(t); update(t); };
  perf.fireworks = {
    group, bursts, flight: FLIGHT,
    // Datos para Blender (ejes de Blender, colores lineales)
    meta() {
      return {
        flight: FLIGHT, drag: DRAG,
        bursts: bursts.map((b) => ({
          t: b.t, type: b.type, pos: BLENDER(b.pos), from: BLENDER(b.from),
          color: b.color.toArray(), second: b.second ? b.second.toArray() : null,
          n: b.n, life: b.life, speed: b.speed, grav: b.grav, twinkle: b.twinkle, shape: b.shape, strength: b.strength,
        })),
      };
    },
  };
  return perf.fireworks;
}
