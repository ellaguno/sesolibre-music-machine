import * as THREE from 'three';
import { materials, mesh, rod, roundedBox, twoSided } from '../scene/materials.js';
import { rig } from '../rig/channels.js';
import { buildGauge, buildBellows } from './neumatica.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const lathe = (prof, seg = 32) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg);

// Campana de Bessel: r(z) = b / (z0 + len − z)^γ, estrecha y casi recta al principio y
// abriéndose de golpe al final, como la de una trompa. Empieza en r0 y termina en R.
function bellGeo(R, len, r0 = 0.0075, gamma = 0.78) {
  const k = Math.pow(r0 / R, 1 / gamma), z0 = (k * len) / (1 - k), b = R * Math.pow(z0, gamma);
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const u = 1 - Math.pow(1 - i / 40, 1.8); // más muestras hacia la boca
    const z = u * len;
    pts.push(new THREE.Vector2(b / Math.pow(z0 + len - z, gamma), z));
  }
  return new THREE.LatheGeometry(pts, 48);
}

// Tubería enrollada: del pistón baja, da una vuelta ovalada por detrás (más vueltas a
// más grave, como el tubo de una trompa) y sale al frente hacia la campana.
function coilPath(x, y, yIn, zIn, zOut, turns, hh, dz) {
  // aro colgado bajo el eje: entra por arriba desde atrás, da sus vueltas hacia delante
  // y sale otra vez por arriba, derecho a la campana
  const cz = (zIn + zOut) / 2 - 0.005, cy = y - hh;
  const pts = [V3(x, yIn, zIn), V3(x, y + 0.012, zIn + 0.012), V3(x, y, cz - dz * 0.75)];
  const N = Math.round(turns * 20);
  for (let k = 0; k <= N; k++) {
    const a = (k / 20) * Math.PI * 2;
    pts.push(V3(x + 0.012 * (k / 20 - turns / 2), cy + hh * Math.cos(a), cz + dz * Math.sin(a)));
  }
  pts.push(V3(x, y, cz + dz * 0.75), V3(x, y, zOut));
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
}

