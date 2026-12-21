import * as THREE from 'three';
import { readRig, noteFilter } from './channels.js';
import { strikeCurve, mapStrike, ringEnvelope, dampedWobble, lastIndexAtOrBefore, smoothstep, smootherstep, lerp } from '../core/motion.js';

// ---------------------------------------------------------------- actuadores
// Cada actuador devuelve un valor en unidades internas (metros, radianes o multiplicador de escala).

function holdLevel(a, t, attack, release) {
  const { hits } = a;
  const i = lastIndexAtOrBefore(a.times, t + attack);
  let lvl = 0;
  for (let k = i; k >= Math.max(0, i - 6); k--) {
    const h = hits[k];
    const up = attack > 0 ? smoothstep((t - (h.t - attack)) / attack) : t >= h.t ? 1 : 0;
    const down = 1 - smoothstep((t - (h.t + h.dur)) / Math.max(0.001, release));
    lvl = Math.max(lvl, Math.min(up, down));
  }
  return lvl;
}

const hash = (k) => { let x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

const ACT = {
  golpe(a, t) {
    const p = a.p;
    if (!a.hits.length) return p.reposo ?? 0;
    const u = strikeCurve(a.hits, a.times, t, { W: p.ventana ?? 0.4, settle: p.asiento ?? 0.2 });
    return mapStrike(u, p.reposo ?? 0, p.carga ?? 0, p.contacto ?? 0);
  },
  sostener(a, t) {
    const p = a.p;
    const lvl = holdLevel(a, t, p.ataque ?? 0.08, p.suelta ?? 0.12);
    const rest = p.reposo ?? (a.p.ch.kind === 'scale' ? 1 : 0);
    return lerp(rest, p.activo ?? rest, lvl);
  },
  arco(a, t) {
    const p = a.p, amp = p.amp ?? 0.1;
    const i = lastIndexAtOrBefore(a.times, t);
    if (i < 0) return -amp;
    const h = a.hits[i];
    const ph = Math.max(0, Math.min(1, (t - h.t) / Math.max(0.05, h.dur)));
    let v = amp * (i % 2 ? 1 - 2 * ph : 2 * ph - 1);
    if (h.art === 'trem' && t < h.t + h.dur) v += amp * 0.12 * Math.sin(t * Math.PI * 2 * 14);
    return v;
  },
  vibrar(a, t) {
    const p = a.p;
    const lvl = Math.max(holdLevel(a, t, 0.02, p.decay ?? 0.5) * 0.7, Math.min(1, ringEnvelope(a.hits, a.times, t, p.decay ?? 0.5)));
    return 1 + (p.amp ?? 1) * lvl;
  },
  resonar(a, t) { return -(a.p.amp ?? 0.003) * ringEnvelope(a.hits, a.times, t, a.p.decay ?? 0.05); },
  oscilar(a, t) { return (a.p.amp ?? 0.05) * dampedWobble(a.hits, a.times, t, { freq: a.p.freq ?? 3, decay: a.p.decay ?? 0.5 }); },
  girar(a, t) { return (a.p.velocidad ?? 1) * t; },
  carro(a, t) {
    const { hits, times } = a, obj = a.p.objetivos;
    if (!hits.length) return 0;
    const X = (h) => obj.get(h.note) ?? 0;
    const i = lastIndexAtOrBefore(times, t);
    if (i < 0) return X(hits[0]);
    if (i >= hits.length - 1) return X(hits[i]);
    const A = hits[i], B = hits[i + 1], gap = B.t - A.t;
    const leave = A.t + Math.min(0.1, gap * 0.25), arrive = B.t - Math.min(0.12, gap * 0.3);
    if (arrive <= leave) return t < (A.t + B.t) / 2 ? X(A) : X(B);
    return X(A) + (X(B) - X(A)) * smootherstep((t - leave) / (arrive - leave));
  },
  mirar(a, t) {
    const p = a.p, amp = p.amp ?? 0.4, rest = p.reposo ?? 0;
    const i = lastIndexAtOrBefore(a.times, t + 0.12);
    if (i < 0) return rest;
    const target = (k) => (k < 0 ? rest : rest + amp * (hash(k) * 2 - 1));
    const s = smoothstep((t - (a.hits[i].t - 0.12)) / 0.15);
    return lerp(target(i - 1), target(i), s);
  },
  // Elevador del escenario (desplazamiento en metros): 'entrada' sube antes de su primera nota,
  // 'frases' sube mientras la máquina toca y baja en los silencios largos, 'ola' se mece.
  elevador(a, t) {
    const p = a.p, lift = Math.abs(p.amp ?? 0.6);
    if (p.modo === 'ola') return lift * Math.sin(t * 0.8 + (p.fase ?? 0));
    if (!a.hits.length) return 0;
    if (p.modo === 'entrada') return -lift * (1 - smootherstep((t - (a.hits[0].t - 3.4)) / 2.6));
    if (!a.seg) {
      a.seg = [];
      for (const h of a.hits) {
        const last = a.seg[a.seg.length - 1];
        if (last && h.t - last[1] < 7) last[1] = Math.max(last[1], h.t + h.dur);
        else a.seg.push([h.t, h.t + h.dur]);
      }
    }
    let lvl = 0;
    for (const [s0, s1] of a.seg) lvl = Math.max(lvl, Math.min(smootherstep((t - (s0 - 2.6)) / 2.2), 1 - smootherstep((t - (s1 + 1)) / 2.4)));
    return -lift * (1 - lvl);
  },
  actividad(a, t) {
    const p = a.p;
    let sum = 0;
    const i = lastIndexAtOrBefore(a.times, t + 0.05);
    for (let k = i; k >= 0 && a.hits[k].t > t - a.maxDur - 0.4; k--) {
      const h = a.hits[k];
      const up = smoothstep((t - (h.t - 0.05)) / 0.05), down = 1 - smoothstep((t - (h.t + h.dur)) / 0.3);
      sum += Math.min(up, down);
    }
    const lvl = Math.min(1, sum / (p.max ?? 3));
    return p.ch.kind === 'scale' ? 1 + (p.amp ?? 0.1) * lvl : (p.reposo ?? 0) + (p.amp ?? 0) * lvl;
  },
};

// ---------------------------------------------------------------- máquina

const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const tmpQ = new THREE.Quaternion();
const toBlender = (ch, v) => (ch.kind === 'rot' ? (v * 180) / Math.PI : v) * (ch.sign || 1);
const toInternal = (ch, b) => (ch.kind === 'rot' ? (b * Math.PI) / 180 : b) * (ch.sign || 1);

// Acciones que devuelven un desplazamiento alrededor de 0; en canales de escala se suman a 1.
const OFFSET = new Set(['oscilar', 'resonar', 'golpe', 'arco', 'mirar', 'girar']);

function apply(node, base, ch, v) {
  if (ch.kind === 'pos') { node.position.copy(base.pos); node.position[ch.axis] += v; }
  else if (ch.kind === 'rot') { node.quaternion.copy(base.quat).multiply(tmpQ.setFromAxisAngle(AX[ch.axis], v)); }
  else { node.scale.copy(base.scale); for (const a of ch.axes) node.scale[a] *= v; }
}

/**
 * Máquina con rig: un grupo (procedural o cargado de .glb) cuyos nodos llevan propiedades smm_*.
 * Recibe las notas que le tocan, las acomoda a las notas que sus piezas aceptan y anima cada pieza.
 */
export class RigMachine {
  constructor(group, notes, def) {
    this.group = group;
    this.def = def;
    this.name = def.name;
    this.kind = def.id;
    this.acts = [];
    const nodes = [];
    group.traverse((o) => { const p = readRig(o); if (p) nodes.push([o, p]); });
    // Notas disponibles en la máquina (las piezas con notas explícitas).
    const avail = new Set();
    for (const [, p] of nodes) for (const n of noteFilter(p.notas).list) avail.add(n);
    const sorted = [...avail].sort((x, y) => x - y);
    this.mapNote = (n) => {
      if (!sorted.length || avail.has(n)) return n;
      let m = n;
      while (m < sorted[0]) m += 12;
      while (m > sorted[sorted.length - 1]) m -= 12;
      if (avail.has(m)) return m;
      return sorted.reduce((b, c) => (Math.abs(c - m) < Math.abs(b - m) ? c : b), sorted[0]);
    };
    this.notes = notes.map((n) => ({ ...n, note: this.mapNote(n.note) }));
    for (const [node, p] of nodes) {
      const f = noteFilter(p.notas);
      const hits = this.notes
        .filter((n) => f.test(n.note) && (!p.voces || p.voces.includes(n.voice) || p.voces.includes(n.art) || p.voces.includes(n.inst)))
        .map((n) => ({ t: n.t - (p.adelanto ?? 0), vel: n.vel, dur: n.soundDur ?? n.dur, note: n.note, art: n.art, voice: n.voice }))
        .sort((a, b) => a.t - b.t);
      const a = {
        node, p, hits, times: hits.map((h) => h.t), maxDur: hits.reduce((m, h) => Math.max(m, h.dur), 0),
        base: { pos: node.position.clone(), quat: node.quaternion.clone(), scale: node.scale.clone() },
        fn: ACT[p.accion],
      };
      if (!a.fn && p.accion !== 'seguir') { console.warn(`Acción desconocida "${p.accion}" en ${node.name}`); continue; }
      this.acts.push(a);
    }
    // 'seguir' al final: lee la salida de otra pieza.
    this.acts.sort((x, y) => (x.p.accion === 'seguir') - (y.p.accion === 'seguir'));
    this.byName = new Map(this.acts.map((a) => [a.node.name, a]));
    this.animated = this.acts.map((a) => a.node);
    this.focusLocal = def.focus ? new THREE.Vector3(...def.focus) : new THREE.Vector3(0, 0.9, 0);
    this.h = 1 / 60;
  }

  // Piezas extra que no son un solo canal (los balines en vuelo): las crea la definición de la máquina.
  attachExtra(x) {
    if (!x) return;
    this.extra = x;
    this.animated = [...this.animated, ...x.animated];
  }

  update(t) {
    this.extra?.update(t);
    for (const a of this.acts) {
      let v;
      if (a.p.accion === 'seguir') {
        // factor en unidades de Blender: (grados o metros de esta pieza) por (unidad de la pieza fuente)
        const src = this.byName.get(a.p.fuente);
        v = src ? toInternal(a.p.ch, (a.p.factor ?? 1) * toBlender(src.p.ch, src.out)) : 0;
      } else v = a.fn(a, t);
      a.out = v;
      apply(a.node, a.base, a.p.ch, a.p.ch.kind === 'scale' && OFFSET.has(a.p.accion) ? 1 + v : v);
      if (a.p.accion === 'carro' && a.p.inclinar) {
        const acc = (a.fn(a, t + this.h) - 2 * v + a.fn(a, t - this.h)) / (this.h * this.h);
        const tilt = Math.max(-0.25, Math.min(0.25, acc * a.p.inclinar.k));
        const ch = a.p.inclinar.ch;
        a.node.quaternion.copy(a.base.quat).multiply(tmpQ.setFromAxisAngle(AX[ch.axis], tilt));
      }
    }
  }

  // Panorama: posición en x de la primera pieza que responde a la nota.
  panOf(note) {
    const n = this.mapNote(note);
    const a = this.acts.find((x) => x.hits.some((h) => h.note === n)) || this.acts[0];
    const v = new THREE.Vector3();
    (a ? a.node : this.group).getWorldPosition(v);
    return Math.max(-1, Math.min(1, v.x / 4.5));
  }
}
