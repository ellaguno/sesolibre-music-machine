import * as THREE from 'three';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
import { makeHits, strikeCurve, mapStrike, ringEnvelope, dampedWobble, lastIndexAtOrBefore } from '../core/motion.js';

// Mapa General MIDI → pieza de la batería.
export function drumVoice(note) {
  if (note === 35 || note === 36) return 'kick';
  if (note === 42 || note === 44) return 'hatC';
  if (note === 46) return 'hatO';
  if ([49, 52, 55, 57, 51, 53, 59].includes(note)) return 'crash';
  if ([41, 43, 45].includes(note)) return 'tomL';
  if ([47, 48, 50].includes(note)) return 'tomH';
  return 'snare';
}

function cymbalGeo(r) {
  const pts = [
    new THREE.Vector2(0.001, 0.022), new THREE.Vector2(0.02, 0.021), new THREE.Vector2(0.035, 0.016),
    new THREE.Vector2(0.05, 0.008), new THREE.Vector2(r * 0.6, 0.0), new THREE.Vector2(r, -0.012),
  ];
  return new THREE.LatheGeometry(pts, 64);
}

// Batería de pistones neumáticos: cada pistón se retrae antes del golpe y dispara.
export class PistonDrums {
  constructor(notes, { name = 'Bateria' } = {}) {
    this.name = name;
    this.kind = 'drums';
    this.notes = notes.map((n) => ({ ...n, voice: drumVoice(n.note) }));
    this.group = new THREE.Group();
    this.group.name = name;
    this.animated = [];
    this.parts = {};
    this.used = new Set(this.notes.map((n) => n.voice));
    this.build();
  }

  hitsFor(...voices) { return makeHits(this.notes.filter((n) => voices.includes(n.voice))); }

  drumShell(r, depth, mat) {
    const g = new THREE.Group();
    const M = materials();
    const shell = mesh(new THREE.CylinderGeometry(r, r, depth, 48, 1, true), mat);
    shell.material.side = THREE.DoubleSide;
    g.add(shell);
    for (const s of [-1, 1]) {
      const head = mesh(new THREE.CircleGeometry(r * 0.985, 48), M.skin);
      head.rotation.x = -s * Math.PI / 2;
      head.position.y = s * depth / 2;
      g.add(head);
      const hoop = mesh(new THREE.TorusGeometry(r, 0.008, 8, 48), M.chrome);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = s * (depth / 2 - 0.004);
      g.add(hoop);
    }
    const lugs = 8;
    for (let i = 0; i < lugs; i++) {
      const a = (i / lugs) * Math.PI * 2;
      const lug = mesh(new THREE.BoxGeometry(0.018, depth * 0.5, 0.02), M.chrome);
      lug.position.set(Math.cos(a) * (r + 0.008), 0, Math.sin(a) * (r + 0.008));
      lug.rotation.y = -a;
      g.add(lug);
    }
    return g;
  }

