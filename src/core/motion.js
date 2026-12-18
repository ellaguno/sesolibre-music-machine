// Curvas de movimiento deterministas: todo es función pura del tiempo t.
// Eso permite adelantar/retroceder libremente y hornear la animación para Blender.

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
export const smootherstep = (x) => { x = clamp(x); return x * x * x * (x * (6 * x - 15) + 10); };
export const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x), 3);

// Índice de la última entrada con time <= t (o -1).
export function lastIndexAtOrBefore(times, t) {
  let lo = 0, hi = times.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

/**
 * Curva de golpe con anticipación.
 * Devuelve u: 0 = reposo, +1 = máxima carga (brazo arriba / pistón retraído),
 * -1 = contacto exacto en el instante de la nota. Tras el golpe rebota y se amortigua.
 * hits: [{t, vel}] ordenados.  opts.W: ventana de anticipación (s).
 */
export function strikeCurve(hits, times, t, { W = 0.45, settle = 0.35, windShare = 0.6 } = {}) {
  const i = lastIndexAtOrBefore(times, t);
  let u = 0;
  // Rebote tras el golpe anterior.
  if (i >= 0) {
    const dt = t - times[i];
    if (dt < settle * 3) {
      const k = Math.exp(-dt / (settle * 0.35));
      u = -Math.cos(dt * Math.PI / (settle * 0.55)) * k;
    }
  }
  // Carga hacia el siguiente golpe.
  const j = i + 1;
  if (j < times.length) {
    const tn = times[j];
    const gap = i >= 0 ? tn - times[i] : Infinity;
    const w = Math.min(W * (0.6 + 0.4 * hits[j].vel), gap * 0.92);
    const start = tn - w;
    if (t > start) {
      const ph = (t - start) / w;
      const amp = 0.55 + 0.45 * hits[j].vel;
      let wind;
      if (ph < windShare) wind = easeOutCubic(ph / windShare) * amp;
      else { const f = (ph - windShare) / (1 - windShare); wind = amp - (amp + 1) * f * f; }
      const fade = smoothstep(ph / 0.35);
      u = u * (1 - fade) + wind;
    }
  }
  return u;
}

// Mapea u a un valor físico: reposo, carga máxima y contacto.
export const mapStrike = (u, rest, wound, contact) => (u >= 0 ? lerp(rest, wound, u) : lerp(rest, contact, -u));

// Envolvente de excitación después de cada golpe (vibraciones, membranas).
export function ringEnvelope(hits, times, t, decay = 0.4) {
  const i = lastIndexAtOrBefore(times, t);
  if (i < 0) return 0;
  // suma de los dos últimos para evitar cortes bruscos
  let e = 0;
  for (let k = i; k >= Math.max(0, i - 1); k--) {
    const dt = t - times[k];
    e += hits[k].vel * Math.exp(-dt / decay);
  }
  return Math.min(1.5, e);
}

// Oscilación amortiguada (platillos, rebotes de barras).
export function dampedWobble(hits, times, t, { freq = 3, decay = 0.6 } = {}) {
  const i = lastIndexAtOrBefore(times, t);
  if (i < 0) return 0;
  let s = 0;
  for (let k = i; k >= Math.max(0, i - 2); k--) {
    const dt = t - times[k];
    s += hits[k].vel * Math.exp(-dt / decay) * Math.sin(dt * freq * Math.PI * 2);
  }
  return s;
}

export function makeHits(notes) {
  const hits = notes.map((n) => ({ t: n.t, vel: n.vel, dur: n.dur, note: n.note })).sort((a, b) => a.t - b.t);
  return { hits, times: hits.map((h) => h.t) };
}
