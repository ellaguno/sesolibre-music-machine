import { voiceData, impulseResponse } from './voices.js';

// Grafo de audio común para tiempo real y render offline.
function buildGraph(ctx) {
  const master = ctx.createGain();
  master.gain.value = 0.36;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = 0.005; comp.release.value = 0.2;
  const verb = ctx.createConvolver();
  const [L, R] = impulseResponse(ctx.sampleRate);
  const ir = ctx.createBuffer(2, L.length, ctx.sampleRate);
  ir.copyToChannel(L, 0); ir.copyToChannel(R, 1);
  verb.buffer = ir;
  const verbGain = ctx.createGain();
  verbGain.gain.value = 0.22;
  master.connect(comp);
  master.connect(verb); verb.connect(verbGain); verbGain.connect(comp);
  comp.connect(ctx.destination);
  return { master, buffers: new Map() };
}

function bufferFor(ctx, graph, key) {
  let b = graph.buffers.get(key);
  if (!b) {
    const d = voiceData(key, ctx.sampleRate);
    b = ctx.createBuffer(1, d.length, ctx.sampleRate);
    b.copyToChannel(d, 0);
    graph.buffers.set(key, b);
  }
  return b;
}

function playEvent(ctx, graph, ev, when, offset = 0) {
  const src = ctx.createBufferSource();
  src.buffer = bufferFor(ctx, graph, ev.key);
  const g = ctx.createGain();
  g.gain.value = Math.pow(ev.vel, 1.4);
  const p = ctx.createStereoPanner();
  p.pan.value = ev.pan * 0.8;
  src.connect(g); g.connect(p); p.connect(graph.master);
  src.start(when, offset);
  return src;
}

// Precalcula todas las voces (evita tirones al tocar).
export function prewarm(perf, sampleRate) {
  for (const k of new Set(perf.events.map((e) => e.key))) voiceData(k, sampleRate);
}

export class RealtimePlayer {
  constructor() {
    this.ctx = null;
    this.playing = false;
    this.sources = new Set();
  }

  ensure() {
    if (!this.ctx) { this.ctx = new AudioContext({ latencyHint: 'interactive' }); this.graph = buildGraph(this.ctx); }
    return this.ctx;
  }

  setPerformance(perf) { this.perf = perf; this.stop(); if (this.ctx) this.graph.buffers.clear(); }

  play(fromT) {
    const ctx = this.ensure();
    ctx.resume();
    this.stop();
    this.playing = true;
    this.t0 = fromT;
    this.c0 = ctx.currentTime + 0.06;
    this.cursor = fromT;
    // Colas que ya estaban sonando al saltar: arrancan a media nota.
    for (const ev of this.perf.events) {
      if (ev.t < fromT && ev.t > fromT - 2.5) {
        const d = voiceData(ev.key, ctx.sampleRate);
        const off = fromT - ev.t;
        if (off < d.length / ctx.sampleRate - 0.05) this.track(playEvent(ctx, this.graph, ev, this.c0, off));
      }
    }
    this.pump();
    this.timer = setInterval(() => this.pump(), 40);
  }

  track(src) { this.sources.add(src); src.onended = () => this.sources.delete(src); }

  pump() {
    if (!this.playing) return;
    const horizon = this.time() + 0.3;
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
export async function renderWav(perf, sampleRate = 48000, onProgress) {
  const len = Math.ceil(perf.duration * sampleRate);
  const ctx = new OfflineAudioContext(2, len, sampleRate);
  const graph = buildGraph(ctx);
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
