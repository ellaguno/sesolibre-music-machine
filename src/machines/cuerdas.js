import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
import { rig } from '../rig/channels.js';

// Telar de arcos: un salterio vertical. Una cuerda por nota, del puente sobre la caja de
// resonancia al clavijero curvo de arriba, cada una con su arco mecánico que se apoya y
// frota mientras la nota suena (staccato = golpe corto, trémolo = vaivén rápido) y un dedo
// de latón que pellizca en el pizzicato. Columnas torneadas sobre patines y, a los lados,
// el tren de engranes que mueve los arcos.

const lathe = (prof, seg = 28) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg);

// Engrane recto con dientes trapezoidales, cubo y ventanas entre los rayos (plano XY)
export function gearGeo(R, n, t, spokes = 5) {
  const s = new THREE.Shape(), m = (2 * R) / n, rr = R - 1.25 * m, ro = R + m; // módulo m: diente de alto 2.25 m
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2, d = Math.PI / n;
    const pts = [[rr, a - d * 0.55], [ro, a - d * 0.28], [ro, a + d * 0.28], [rr, a + d * 0.55]];
    pts.forEach(([r, b], j) => (k === 0 && j === 0 ? s.moveTo(r * Math.cos(b), r * Math.sin(b)) : s.lineTo(r * Math.cos(b), r * Math.sin(b))));
  }
  s.closePath();
  if (spokes) {
    const r0 = R * 0.3, r1 = rr - R * 0.12, w = (Math.PI * 2) / spokes;
    for (let k = 0; k < spokes; k++) {
      const h = new THREE.Path(), a0 = k * w + w * 0.18, a1 = (k + 1) * w - w * 0.18;
      h.absarc(0, 0, r1, a0, a1, false);
      h.absarc(0, 0, r0, a1, a0, true);
      h.closePath();
      s.holes.push(h);
    }
  }
  const hole = new THREE.Path(); hole.absarc(0, 0, R * 0.08, 0, Math.PI * 2, true); s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelThickness: t * 0.15, bevelSize: t * 0.12, bevelSegments: 2, curveSegments: 12 });
  g.translate(0, 0, -t / 2);
  return g;
}

// Rosetón: aro tallado con un hueco oscuro (mira hacia +z)
function rosette(r, M) {
  const g = new THREE.Group();
  const hole = mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshStandardMaterial({ name: 'Hueco', color: 0x0a0604, roughness: 1 }));
  hole.position.z = 0.001;
  g.add(hole);
  for (const [rad, tube, mat] of [[r * 1.04, r * 0.06, M.ebony], [r * 1.18, r * 0.04, M.maple], [r * 1.3, r * 0.05, M.ebony]]) {
    const ring = mesh(new THREE.TorusGeometry(rad, tube, 8, 48), mat);
    ring.scale.z = 0.4;
    ring.position.z = 0.002;
    g.add(ring);
  }
  return g;
}

// Arco de violín (en su marco: la vara corre en z, la crin en x≈0 mirando a la cuerda)
let bowGeos = null;
function bowParts() {
  if (bowGeos) return bowGeos;
  const pts = [];
  for (let k = 0; k <= 16; k++) {
    const u = k / 16, z = -0.16 + u * 0.32;
    pts.push(new THREE.Vector3(0.0045 + 0.0055 * (1 - Math.sin(Math.PI * u)) + (u < 0.06 ? 0.004 * (1 - u / 0.06) : 0), 0, z)); // combada hacia la crin
  }
  const stick = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.0026, 8);
  const head = roundedBox(0.012, 0.007, 0.014, 0.002); head.translate(0.006, 0, -0.163);
  const frog = roundedBox(0.012, 0.012, 0.03, 0.003); frog.translate(0.005, 0, 0.142);
  const ferrule = new THREE.CylinderGeometry(0.0062, 0.0062, 0.004, 14); ferrule.rotateZ(Math.PI / 2); ferrule.rotateY(Math.PI / 2); ferrule.scale(1, 1, 1); ferrule.translate(0.003, 0, 0.126);
  const button = new THREE.CylinderGeometry(0.003, 0.003, 0.012, 12); button.rotateX(Math.PI / 2); button.translate(0.0095, 0, 0.165);
  const hair = new THREE.BoxGeometry(0.0012, 0.0055, 0.286); hair.translate(0.0012, 0, -0.006);
  bowGeos = { wood: stick, ebony: mergeGeometries([head.toNonIndexed(), frog.toNonIndexed()]), silver: mergeGeometries([ferrule.toNonIndexed(), button.toNonIndexed()]), hair };
  return bowGeos;
}

