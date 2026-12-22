import * as THREE from 'three';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
import { rig } from '../rig/channels.js';

const isSharp = (n) => [1, 3, 6, 8, 10].includes(n % 12);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

let local = null;
const mats = () => (local ||= {
  gut: new THREE.MeshPhysicalMaterial({ name: 'Tripa', color: 0xe9dcc0, roughness: 0.32, clearcoat: 0.4, sheen: 0.3 }),
  red: new THREE.MeshPhysicalMaterial({ name: 'TripaRoja', color: 0xa31d1d, roughness: 0.32, clearcoat: 0.4 }),
  navy: new THREE.MeshPhysicalMaterial({ name: 'TripaAzul', color: 0x1b2442, roughness: 0.32, clearcoat: 0.4 }),
  gold: new THREE.MeshPhysicalMaterial({ name: 'Dorado', color: 0xd4a93c, metalness: 1, roughness: 0.28 }),
  hole: new THREE.MeshStandardMaterial({ name: 'Boca', color: 0x0b0806, roughness: 1 }),
});

// Malla por anillos (cada anillo con los mismos puntos), cerrada en los extremos con un abanico.
// out: dirección hacia afuera en el anillo del medio, para orientar las caras.
function loft(rings, outAt, closeEnds = true) {
  const n = rings.length - 1, m = rings[0].length - 1;
  const pos = [];
  const tri = (a, b, c) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const a = rings[i][j], b = rings[i][j + 1], c = rings[i + 1][j], d = rings[i + 1][j + 1];
    tri(a, b, c); tri(c, b, d);
  }
  if (closeEnds) for (const [R, flip] of [[rings[0], true], [rings[n], false]]) {
    const c = R.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / R.length);
    for (let j = 0; j < m; j++) flip ? tri(c, R[j + 1], R[j]) : tri(c, R[j], R[j + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const P = g.attributes.position.array, k = (Math.floor(n / 2) * m + Math.floor(m / 2)) * 18;
  const p0 = V(P[k], P[k + 1], P[k + 2]), p1 = V(P[k + 3], P[k + 4], P[k + 5]), p2 = V(P[k + 6], P[k + 7], P[k + 8]);
  if (p1.sub(p0).cross(p2.sub(p0)).dot(outAt) < 0) {
    for (let t = 0; t < P.length; t += 9) for (let c = 0; c < 3; c++) { const s = P[t + 3 + c]; P[t + 3 + c] = P[t + 6 + c]; P[t + 6 + c] = s; }
  }
  g.computeVertexNormals();
  return g;
}

// Pedales: [clase de altura, x]. Re do si a la izquierda; mi fa sol la a la derecha.
const PEDALS = [[2, -0.21], [0, -0.155], [11, -0.1], [4, 0.04], [5, 0.095], [7, 0.15], [9, 0.205]];
const PED_DY = 0.022, PED_ANG = Math.atan(PED_DY / 0.16);
const FORK_OPEN = 0.35, FORK_GRIP = 0.35 - Math.PI / 2 + 0.12; // abierta: dientes al lado; cerrada: abrazan la cuerda
// Cómo se toca cada nota alterada: sostenido en la cuerda de abajo o bemol en la de arriba.
// Se elige la que choca menos con las naturales de la obra (si la obra usa mucho la, el si
// bemol se toca bajando el pedal de si, como haría una arpista).
function spelling(notes) {
  const cnt = new Array(12).fill(0);
  for (const n of notes) cnt[((n.note % 12) + 12) % 12]++;
  const flat = new Set();
  for (let pc = 0; pc < 12; pc++) if (isSharp(pc) && cnt[(pc + 11) % 12] > cnt[(pc + 1) % 12]) flat.add(pc);
  const strOf = (n) => (!isSharp(n) ? n : flat.has(((n % 12) + 12) % 12) ? n + 1 : n - 1);
  const stOf = (n) => (!isSharp(n) ? 0 : flat.has(((n % 12) + 12) % 12) ? -1 : 1);
  return { strOf, stOf };
}
const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

// Pieza torneada (columna, corona, patas) a partir de un perfil [radio, altura].
const lathe = (prof, seg = 32) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg);

