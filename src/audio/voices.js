// "Banco de muestras" sintético: cada voz se calcula una vez como Float32Array.
// El mismo banco suena en tiempo real y en el render offline (WAV), así que
// lo que escuchas en el visor es exactamente lo que llega a Blender.

const mtof = (n) => 440 * Math.pow(2, (n - 69) / 12);

function rng(seed) { let s = seed >>> 0 || 1; return () => (((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1); }

// Biquad RBJ simple para filtrar muestras.
function biquad(type, f, q, sr) {
  const w = 2 * Math.PI * f / sr, c = Math.cos(w), s = Math.sin(w), a = s / (2 * q);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; }
  else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; }
  else { b0 = a; b1 = 0; b2 = -a; } // bp
  a0 = 1 + a; a1 = -2 * c; a2 = 1 - a;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

function normalize(buf, peak = 0.9) {
  let m = 0;
  for (let i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i]));
  if (m > 0) for (let i = 0; i < buf.length; i++) buf[i] *= peak / m;
  return buf;
}

function marimba(note, sr) {
  const f = mtof(note);
  const tau = Math.min(1.8, Math.max(0.25, 0.9 * Math.sqrt(300 / f)));
  const len = Math.floor(sr * Math.min(3.5, tau * 5 + 0.1));
  const out = new Float32Array(len);
  // Barra afinada: parciales ~1 : 3.93 : 9.2 (marimba de concierto)
  const partials = [[1, 1, tau], [3.93, 0.32 * Math.min(1, 400 / f), tau / 3.2], [9.2, 0.07, tau / 7], [2.0, 0.035, tau / 2]];
  const r = rng(note * 31);
  const lpn = biquad('lp', Math.min(9000, f * 8), 0.7, sr);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const att = Math.min(1, t / 0.0015);
    let s = 0;
    for (const [ratio, amp, d] of partials) {
      const pf = f * ratio;
      if (pf > sr * 0.45) continue;
      s += amp * Math.exp(-t / d) * Math.sin(2 * Math.PI * pf * t);
    }
    // golpe de la baqueta (estambre): ruido corto y opaco
    const mallet = t < 0.012 ? lpn(r()) * Math.exp(-t / 0.003) * 0.35 : 0;
    // el resonador alarga ligeramente la fundamental
    s += 0.25 * Math.exp(-t / (tau * 1.6)) * Math.sin(2 * Math.PI * f * t + 0.6) * Math.min(1, t / 0.04);
    out[i] = s * att + mallet;
  }
  return normalize(out, 0.8);
}

function pluckedBass(note, sr) {
  const f = mtof(note);
  const len = Math.floor(sr * 3.2);
  const out = new Float32Array(len);
  const N = Math.max(2, Math.round(sr / f));
  const line = new Float32Array(N);
  const r = rng(note * 97 + 3);
  // excitación: ruido filtrado + posición de pulsado (filtro peine)
  const pickPos = Math.max(1, Math.floor(N * 0.18));
  const lp = biquad('lp', 1800, 0.7, sr);
  const exc = new Float32Array(N);
  for (let i = 0; i < N; i++) exc[i] = lp(r());
  for (let i = 0; i < N; i++) line[i] = exc[i] - 0.8 * exc[(i + pickPos) % N];
  const S = Math.pow(0.5, 1 / (sr * 1.2)); // pérdida por muestra: -6 dB cada 1.2 s
  let idx = 0, prev = 0;
  const body = biquad('lp', 900, 0.9, sr);
  for (let i = 0; i < len; i++) {
    const cur = line[idx];
    const nxt = 0.5 * (cur + prev) * S;
    prev = cur;
    line[idx] = nxt;
    idx = (idx + 1) % N;
    const t = i / sr;
    const sub = 0.35 * Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 1.4) * Math.min(1, t / 0.01);
    out[i] = body(cur) * 1.6 + sub;
  }
  // salida suave
  for (let i = len - 2000; i < len; i++) out[i] *= (len - i) / 2000;
  return normalize(out, 0.85);
}

function metallic(sr, len, seed, hpFreq, tau) {
  // Seis osciladores cuadrados en relación inarmónica + ruido → platillo
  const out = new Float32Array(len);
  const fr = [205.3, 304.4, 369.6, 522.7, 540, 800].map((x) => x * 1.7);
  const hp = biquad('hp', hpFreq, 0.7, sr), hp2 = biquad('hp', hpFreq, 0.7, sr);
  const bp = biquad('bp', 9000, 0.8, sr);
  const r = rng(seed);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let s = 0;
    for (const f of fr) s += Math.sign(Math.sin(2 * Math.PI * f * t));
    s = s / 6 * 0.6 + r() * 0.5;
    out[i] = hp2(hp(bp(s) + s * 0.3)) * Math.exp(-t / tau) * Math.min(1, t / 0.0008);
  }
  return out;
}

