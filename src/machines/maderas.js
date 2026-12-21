import * as THREE from 'three';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
import { rig } from '../rig/channels.js';
import { buildBellows } from './neumatica.js';


const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const lathe = (prof, seg = 24) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), seg);
const HOLE = new THREE.MeshStandardMaterial({ name: 'Hueco', color: 0x070605, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });

// Placa de latón grabada con el nombre del registro
const plates = {};
function plateMat(text) {
  if (plates[text]) return plates[text];
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#e9c77a'); gr.addColorStop(0.5, '#c99a45'); gr.addColorStop(1, '#a87a30');
  x.fillStyle = gr; x.fillRect(0, 0, 512, 128);
  x.strokeStyle = '#5a3d12'; x.lineWidth = 5; x.strokeRect(10, 10, 492, 108);
  x.lineWidth = 2; x.strokeRect(20, 20, 472, 88);
  x.fillStyle = '#3a2508'; x.font = 'italic bold 60px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 256, 68);
  for (const px of [36, 476]) { x.beginPath(); x.arc(px, 64, 8, 0, 7); x.fillStyle = '#7a5520'; x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return (plates[text] = new THREE.MeshPhysicalMaterial({ name: 'Placa', map: t, metalness: 0.8, roughness: 0.3, clearcoat: 0.4 }));
}

// Boca de un tubo labial: ventana oscura, labio superior en mitra y orejas a los lados (mira a +z)
function flueMouth(r, mat) {
  const g = new THREE.Group(), w = r * 1.15, mh = r * 0.42;
  const win = mesh(new THREE.PlaneGeometry(w, mh), HOLE);
  win.position.set(0, mh / 2, r + 0.0006);
  g.add(win);
  const up = new THREE.Shape();
  up.moveTo(-w / 2, mh); up.lineTo(w / 2, mh); up.lineTo(w / 2, mh + r * 0.35); up.quadraticCurveTo(0, mh + r * 1.5, -w / 2, mh + r * 0.35); up.closePath();
  const lip = mesh(new THREE.ExtrudeGeometry(up, { depth: 0.0012, bevelEnabled: false }), mat);
  lip.position.z = r - 0.0004;
  g.add(lip);
  const lo = new THREE.Shape();
  lo.moveTo(-w / 2, 0); lo.lineTo(w / 2, 0); lo.lineTo(w / 2, -r * 0.25); lo.quadraticCurveTo(0, -r * 1.1, -w / 2, -r * 0.25); lo.closePath();
  const lip2 = mesh(new THREE.ExtrudeGeometry(lo, { depth: 0.0012, bevelEnabled: false }), mat);
  lip2.position.z = r - 0.0004;
  g.add(lip2);
  for (const s of [-1, 1]) {
    const ear = mesh(new THREE.BoxGeometry(0.0015, mh * 1.5, r * 0.55), mat);
    ear.position.set(s * (w / 2 + 0.0008), mh / 2, r + r * 0.2);
    g.add(ear);
  }
  return g;
}

// Llave de madera: agujero, platillo de plata con zapatilla y varilla hacia el eje
function toneKey(r, M, open) {
  const g = new THREE.Group();
  const hole = mesh(new THREE.CircleGeometry(r * 0.28, 14), HOLE);
  hole.position.z = r + 0.0004;
  g.add(hole);
  if (!open) {
    const cup = mesh(new THREE.CylinderGeometry(r * 0.38, r * 0.38, 0.003, 16), M.silver);
    cup.rotation.x = Math.PI / 2; cup.position.z = r + 0.003;
    const arm = mesh(new THREE.BoxGeometry(0.0022, r * 1.4, 0.002), M.silver);
    arm.position.set(r * 0.25, r * 0.7, r + 0.003);
    const post = mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.006, 8), M.silver);
    post.rotation.x = Math.PI / 2; post.position.set(r * 0.25, r * 1.4, r + 0.001);
    g.add(cup, arm, post);
  }
  return g;
}

const RANKS = [
  // instrumento, nombre en la placa, material, rango canónico
  ['flautin', 'Flautín', 'silver', [84, 102]],
  ['flauta', 'Flauta', 'silver', [72, 95]],
  ['oboe', 'Oboe', 'ebony', [60, 83]],
  ['clarinete', 'Clarinete', 'ebony', [52, 75]],
  ['fagot', 'Fagot', 'varnishDark', [36, 59]],
];

