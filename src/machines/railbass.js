import * as THREE from 'three';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
import { rig } from '../rig/channels.js';
import { fHoleGeo } from './cuerpos.js';

// Bajo de riel: una cítara de bajo sobre su mesa. Cuerdas entorchadas de la cejuela al puente
// sobre una caja de abeto con dos efes, clavijas de engrane en el cabezal y cordal al otro
// extremo. Encima, un pórtico de hierro con dos guías y una banda dentada: el carro llega a la
// cuerda antes de la nota y su púa la pulsa; las poleas giran con la banda.

let hueco = null;
const holeMat = () => (hueco ||= new THREE.MeshStandardMaterial({ name: 'Hueco', color: 0x0a0604, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));

const lathe = (prof, seg = 28) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg);

// Pata torneada de alto h
function leg(h) {
  const P = [[0, 0], [0.028, 0], [0.028, 0.02], [0.022, 0.04], [0.026, 0.07], [0.02, 0.1], [0.024, 0.45], [0.032, 0.72], [0.026, 0.76], [0.036, 0.8], [0.036, 0.9], [0.04, 0.93], [0.04, 1], [0, 1]];
  return lathe(P.map(([r, y]) => [r, y * h]));
}

// Puente de arce: tabla con dos pies arqueados y el canto de arriba redondeado
function bridgeGeo(w, h, t) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(-w / 2 + 0.05, 0); s.quadraticCurveTo(-w / 2 + 0.07, h * 0.45, -w / 2 + 0.11, h * 0.45);
  s.lineTo(w / 2 - 0.11, h * 0.45); s.quadraticCurveTo(w / 2 - 0.07, h * 0.45, w / 2 - 0.05, 0); s.lineTo(w / 2, 0);
  s.lineTo(w / 2 - 0.01, h * 0.8); s.quadraticCurveTo(w / 2 - 0.02, h, w / 2 - 0.05, h); s.lineTo(-w / 2 + 0.05, h);
  s.quadraticCurveTo(-w / 2 + 0.02, h, -w / 2 + 0.01, h * 0.8); s.lineTo(-w / 2, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2 });
  g.translate(0, 0, -t / 2);
  return g;
}