export const cuerdas = {
  id: 'cuerdas',
  name: 'Telar de arcos',
  accepts: ['violines', 'violas'],
  canonical: [43, 90],
  row: 2, hint: -0.7,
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
    // Altura del clavijero: curva suave (ajuste por mínimos cuadrados de los largos ideales);
    // cada cuerda llega hasta ella, así que su largo sigue la curva y no los saltos de las notas
    const fit = (() => {
      const X = pitches.map((_, i) => x(i) / Math.max(0.3, width / 2)), Y = pitches.map((n) => L(n));
      const deg = Math.min(3, N - 1), A = [];
      for (let r = 0; r <= deg; r++) { A.push([]); for (let c = 0; c <= deg; c++) A[r].push(X.reduce((s2, xi) => s2 + xi ** (r + c), 0)); A[r].push(X.reduce((s2, xi, k) => s2 + xi ** r * Y[k], 0)); }
      for (let c = 0; c <= deg; c++) { let p = c; for (let r = c + 1; r <= deg; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]]; for (let r = 0; r <= deg; r++) if (r !== c && A[c][c]) { const f = A[r][c] / A[c][c]; for (let k = c; k <= deg + 1; k++) A[r][k] -= f * A[c][k]; } }
      const co = A.map((row, r) => (row[r] ? row[deg + 1] / row[r] : 0));
      return (xx) => { const u = xx / Math.max(0.3, width / 2); return co.reduce((s2, c, k) => s2 + c * u ** k, 0); };
    })();
    const neckY = (xx) => y0 + fit(xx) + 0.045; // eje del clavijero
    const top = (i) => neckY(x(i)) - 0.045;
    const lenOf = (i) => top(i) - y0;

    // Caja de resonancia: aros de palisandro, tapa de abeto, dos rosetones al frente
    const bw = width + 0.26, bd = 0.3, bh = 0.2, byc = y0 - 0.02 - bh / 2;
    const box = mesh(roundedBox(bw, bh, bd, 0.035), M.rosewood, 'Cuerdas_caja');
    box.position.set(0, byc, 0);
    g.add(box);
    const face = mesh(roundedBox(bw - 0.03, bh - 0.03, 0.01, 0.004), M.spruce);
    face.position.set(0, byc, bd / 2 + 0.028 + 0.003); // roundedBox engorda 0.8·r por lado
    g.add(face);
    for (const s of [-1, 1]) {
      const ro = rosette(0.045, M);
      ro.position.set(s * bw * 0.27, byc, bd / 2 + 0.028 + 0.0125);
      g.add(ro);
    }
    // Puente de arce sobre la caja y clavos de enganche
    const bridge = mesh(roundedBox(width + 0.08, 0.022, 0.018, 0.005), M.maple);
    bridge.position.set(0, y0 - 0.011, 0);
    g.add(bridge);
    const pinGeo = new THREE.CylinderGeometry(0.003, 0.003, 0.014, 8);

    // Clavijero: viga de arce de caras verticales que sigue la curva, laminada de palisandro,
    // con cejuela de latón abajo y las clavijas al frente
    const nx0 = x(0) - 0.15, nx1 = x(N - 1) + 0.15, NS = 120, hh = 0.04, dd = 0.03;
    const pos = [], idx = [];
    for (let k = 0; k <= NS; k++) {
      const xx = nx0 + ((nx1 - nx0) * k) / NS, yy = neckY(xx);
      for (const [py, pz] of [[yy - hh, dd], [yy + hh, dd], [yy + hh, -dd], [yy - hh, -dd]]) pos.push(xx, py, pz);
    }
    for (let k = 0; k < NS; k++) for (let f = 0; f < 4; f++) {
      const a = k * 4 + f, b = k * 4 + ((f + 1) % 4), c = a + 4, d = b + 4;
      idx.push(a, c, b, b, c, d);
    }
    for (const [k, flip] of [[0, true], [NS, false]]) {
      const o = k * 4;
      if (flip) idx.push(o, o + 1, o + 2, o, o + 2, o + 3); else idx.push(o, o + 2, o + 1, o, o + 3, o + 2);
    }
    const neckGeo = new THREE.BufferGeometry();
    neckGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    neckGeo.setIndex(idx);
    const neckFlat = neckGeo.toNonIndexed();
    neckFlat.computeVertexNormals();
    const neck = mesh(neckFlat, M.maple, 'Cuerdas_cuello');
    g.add(neck);
    const along = (dy, dz) => new THREE.CatmullRomCurve3(Array.from({ length: 61 }, (_, k) => { const xx = nx0 + ((nx1 - nx0) * k) / 60; return new THREE.Vector3(xx, neckY(xx) + dy, dz); }));
    for (const dz of [-dd - 0.001, dd + 0.001]) g.add(mesh(new THREE.TubeGeometry(along(0, dz), 160, 0.004, 6), M.rosewood));
    for (const dy of [-hh, hh]) g.add(mesh(new THREE.TubeGeometry(along(dy, 0), 160, 0.005, 6), M.ebony));
    g.add(mesh(new THREE.TubeGeometry(along(-hh - 0.006, 0.0), 160, 0.0055, 8), M.brass));

    // Columnas torneadas con capitel y remate de latón, sobre patines con travesaño
    const colH = (i) => neckY(x(i) + (i ? 0.15 : -0.15)) + 0.05;
    for (const [i, side] of [[0, -1], [N - 1, 1]]) {
      const cx = x(i) + side * 0.15, h = colH(i);
      const col = mesh(lathe([[0, 0], [0.05, 0], [0.05, 0.03], [0.038, 0.05], [0.042, 0.08], [0.03, 0.11], [0.032, h * 0.45], [0.026, h * 0.8], [0.034, h - 0.06], [0.03, h - 0.04], [0.045, h - 0.02], [0.045, h], [0, h]]), M.rosewood);
      col.position.set(cx, 0.06, 0);
      g.add(col);
      for (const yy of [0.14, h - 0.045]) {
        const ring = mesh(new THREE.TorusGeometry(0.034, 0.006, 8, 28), M.brass);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(cx, 0.06 + yy, 0);
        g.add(ring);
      }
      const urn = mesh(lathe([[0, 0], [0.02, 0], [0.034, 0.02], [0.03, 0.045], [0.012, 0.06], [0.016, 0.075], [0, 0.095]]), M.brass);
      urn.position.set(cx, 0.06 + h, 0);
      g.add(urn);
      const foot = mesh(roundedBox(0.1, 0.06, 0.5, 0.02), M.rosewood);
      foot.position.set(cx, 0.03, 0);
      g.add(foot);
      for (const b of [-1, 1]) {
        const cap = mesh(roundedBox(0.104, 0.064, 0.03, 0.008), M.brass);
        cap.position.set(cx, 0.03, b * 0.24);
        g.add(cap);
      }
    }
    const stretch = rod(new THREE.Vector3(x(0) - 0.15, 0.16, 0), new THREE.Vector3(x(N - 1) + 0.15, 0.16, 0), 0.02, M.rosewood, 16);
    g.add(stretch);

    // Riel de los arcos (delante de las cuerdas) con sus ménsulas
    const bowY = y0 + 0.2;
    const railB = mesh(roundedBox(width + 0.24, 0.026, 0.03, 0.006), M.darkSteel);
    railB.position.set(0, bowY - 0.06, 0.16);
    g.add(railB);
    for (const s of [-1, 1]) {
      g.add(rod(new THREE.Vector3(s * (width / 2 + 0.12), bowY - 0.06, 0.16), new THREE.Vector3(s * (width / 2 + 0.15), bowY - 0.06, 0), 0.008, M.darkSteel, 8));
    }

    const BP = bowParts();
    pitches.forEach((n, i) => {
      const len = lenOf(i), cx = x(i);
      const r = n >= 62 ? 0.0018 : n >= 50 ? 0.0026 : 0.0034;
      const s = mesh(new THREE.CylinderGeometry(r, r, len, 10), strMat(n), `Cuerdas_cuerda_${n}`);
      s.position.set(cx, y0 + len / 2, 0);
      rig(s, 'vibrar', 'scale.xz', { notas: n, amp: 2.5, decay: 0.35 });
      g.add(s);
      // abajo: tramo al clavo de enganche detrás del puente
      g.add(rod(new THREE.Vector3(cx, y0, 0), new THREE.Vector3(cx, y0 - 0.02, -0.05), r, strMat(n), 6));
      const hp = mesh(pinGeo, M.brass);
      hp.position.set(cx, y0 - 0.015, -0.05);
      g.add(hp);
      // arriba: clavija de cítara al frente del clavijero (escalonadas) y su tramo de cuerda
      const pz = dd, py = neckY(cx) + (i % 2 ? 0.016 : -0.012);
      const pin = mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.04, 10), M.steel);
      pin.rotation.x = Math.PI / 2;
      pin.position.set(cx, py, pz + 0.012);
      const sq = mesh(new THREE.BoxGeometry(0.008, 0.008, 0.012), M.steel);
      sq.position.set(cx, py, pz + 0.036);
      g.add(pin, sq);
      g.add(rod(new THREE.Vector3(cx, top(i) - 0.012, 0), new THREE.Vector3(cx, py, pz + 0.004), r * 0.9, strMat(n), 6));

      // Arco: un soporte que lo apoya en la cuerda (sostener) y el arco que frota (arco, en z)
      const press = new THREE.Group();
      press.name = `Cuerdas_apoyo_${n}`;
      press.position.set(cx + 0.012, bowY, 0);
      rig(press, 'sostener', 'pos.x', { notas: n, voces: 'sus,stac,trem', reposo: 0, activo: -0.0095, ataque: 0.07, suelta: 0.1 });
      // guía de latón por la que corre la vara, sujeta al riel
      const guide = mesh(new THREE.TorusGeometry(0.0062, 0.0018, 6, 14), M.brass);
      guide.position.set(0.006, 0, 0.155);
      const arm = rod(new THREE.Vector3(0.006, -0.006, 0.155), new THREE.Vector3(0.006, -0.05, 0.16), 0.0022, M.brass, 6);
      press.add(guide, arm);
      const bow = new THREE.Group();
      bow.name = `Cuerdas_arco_${n}`;
      bow.add(mesh(BP.wood, M.rosewood), mesh(BP.ebony, M.ebony), mesh(BP.silver, M.silver), mesh(BP.hair, M.hair));
      rig(bow, 'arco', 'pos.z', { notas: n, voces: 'sus,stac,trem', amp: 0.09 });
      press.add(bow);
      g.add(press);

      // Dedo de pizzicato, abajo
      const finger = new THREE.Group();
      finger.name = `Cuerdas_dedo_${n}`;
      finger.position.set(cx - 0.018, y0 + 0.06, 0.03);
      const lever = rod(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.016, 0, -0.026), 0.0035, M.brass, 8);
      const nail = mesh(new THREE.SphereGeometry(0.005, 10, 8), M.ivory);
      nail.scale.set(1, 1.4, 0.6);
      nail.position.set(0.016, 0, -0.026);
      const hub = mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.012, 10), M.brass);
      finger.add(lever, nail, hub);
      rig(finger, 'golpe', 'rot.y', { notas: n, voces: 'pizz', reposo: 0.15, carga: 0.55, contacto: -0.35, ventana: 0.25, asiento: 0.12 });
      g.add(finger);
    });

    // Tren de engranes a cada lado (mueve los arcos): rueda grande y piñón que engranan
    const gR = 0.1, gN = 30, pR = 0.04, pN = 12;
    const bigGeo = gearGeo(gR, gN, 0.016), smallGeo = gearGeo(pR, pN, 0.02, 0);
    for (const a of [-1, 1]) {
      const cx = a * (width / 2 + 0.27), cy = y0 + 0.1, cz = 0.05;
      const gear = new THREE.Group();
      gear.name = `Cuerdas_engrane_${a < 0 ? 'izq' : 'der'}`;
      gear.position.set(cx, cy, cz);
      gear.add(mesh(bigGeo, M.brass));
      const axle = mesh(lathe([[0, -0.025], [0.014, -0.025], [0.014, 0.02], [0.02, 0.022], [0.02, 0.03], [0, 0.03]], 18), M.darkSteel);
      axle.rotation.x = Math.PI / 2;
      gear.add(axle);
      rig(gear, 'girar', 'rot.z', { velocidad: a * 0.9 });
      g.add(gear);
      const pin = new THREE.Group();
      pin.name = `Cuerdas_pinon_${a < 0 ? 'izq' : 'der'}`;
      const d = gR + pR + 0.002;
      pin.position.set(cx, cy + d, cz);
      pin.rotation.z = Math.PI / pN; // diente frente a hueco
      pin.add(mesh(smallGeo, M.steel));
      const pAxle = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 12), M.darkSteel);
      pAxle.rotation.x = Math.PI / 2;
      pin.add(pAxle);
      rig(pin, 'girar', 'rot.z', { velocidad: -a * 0.9 * (gN / pN) });
      g.add(pin);
      // placa que sostiene los ejes, atornillada a la columna
      const plate = mesh(roundedBox(0.06, d + 0.08, 0.012, 0.01), M.darkSteel);
      plate.position.set(cx, cy + d / 2, cz - 0.03);
      g.add(plate);
      g.add(rod(new THREE.Vector3(cx, cy + d / 2, cz - 0.03), new THREE.Vector3(a * (width / 2 + 0.15), cy + d / 2, 0), 0.01, M.darkSteel, 8));
    }
    return g;
  },
};