function drum(voice, sr) {
  const r = rng(voice.length * 1337);
  let len, out;
  switch (voice) {
    case 'kick': {
      len = Math.floor(sr * 0.9); out = new Float32Array(len);
      let ph = 0;
      const click = biquad('hp', 2000, 0.7, sr);
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const f = 47 + 120 * Math.exp(-t / 0.035);
        ph += 2 * Math.PI * f / sr;
        out[i] = Math.sin(ph) * Math.exp(-t / 0.28) * Math.min(1, t / 0.001) + (t < 0.006 ? click(r()) * 0.5 * Math.exp(-t / 0.0015) : 0);
      }
      return normalize(out, 0.95);
    }
    case 'snare': {
      len = Math.floor(sr * 0.6); out = new Float32Array(len);
      const bp = biquad('bp', 3500, 0.6, sr), hp = biquad('hp', 1200, 0.7, sr);
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const tone = (Math.sin(2 * Math.PI * 185 * t) + 0.6 * Math.sin(2 * Math.PI * 332 * t)) * Math.exp(-t / 0.06);
        const wires = hp(bp(r()) + r() * 0.3) * Math.exp(-t / 0.13);
        out[i] = (tone * 0.55 + wires * 1.4) * Math.min(1, t / 0.0007);
      }
      return normalize(out, 0.9);
    }
    case 'tomL': case 'tomH': {
      const base = voice === 'tomL' ? 105 : 150;
      len = Math.floor(sr * 0.8); out = new Float32Array(len);
      let ph = 0;
      const lp = biquad('lp', 3000, 0.7, sr);
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        ph += 2 * Math.PI * (base * (1 + 0.5 * Math.exp(-t / 0.05))) / sr;
        out[i] = Math.sin(ph) * Math.exp(-t / 0.3) + lp(r()) * 0.2 * Math.exp(-t / 0.02);
      }
      return normalize(out, 0.85);
    }
    case 'hatC': return normalize(metallic(sr, Math.floor(sr * 0.25), 11, 7000, 0.045), 0.6);
    case 'hatO': return normalize(metallic(sr, Math.floor(sr * 0.9), 12, 6500, 0.3), 0.6);
    case 'crash': return normalize(metallic(sr, Math.floor(sr * 3.5), 13, 4000, 1.1), 0.75);
  }
  return new Float32Array(1);
}

function hiss(sr) {
  // Siseo neumático: el pistón cargándose.
  const len = Math.floor(sr * 0.25), out = new Float32Array(len);
  const r = rng(77), bp = biquad('bp', 4200, 1.2, sr);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    out[i] = bp(r()) * Math.min(1, t / 0.03) * Math.exp(-Math.max(0, t - 0.03) / 0.06);
  }
  return normalize(out, 0.25);
}

function clic(sr) {
  // Balín cayendo en el canal de retorno: chasquido metálico corto (modos de una esfera de acero).
  const len = Math.floor(sr * 0.08), out = new Float32Array(len);
  const r = rng(31), hp = biquad('hp', 2500, 0.7, sr);
  const modes = [[3150, 0.012, 1], [5730, 0.008, 0.6], [8420, 0.005, 0.4]];
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let v = hp(r()) * Math.exp(-t / 0.002) * 0.6;
    for (const [f, d, a] of modes) v += a * Math.sin(2 * Math.PI * f * t) * Math.exp(-t / d);
    out[i] = v;
  }
  return normalize(out, 0.3);
}

const cache = new Map();
export function voiceData(key, sr) {
  const ck = `${key}@${sr}`;
  if (cache.has(ck)) return cache.get(ck);
  const [kind, arg] = key.split(':');
  let d;
  if (kind === 'mar') d = marimba(+arg, sr);
  else if (kind === 'bass') d = pluckedBass(+arg, sr);
  else if (kind === 'drum') d = drum(arg, sr);
  else if (kind === 'mech') d = arg === 'clic' ? clic(sr) : hiss(sr);
  else d = new Float32Array(1);
  cache.set(ck, d);
  return d;
}

// Respuesta al impulso de una sala (determinista): reflexiones tempranas + cola difusa
// que se oscurece con el tiempo, decorrelacionada entre canales.
export function impulseResponse(sr, seconds = 2.8) {
  const len = Math.floor(sr * seconds);
  const L = new Float32Array(len), R = new Float32Array(len);
  const rl = rng(5), rr = rng(9);
  // la cola se filtra cada vez más: el aire y las paredes absorben los agudos
  let lpL = 0, lpR = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const env = Math.pow(1 - i / len, 1.5) * Math.exp(-t / 0.62) * Math.min(1, t / 0.025);
    const a = 0.35 + 0.6 * Math.exp(-t / 0.5); // coeficiente del pasa-bajos
    lpL += a * (rl() - lpL); lpR += a * (rr() - lpR);
    L[i] = lpL * env; R[i] = lpR * env;
  }
  // reflexiones tempranas (paredes y piso)
  const taps = [[0.011, 0.5, -0.3], [0.017, 0.42, 0.35], [0.023, 0.35, 0.1], [0.031, 0.3, -0.45], [0.041, 0.24, 0.4], [0.053, 0.2, -0.2], [0.067, 0.16, 0.3]];
  for (const [d, g, pan] of taps) {
    const k = Math.floor(d * sr);
    L[k] += g * (1 - pan) * 0.6; R[k] += g * (1 + pan) * 0.6;
  }
  return [L, R];
}
