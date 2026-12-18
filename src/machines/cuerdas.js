import * as THREE from 'three';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
import { rig } from '../rig/channels.js';

// Telar de arcos: una cuerda vertical por nota, con su arco mecánico que se apoya
// y frota mientras la nota suena (staccato = golpe corto, trémolo = vaivén rápido)
// y un dedo de latón que pellizca en el pizzicato.
export const cuerdas = {
  id: 'cuerdas',
  name: 'Telar de arcos',
  accepts: ['violines', 'violas', 'chelos', 'violin'],
  canonical: [43, 90],
  place: [-2.7, -1.3, 0.45],
  focus: [0, 1.0, 0],
  dist: 3.3,
  build(notes) {
    const M = materials();
    const g = new THREE.Group();
    g.name = 'Cuerdas';
    let pitches = [...new Set(notes.map((n) => n.note))].sort((a, b) => a - b);
    if (pitches.length > 40) pitches = pitches.filter((_, i) => i % Math.ceil(pitches.length / 40) === 0);
    const N = pitches.length, lo = pitches[0];
    const spacing = 0.056, width = (N - 1) * spacing;
    const x = (i) => -width / 2 + i * spacing;
    const y0 = 0.42;
    const L = (n) => 0.55 + 1.05 * Math.pow(2, (lo - n) / 22);
    const strMat = (n) => (n >= 62 ? M.silver : n >= 50 ? M.copper : M.string);

    // Caja de resonancia (abajo) y cuello curvo (arriba), como un arpa acostada en un bastidor
    const box = mesh(roundedBox(width + 0.24, 0.16, 0.34, 0.03), M.maple, 'Cuerdas_caja');
    box.position.set(0, y0 - 0.1, 0);
    g.add(box);
    const neckPts = pitches.map((n, i) => new THREE.Vector3(x(i), y0 + L(n) + 0.03, 0));
    neckPts.unshift(new THREE.Vector3(x(0) - 0.12, y0 + L(pitches[0]) + 0.03, 0));
    neckPts.push(new THREE.Vector3(x(N - 1) + 0.12, y0 + L(pitches[N - 1]) + 0.03, 0));
    const neck = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(neckPts), 160, 0.035, 12), M.ebony, 'Cuerdas_cuello');
    g.add(neck);
    // Columnas laterales
    for (const [i, n] of [[0, pitches[0]], [N - 1, pitches[N - 1]]]) {
      const cx = x(i) + (i === 0 ? -0.12 : 0.12);
      g.add(rod(new THREE.Vector3(cx, y0 - 0.18, 0), new THREE.Vector3(cx, y0 + L(n) + 0.03, 0), 0.03, M.ebony, 20));
      const finial = mesh(new THREE.SphereGeometry(0.045, 20, 14), M.brass);
      finial.position.set(cx, y0 + L(n) + 0.08, 0);
      g.add(finial);
    }
    // Patas
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      g.add(rod(new THREE.Vector3(a * (width / 2 + 0.08), 0, b * 0.16), new THREE.Vector3(a * (width / 2 + 0.08), y0 - 0.18, b * 0.12), 0.018, M.darkSteel));
    }
    // Riel de los arcos (delante de las cuerdas)
    const bowY = y0 + 0.2;
    const railB = mesh(new THREE.BoxGeometry(width + 0.2, 0.025, 0.03), M.darkSteel);
    railB.position.set(0, bowY - 0.06, 0.16);
    g.add(railB);

    pitches.forEach((n, i) => {
      const len = L(n), cx = x(i);
      const r = n >= 62 ? 0.0018 : n >= 50 ? 0.0026 : 0.0034;
      const s = mesh(new THREE.CylinderGeometry(r, r, len, 10), strMat(n), `Cuerdas_cuerda_${n}`);
      s.position.set(cx, y0 + len / 2, 0);
      rig(s, 'vibrar', 'scale.xz', { notas: n, amp: 2.5, decay: 0.35 });
      g.add(s);
      const peg = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 10), M.brass);
      peg.rotation.x = Math.PI / 2;
      peg.position.set(cx, y0 + len + 0.03, 0.04);
      g.add(peg);

      // Arco: un soporte que lo apoya en la cuerda (sostener) y el arco que frota (arco, en z)
      const press = new THREE.Group();
      press.name = `Cuerdas_apoyo_${n}`;
      press.position.set(cx + 0.012, bowY, 0);
      rig(press, 'sostener', 'pos.x', { notas: n, voces: 'sus,stac,trem', reposo: 0, activo: -0.0095, ataque: 0.07, suelta: 0.1 });
      const bow = new THREE.Group();
      bow.name = `Cuerdas_arco_${n}`;
      const stick = rod(new THREE.Vector3(0.007, 0.012, -0.16), new THREE.Vector3(0.007, 0.004, 0.16), 0.0028, M.rosewood, 8);
      const hair = mesh(new THREE.BoxGeometry(0.002, 0.006, 0.3), M.hair);
      hair.position.set(0.0015, 0, 0);
      const frog = mesh(new THREE.BoxGeometry(0.01, 0.016, 0.03), M.ebony);
      frog.position.set(0.006, 0.006, 0.15);
      bow.add(stick, hair, frog);
      rig(bow, 'arco', 'pos.z', { notas: n, voces: 'sus,stac,trem', amp: 0.09 });
      press.add(bow);
      g.add(press);

      // Dedo de pizzicato, abajo
      const finger = new THREE.Group();
      finger.name = `Cuerdas_dedo_${n}`;
      finger.position.set(cx - 0.018, y0 + 0.06, 0.03);
      const lever = rod(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.016, 0, -0.026), 0.0035, M.brass, 8);
      const nail = mesh(new THREE.SphereGeometry(0.005, 10, 8), M.brass);
      nail.position.set(0.016, 0, -0.026);
      finger.add(lever, nail);
      rig(finger, 'golpe', 'rot.y', { notas: n, voces: 'pizz', reposo: 0.15, carga: 0.55, contacto: -0.35, ventana: 0.25, asiento: 0.12 });
      g.add(finger);
    });

    // Engranajes laterales que giran (motor del telar)
    for (const a of [-1, 1]) {
      const gear = new THREE.Group();
      gear.name = `Cuerdas_engrane_${a < 0 ? 'izq' : 'der'}`;
      gear.position.set(a * (width / 2 + 0.2), y0 + 0.1, 0.05);
      const ring = mesh(new THREE.TorusGeometry(0.09, 0.012, 8, 32), M.brass);
      gear.add(ring);
      for (let k = 0; k < 12; k++) {
        const tooth = mesh(new THREE.BoxGeometry(0.02, 0.03, 0.02), M.brass);
        const ang = (k / 12) * Math.PI * 2;
        tooth.position.set(Math.cos(ang) * 0.105, Math.sin(ang) * 0.105, 0);
        tooth.rotation.z = ang;
        gear.add(tooth);
      }
      gear.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.04, 12).rotateX(Math.PI / 2), M.darkSteel));
      rig(gear, 'girar', 'rot.z', { velocidad: a * 0.9 });
      g.add(gear);
    }
    return g;
  },
};
