import { voiceData, impulseResponse } from './voices.js';

// Grafo de audio común para tiempo real y render offline:
// voces → (seco) → bus → compresor → salida
//       → (envío) → reverberación ↗
function buildGraph(ctx, bank) {
  const master = ctx.createGain();
  master.gain.value = 0.36;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -12; comp.knee.value = 8; comp.ratio.value = 2.5; comp.attack.value = 0.01; comp.release.value = 0.25;
  const verb = ctx.createConvolver();
  const [L, R] = impulseResponse(ctx.sampleRate);
  const ir = ctx.createBuffer(2, L.length, ctx.sampleRate);
  ir.copyToChannel(L, 0); ir.copyToChannel(R, 1);
  verb.buffer = ir;
  const verbIn = ctx.createGain();
  const preDelay = ctx.createDelay(0.1);
  preDelay.delayTime.value = 0.022;
  const verbOut = ctx.createGain();
  verbOut.gain.value = 0.9;
  verbIn.connect(preDelay); preDelay.connect(verb); verb.connect(verbOut); verbOut.connect(comp);
  master.connect(comp);
  // Limitador suave: los picos sueltos se redondean en vez de recortarse.
  const limiter = ctx.createWaveShaper();
  const curve = new Float32Array(4096);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.abs(x) < 0.7 ? x : Math.sign(x) * (0.7 + 0.28 * Math.tanh((Math.abs(x) - 0.7) / 0.28));
  }
  limiter.curve = curve;
  limiter.oversample = '4x';
  comp.connect(limiter);
  limiter.connect(ctx.destination);
  return { master, verbIn, synth: new Map(), bank };
}

function synthBuffer(ctx, graph, key) {
  let b = graph.synth.get(key);
  if (!b) {
    const d = voiceData(key, ctx.sampleRate);
    b = ctx.createBuffer(1, d.length, ctx.sampleRate);
    b.copyToChannel(d, 0);
    graph.synth.set(key, b);
  }
  return b;
}

// Duración audible de un evento (para colas al saltar en la línea de tiempo).
function eventLength(ev, graph, sr) {
  if (ev.file) {
    const len = (ev.length || 3) / ev.rate;
    return ev.sustain ? Math.min(len, ev.dur + 0.6) : len;
  }
  return voiceData(ev.key, sr).length / sr;
}

const RELEASE = 0.35;

function playEvent(ctx, graph, ev, when, offset = 0) {
  const src = ctx.createBufferSource();
  let gainVal;
  if (ev.file) {
    const buf = graph.bank.buffers.get(ev.file);
    if (!buf) return null;
    src.buffer = buf;
    src.playbackRate.value = ev.rate;
    gainVal = ev.gain * (ev.gainMul ?? 1);
  } else {
    src.buffer = synthBuffer(ctx, graph, ev.key);
    gainVal = Math.pow(ev.vel, 1.4);
  }
  const g = ctx.createGain();
  const p = ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, ev.pan * 0.85));
  src.connect(g); g.connect(p); p.connect(graph.master);
  if (ev.send) {
    const s = ctx.createGain();
    s.gain.value = ev.send;
    p.connect(s); s.connect(graph.verbIn);
  } else {
    const s = ctx.createGain();
    s.gain.value = 0.18;
    p.connect(s); s.connect(graph.verbIn);
  }
  const start = when;
  g.gain.setValueAtTime(gainVal, start);
  if (ev.file && ev.sustain) {
    // Nota sostenida: se mantiene lo que dura la nota y luego se apaga con naturalidad.
    const end = start + Math.max(0.05, ev.dur - offset);
    g.gain.setValueAtTime(gainVal, end);
    g.gain.setTargetAtTime(0, end, RELEASE / 3);
    src.start(start, offset * ev.rate);
    src.stop(end + RELEASE * 2.5);
  } else {
    src.start(start, offset * (ev.rate || 1));
  }
  return src;
}

// Precalcula las voces sintéticas y decodifica las muestras que usa la obra.
export async function prepare(perf, bank, onProgress) {
  for (const k of new Set(perf.events.filter((e) => e.key).map((e) => e.key))) voiceData(k, 48000);
  await bank.ensure(perf.files, onProgress);
}