// Fanfarria neumática: un instrumento de metal por nota, en gradas (graves abajo). El aire
// llega por el colector de la grada a un pistón con botón de nácar que baja mientras la
// nota suena; de ahí la tubería da sus vueltas y sale por una campana con aro, guirnalda
// y tirante. Un fuelle de cuero y un manómetro muestran cuánto aire se usa.
export const metales = {
  id: 'metales',
  name: 'Fanfarria neumática',
  accepts: ['trompeta', 'corno', 'trombon', 'tuba'],
  canonical: [41, 76],
  row: 2, hint: 0.7,
  focus: [0, 1.0, 0],
  dist: 3.0,
  build(notes) {
    const M = materials();
    const g = new THREE.Group();
    g.name = 'Metales';
    const brass2 = twoSided(M.brass);
    let pitches = [...new Set(notes.map((n) => n.note))].sort((a, b) => a - b);
    if (pitches.length > 36) pitches = pitches.filter((_, i) => i % Math.ceil(pitches.length / 36) === 0);
    const lo = pitches[0], hi = pitches[pitches.length - 1];
    const bellR = (n) => 0.045 + 0.12 * Math.pow(2, (lo - n) / 16);
    // Gradas de hasta 10 campanas; la primera (abajo) con las más graves
    const tiers = [];
    for (let i = 0; i < pitches.length; i += 10) tiers.push(pitches.slice(i, i + 10));
    let y = 0.55;
    const rows = [];
    for (const tier of tiers) {
      const maxR = Math.max(...tier.map(bellR));
      const ws = tier.map((n) => bellR(n) * 2 + 0.035);
      const total = ws.reduce((a, b) => a + b, 0);
      let cx = -total / 2;
      const xs = ws.map((w) => { const c = cx + w / 2; cx += w; return c; });
      rows.push({ tier, xs, y: y + maxR, maxR, total });
      y += maxR * 2 + 0.12;
    }
    const height = y;
    const width = Math.max(...rows.map((r) => r.total)) + 0.3;
    const zMan = -0.3, zValve = -0.24, zBell = -0.05;

    // Bastidor: dos montantes de hierro fundido torneados, con pie en arco y remate
    for (const a of [-1, 1]) {
      const sx = a * (width / 2 + 0.02), H = height + 0.05;
      const col = mesh(lathe([[0, 0], [0.05, 0], [0.05, 0.03], [0.036, 0.06], [0.03, 0.12], [0.026, H * 0.5], [0.03, H - 0.08], [0.042, H - 0.05], [0.042, H - 0.02], [0.03, H], [0, H]], 24), M.darkSteel);
      col.position.set(sx, 0, -0.12);
      g.add(col);
      const fin = mesh(lathe([[0, 0], [0.028, 0], [0.034, 0.02], [0.02, 0.04], [0.026, 0.055], [0, 0.08]], 20), M.brass);
      fin.position.set(sx, H, -0.12);
      g.add(fin);
      // pie: arco bajo hacia delante y hacia atrás
      const foot = new THREE.CatmullRomCurve3([V3(sx, 0.02, -0.52), V3(sx, 0.09, -0.3), V3(sx, 0.11, -0.12), V3(sx, 0.09, 0.08), V3(sx, 0.02, 0.26)]);
      g.add(mesh(new THREE.TubeGeometry(foot, 40, 0.022, 10), M.darkSteel));
      for (const fz of [-0.52, 0.26]) {
        const pad = mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.02, 18), M.brass);
        pad.position.set(sx, 0.01, fz);
        g.add(pad);
      }
    }

    rows.forEach((row, ri) => {
      // Repisa de nogal con canto de latón, apoyada en ménsulas
      const shelfY = row.y - row.maxR - 0.04;
      const shelf = mesh(roundedBox(width, 0.028, 0.46, 0.008), M.walnut);
      shelf.position.set(0, shelfY, -0.07);
      g.add(shelf);
      g.add(rod(V3(-width / 2, shelfY + 0.006, 0.165), V3(width / 2, shelfY + 0.006, 0.165), 0.007, M.brass, 10));
      for (const a of [-1, 1]) {
        const br = new THREE.CatmullRomCurve3([V3(a * (width / 2 - 0.01), shelfY - 0.09, -0.12), V3(a * (width / 2 - 0.02), shelfY - 0.03, 0.0), V3(a * (width / 2 - 0.02), shelfY - 0.016, 0.12)]);
        g.add(mesh(new THREE.TubeGeometry(br, 16, 0.008, 8), M.darkSteel));
      }
      // Colector de aire de la grada: tubo con bridas y tapas
      const manY = row.y - 0.04;
      g.add(rod(V3(-width / 2 + 0.04, manY, zMan), V3(width / 2 - 0.04, manY, zMan), 0.022, M.brass, 20));
      for (const a of [-1, 1]) {
        const capE = mesh(lathe([[0, 0], [0.027, 0], [0.027, 0.012], [0.018, 0.024], [0, 0.028]], 20), M.brass);
        capE.rotation.z = -a * Math.PI / 2;
        capE.position.set(a * (width / 2 - 0.04), manY, zMan);
        g.add(capE);
      }

      row.tier.forEach((n, i) => {
        const x = row.xs[i], r = bellR(n), blen = 0.2 + r * 1.7;
        const lowness = (hi - n) / Math.max(1, hi - lo);
        // brida y toma en el colector
        const fl = mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.01, 20), M.brass);
        fl.rotation.z = Math.PI / 2;
        fl.position.set(x, manY, zMan);
        g.add(fl);
        g.add(rod(V3(x, manY, zMan), V3(x, manY + 0.02, zValve - 0.01), 0.008, M.brass, 10));
        // Pistón: camisa con tapas moleteadas y, arriba, el botón de nácar que baja
        const vy = row.y + 0.035;
        const casing = mesh(lathe([[0.0175, -0.045], [0.02, -0.045], [0.02, -0.036], [0.0165, -0.034], [0.0165, 0.034], [0.02, 0.036], [0.02, 0.046], [0.0175, 0.046]], 24), M.brass);
        casing.position.set(x, vy, zValve);
        g.add(casing);
        const bottom = mesh(lathe([[0, -0.012], [0.012, -0.012], [0.017, -0.004], [0.017, 0], [0, 0]], 20), M.brass);
        bottom.position.set(x, vy - 0.045, zValve);
        g.add(bottom);
        const valve = new THREE.Group();
        valve.name = `Metales_valvula_${n}`;
        valve.position.set(x, vy + 0.046, zValve);
        const stem = mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.03, 8), M.chrome);
        stem.position.y = 0.015;
        const btnCup = mesh(lathe([[0, 0], [0.012, 0], [0.013, 0.006], [0.0115, 0.008], [0, 0.008]], 20), M.brass);
        btnCup.position.y = 0.03;
        const pearl = mesh(new THREE.SphereGeometry(0.0105, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.enamel);
        pearl.scale.y = 0.45;
        pearl.position.y = 0.037;
        valve.add(stem, btnCup, pearl);
        rig(valve, 'sostener', 'pos.y', { notas: n, reposo: 0, activo: -0.022, ataque: 0.06, suelta: 0.08 });
        g.add(valve);
        // Tubería enrollada del pistón a la campana: más vueltas y más alta a más grave
        const turns = 1 + Math.round(lowness * 2);
        const hh = Math.min((row.maxR + 0.02) / 2, 0.03 + 0.03 * lowness + r * 0.18);
        const coil = coilPath(x, row.y, vy - 0.06, zValve + 0.012, zBell, turns, hh, Math.min(0.075, hh * 1.3));
        g.add(mesh(new THREE.TubeGeometry(coil, 40 + 30 * turns, 0.0065, 10), M.brass));
        // virolas donde la tubería entra y sale
        for (const [px, py, pz] of [[x, row.y, zBell - 0.004]]) {
          const fer = mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 0.012, 14), M.brass);
          fer.rotation.x = Math.PI / 2;
          fer.position.set(px, py, pz);
          g.add(fer);
        }
        // Campana hacia el público, con aro enrollado, guirnalda y tirante; "respira" al sonar
        const bell = new THREE.Group();
        bell.name = `Metales_campana_${n}`;
        bell.position.set(x, row.y, zBell);
        const b = mesh(bellGeo(r, blen), brass2);
        b.rotation.x = Math.PI / 2;
        bell.add(b);
        const rim = mesh(new THREE.TorusGeometry(r + 0.002, 0.0038, 10, 56), M.brass);
        rim.position.z = blen + 0.0015;
        bell.add(rim);
        // guirnalda: banda grabada donde la campana empieza a abrirse
        const gz = blen * 0.62, k = Math.pow(0.0075 / r, 1 / 0.78), z0 = (k * blen) / (1 - k);
        const gr = (r * Math.pow(z0, 0.78)) / Math.pow(z0 + blen - gz, 0.78);
        const garland = mesh(new THREE.CylinderGeometry(gr + 0.0022, gr + 0.0018, 0.022, 32, 1, true), brass2);
        garland.rotation.x = Math.PI / 2;
        garland.position.z = gz;
        bell.add(garland);
        for (const dzz of [-0.011, 0.011]) {
          const bead = mesh(new THREE.TorusGeometry(gr + 0.0022, 0.0013, 6, 32), M.brass);
          bead.position.z = gz + dzz;
          bell.add(bead);
        }
        rig(bell, 'sostener', 'scale', { notas: n, reposo: 1, activo: 1.045, ataque: 0.03, suelta: 0.15 });
        g.add(bell);
        // tirante con abrazadera de la guirnalda a la repisa
        g.add(rod(V3(x, row.y - gr - 0.002, zBell + gz), V3(x, shelfY + 0.014, zBell + gz - 0.03), 0.0035, M.brass, 8));
        const foot = mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.006, 14), M.brass);
        foot.position.set(x, shelfY + 0.017, zBell + gz - 0.03);
        g.add(foot);
      });
      // codo vertical que une los colectores de las gradas
      if (ri > 0) {
        const xr = width / 2 - 0.06, y0 = rows[ri - 1].y - 0.04;
        g.add(rod(V3(xr, y0, zMan - 0.03), V3(xr, manY, zMan - 0.03), 0.02, M.brass, 16));
        for (const yy of [y0, manY]) g.add(rod(V3(xr, yy, zMan - 0.03), V3(xr, yy, zMan), 0.02, M.brass, 16));
      }
    });

    // Fuelle de cuero (detrás) con tapa de madera: se vacía con el aire en uso
    const bel = buildBellows({ w: 0.5, d: 0.4, h: 0.4, folds: 4, name: 'Metales_fuelle', amp: -0.35, max: 4 });
    bel.position.set(-width / 2 + 0.35, 0.03, -0.68);
    g.add(bel);
    const air = new THREE.CatmullRomCurve3([V3(-width / 2 + 0.35, 0.34, -0.5), V3(-width / 2 + 0.35, 0.42, -0.4), V3(-width / 2 + 0.3, rows[0].y - 0.1, -0.33), V3(-width / 2 + 0.2, rows[0].y - 0.04, zMan)]);
    g.add(mesh(new THREE.TubeGeometry(air, 40, 0.022, 14), M.leather));
    // Manómetro en su brazo, en el montante derecho
    const gauge = buildGauge({ R: 0.1, name: 'Metales', max: 5 });
    gauge.group.position.set(width / 2 + 0.05, height - 0.2, 0.0);
    g.add(gauge.group);
    g.add(rod(V3(width / 2 + 0.02, height - 0.2, -0.12), V3(width / 2 + 0.05, height - 0.2, -0.03), 0.01, M.brass, 10));
    return g;
  },
};