// Arpa de pedales: caja de resonancia inclinada, cuello en S, columna acanalada con corona,
// base con siete pedales. Cuerdas diatónicas (do rojas, fa azules); los sostenidos usan la
// cuerda natural de abajo, como al subir el pedal. Un dedo de fieltro por cuerda la pulsa.
export const arpa = {
  id: 'arpa',
  name: 'Arpa de pedales',
  accepts: ['arpa'],
  canonical: [24, 103],
  row: 2, hint: -0.3, // al fondo, a la izquierda del centro (junto a las campanas)
  focus: [-0.3, 1.0, 0],
  dist: 3.2,
  build(notes) {
    const M = materials(), X = mats();
    const g = new THREE.Group();
    g.name = 'Arpa';
    const { strOf } = spelling(notes);
    let lo = Math.min(...notes.map((n) => strOf(n.note))), hi = Math.max(...notes.map((n) => strOf(n.note)));
    lo = Math.max(24, lo); hi = Math.min(103, Math.max(hi, lo));
    const strs = [];
    for (let n = lo; n <= hi; n++) if (!isSharp(n)) strs.push(n);
    // Al menos 33 cuerdas (unas cinco octavas): se agregan hacia el grave, y si no hay lugar, al agudo
    while (strs.length < 33 && strs[0] > 24) { let n = strs[0] - 1; if (isSharp(n)) n--; strs.unshift(n); }
    while (strs.length < 33 && strs[strs.length - 1] < 103) { let n = strs[strs.length - 1] + 1; if (isSharp(n)) n++; strs.push(n); }
    const N = strs.length;
    const per = new Map(strs.map((n) => [n, []]));
    for (const nt of notes) per.get(strOf(nt.note))?.push(nt.note);

    // Geometría en el plano de las cuerdas (XY, el público mira desde +Z)
    const dx = 0.0145, xOf = (i) => -0.02 - i * dx;
    const yBoard = (i) => 0.3 + 0.0215 * i; // la tabla sube hacia el agudo
    const lenOf = (n) => 0.075 + 1.22 * Math.pow(Math.max(0, (103 - n) / 79), 1.3);
    const yTop = (i) => yBoard(i) + lenOf(strs[Math.max(0, Math.min(N - 1, i))]);
    const colX = 0.15, colR = 0.042;

    // ── Caja de resonancia: tabla plana del lado de las cuerdas y lomo abombado detrás
    // La caja baja hasta apoyarse en la base y sube más allá de la última cuerda, donde descansa el cuello
    const iBase = (0.17 - 0.3) / 0.0215 - 0.6;
    const B = V(xOf(iBase), yBoard(iBase), 0), T = V(xOf(N + 5), yBoard(N + 5), 0);
    const along = T.clone().sub(B).normalize();
    const back = V(-along.y, along.x, 0); // hacia abajo y afuera (lejos de las cuerdas)
    const baseTop = 0.17;
    const wOf = (u) => 0.42 - 0.3 * u, dOf = (u) => 0.3 - 0.22 * u;
    const nU = 60, m = 28;
    const rings = [], boardRings = [];
    for (let i = 0; i <= nU; i++) {
      const u = i / nU, c = B.clone().lerp(T, u);
      const round = u < 0.9 ? 1 : Math.sqrt(Math.max(0.04, 1 - Math.pow((u - 0.9) / 0.1, 2))); // hombro redondeado
      const w = (wOf(u) / 2) * round, d = dOf(u) * round;
      const ring = [];
      for (let j = 0; j <= m; j++) {
        const a = Math.PI * j / m, z = w * Math.cos(a), dn = d * Math.pow(Math.sin(a), 0.75);
        const p = c.clone().addScaledVector(back, dn); p.z = z;
        p.y = Math.max(p.y, baseTop); // el pie de la caja se asienta en la base
        ring.push(p);
      }
      rings.push(ring);
      const bz = w * 0.985;
      const q = c.clone().addScaledVector(back, 0.002);
      boardRings.push([V(q.x, Math.max(q.y, baseTop), bz), V(q.x, Math.max(q.y, baseTop), -bz)]);
    }
    g.add(mesh(loft(rings, back.clone()), M.maple, 'Arpa_caja'));
    const board = mesh(loft(boardRings, back.clone().negate(), false), M.spruce, 'Arpa_tabla');
    g.add(board);
    // Lomo de la tabla (donde entran las cuerdas) y bocas en el dorso de la caja
    g.add(rod(B.clone().addScaledVector(back, -0.004), T.clone().addScaledVector(back, -0.004), 0.013, M.maple, 16));
    for (const u of [0.16, 0.34, 0.52, 0.7]) {
      const c = B.clone().lerp(T, u).addScaledVector(back, dOf(u) + 0.002);
      const holeR = 0.05 * (1 - 0.5 * u);
      const h = mesh(new THREE.CircleGeometry(1, 28), X.hole);
      h.scale.set(holeR * 1.4, holeR * 0.75, 1); // ovalada a lo largo de la caja
      h.position.copy(c);
      h.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, back.clone().cross(along), back));
      g.add(h);
    }

    // ── Base con pedales
    const base = mesh(roundedBox(0.56, baseTop - 0.04, 0.46, 0.025), M.maple, 'Arpa_base');
    base.position.set(-0.02, 0.04 + (baseTop - 0.04) / 2, 0);
    g.add(base);
    const trim = mesh(roundedBox(0.58, 0.018, 0.48, 0.008), X.gold);
    trim.position.set(-0.02, baseTop - 0.006, 0);
    g.add(trim);
    for (const [fx, fz] of [[-0.26, -0.19], [-0.26, 0.19], [0.22, -0.19], [0.22, 0.19]]) {
      const foot = mesh(lathe([[0, 0], [0.03, 0.004], [0.034, 0.02], [0.026, 0.04], [0, 0.04]], 20), X.gold);
      foot.position.set(fx, 0, fz);
      g.add(foot);
    }
    // Siete pedales: re do si a la izquierda, mi fa sol la a la derecha. Cada uno corre en una
    // ranura con tres muescas (bemol arriba, becuadro al medio, sostenido abajo); lo mueve attach().
    PEDALS.forEach(([pc, px]) => {
      const gate = mesh(roundedBox(0.03, 0.09, 0.008, 0.004), X.gold);
      gate.position.set(px, 0.1, 0.254);
      g.add(gate);
      const slotS = mesh(new THREE.PlaneGeometry(0.009, 0.07), X.hole);
      slotS.position.set(px, 0.1, 0.2625);
      g.add(slotS);
      for (const dy of [-PED_DY, 0, PED_DY]) {
        const notch = mesh(new THREE.PlaneGeometry(0.016, 0.006), X.hole);
        notch.position.set(px + 0.006, 0.1 + dy, 0.2626);
        g.add(notch);
      }
      const p = new THREE.Group();
      p.name = `Arpa_pedal_${pc}`;
      p.position.set(px, 0.1, 0.2);
      const lever = mesh(roundedBox(0.02, 0.012, 0.15, 0.005), X.gold);
      lever.position.z = 0.075;
      const pad = mesh(roundedBox(0.03, 0.016, 0.034, 0.006), M.rubber);
      pad.position.set(0, 0.004, 0.13);
      const knuckle = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.026, 12), X.gold);
      knuckle.rotation.z = Math.PI / 2;
      p.add(lever, pad, knuckle);
      g.add(p);
    });

    // ── Columna acanalada con corona y capitel
    const colBot = baseTop, colTop = yTop(0) + 0.1;
    const col = lathe([[0, 0], [colR * 1.5, 0], [colR * 1.5, 0.03], [colR * 1.15, 0.05], [colR * 1.25, 0.07], [colR, 0.1],
      [colR, colTop - colBot - 0.12], [colR * 1.2, colTop - colBot - 0.1], [colR * 1.05, colTop - colBot - 0.08], [colR * 1.55, colTop - colBot], [0, colTop - colBot]], 48);
    {
      // acanalado: veinte estrías a lo largo del fuste
      const P = col.attributes.position;
      for (let i = 0; i < P.count; i++) {
        const y = P.getY(i);
        if (y < 0.12 || y > colTop - colBot - 0.13) continue;
        const a = Math.atan2(P.getZ(i), P.getX(i)), k = 1 - 0.05 * Math.pow(Math.max(0, Math.cos(20 * a)), 2);
        P.setX(i, P.getX(i) * k); P.setZ(i, P.getZ(i) * k);
      }
      col.computeVertexNormals();
    }
    const column = mesh(col, M.maple, 'Arpa_columna');
    column.position.set(colX, colBot, 0);
    g.add(column);
    for (const y of [colBot + 0.1, colTop - 0.115]) {
      const ring = mesh(new THREE.TorusGeometry(colR * 1.12, 0.007, 8, 40), X.gold);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(colX, y, 0);
      g.add(ring);
    }
    const crown = mesh(lathe([[0, 0], [colR * 1.6, 0], [colR * 1.7, 0.02], [colR * 1.2, 0.04], [colR * 1.45, 0.07], [colR * 0.7, 0.12], [colR * 0.9, 0.15], [0.012, 0.19], [0.018, 0.2], [0, 0.215]], 40), X.gold, 'Arpa_corona');
    crown.position.set(colX, colTop, 0);
    g.add(crown);

    // ── Cuello en S: borde de abajo sigue la punta de las cuerdas
    const lower = [V(colX - colR * 0.2, yTop(0) + 0.06, 0)];
    for (let i = 0; i < N; i += Math.max(1, Math.round(N / 12))) lower.push(V(xOf(i), yTop(i) + 0.012, 0));
    lower.push(V(xOf(N - 1), yTop(N - 1) + 0.012, 0), V(xOf(N + 2.2), yBoard(N + 2.2) + 0.01, 0), V(xOf(N + 3.4), yBoard(N + 3.4) - 0.035, 0)); // el hombro se hunde en la caja
    const lowC = new THREE.CatmullRomCurve3(lower, false, 'centripetal').getSpacedPoints(60);
    const up = (p, i) => {
      const u = i / 60;
      const h = 0.13 - 0.06 * u + 0.05 * Math.exp(-Math.pow((u - 0.12) / 0.12, 2)); // joroba junto a la columna
      return V(p.x, p.y + h, 0);
    };
    const upC = new THREE.CatmullRomCurve3(lowC.map(up), false, 'centripetal').getSpacedPoints(60);
    const ns = new THREE.Shape([...lowC, ...upC.reverse()].map((p) => new THREE.Vector2(p.x, p.y)));
    const neckG = new THREE.ExtrudeGeometry(ns, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 4, curveSegments: 8 });
    neckG.translate(0, 0, -0.025);
    g.add(mesh(neckG, M.maple, 'Arpa_cuello'));
    // Placas de bronce del mecanismo a los lados del cuello
    for (const sz of [-1, 1]) {
      const pl = new THREE.Shape([...lowC.map((p) => new THREE.Vector2(p.x, p.y + 0.004)), ...lowC.slice().reverse().map((p) => new THREE.Vector2(p.x, p.y + 0.05))]);
      const plate = mesh(new THREE.ShapeGeometry(pl), X.gold);
      plate.position.z = sz * 0.0375;
      if (sz < 0) plate.rotation.y = Math.PI, plate.scale.x = -1;
      g.add(plate);
    }

    // ── Cuerdas, horquillas y dedos que pulsan
    const fingerRail = [];
    strs.forEach((n, i) => {
      const x = xOf(i), y0 = yBoard(i) - 0.004, y1 = yTop(i);
      const pc = n % 12;
      const wound = n < 41;
      const mat = wound ? M.copper : pc === 0 ? X.red : pc === 5 ? X.navy : X.gut;
      const r = wound ? 0.0016 : 0.0005 + 0.0009 * Math.pow(Math.max(0, (96 - n) / 55), 1.2);
      const st = rod(V(x, y0, 0), V(x, y1, 0), r, mat, 8);
      st.name = `Arpa_cuerda_${n}`;
      const own = per.get(n);
      if (own.length) rig(st, 'vibrar', 'scale.xz', { notas: [...new Set(own)].join(','), amp: 2.4, decay: 0.6 });
      g.add(st);
      // Ojal en la tabla, clavija atrás del cuello, horquilla (disco con dos dientes) al frente
      const eye = mesh(new THREE.SphereGeometry(0.0035, 8, 6), M.ebony);
      eye.position.set(x, y0 + 0.002, 0.004);
      g.add(eye);
      const pin = mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.02, 8), M.chrome);
      pin.rotation.x = Math.PI / 2;
      pin.position.set(x, y1 + 0.03, -0.045);
      g.add(pin);
      // Dos horquillas: la de arriba (becuadro) y la de abajo (sostenido); giran y aprietan
      // la cuerda entre sus dos dientes, acortándola
      for (const [kind, dy] of [['nat', 0.04], ['sos', 0.068]]) {
        const fk = new THREE.Group();
        fk.name = `Arpa_horquilla_${n}_${kind}`;
        fk.position.set(x, y1 - dy, 0.006);
        const disc = mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.0025, 14), X.gold);
        disc.rotation.x = Math.PI / 2;
        fk.add(disc);
        for (const s2 of [-1, 1]) {
          const prong = mesh(new THREE.CylinderGeometry(0.0011, 0.0011, 0.008, 6), M.brass);
          prong.rotation.x = Math.PI / 2;
          prong.position.set(s2 * 0.0036, 0, 0.004);
          fk.add(prong);
        }
        const axle = mesh(new THREE.CylinderGeometry(0.0016, 0.0016, 0.012, 6), M.chrome);
        axle.rotation.x = Math.PI / 2;
        axle.position.z = -0.005;
        fk.add(axle);
        fk.rotation.z = FORK_OPEN;
        g.add(fk);
      }
      // Dedo: brazo desde el riel con yema de fieltro; pasa a través de la cuerda (en z)
      const yp = yBoard(i) + 0.36 * (y1 - yBoard(i));
      fingerRail.push(V(x, yp, 0.06));
      const mk = new THREE.Object3D();
      mk.name = `Arpa_paso_${n}`;
      mk.position.set(x, yp, 0.06);
      g.add(mk);
      if (!own.length) return;
      const f = new THREE.Group();
      f.name = `Arpa_dedo_${n}`;
      f.position.set(x, yp, 0);
      f.add(rod(V(0, 0, 0.058), V(0, -0.004, 0.012), 0.0013, M.brass, 6));
      const tip = mesh(new THREE.SphereGeometry(0.0042, 10, 8), M.felt);
      tip.position.set(0, -0.004, 0.009);
      f.add(tip);
      rig(f, 'golpe', 'pos.z', { notas: [...new Set(own)].join(','), reposo: 0.006, carga: 0.016, contacto: -0.016, ventana: 0.16, asiento: 0.1 });
      g.add(f);
    });
    // Riel curvo de los dedos, sostenido desde la columna y la caja
    const railC = new THREE.CatmullRomCurve3([V(colX, fingerRail[0].y, 0.06), ...fingerRail.filter((_, k) => k % 4 === 0), fingerRail[N - 1]], false, 'centripetal');
    g.add(mesh(new THREE.TubeGeometry(railC, 120, 0.004, 8), M.brass, 'Arpa_riel'));
    const end = fingerRail[N - 1];
    g.add(rod(end, V(end.x, end.y, 0.06).addScaledVector(back, 0.04).setZ(0.12), 0.003, M.brass, 6));
    // Carro de glissando: corre por el riel con una paleta de fieltro que barre las cuerdas.
    // Descansa junto a la columna; attach() lo mueve.
    const gl = new THREE.Group();
    gl.name = 'Arpa_glissando';
    const shoe = mesh(roundedBox(0.026, 0.02, 0.016, 0.005), M.brass);
    const clamp = mesh(new THREE.TorusGeometry(0.0065, 0.0025, 6, 16), M.brass);
    clamp.rotation.y = Math.PI / 2;
    const arm = rod(V(0, -0.004, -0.006), V(0, -0.01, -0.047), 0.002, M.brass, 6);
    const paddle = mesh(roundedBox(0.006, 0.06, 0.014, 0.003), M.felt);
    paddle.position.set(0, -0.012, -0.055);
    const back2 = mesh(roundedBox(0.008, 0.064, 0.006, 0.002), M.walnut);
    back2.position.set(0, -0.012, -0.046);
    gl.add(shoe, clamp, arm, back2, paddle);
    const park = fingerRail[0].clone().add(V(0.05, 0.01, 0));
    gl.position.copy(park);
    gl.userData.park = park.toArray();
    g.add(gl);
    return g;
  },

  /**
   * Pedales y horquillas: cada nota alterada se toca como sostenido en la cuerda de abajo o
   * como bemol en la de arriba (ver spelling). Antes de cada nota el pedal de esa letra va a
   * su muesca; el cambio se hace en el silencio de esa letra, a más tardar un poco antes.
   */
  attach(m) {
    const g = m.group;
    const MOVE = 0.16, LEAD = 0.12;
    // Línea de tiempo por letra: [{t0, t1, from, to}] con estado −1 bemol, 0 becuadro, 1 sostenido
    const byPc = new Map(PEDALS.map(([pc]) => [pc, []]));
    const ns = [...m.notes].sort((a, b) => a.t - b.t);
    const { strOf, stOf } = spelling(ns);
    for (const n of ns) {
      const pc = ((strOf(n.note) % 12) + 12) % 12;
      byPc.get(pc)?.push({ t: n.t, end: n.t + (n.dur || 0.2), st: stOf(n.note) });
    }
    const lines = new Map();
    for (const [pc, list] of byPc) {
      const ch = [];
      let st = list.length ? list[0].st : 0, free = -Infinity;
      for (const e of list) {
        if (e.st !== st) {
          // no antes de que se apague la nota anterior de esa letra (si da tiempo)
          const t1 = e.t - LEAD, t0 = Math.max(t1 - MOVE, Math.min(free, t1 - 0.06));
          ch.push({ t0, t1, from: st, to: e.st });
          st = e.st;
        }
        free = Math.max(free, e.end);
      }
      lines.set(pc, { first: list.length ? list[0].st : 0, ch });
    }
    const stateAt = (pc, t) => {
      const L = lines.get(pc);
      let v = L.first;
      for (const c of L.ch) {
        if (t < c.t0) break;
        v = t >= c.t1 ? c.to : c.from + (c.to - c.from) * smooth((t - c.t0) / (c.t1 - c.t0));
      }
      return v;
    };
    // Glissandos: rachas de seis notas o más, muy seguidas (< 90 ms) y por cuerdas vecinas
    const steps = new Map();
    g.traverse((o) => { const k = /^Arpa_paso_(\d+)$/.exec(o.name); if (k) steps.set(Number(k[1]), o.position.clone()); });
    const order = [...steps.keys()].sort((a, b) => a - b);
    const idx = new Map(order.map((n, i) => [n, i]));
    // (se toleran notas de otras voces intercaladas: cada nota se une a la racha abierta que la
    // continúe, o abre una nueva)
    const runs = [];
    let open = [];
    for (const n of ns) {
      const i = idx.get(strOf(n.note));
      if (i == null) continue;
      open = open.filter((r) => { const live = n.t - r[r.length - 1].t < 0.09; if (!live && r.length >= 6) runs.push(r); return live; });
      const fits = (r) => {
        const p = r[r.length - 1];
        if (!(n.t > p.t) || i === p.i || Math.abs(i - p.i) > 2) return false;
        return r.length < 2 || Math.sign(i - p.i) === Math.sign(p.i - r[r.length - 2].i);
      };
      const r = open.find(fits);
      if (r) r.push({ t: n.t, i }); else open.push([{ t: n.t, i }]);
    }
    for (const r of open) if (r.length >= 6) runs.push(r);
    runs.sort((a, b) => a[0].t - b[0].t);
    const glis = g.getObjectByName('Arpa_glissando');
    const park = glis ? new THREE.Vector3().fromArray(glis.userData.park) : null;
    const railAt = (fi) => {
      const a = Math.max(0, Math.min(order.length - 1, Math.floor(fi))), b = Math.min(order.length - 1, a + 1), f = fi - a;
      return steps.get(order[a]).clone().lerp(steps.get(order[b]), f);
    };
    const APPROACH = 0.45;
    const glisPos = (t, out) => {
      for (const r of runs) {
        const t0 = r[0].t, t1 = r[r.length - 1].t;
        if (t < t0 - APPROACH || t > t1 + APPROACH) continue;
        const i0 = r[0].i - Math.sign(r[1].i - r[0].i) * 0.6, i1 = r[r.length - 1].i + Math.sign(r[1].i - r[0].i) * 0.6;
        const start = railAt(i0), endP = railAt(i1);
        if (t < t0) { out.copy(park).lerp(start, smooth((t - (t0 - APPROACH)) / APPROACH)); return true; }
        if (t > t1) { out.copy(endP).lerp(park, smooth((t - t1) / APPROACH)); return true; }
        // durante la racha: pasa por cada cuerda justo en su nota
        let k = 0;
        while (k < r.length - 2 && r[k + 1].t <= t) k++;
        const f = Math.max(0, Math.min(1, (t - r[k].t) / Math.max(1e-3, r[k + 1].t - r[k].t)));
        out.copy(railAt(r[k].i + (r[k + 1].i - r[k].i) * f));
        return true;
      }
      out.copy(park);
      return false;
    };
    const pedals = PEDALS.map(([pc]) => ({ pc, o: g.getObjectByName(`Arpa_pedal_${pc}`) })).filter((p) => p.o);
    const forks = [];
    g.traverse((o) => {
      const k = /^Arpa_horquilla_(\d+)_(nat|sos)$/.exec(o.name);
      if (k) forks.push({ o, pc: Number(k[1]) % 12, sharp: k[2] === 'sos' });
    });
    return {
      animated: [...pedals.map((p) => p.o), ...forks.map((f) => f.o), ...(glis ? [glis] : [])],
      glissandos: runs.length,
      update(t) {
        if (glis) glisPos(t, glis.position);
        const v = new Map();
        for (const p of pedals) {
          const s = stateAt(p.pc, t);
          v.set(p.pc, s);
          p.o.rotation.x = s * PED_ANG; // arriba = bemol, medio = becuadro, abajo = sostenido
        }
        for (const f of forks) {
          const s = v.get(f.pc) ?? 0;
          // bemol: las dos abiertas; becuadro: aprieta la de arriba; sostenido: las dos
          const k = f.sharp ? Math.max(0, s) : Math.min(1, s + 1);
          f.o.rotation.z = FORK_OPEN + (FORK_GRIP - FORK_OPEN) * k;
        }
      },
    };
  },
};
