import * as THREE from 'three';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
import { makeHits, strikeCurve, mapStrike, ringEnvelope, smootherstep, lastIndexAtOrBefore } from '../core/motion.js';

// Bajo de riel: cuerdas tensadas sobre una caja de resonancia y un carro
// que corre por un pórtico, llega a la cuerda antes de la nota y la pulsa.
export class RailBass {
  constructor(notes, { name = 'Bajo' } = {}) {
    this.name = name;
    this.kind = 'bass';
    const pitches = [...new Set(notes.map((n) => n.note))].sort((a, b) => a - b);
    // Máximo 12 cuerdas: las notas sobrantes se pliegan a la cuerda más cercana por octava.
    this.pitches = pitches.length <= 12 ? pitches : pitches.filter((_, i) => i % Math.ceil(pitches.length / 12) === 0);
    this.stringOf = (n) => {
      if (this.pitches.includes(n)) return this.pitches.indexOf(n);
      let best = 0, bd = 1e9;
      this.pitches.forEach((p, i) => { const d = Math.abs(((n - p) % 12 + 12) % 12); const dd = Math.min(d, 12 - d) * 10 + Math.abs(n - p) / 12; if (dd < bd) { bd = dd; best = i; } });
      return best;
    };
    this.notes = notes.map((n) => ({ ...n, string: this.stringOf(n.note) }));
    this.group = new THREE.Group();
    this.group.name = name;
    this.animated = [];
    this.build();
  }