// Calíope de maderas: un registro de tubos por instrumento sobre su secreto (caja de viento).
// Cada tubo tiene una tapa con bisagra que se abre mientras la nota suena; un fuelle
// central respira según el aire que se usa.
export const maderas = {
  id: 'maderas',
  name: 'Calíope de maderas',
  accepts: RANKS.map((r) => r[0]),
  canonicalNotes() {
    const out = [];
    for (const [inst, , , [a, b]] of RANKS) for (let n = a; n <= b; n++) out.push({ note: n, inst });
    return out;
  },
  row: 2, hint: 0,
  focus: [0, 1.0, 0],
  dist: 3.0,
  build(notes) {
    const M = materials();
    const g = new THREE.Group();
    g.name = 'Maderas';
    const ranks = RANKS.map(([inst, label, mat]) => {
      let ps = [...new Set(notes.filter((n) => n.inst === inst).map((n) => n.note))].sort((a, b) => a - b);
      if (ps.length > 24) ps = ps.filter((_, i) => i % Math.ceil(ps.length / 24) === 0);
      return { inst, label, mat: M[mat], pitches: ps };
    }).filter((r) => r.pitches.length);
    const spacing = 0.07;
    const pipeH = (n) => 0.25 + 1.1 * Math.pow(2, (36 - n) / 30);
    const pipeR = (n) => 0.016 + 0.02 * Math.pow(2, (36 - n) / 24);
    // Registros uno detrás de otro, escalonados en altura (como un órgano)
    const depth = ranks.length * 0.24;
    const widths = ranks.map((r) => (r.pitches.length - 1) * spacing);
    const W = Math.max(...widths, 0.5) + 0.4;
    ranks.forEach((rk, ri) => {
      const z = depth / 2 - ri * 0.24 - 0.12;
      const chestY = 0.45 + ri * 0.12;
      const cw = widths[ri] + 0.2;
      const flue = rk.inst === 'flauta' || rk.inst === 'flautin';
      // Secreto: caja de nogal con cornisa, tablero de tubos y panel enmarcado al frente
      const chest = mesh(roundedBox(cw, 0.14, 0.18, 0.012), M.walnut, `Maderas_secreto_${rk.inst}`);
      chest.position.set(0, chestY, z);
      g.add(chest);
      const toe = mesh(roundedBox(cw + 0.02, 0.016, 0.2, 0.005), M.rosewood);
      toe.position.set(0, chestY + 0.074, z);
      g.add(toe);
      const plinth = mesh(roundedBox(cw + 0.024, 0.02, 0.204, 0.006), M.rosewood);
      plinth.position.set(0, chestY - 0.072, z);
      g.add(plinth);
      const pw = Math.min(0.2, cw * 0.3);
      for (const [px, pwid] of [[-cw / 2 + 0.06 + pw / 2, pw], [cw / 2 - 0.06 - pw / 2, pw]]) {
        const panel = mesh(roundedBox(pwid, 0.075, 0.01, 0.004), M.rosewood);
        panel.position.set(px, chestY, z + 0.09 + 0.012);
        g.add(panel);
      }
      const plate = mesh(new THREE.PlaneGeometry(0.2, 0.05), plateMat(rk.label));
      plate.position.set(0, chestY, z + 0.09 + 0.0155);
      g.add(plate);
      const rim = mesh(roundedBox(0.212, 0.062, 0.006, 0.003), M.brass);
      rim.position.set(0, chestY, z + 0.09 + 0.008);
      g.add(rim);
      // Patas torneadas con travesaño
      for (const a of [-1, 1]) {
        const lx = a * (cw / 2 - 0.04), H = chestY - 0.082;
        const leg = mesh(lathe([[0, 0], [0.022, 0], [0.024, 0.02], [0.016, 0.05], [0.02, H * 0.3], [0.013, H * 0.55], [0.02, H * 0.8], [0.016, H - 0.03], [0.024, H - 0.015], [0.024, H], [0, H]]), M.walnut);
        leg.position.set(lx, 0, z);
        g.add(leg);
      }
      g.add(rod(V3(-cw / 2 + 0.04, 0.12, z), V3(cw / 2 - 0.04, 0.12, z), 0.01, M.walnut, 10));
      // Tablero de sujeción (rackboard) sobre postes
      const base = chestY + 0.082;
      const rackY = base + 0.085;
      const rack = mesh(roundedBox(cw - 0.04, 0.012, 0.075, 0.004), M.walnut);
      rack.position.set(0, rackY, z);
      g.add(rack);
      for (const a of [-1, 1]) g.add(rod(V3(a * (cw / 2 - 0.05), base, z - 0.025), V3(a * (cw / 2 - 0.05), rackY, z - 0.025), 0.006, M.brass, 8));

      rk.pitches.forEach((n, i) => {
        const x = -widths[ri] / 2 + i * spacing;
        const h = pipeH(n), r = Math.min(pipeR(n), spacing * 0.42);
        const fh = Math.min(0.16, 0.09 + h * 0.06); // pie
        let top = r;
        let prof;
        if (flue) {
          // tubo labial de metal: pie cónico, cuerpo cilíndrico, borde enrollado
          prof = [[0.003, 0], [r * 0.22, 0.004], [r * 0.95, fh - 0.004], [r, fh], [r, h - 0.004], [r * 1.06, h - 0.002], [r * 1.06, h], [r * 0.95, h]];
        } else {
          // tubo de lengüeta de madera torneada: bota, cuerpo (cónico en el oboe, recto en el
          // clarinete, grueso en el fagot) y pabellón que se abre arriba
          const flare = rk.inst === 'fagot' ? 1.15 : rk.inst === 'oboe' ? 1.45 : 1.65;
          const rb = r * (rk.inst === 'oboe' ? 0.62 : 0.85);
          const bh = h * (rk.inst === 'fagot' ? 0.06 : 0.14);
          top = r * flare;
          prof = [[0.003, 0], [r * 0.3, 0.004], [r * 0.7, fh * 0.8], [r * 0.95, fh - 0.008], [r * 0.95, fh], [rb, fh + 0.004]];
          for (let k = 1; k <= 10; k++) { const u = k / 10; prof.push([rb + (r - rb) * u, fh + 0.004 + (h - bh - fh) * u]); }
          for (let k = 1; k <= 8; k++) { const u = k / 8; prof.push([r + (top - r) * u * u, h - bh + bh * u]); }
          prof.push([top + 0.002, h], [top - 0.002, h]);
        }
        const pipe = mesh(lathe(prof, 24), rk.mat, `Maderas_tubo_${rk.inst}_${n}`);
        pipe.position.set(x, base, z);
        g.add(pipe);
        // boca del tubo, justo sobre el pie
        const mouth = flue ? flueMouth(r, rk.mat) : null;
        if (mouth) { mouth.position.set(x, base + fh + 0.004, z); g.add(mouth); }
        if (!flue) {
          // virola de latón en la bota y casquillos de plata en las juntas
          const fr = mesh(new THREE.TorusGeometry(r * 0.96, 0.0028, 6, 24), M.brass);
          fr.rotation.x = Math.PI / 2; fr.position.set(x, base + fh, z);
          g.add(fr);
          for (const f of [0.42, 0.7]) {
            const yy = fh + (h - fh) * f;
            const ring = mesh(new THREE.CylinderGeometry(r + 0.0015, r + 0.0015, 0.008, 20, 1, true), M.silver);
            ring.position.set(x, base + yy, z);
            g.add(ring);
          }
          // agujeros con llaves al frente
          const nk = Math.max(3, Math.min(6, Math.round(h * 6)));
          for (let k = 0; k < nk; k++) {
            const key = toneKey(r * 0.98, M, k % 3 === 1);
            key.position.set(x, base + fh + (h - fh) * (0.18 + 0.6 * (k / nk)), z);
            g.add(key);
          }
        } else {
          for (const f of [0.55]) {
            const ring = mesh(new THREE.TorusGeometry(r + 0.0012, 0.0016, 6, 20), rk.mat);
            ring.rotation.x = Math.PI / 2;
            ring.position.set(x, base + fh + (h - fh) * f, z);
            g.add(ring);
          }
        }
        // tapa con bisagra en la parte trasera del tubo: se abre mientras suena la nota
        const hinge = new THREE.Group();
        hinge.name = `Maderas_tapa_${rk.inst}_${n}`;
        hinge.position.set(x, base + h + 0.003, z - top);
        const lid = mesh(lathe([[0, 0.004], [top + 0.004, 0.004], [top + 0.005, 0.001], [top + 0.003, -0.003], [0, -0.003]], 24), M.silver);
        lid.position.z = top;
        const pad = mesh(new THREE.CylinderGeometry(top * 0.92, top * 0.92, 0.003, 18), M.leather);
        pad.position.set(0, -0.004, top);
        const knuckle = mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.014, 8), M.silver);
        knuckle.rotation.z = Math.PI / 2;
        hinge.add(lid, pad, knuckle);
        rig(hinge, 'sostener', 'rot.x', { notas: n, voces: rk.inst, reposo: 0, activo: -0.9, ataque: 0.05, suelta: 0.08 });
        g.add(hinge);
        // brazo de la bisagra, soldado al tubo
        g.add(rod(V3(x, base + h - 0.012, z - top + 0.001), V3(x, base + h + 0.002, z - top - 0.001), 0.0018, M.silver, 6));
      });
    });
    // Fuelle a la derecha y canal de viento de madera que reparte a los secretos
    const bel = buildBellows({ w: 0.42, d: 0.36, h: 0.38, folds: 4, name: 'Maderas_fuelle', amp: -0.3, max: 3 });
    bel.position.set(W / 2 + 0.05, 0.03, 0);
    g.add(bel);
    const trunkX = W / 2 - 0.12, zs = ranks.map((_, ri) => depth / 2 - ri * 0.24 - 0.12);
    const trunk = mesh(roundedBox(0.06, 0.05, Math.max(0.1, zs[0] - zs[zs.length - 1] + 0.06), 0.01), M.walnut);
    trunk.position.set(trunkX + 0.02, 0.3, (zs[0] + zs[zs.length - 1]) / 2);
    g.add(trunk);
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V3(W / 2 + 0.05, 0.3, -0.12), V3(W / 2 - 0.02, 0.32, -0.05), V3(trunkX + 0.05, 0.3, 0)]), 20, 0.022, 12), M.leather));
    ranks.forEach((rk, ri) => {
      const chestY = 0.45 + ri * 0.12, cw = widths[ri] + 0.2;
      const cx = Math.min(cw / 2 - 0.03, trunkX + 0.02);
      g.add(rod(V3(cx, 0.32, zs[ri]), V3(cx, chestY - 0.06, zs[ri]), 0.014, M.brass, 12));
    });
    return g;
  },
};