// iPhone/iPad: con el interruptor de silencio puesto, Web Audio no suena salvo que la sesión de
// audio sea de "reproducción" (como un video). iOS 16.4+ lo permite directo; en versiones
// anteriores basta con reproducir un <audio> mudo en bucle dentro del mismo toque.
let iosUnlocked = false;
function unlockIOS() {
  if (iosUnlocked) return;
  iosUnlocked = true;
  try {
    if (navigator.audioSession) { navigator.audioSession.type = 'playback'; return; }
    if (!/iPad|iPhone|iPod/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent))) return;
    // WAV mudo de 0,1 s
    const n = 4410, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
    const s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 44100, true); v.setUint32(28, 88200, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true);
    const a = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' })));
    a.loop = true; a.setAttribute('playsinline', ''); a.volume = 0.01;
    a.play().catch(() => {});
  } catch { /* sin efecto fuera de iOS */ }
}

export class RealtimePlayer {
  constructor(bank) {
    this.bank = bank;
    this.ctx = null;
    this.playing = false;
    this.sources = new Set();
  }

  ensure() {
    if (!this.ctx) {
      unlockIOS();
      this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
      this.graph = buildGraph(this.ctx, this.bank);
    }
    return this.ctx;
  }

  setPerformance(perf) { this.perf = perf; this.stop(); this.t0 = 0; }

  play(fromT) {
    const ctx = this.ensure();
    ctx.resume();
    this.stop();
    this.playing = true;
    this.t0 = fromT;
    this.c0 = ctx.currentTime + 0.08;
    this.cursor = fromT;
    // Colas que ya estaban sonando al saltar: arrancan a media nota.
    for (const ev of this.perf.events) {
      if (ev.t < fromT && ev.t > fromT - 12) {
        const off = fromT - ev.t;
        if (off < eventLength(ev, this.graph, ctx.sampleRate) - 0.05) this.track(playEvent(ctx, this.graph, ev, this.c0, off));
      }
    }
    this.pump();
    this.timer = setInterval(() => this.pump(), 40);
  }

  // Una nota suelta (el taller): 'when' en el reloj del contexto de audio.
  playAt(ev, when) {
    const ctx = this.ensure();
    ctx.resume();
    this.track(playEvent(ctx, this.graph, ev, Math.max(ctx.currentTime, when)));
  }

  track(src) { if (!src) return; this.sources.add(src); src.onended = () => this.sources.delete(src); }

  pump() {
    if (!this.playing) return;
    const horizon = this.time() + 0.35;
    for (const ev of this.perf.events) {
      if (ev.t >= this.cursor && ev.t < horizon) this.track(playEvent(this.ctx, this.graph, ev, this.c0 + (ev.t - this.t0)));
    }
    this.cursor = horizon;
  }

  time() { return this.playing ? this.t0 + (this.ctx.currentTime - this.c0) : this.t0 ?? 0; }

  stop() {
    clearInterval(this.timer);
    if (this.playing) this.t0 = this.time();
    this.playing = false;
    for (const s of this.sources) { try { s.stop(); } catch { /* ya terminó */ } }
    this.sources.clear();
  }
}

// Render offline a WAV estéreo de 16 bits (idéntico a lo que suena en vivo).
export async function renderWav(perf, bank, sampleRate = 48000, onProgress) {
  await prepare(perf, bank, onProgress);
  const len = Math.ceil(perf.duration * sampleRate);
  const ctx = new OfflineAudioContext(2, len, sampleRate);
  const graph = buildGraph(ctx, bank);
  for (const ev of perf.events) if (ev.t >= 0) playEvent(ctx, graph, ev, ev.t);
  onProgress?.('Mezclando audio…');
  const buf = await ctx.startRendering();
  return encodeWav(buf);
}

function encodeWav(buf) {
  const ch = buf.numberOfChannels, n = buf.length, sr = buf.sampleRate;
  const data = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const w = (o, s) => [...s].forEach((c, i) => data.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); data.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, ch, true);
  data.setUint32(24, sr, true); data.setUint32(28, sr * ch * 2, true); data.setUint16(32, ch * 2, true); data.setUint16(34, 16, true);
  w(36, 'data'); data.setUint32(40, n * ch * 2, true);
  const chans = Array.from({ length: ch }, (_, i) => buf.getChannelData(i));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
    const v = Math.max(-1, Math.min(1, chans[c][i]));
    data.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2;
  }
  return new Uint8Array(data.buffer);
}