  build() {
    const M = materials();
    const g = this.group;
    const N = this.pitches.length;
    const spacing = 0.1;
    const width = (N - 1) * spacing;
    this.stringX = (i) => -width / 2 + i * spacing;
    const boardY = 0.72, strY = boardY + 0.06, strLen = 1.3;

    // Caja de resonancia
    const body = mesh(roundedBox(width + 0.3, 0.1, strLen + 0.15, 0.02), M.maple, `${this.name}_caja`);
    body.position.set(0, boardY, 0);
    g.add(body);
    const hole = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.002, 32), M.rubber);
    hole.position.set(0, boardY + 0.051, -0.25);
    g.add(hole);
    // Puentes
    for (const z of [-strLen / 2 + 0.04, strLen / 2 - 0.04]) {
      const br = mesh(new THREE.BoxGeometry(width + 0.12, 0.03, 0.025), M.darkSteel);
      br.position.set(0, boardY + 0.065, z);
      g.add(br);
    }

    this.strings = [];
    const byString = this.pitches.map(() => []);
    for (const n of this.notes) byString[n.string].push(n);
    for (let i = 0; i < N; i++) {
      const r = 0.0035 + 0.004 * (1 - i / Math.max(1, N - 1));
      const s = mesh(new THREE.CylinderGeometry(r, r, strLen - 0.05, 12), M.string, `${this.name}_cuerda_${this.pitches[i]}`);
      s.rotation.x = Math.PI / 2;
      s.position.set(this.stringX(i), strY, 0);
      g.add(s);
      // Clavijas
      const peg = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 12), M.chrome);
      peg.position.set(this.stringX(i), strY + 0.01, -strLen / 2 - 0.01);
      g.add(peg);
      const { hits, times } = makeHits(byString[i]);
      this.strings.push({ mesh: s, hits, times });
      this.animated.push(s);
    }

    // Patas
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * (width / 2 + 0.1), z = sz * (strLen / 2 - 0.05);
      g.add(rod(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, boardY - 0.05, z), 0.02, M.darkSteel));
    }

    // Pórtico: dos columnas y una viga a lo largo de x, sobre el punto de pulsado
    const pluckZ = 0.38;
    const railY = 1.32;
    this.railY = railY;
    for (const sx of [-1, 1]) {
      const x = sx * (width / 2 + 0.22);
      g.add(rod(new THREE.Vector3(x, 0, pluckZ), new THREE.Vector3(x, railY + 0.08, pluckZ), 0.025, M.paint));
      const base = mesh(new THREE.BoxGeometry(0.16, 0.03, 0.16), M.darkSteel);
      base.position.set(x, 0.015, pluckZ);
      g.add(base);
    }
    const railLen = width + 0.44;
    const rail = mesh(new THREE.BoxGeometry(railLen, 0.05, 0.05), M.steel);
    rail.position.set(0, railY, pluckZ);
    g.add(rail);
    // Poleas y banda
    this.pulleys = [];
    for (const sx of [-1, 1]) {
      const p = new THREE.Group();
      p.name = `${this.name}_polea_${sx < 0 ? 'izq' : 'der'}`;
      p.position.set(sx * (railLen / 2 - 0.03), railY + 0.08, pluckZ);
      const wheel = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 24), M.brass);
      wheel.rotation.x = Math.PI / 2;
      const mark = mesh(new THREE.BoxGeometry(0.06, 0.008, 0.022), M.darkSteel);
      p.add(wheel, mark);
      g.add(p);
      this.pulleys.push(p);
      this.animated.push(p);
    }
    for (const dy of [0.045, 0.115]) {
      const belt = mesh(new THREE.BoxGeometry(railLen - 0.06, 0.004, 0.016), M.rubber);
      belt.position.set(0, railY + dy, pluckZ);
      g.add(belt);
    }
    // Motor
    const motor = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 24), M.paintRed);
    motor.rotation.x = Math.PI / 2;
    motor.position.set(railLen / 2 - 0.03, railY + 0.08, pluckZ - 0.1);
    g.add(motor);

    // Carro
    this.carriage = new THREE.Group();
    this.carriage.name = `${this.name}_carro`;
    const cbody = mesh(new THREE.BoxGeometry(0.12, 0.08, 0.1), M.paintRed);
    cbody.position.y = -0.055;
    this.carriage.add(cbody);
    for (const sx of [-1, 1]) {
      const wh = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.07, 16), M.chrome);
      wh.rotation.x = Math.PI / 2;
      wh.position.set(sx * 0.04, 0.035, 0);
      this.carriage.add(wh);
    }
    // Brazo telescópico con púa
    const sleeve = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.28, 16), M.steel);
    sleeve.position.y = -0.22;
    this.carriage.add(sleeve);
    this.plunger = new THREE.Group();
    this.plunger.name = `${this.name}_pua`;
    const shaft = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 12), M.chrome);
    shaft.position.y = 0.15;
    const pick = mesh(new THREE.ConeGeometry(0.018, 0.04, 3), M.paintRed);
    pick.rotation.x = Math.PI;
    pick.position.y = -0.01;
    this.plunger.add(shaft, pick);
    this.carriage.add(this.plunger);
    g.add(this.carriage);
    this.animated.push(this.carriage, this.plunger);

    // Alturas del plunger (relativas al carro) para reposo, carga y contacto
    const contactY = strY - railY - 0.004;
    this.pluckY = { rest: contactY + 0.05, wound: contactY + 0.11, contact: contactY - 0.012 };
    this.pluckZ = pluckZ;

    const all = makeHits(this.notes);
    this.allHits = all.hits; this.allTimes = all.times;
    this.sortedNotes = [...this.notes].sort((a, b) => a.t - b.t);
    this.focusLocal = new THREE.Vector3(0, 0.9, 0.1);
  }

  carriageX(t) {
    const ns = this.sortedNotes;
    if (!ns.length) return 0;
    const i = lastIndexAtOrBefore(this.allTimes, t);
    if (i < 0) return this.stringX(ns[0].string);
    if (i >= ns.length - 1) return this.stringX(ns[i].string);
    const a = ns[i], b = ns[i + 1];
    const gap = b.t - a.t;
    const leave = a.t + Math.min(0.1, gap * 0.25), arrive = b.t - Math.min(0.12, gap * 0.3);
    const xa = this.stringX(a.string), xb = this.stringX(b.string);
    if (arrive <= leave) return t < (a.t + b.t) / 2 ? xa : xb;
    return xa + (xb - xa) * smootherstep((t - leave) / (arrive - leave));
  }

  update(t) {
    const x = this.carriageX(t);
    const h = 1 / 60;
    const acc = (this.carriageX(t + h) - 2 * x + this.carriageX(t - h)) / (h * h);
    this.carriage.position.set(x, this.railY, this.pluckZ);
    this.carriage.rotation.z = Math.max(-0.25, Math.min(0.25, -acc * 0.004)); // inercia
    const u = strikeCurve(this.allHits, this.allTimes, t, { W: 0.3, settle: 0.18, windShare: 0.55 });
    this.plunger.position.y = mapStrike(u, this.pluckY.rest, this.pluckY.wound, this.pluckY.contact);
    for (const p of this.pulleys) p.rotation.z = -x / 0.035;
    for (const s of this.strings) {
      const e = ringEnvelope(s.hits, s.times, t, 0.7);
      const sw = 1 + 2.2 * e;
      s.mesh.scale.set(sw, 1, sw * 0.6 + 0.4);
    }
  }

  panOf(note) { return Math.max(-1, Math.min(1, (this.group.position.x + this.stringX(this.stringOf(note))) / 3.5)); }
}