export const railbass = {
  id: 'bajo',
  name: 'Bajo de riel',
  accepts: ['contrabajo'],
  canonical: [28, 39],
  row: 0, hint: -0.9,
  focus: [0, 0.95, 0.1],
  build(notes) {
    const M = materials();
    const g = new THREE.Group();
    g.name = 'Bajo';
    let pitches = [...new Set(notes.map((n) => n.note))].sort((a, b) => a - b);
    if (pitches.length > 12) pitches = pitches.filter((_, i) => i % Math.ceil(pitches.length / 12) === 0);
    const N = pitches.length, spacing = 0.1, width = (N - 1) * spacing;
    const sx = (i) => -width / 2 + i * spacing;
    const boardY = 0.74, strY = boardY + 0.06, strLen = 1.3;
    const nutZ = -strLen / 2 + 0.06, bridgeZ = strLen / 2 - 0.12, tailZ = strLen / 2 + 0.02;
    const W = width + 0.34, Lb = strLen + 0.24, depth = 0.15;

    // Caja: aros de palisandro, tapa de abeto con filete de ébano, dos efes
    const sides = mesh(roundedBox(W, depth, Lb, 0.05), M.rosewood, 'Bajo_caja');
    sides.position.set(0, boardY - depth / 2 - 0.006, 0);
    const edge = mesh(roundedBox(W + 0.006, 0.006, Lb + 0.006, 0.052), M.ebony);
    edge.position.set(0, boardY - 0.006, 0);
    const top = mesh(roundedBox(W - 0.012, 0.012, Lb - 0.012, 0.045), M.spruce);
    top.position.set(0, boardY - 0.004, 0);
    g.add(sides, edge, top);
    for (const s of [-1, 1]) {
      const f = mesh(fHoleGeo(0.44, s), holeMat(), `Bajo_efe_${s < 0 ? 'izq' : 'der'}`);
      f.rotation.x = -Math.PI / 2; // el alto de la efe corre hacia el cabezal (−z)
      f.position.set(s * (width / 2 + 0.06), boardY + 0.0025, 0.02);
      g.add(f);
    }

    // Cabezal: bloque elevado con una clavija de engrane por cuerda (escalonadas)
    const headD = 0.22;
    const head = mesh(roundedBox(W - 0.06, 0.05, headD, 0.015), M.rosewood);
    head.position.set(0, boardY + 0.025, nutZ - headD / 2 - 0.015);
    g.add(head);
    const nut = mesh(roundedBox(width + 0.12, 0.024, 0.02, 0.006), M.ebony);
    nut.position.set(0, boardY + 0.045, nutZ);
    g.add(nut);
    const headTop = boardY + 0.05;
    pitches.forEach((p, i) => {
      const zp = nutZ - 0.06 - (i % 2) * 0.08;
      const plate = mesh(roundedBox(0.05, 0.004, 0.07, 0.008), M.brass);
      plate.position.set(sx(i), headTop + 0.002, zp - 0.01);
      const post = mesh(new THREE.CylinderGeometry(0.007, 0.008, 0.05, 14), M.steel);
      post.position.set(sx(i), headTop + 0.027, zp);
      const gear = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.006, 18), M.brass);
      gear.position.set(sx(i), headTop + 0.008, zp);
      const shaft = rod(new THREE.Vector3(sx(i) + 0.018, headTop + 0.012, zp - 0.04), new THREE.Vector3(sx(i) + 0.018, headTop + 0.012, zp + 0.025), 0.004, M.brass, 10);
      const key = mesh(new THREE.SphereGeometry(0.016, 16, 10), M.ebony);
      key.scale.set(0.45, 1.1, 1);
      key.position.set(sx(i) + 0.018, headTop + 0.012, zp - 0.05);
      g.add(plate, post, gear, shaft, key);
      // la cuerda baja de la cejuela al poste
      g.add(rod(new THREE.Vector3(sx(i), strY, nutZ), new THREE.Vector3(sx(i), headTop + 0.035, zp), 0.0025, M.steel, 6));
    });

    // Puente de arce y cordal de ébano con las bolitas de las cuerdas
    const bh = strY - boardY;
    const br = mesh(bridgeGeo(width + 0.16, bh, 0.014), M.maple, 'Bajo_puente');
    br.position.set(0, boardY, bridgeZ);
    g.add(br);
    const tail = mesh(roundedBox(width + 0.1, 0.03, 0.05, 0.01), M.ebony);
    tail.position.set(0, boardY + 0.015, tailZ);
    g.add(tail);

    // Cuerdas: entorchadas (las graves de cobre), vibran entre cejuela y puente
    const vib = bridgeZ - nutZ;
    pitches.forEach((p, i) => {
      const k = i / Math.max(1, N - 1);
      const r = 0.0034 + 0.0042 * (1 - k);
      const s = mesh(new THREE.CylinderGeometry(r, r, vib, 12), k < 0.35 ? M.copper : M.string, `Bajo_cuerda_${p}`);
      s.rotation.x = Math.PI / 2;
      s.position.set(sx(i), strY, (nutZ + bridgeZ) / 2);
      rig(s, 'vibrar', 'scale.xz', { notas: p, amp: 2.2, decay: 0.7 });
      g.add(s);
      g.add(rod(new THREE.Vector3(sx(i), strY, bridgeZ), new THREE.Vector3(sx(i), boardY + 0.026, tailZ - 0.02), r * 0.9, k < 0.35 ? M.copper : M.string, 8));
      const ball = mesh(new THREE.SphereGeometry(0.007, 12, 8), M.brass);
      ball.position.set(sx(i), boardY + 0.03, tailZ + 0.01);
      g.add(ball);
    });

    // Mesa: cuatro patas torneadas, faldón y travesaños
    const legH = boardY - depth - 0.006 - 0.03;
    const apron = mesh(roundedBox(W - 0.08, 0.06, Lb - 0.12, 0.02), M.rosewood);
    apron.position.set(0, legH - 0.03 + 0.03, 0);
    g.add(apron);
    const lx = W / 2 - 0.07, lz = Lb / 2 - 0.1;
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const l = mesh(leg(legH), M.rosewood);
      l.position.set(a * lx, 0, b * lz);
      g.add(l);
    }
    for (const a of [-1, 1]) {
      const st = mesh(roundedBox(0.035, 0.035, 2 * lz, 0.008), M.rosewood);
      st.position.set(a * lx, 0.14, 0);
      g.add(st);
    }
    const cross = mesh(roundedBox(2 * lx, 0.035, 0.035, 0.008), M.rosewood);
    cross.position.set(0, 0.14, 0);
    g.add(cross);

    // Pórtico: columnas de hierro torneadas, dos guías pulidas y la banda dentada en lazo
    const pluckZ = 0.38, railY = 1.32, railLen = width + 0.44;
    const iron = M.paint;
    for (const a of [-1, 1]) {
      const x = a * (width / 2 + 0.26);
      const col = mesh(lathe([[0, 0], [0.09, 0], [0.09, 0.02], [0.06, 0.04], [0.035, 0.07], [0.026, 0.12], [0.022, railY - 0.05], [0.034, railY - 0.02], [0.034, railY + 0.14], [0, railY + 0.14]]), iron);
      col.position.set(x, 0, pluckZ);
      g.add(col);
      const cap = mesh(roundedBox(0.08, 0.17, 0.12, 0.012), iron);
      cap.position.set(x - a * 0.03, railY + 0.065, pluckZ);
      g.add(cap);
    }
    for (const dz of [-0.03, 0.03]) {
      g.add(rod(new THREE.Vector3(-railLen / 2, railY, pluckZ + dz), new THREE.Vector3(railLen / 2, railY, pluckZ + dz), 0.009, M.chrome, 16));
    }
    const pr = 0.035, py = railY + 0.08, px = railLen / 2 - 0.03;
    for (const a of [-1, 1]) {
      const p = new THREE.Group();
      p.name = `Bajo_polea_${a < 0 ? 'izq' : 'der'}`;
      p.position.set(a * px, py, pluckZ);
      const wheel = mesh(lathe([[0.006, -0.012], [pr, -0.012], [pr, -0.009], [pr - 0.004, -0.008], [pr - 0.004, 0.008], [pr, 0.009], [pr, 0.012], [0.006, 0.012]], 32), M.brass);
      wheel.rotation.x = Math.PI / 2;
      const spokes = mesh(new THREE.BoxGeometry(pr * 1.7, 0.006, 0.026), M.darkSteel);
      p.add(wheel, spokes);
      // gira con la banda: grados por metro que avanza el carro
      rig(p, 'seguir', 'rot.z', { fuente: 'Bajo_carro', factor: 180 / Math.PI / pr });
      g.add(p);
    }
    // Banda: dos tramos rectos y dos medias vueltas
    const bt = 0.0035, bw = 0.014, br2 = pr - 0.002;
    for (const dy of [-br2, br2]) {
      const b = mesh(new THREE.BoxGeometry(2 * px, bt, bw), M.rubber);
      b.position.set(0, py + dy, pluckZ);
      g.add(b);
    }
    for (const a of [-1, 1]) {
      const arc = mesh(new THREE.TorusGeometry(br2, bt / 2, 6, 20, Math.PI), M.rubber);
      arc.scale.z = bw / bt;
      arc.rotation.z = a > 0 ? -Math.PI / 2 : Math.PI / 2;
      arc.position.set(a * px, py, pluckZ);
      g.add(arc);
    }
    // Motor con aletas y su soporte
    const motor = new THREE.Group();
    motor.position.set(px, py, pluckZ - 0.12);
    const can = mesh(lathe([[0, -0.075], [0.05, -0.075], [0.058, -0.065], [0.058, 0.065], [0.05, 0.075], [0.012, 0.075], [0.012, 0.1], [0, 0.1]], 32), M.paintRed);
    can.rotation.x = Math.PI / 2;
    motor.add(can);
    for (let k = -3; k <= 3; k++) {
      const fin = mesh(new THREE.TorusGeometry(0.059, 0.004, 6, 32), M.paintRed);
      fin.position.z = k * 0.018;
      motor.add(fin);
    }
    const mount = mesh(roundedBox(0.1, 0.016, 0.12, 0.004), iron);
    mount.position.set(0, -0.066, 0);
    motor.add(mount);
    g.add(motor);

    // Carro (se mueve en x hasta la cuerda de cada nota) e inclinación por inercia
    const car = new THREE.Group();
    car.name = 'Bajo_carro';
    car.position.set(0, railY, pluckZ);
    const cbody = mesh(roundedBox(0.13, 0.07, 0.11, 0.012), M.paintRed);
    cbody.position.y = -0.045;
    car.add(cbody);
    for (const dz of [-0.03, 0.03]) {
      const bush = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.14, 18), M.brass);
      bush.rotation.z = Math.PI / 2;
      bush.position.set(0, 0, dz);
      car.add(bush);
    }
    const clamp = mesh(roundedBox(0.03, 0.03, 0.04, 0.005), M.darkSteel);
    clamp.position.set(0, 0.03, 0);
    car.add(clamp);
    const sleeve = mesh(lathe([[0.016, 0], [0.016, 0.02], [0.012, 0.03], [0.012, 0.26], [0.016, 0.27], [0.016, 0.29], [0.008, 0.29]], 18), M.steel);
    sleeve.position.y = -0.37;
    car.add(sleeve);
    const targets = Object.fromEntries(pitches.map((p, i) => [p, sx(i)]));
    rig(car, 'carro', 'pos.x', { objetivos: targets, inclinar: { canal: 'rot.z', k: -0.004 } });
    const pl = new THREE.Group();
    pl.name = 'Bajo_pua';
    const shaft = mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.3, 12), M.chrome);
    shaft.position.y = 0.15;
    const holder = mesh(roundedBox(0.022, 0.03, 0.03, 0.005), M.brass);
    holder.position.y = 0.012;
    // púa de carey: lágrima plana, inclinada para atacar la cuerda de lado
    const ps = new THREE.Shape();
    ps.moveTo(0, -0.03); ps.quadraticCurveTo(0.024, 0.0, 0.018, 0.012); ps.quadraticCurveTo(0, 0.026, -0.018, 0.012); ps.quadraticCurveTo(-0.024, 0, 0, -0.03);
    const pickGeo = new THREE.ExtrudeGeometry(ps, { depth: 0.0025, bevelEnabled: true, bevelThickness: 0.0008, bevelSize: 0.0008, bevelSegments: 2 });
    pickGeo.translate(0, 0, -0.00125);
    const pick = mesh(pickGeo, new THREE.MeshPhysicalMaterial({ name: 'Carey', color: 0x5a2a12, roughness: 0.25, clearcoat: 1, sheen: 0.2 }));
    pick.rotation.y = 0.35;
    pl.add(shaft, holder, pick);
    const contactY = strY - railY - 0.004;
    rig(pl, 'golpe', 'pos.y', { reposo: contactY + 0.05, carga: contactY + 0.11, contacto: contactY - 0.012, ventana: 0.3, asiento: 0.18 });
    car.add(pl);
    g.add(car);
    return g;
  },
};