  // Pistón vertical: cuerpo fijo + vástago móvil con cabeza de fieltro.
  verticalPiston(name, x, z, contactY, bodyY) {
    const M = materials();
    const body = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 24), M.brass);
    body.position.set(x, bodyY + 0.11, z);
    this.group.add(body);
    const capT = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 24), M.darkSteel);
    capT.position.set(x, bodyY + 0.225, z);
    this.group.add(capT);
    const capB = capT.clone(); capB.position.y = bodyY - 0.005;
    this.group.add(capB);
    const rodG = new THREE.Group();
    rodG.name = `${this.name}_piston_${name}`;
    const shaft = mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.3, 12), M.chrome);
    shaft.position.y = 0.15;
    const tip = mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.035, 20), M.felt);
    tip.position.y = 0.0175;
    rodG.add(shaft, tip);
    rodG.position.set(x, contactY, z);
    this.group.add(rodG);
    // manguera
    const hose = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x + 0.03, bodyY + 0.2, z), new THREE.Vector3(x + 0.12, bodyY + 0.3, z - 0.05), new THREE.Vector3(x + 0.1, bodyY + 0.45, z - 0.3),
    ]);
    this.group.add(mesh(new THREE.TubeGeometry(hose, 20, 0.007, 8), M.rubber));
    this.animated.push(rodG);
    return { rod: rodG, contactY };
  }

  // Brazo giratorio (golpea platillos).
  swingArm(name, pivotPos, len, dirAngle) {
    const M = materials();
    const pivot = new THREE.Group();
    pivot.name = `${this.name}_brazo_${name}`;
    pivot.position.copy(pivotPos);
    pivot.rotation.y = dirAngle;
    const inner = new THREE.Group();
    inner.name = `${this.name}_brazo_${name}_giro`;
    const arm = rod(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, len), 0.006, M.maple, 10);
    const tip = mesh(new THREE.SphereGeometry(0.014, 16, 12), M.maple);
    tip.position.z = len;
    const hub = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.05, 16), M.darkSteel);
    hub.rotation.z = Math.PI / 2;
    inner.add(arm, tip, hub);
    pivot.add(inner);
    this.group.add(pivot);
    this.animated.push(inner);
    return inner;
  }

  build() {
    const M = materials();
    const g = this.group;
    const plate = mesh(roundedBox(2.4, 0.04, 1.4, 0.02), M.darkSteel, `${this.name}_base`);
    plate.position.set(0.05, 0.02, 0);
    g.add(plate);

    // --- Bombo ---
    const kr = 0.3, kd = 0.36, ky = kr + 0.06, kx = -0.65;
    const kick = this.drumShell(kr, kd, M.paintRed);
    kick.rotation.x = Math.PI / 2;
    kick.name = `${this.name}_bombo`;
    const kickHold = new THREE.Group();
    kickHold.name = `${this.name}_bombo_cuerpo`;
    kickHold.position.set(kx, ky, 0.1);
    kickHold.add(kick);
    g.add(kickHold);
    for (const s of [-1, 1]) g.add(rod(new THREE.Vector3(kx + s * 0.22, 0.04, 0.3), new THREE.Vector3(kx + s * 0.18, ky - 0.1, 0.18), 0.01, M.chrome));
    const backZ = 0.1 - kd / 2;
    const kbody = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.26, 24), M.brass);
    kbody.rotation.x = Math.PI / 2;
    kbody.position.set(kx, ky - 0.05, backZ - 0.42);
    g.add(kbody);
    g.add(rod(new THREE.Vector3(kx, 0.04, backZ - 0.42), new THREE.Vector3(kx, ky - 0.1, backZ - 0.42), 0.02, M.darkSteel));
    const beater = new THREE.Group();
    beater.name = `${this.name}_mazo_bombo`;
    const bshaft = mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.36, 12), M.chrome);
    bshaft.rotation.x = Math.PI / 2;
    bshaft.position.z = -0.18;
    const bhead = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 24), M.felt);
    bhead.rotation.x = Math.PI / 2;
    bhead.position.z = -0.025;
    beater.add(bshaft, bhead);
    beater.position.set(kx, ky - 0.05, backZ);
    g.add(beater);
    this.animated.push(beater, kickHold);
    this.parts.kick = { obj: beater, hold: kickHold, holdPos: kickHold.position.clone(), contactZ: backZ - 0.002, ...this.hitsFor('kick') };

    // --- Pórtico para pistones verticales ---
    const gx = 0.1, gz = -0.5, gy = 1.6;
    g.add(rod(new THREE.Vector3(gx, 0.04, gz), new THREE.Vector3(gx, gy, gz), 0.03, M.paint));
    const beam = mesh(new THREE.BoxGeometry(1.1, 0.06, 0.06), M.paint);
    beam.position.set(gx, gy, gz);
    g.add(beam);

    const drumsV = [{ key: 'snare', x: 0.02, z: 0.05, r: 0.18, d: 0.14, top: 0.72, mat: M.chrome }];
    if (this.used.has('tomH')) drumsV.push({ key: 'tomH', x: -0.32, z: -0.3, r: 0.14, d: 0.16, top: 0.96, mat: M.paintRed });
    if (this.used.has('tomL')) drumsV.push({ key: 'tomL', x: 0.38, z: -0.25, r: 0.17, d: 0.2, top: 0.82, mat: M.paintRed });
    for (const d of drumsV) {
      const shell = this.drumShell(d.r, d.d, d.mat);
      const hold = new THREE.Group();
      hold.name = `${this.name}_${d.key}_cuerpo`;
      hold.position.set(d.x, d.top - d.d / 2, d.z);
      hold.add(shell);
      g.add(hold);
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * Math.PI * 2 + 0.3;
        g.add(rod(new THREE.Vector3(d.x + Math.cos(a) * 0.2, 0.04, d.z + Math.sin(a) * 0.2), new THREE.Vector3(d.x, d.top - d.d - 0.02, d.z), 0.008, M.chrome));
      }
      const bodyY = d.top + 0.28;
      // brazo del pórtico hasta el pistón
      g.add(rod(new THREE.Vector3(d.x, gy, gz), new THREE.Vector3(d.x, gy, d.z), 0.018, M.paint));
      g.add(rod(new THREE.Vector3(d.x, bodyY + 0.23, d.z), new THREE.Vector3(d.x, gy, d.z), 0.014, M.darkSteel));
      const p = this.verticalPiston(d.key, d.x, d.z, d.top + 0.002, bodyY);
      this.animated.push(hold);
      this.parts[d.key] = { ...p, hold, holdPos: hold.position.clone(), ...this.hitsFor(d.key) };
    }

    // --- Hihat ---
    const hx = 0.72, hz = 0.2, hy = 0.92, hr = 0.17;
    g.add(rod(new THREE.Vector3(hx, 0.04, hz), new THREE.Vector3(hx, hy + 0.12, hz), 0.009, M.chrome));
    const lower = mesh(cymbalGeo(hr), M.cymbal);
    lower.material.side = THREE.DoubleSide;
    lower.rotation.x = Math.PI;
    lower.position.set(hx, hy, hz);
    g.add(lower);
    const upper = new THREE.Group();
    upper.name = `${this.name}_hihat_superior`;
    upper.add(mesh(cymbalGeo(hr), M.cymbal));
    upper.position.set(hx, hy + 0.006, hz);
    g.add(upper);
    // Pistón del hihat (abre y cierra), debajo
    const hb = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.18, 20), M.brass);
    hb.position.set(hx, 0.2, hz);
    g.add(hb);
    const hatArm = this.swingArm('hihat', new THREE.Vector3(hx - 0.42, hy + 0.05, hz + 0.02), 0.3, Math.PI / 2);
    this.parts.hat = { upper, arm: hatArm, baseY: hy + 0.006, ...this.hitsFor('hatC', 'hatO') };
    this.parts.hatOpen = this.notes.filter((n) => n.voice === 'hatO').map((n) => [n.t, n.t + Math.max(n.dur, 0.18)]);
    g.add(rod(new THREE.Vector3(hx - 0.42, 0.04, hz + 0.02), new THREE.Vector3(hx - 0.42, hy + 0.03, hz + 0.02), 0.012, M.darkSteel));

    // --- Platillo ---
    const cx = 0.95, cz = -0.3, cy = 1.35, cr = 0.24;
    g.add(rod(new THREE.Vector3(cx, 0.04, cz), new THREE.Vector3(cx, cy - 0.02, cz), 0.01, M.chrome));
    const crash = new THREE.Group();
    crash.name = `${this.name}_platillo`;
    crash.position.set(cx, cy, cz);
    const cm = mesh(cymbalGeo(cr), M.cymbal);
    crash.add(cm);
    crash.rotation.x = 0.25;
    g.add(crash);
    const crashArm = this.swingArm('platillo', new THREE.Vector3(cx, cy + 0.1, cz + 0.62), 0.42, Math.PI);
    g.add(rod(new THREE.Vector3(cx, 0.04, cz + 0.62), new THREE.Vector3(cx, cy + 0.08, cz + 0.62), 0.014, M.darkSteel));
    this.animated.push(crash);
    this.parts.crash = { obj: crash, arm: crashArm, ...this.hitsFor('crash') };

    this.focusLocal = new THREE.Vector3(0.1, 0.8, 0);
  }

  update(t) {
    const P = this.parts;
    // Bombo: el mazo sale de detrás hacia el parche trasero.
    {
      const k = P.kick;
      const u = strikeCurve(k.hits, k.times, t, { W: 0.32, settle: 0.12 });
      k.obj.position.z = mapStrike(u, k.contactZ - 0.07, k.contactZ - 0.17, k.contactZ);
      const w = dampedWobble(k.hits, k.times, t, { freq: 9, decay: 0.12 });
      k.hold.position.z = k.holdPos.z + 0.004 * w;
    }
    for (const key of ['snare', 'tomH', 'tomL']) {
      const d = P[key];
      if (!d) continue;
      const u = strikeCurve(d.hits, d.times, t, { W: 0.26, settle: 0.1 });
      d.rod.position.y = mapStrike(u, d.contactY + 0.05, d.contactY + 0.14, d.contactY);
      d.hold.position.y = d.holdPos.y - 0.003 * ringEnvelope(d.hits, d.times, t, 0.05);
    }
    // Hihat: el superior se abre en notas abiertas; un brazo lo golpea.
    {
      const h = P.hat;
      let open = 0;
      for (const [a, b] of P.hatOpen) {
        if (t >= a - 0.08 && t <= b + 0.06) open = Math.max(open, Math.min(1, (t - (a - 0.08)) / 0.06, (b + 0.06 - t) / 0.05));
      }
      h.upper.position.y = h.baseY + 0.03 * open;
      const u = strikeCurve(h.hits, h.times, t, { W: 0.22, settle: 0.08 });
      h.arm.rotation.x = -mapStrike(u, 0.2, 0.75, -0.09);
      h.upper.rotation.z = 0.02 * dampedWobble(h.hits, h.times, t, { freq: 5, decay: 0.25 });
    }
    {
      const c = P.crash;
      const u = strikeCurve(c.hits, c.times, t, { W: 0.4, settle: 0.15 });
      c.arm.rotation.x = -mapStrike(u, 0.1, 0.8, -0.35);
      c.obj.rotation.x = 0.25 + 0.12 * dampedWobble(c.hits, c.times, t, { freq: 2.2, decay: 1.2 });
      c.obj.rotation.z = 0.06 * dampedWobble(c.hits, c.times, t, { freq: 1.7, decay: 1.4 });
    }
  }

  panOf(note) {
    const pos = { kick: -0.65, snare: 0.02, tomH: -0.32, tomL: 0.38, hatC: 0.72, hatO: 0.72, crash: 0.95 }[drumVoice(note)] ?? 0;
    return Math.max(-1, Math.min(1, (this.group.position.x + pos) / 3.5));
  }

  // Tiempo de carga de cada golpe (para el siseo neumático).
  windupTime(note) { return note.t - (note.voice === 'kick' ? 0.3 : 0.22); }
}
