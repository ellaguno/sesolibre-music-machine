import * as THREE from 'three';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
import { rig } from '../rig/channels.js';

// Bajo de riel: cuerdas sobre una caja de resonancia y un carro en un pórtico que
// llega a la cuerda antes de la nota y la pulsa; las poleas giran con la banda.
export const railbass = {
  id: 'bajo',
  name: 'Bajo de riel',
  accepts: ['contrabajo'],
  canonical: [28, 39],
  place: [-3.6, 1.2, 0.75],
  focus: [0, 0.9, 0.1],
  build(notes) {
    const M = materials();
    const g = new THREE.Group();
    g.name = 'Bajo';
    let pitches = [...new Set(notes.map((n) => n.note))].sort((a, b) => a - b);
    if (pitches.length > 12) pitches = pitches.filter((_, i) => i % Math.ceil(pitches.length / 12) === 0);
    const N = pitches.length, spacing = 0.1, width = (N - 1) * spacing;
    const sx = (i) => -width / 2 + i * spacing;
    const boardY = 0.72, strY = boardY + 0.06, strLen = 1.3;

    const body = mesh(roundedBox(width + 0.3, 0.1, strLen + 0.15, 0.02), M.maple, 'Bajo_caja');
    body.position.set(0, boardY, 0);
    g.add(body);
    const hole = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.002, 32), M.rubber);
    hole.position.set(0, boardY + 0.051, -0.25);
    g.add(hole);
    for (const z of [-strLen / 2 + 0.04, strLen / 2 - 0.04]) {
      const br = mesh(new THREE.BoxGeometry(width + 0.12, 0.03, 0.025), M.darkSteel);
      br.position.set(0, boardY + 0.065, z);
      g.add(br);
    }
    pitches.forEach((p, i) => {
      const r = 0.0035 + 0.004 * (1 - i / Math.max(1, N - 1));
      const s = mesh(new THREE.CylinderGeometry(r, r, strLen - 0.05, 12), M.string, `Bajo_cuerda_${p}`);
      s.rotation.x = Math.PI / 2;
      s.position.set(sx(i), strY, 0);
      rig(s, 'vibrar', 'scale.xz', { notas: p, amp: 2.2, decay: 0.7 });
      g.add(s);
      const peg = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 12), M.chrome);
      peg.position.set(sx(i), strY + 0.01, -strLen / 2 - 0.01);
      g.add(peg);
    });
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const x = a * (width / 2 + 0.1), z = b * (strLen / 2 - 0.05);
      g.add(rod(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, boardY - 0.05, z), 0.02, M.darkSteel));
    }

    const pluckZ = 0.38, railY = 1.32, railLen = width + 0.44;
    for (const a of [-1, 1]) {
      const x = a * (width / 2 + 0.22);
      g.add(rod(new THREE.Vector3(x, 0, pluckZ), new THREE.Vector3(x, railY + 0.08, pluckZ), 0.025, M.paint));
      const base = mesh(new THREE.BoxGeometry(0.16, 0.03, 0.16), M.darkSteel);
      base.position.set(x, 0.015, pluckZ);
      g.add(base);
    }
    const rail = mesh(new THREE.BoxGeometry(railLen, 0.05, 0.05), M.steel);
    rail.position.set(0, railY, pluckZ);
    g.add(rail);
    for (const a of [-1, 1]) {
      const p = new THREE.Group();
      p.name = `Bajo_polea_${a < 0 ? 'izq' : 'der'}`;
      p.position.set(a * (railLen / 2 - 0.03), railY + 0.08, pluckZ);
      const wheel = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 24), M.brass);
      wheel.rotation.x = Math.PI / 2;
      const mark = mesh(new THREE.BoxGeometry(0.06, 0.008, 0.022), M.darkSteel);
      p.add(wheel, mark);
      // gira con la banda: grados por metro que avanza el carro
      rig(p, 'seguir', 'rot.z', { fuente: 'Bajo_carro', factor: 180 / Math.PI / 0.035 });
      g.add(p);
    }
    for (const dy of [0.045, 0.115]) {
      const belt = mesh(new THREE.BoxGeometry(railLen - 0.06, 0.004, 0.016), M.rubber);
      belt.position.set(0, railY + dy, pluckZ);
      g.add(belt);
    }
    const motor = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 24), M.paintRed);
    motor.rotation.x = Math.PI / 2;
    motor.position.set(railLen / 2 - 0.03, railY + 0.08, pluckZ - 0.1);
    g.add(motor);

    // Carro (se mueve en x hasta la cuerda de cada nota) e inclinación por inercia
    const car = new THREE.Group();
    car.name = 'Bajo_carro';
    car.position.set(0, railY, pluckZ);
    const cbody = mesh(new THREE.BoxGeometry(0.12, 0.08, 0.1), M.paintRed);
    cbody.position.y = -0.055;
    car.add(cbody);
    for (const a of [-1, 1]) {
      const wh = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.07, 16), M.chrome);
      wh.rotation.x = Math.PI / 2;
      wh.position.set(a * 0.04, 0.035, 0);
      car.add(wh);
    }
    const sleeve = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.28, 16), M.steel);
    sleeve.position.y = -0.22;
    car.add(sleeve);
    const targets = Object.fromEntries(pitches.map((p, i) => [p, sx(i)]));
    rig(car, 'carro', 'pos.x', { objetivos: targets, inclinar: { canal: 'rot.z', k: -0.004 } });
    const pl = new THREE.Group();
    pl.name = 'Bajo_pua';
    const shaft = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 12), M.chrome);
    shaft.position.y = 0.15;
    const pick = mesh(new THREE.ConeGeometry(0.018, 0.04, 3), M.paintRed);
    pick.rotation.x = Math.PI;
    pick.position.y = -0.01;
    pl.add(shaft, pick);
    const contactY = strY - railY - 0.004;
    rig(pl, 'golpe', 'pos.y', { reposo: contactY + 0.05, carga: contactY + 0.11, contacto: contactY - 0.012, ventana: 0.3, asiento: 0.18 });
    car.add(pl);
    g.add(car);
    return g;
  },
};
