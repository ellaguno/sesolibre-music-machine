import * as THREE from 'three';
import { materials, mesh, rod, roundedBox, twoSided } from '../scene/materials.js';
import { rig } from '../rig/channels.js';

function bellGeo(r, len) {
  // Campana que se abre exponencialmente desde un tubo estrecho
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24;
    const radius = 0.012 + (r - 0.012) * Math.pow(u, 3.2);
    pts.push(new THREE.Vector2(radius, u * len));
  }
  pts.push(new THREE.Vector2(r + 0.006, len));
  return new THREE.LatheGeometry(pts, 40);
}

// Fanfarria neumática: una campana de latón por nota en gradas (graves abajo),
// con su válvula que baja mientras suena; un fuelle de cuero y un manómetro
// muestran cuánto aire se está usando.
export const metales = {
  id: 'metales',
  name: 'Fanfarria neumática',
  accepts: ['trompeta', 'corno', 'trombon', 'tuba'],
  canonical: [41, 76],
  place: [2.8, -1.6, -0.45],
  focus: [0, 1.0, 0],
  dist: 3.0,
  build(notes) {
    const M = materials();
    const g = new THREE.Group();
    g.name = 'Metales';
    let pitches = [...new Set(notes.map((n) => n.note))].sort((a, b) => a - b);
    if (pitches.length > 36) pitches = pitches.filter((_, i) => i % Math.ceil(pitches.length / 36) === 0);
    const lo = pitches[0];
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

    // Bastidor: dos torres y repisas
    for (const a of [-1, 1]) {
      g.add(rod(new THREE.Vector3(a * width / 2, 0, -0.25), new THREE.Vector3(a * width / 2, height + 0.1, -0.25), 0.035, M.paint, 16));
      g.add(rod(new THREE.Vector3(a * width / 2, 0, 0.15), new THREE.Vector3(a * width / 2, height - 0.3, 0.05), 0.025, M.paint, 16));
    }
    rows.forEach((row, ri) => {
      // Tubo de aire de la grada
      const manifold = rod(new THREE.Vector3(-width / 2, row.y, -0.25), new THREE.Vector3(width / 2, row.y, -0.25), 0.03, M.brass, 20);
      g.add(manifold);
      const shelf = mesh(new THREE.BoxGeometry(width, 0.025, 0.42), M.paint);
      shelf.position.set(0, row.y - row.maxR - 0.04, -0.05);
      g.add(shelf);
      row.tier.forEach((n, i) => {
        const x = row.xs[i], r = bellR(n), blen = 0.22 + r * 1.6;
        // tubo desde el colector hasta la campana
        g.add(rod(new THREE.Vector3(x, row.y, -0.25), new THREE.Vector3(x, row.y, -0.05), 0.012, M.brass, 12));
        // válvula
        const vbody = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.07, 16), M.brass);
        vbody.position.set(x, row.y + 0.02, -0.16);
        g.add(vbody);
        const valve = new THREE.Group();
        valve.name = `Metales_valvula_${n}`;
        valve.position.set(x, row.y + 0.07, -0.16);
        const stem = mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.04, 8), M.chrome);
        stem.position.y = 0.01;
        const cap = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.01, 16), M.enamel);
        cap.position.y = 0.032;
        valve.add(stem, cap);
        rig(valve, 'sostener', 'pos.y', { notas: n, reposo: 0, activo: -0.022, ataque: 0.06, suelta: 0.08 });
        g.add(valve);
        // campana apuntando al público, que "respira" al sonar
        const bell = new THREE.Group();
        bell.name = `Metales_campana_${n}`;
        bell.position.set(x, row.y, -0.05);
        const b = mesh(bellGeo(r, blen), twoSided(M.brass));
        b.rotation.x = Math.PI / 2;
        bell.add(b);
        const lip = mesh(new THREE.TorusGeometry(r + 0.004, 0.005, 8, 40), M.brass);
        lip.position.z = blen;
        bell.add(lip);
        rig(bell, 'sostener', 'scale', { notas: n, reposo: 1, activo: 1.045, ataque: 0.03, suelta: 0.15 });
        g.add(bell);
      });
      // codo vertical que une las gradas
      if (ri > 0) g.add(rod(new THREE.Vector3(width / 2 - 0.05, rows[ri - 1].y, -0.25), new THREE.Vector3(width / 2 - 0.05, row.y, -0.25), 0.03, M.brass, 16));
    });

    // Fuelle de cuero (detrás) con tapa de madera: se infla con el aire en uso
    const bel = new THREE.Group();
    bel.name = 'Metales_fuelle';
    bel.position.set(-width / 2 + 0.35, 0.05, -0.65);
    for (let k = 0; k < 6; k++) {
      const fold = mesh(new THREE.BoxGeometry(0.5 - (k % 2) * 0.04, 0.06, 0.4 - (k % 2) * 0.04), M.leather);
      fold.position.y = 0.03 + k * 0.06;
      bel.add(fold);
    }
    const lid = mesh(new THREE.BoxGeometry(0.54, 0.03, 0.44), M.rosewood);
    lid.position.y = 0.38;
    bel.add(lid);
    rig(bel, 'actividad', 'scale.y', { amp: -0.35, max: 4 });
    g.add(bel);
    g.add(rod(new THREE.Vector3(-width / 2 + 0.35, 0.3, -0.45), new THREE.Vector3(-width / 2 + 0.35, rows[0].y, -0.25), 0.03, M.brass, 16));
    // Manómetro
    const gauge = new THREE.Group();
    gauge.position.set(width / 2 + 0.02, height - 0.2, 0.08);
    const face = mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 40), M.enamel);
    face.rotation.x = Math.PI / 2;
    const rim = mesh(new THREE.TorusGeometry(0.11, 0.012, 10, 40), M.brass);
    gauge.add(face, rim);
    const needle = new THREE.Group();
    needle.name = 'Metales_aguja';
    needle.position.z = 0.02;
    const nd = mesh(new THREE.BoxGeometry(0.006, 0.09, 0.004), M.paintRed);
    nd.position.y = 0.04;
    needle.add(nd);
    rig(needle, 'actividad', 'rot.z', { reposo: 1.2, amp: -2.4, max: 5 });
    gauge.add(needle);
    g.add(gauge);
    return g;
  },
};
