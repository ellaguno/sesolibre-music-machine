import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
import { rig } from '../rig/channels.js';
import { buildGauge } from './neumatica.js';
import { lastIndexAtOrBefore } from '../core/motion.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lathe = (prof, seg = 24) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), seg);
const G = 9.81;          // gravedad real: la escena está en metros
const R = 0.024;         // radio del balín
// Acero pulido pero no espejo: el cromo refleja los focos tan fuerte que el resplandor lo
// convierte en una bola de luz.
let ballMatCache = null;
const ballMat = () => (ballMatCache ||= new THREE.MeshPhysicalMaterial({ name: 'Balin', color: 0xa9aeb5, metalness: 1, roughness: 0.32, envMapIntensity: 0.8 }));
// Barras satinadas: un acabado espejo refleja el fondo negro del escenario y en Blender se ven oscuras.
let barMats = null;
const barMat = (sharp) => {
  barMats ||= [
    new THREE.MeshPhysicalMaterial({ name: 'BarraAcero', color: 0xd3d6da, metalness: 1, roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.2 }),
    new THREE.MeshPhysicalMaterial({ name: 'BarraLaton', color: 0xd9ac5c, metalness: 1, roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.2 }),
  ];
  return barMats[sharp ? 1 : 0];
};
const isSharp = (n) => [1, 3, 6, 8, 10].includes(n % 12);

// Disparo balístico de M a I: tiempo de vuelo según la altura (el balín llega cerca de su
// punto más alto, sin golpear de lleno subiendo) y velocidad inicial que lo cumple.
function flight(M, I) {
  const dy = Math.max(0.2, I.y - M.y);
  const T = 1.06 * Math.sqrt((2 * dy) / G);
  const v = V((I.x - M.x) / T, (I.y - M.y + 0.5 * G * T * T) / T, (I.z - M.z) / T);
  return { T, v };
}

/**
 * Máquina de balines: una fila de barras de acero (latón las alteradas) cuelga de una viga.
 * Bajo cada barra, un lanzador neumático dispara un balín que vuela en parábola y la golpea
 * justo en el instante de la nota. El balín rebota, cae al canal inclinado, rueda hasta el
 * elevador neumático, sube por el tubo de vidrio y vuelve a la tolva que alimenta los cañones.
 */
export const balines = {
  id: 'balines',
  name: 'Máquina de balines',
  accepts: ['glockenspiel', 'vibrafono'],
  canonical: [72, 96],
  row: 2, hint: 0.35,
  focus: [0.1, 1.0, 0.1],
  dist: 3.7,
  haze: 0.4,
  lead: 0.7, // en el taller: el cañón dispara antes de que suene la nota
  build(notes) {
    const M = materials();
    const g = new THREE.Group();
    g.name = 'Balines';
    let lo = Math.min(...notes.map((n) => n.note)), hi = Math.max(...notes.map((n) => n.note));
    if (hi - lo > 24) { const mid = Math.round((lo + hi) / 2); lo = mid - 12; hi = mid + 12; }
    const N = hi - lo + 1, S = 0.085, W = (N - 1) * S;
    const bx = (n) => -W / 2 + (n - lo) * S;
    const len = (n) => 0.42 * Math.pow(2, (lo - n) / 24);

    const BASE = 0.1, PIV = 1.84, BZ = -0.22, LZ = 0.42, TZ = -0.09;
    const XR = W / 2 + 0.3;               // elevador, a la derecha
    const xa = -W / 2 - 0.12, xb = XR - 0.03;
    const slope = 0.05, TY = 1.0;         // canal: más alto a la izquierda
    const trY = (x) => TY + (xb - x) * slope;

    // Plataforma de nogal
    const x0 = -W / 2 - 0.4, x1 = XR + 0.3;
    const base = mesh(roundedBox(x1 - x0, BASE, 1.1, 0.02), M.walnut, 'Balines_base');
    base.position.set((x0 + x1) / 2, BASE / 2, 0.06);
    g.add(base);
    const plinth = mesh(roundedBox(x1 - x0 + 0.04, 0.03, 1.14, 0.01), M.rosewood);
    plinth.position.set((x0 + x1) / 2, 0.015, 0.06);
    g.add(plinth);
    g.add(rod(V(x0 + 0.02, BASE - 0.004, 0.62), V(x1 - 0.02, BASE - 0.004, 0.62), 0.006, M.brass, 10));
    for (const cx of [x0 + 0.06, x1 - 0.06]) for (const cz of [-0.42, 0.54]) {
      const ft = mesh(lathe([[0, 0], [0.04, 0], [0.045, 0.012], [0.03, 0.03], [0, 0.03]], 18), M.brass);
      ft.position.set(cx, -0.03, cz);
      g.add(ft);
    }

    // Pórtico: dos columnas torneadas con zapata y cartelas, y la viga de la que cuelgan las barras
    const PH = PIV + 0.05 - BASE;
    for (const a of [-1, 1]) {
      const x = a * (W / 2 + 0.16);
      const col = mesh(lathe([[0, 0], [0.06, 0], [0.06, 0.016], [0.04, 0.04], [0.03, 0.08], [0.024, 0.12], [0.022, PH * 0.5], [0.019, PH - 0.08], [0.026, PH - 0.05], [0.032, PH - 0.02], [0.032, PH], [0, PH]], 24), M.paint);
      col.position.set(x, BASE, BZ);
      g.add(col);
      for (let k = 0; k < 4; k++) {
        const an = (k / 4) * Math.PI * 2 + Math.PI / 4;
        const bolt = mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.008, 6), M.brass);
        bolt.position.set(x + Math.cos(an) * 0.046, BASE + 0.02, BZ + Math.sin(an) * 0.046);
        g.add(bolt);
      }
      for (const yy of [BASE + 0.4, PIV - 0.2]) {
        const ring = mesh(new THREE.TorusGeometry(0.022, 0.004, 8, 24), M.brass);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(x, yy, BZ);
        g.add(ring);
      }
      // cartela de hierro bajo la viga
      const gus = new THREE.Shape(); gus.moveTo(0, 0); gus.lineTo(-a * 0.16, 0); gus.quadraticCurveTo(-a * 0.03, -0.03, 0, -0.16); gus.closePath();
      const gm = mesh(new THREE.ExtrudeGeometry(gus, { depth: 0.01, bevelEnabled: false }), M.paint);
      gm.position.set(x, PIV + 0.003, BZ - 0.005);
      g.add(gm);
      const fin = mesh(lathe([[0, 0], [0.03, 0], [0.036, 0.02], [0.02, 0.045], [0.026, 0.06], [0, 0.085]], 20), M.brass);
      fin.position.set(x, PIV + 0.05, BZ);
      g.add(fin);
    }
    const beam = mesh(roundedBox(W + 0.42, 0.05, 0.06, 0.008), M.walnut, 'Balines_viga');
    beam.position.set(0, PIV + 0.025, BZ);
    g.add(beam);
    for (const yy of [PIV + 0.003, PIV + 0.047]) g.add(rod(V(-W / 2 - 0.2, yy, BZ + 0.031), V(W / 2 + 0.2, yy, BZ + 0.031), 0.0035, M.brass, 8));

    // Barras colgantes: cada una en un pivote que oscila al recibir el golpe
    for (let n = lo; n <= hi; n++) {
      const x = bx(n), L = len(n);
      const piv = new THREE.Group();
      piv.name = `Balines_barra_${n}`;
      piv.position.set(x, PIV, BZ);
      const bar = mesh(roundedBox(0.056, L, 0.012, 0.004), barMat(isSharp(n)), `Balines_placa_${n}`);
      bar.position.y = -0.05 - L / 2;
      piv.add(bar);
      // cordón rojo por el agujero nodal, de dos clavijas de latón en la viga
      const ny = -0.05 - 0.224 * L;
      for (const a of [-1, 1]) piv.add(rod(V(a * 0.012, 0, 0), V(a * 0.005, ny + 0.004, 0.0075), 0.0016, M.yarn, 6));
      for (const zz of [-0.0075, 0.0075]) {
        const hole = mesh(new THREE.CircleGeometry(0.0042, 14), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));
        hole.position.set(0, ny, zz * 1.001 + Math.sign(zz) * 0.0005);
        if (zz < 0) hole.rotation.y = Math.PI;
        piv.add(hole);
      }
      const loop = mesh(new THREE.TorusGeometry(0.0055, 0.0016, 6, 14, Math.PI), M.yarn);
      loop.rotation.y = Math.PI / 2;
      loop.position.set(0, ny + 0.001, 0);
      piv.add(loop);
      for (const a of [-1, 1]) {
        const pin = mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.03, 8), M.brass);
        pin.rotation.x = Math.PI / 2;
        pin.position.set(a * 0.012, 0.002, 0.012);
        piv.add(pin);
      }
      const f = Math.sqrt(G / (0.7 * (L + 0.05))) / (2 * Math.PI);
      rig(piv, 'oscilar', 'rot.x', { notas: n, amp: 0.07, freq: f, decay: 1.3 });
      g.add(piv);
      const hit = new THREE.Object3D();
      hit.name = `Balines_impacto_${n}`;
      hit.position.set(x, PIV - 0.05 - 0.62 * L, BZ + 0.006 + R);
      g.add(hit);
    }

    // Lanzadores: tubo de latón apuntando a lo largo de la velocidad inicial de su disparo
    const MY = BASE + 0.12;
    const manifold = rod(V(-W / 2 - 0.2, MY, LZ), V(W / 2 + 0.2, MY, LZ), 0.028, M.copper, 20);
    manifold.name = 'Balines_colector';
    g.add(manifold);
    for (const a of [-1, 1]) {
      const cap = mesh(new THREE.SphereGeometry(0.03, 16, 12), M.copper);
      cap.position.set(a * (W / 2 + 0.2), MY, LZ);
      g.add(cap);
    }
    const TL = 0.17;
    for (let n = lo; n <= hi; n++) {
      const x = bx(n);
      const B = V(x, MY + 0.08, LZ);
      const I = g.getObjectByName(`Balines_impacto_${n}`).position;
      let Mz = B.clone().add(V(0, TL, 0)), dir = V(0, 1, 0);
      for (let k = 0; k < 4; k++) { dir = flight(Mz, I).v.normalize(); Mz = B.clone().addScaledVector(dir, TL); }
      // válvula de asiento: cuerpo de hierro con bonete de latón y volante
      const valve = mesh(roundedBox(0.04, 0.05, 0.05, 0.008), M.darkSteel);
      valve.position.set(x, MY + 0.04, LZ);
      g.add(valve);
      const bonnet = mesh(lathe([[0, 0], [0.012, 0], [0.012, 0.012], [0.008, 0.016], [0.008, 0.03], [0, 0.03]], 14), M.brass);
      bonnet.rotation.x = Math.PI / 2;
      bonnet.position.set(x, MY + 0.04, LZ + 0.025);
      g.add(bonnet);
      const wheel = mesh(new THREE.TorusGeometry(0.013, 0.0025, 6, 18), M.paintRed);
      wheel.position.set(x, MY + 0.04, LZ + 0.058);
      g.add(wheel);
      const h = new THREE.Group();
      h.name = `Balines_canon_${n}`;
      h.position.copy(B);
      h.quaternion.setFromUnitVectors(V(0, 1, 0), dir);
      const tube = mesh(new THREE.CylinderGeometry(0.029, 0.032, TL, 20, 1, true), M.brassOpen);
      tube.position.y = TL / 2;
      // boca abocinada y zunchos
      const muzzle = mesh(lathe([[0.03, 0], [0.032, 0.006], [0.036, 0.016], [0.04, 0.02], [0.037, 0.022], [0.031, 0.018]], 24), M.brass);
      muzzle.position.y = TL - 0.018;
      const ring = mesh(new THREE.TorusGeometry(0.0325, 0.003, 8, 24), M.darkSteel);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = TL * 0.45;
      const hub = mesh(new THREE.SphereGeometry(0.036, 16, 12), M.brass);
      const trun = mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.09, 12), M.darkSteel);
      trun.rotation.z = Math.PI / 2;
      h.add(tube, muzzle, ring, hub, trun);
      // Pistón: se retrae al cargar y empuja en el disparo (adelanto = tiempo de vuelo)
      const pis = new THREE.Group();
      pis.name = `Balines_piston_${n}`;
      const prod = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 10), M.chrome);
      prod.position.y = -0.035;
      const knob = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.012, 14), M.paintRed);
      knob.position.y = -0.07;
      pis.add(prod, knob);
      const { T } = flight(Mz, I);
      rig(pis, 'golpe', 'pos.y', { notas: n, adelanto: T, reposo: 0, carga: -0.03, contacto: 0.012, ventana: 0.22, asiento: 0.1 });
      h.add(pis);
      const mouth = new THREE.Object3D();
      mouth.name = `Balines_boca_${n}`;
      mouth.position.y = TL - 0.01;
      h.add(mouth);
      g.add(h);
    }

    // Tanque de aire con manómetro, a la izquierda
    const tank = mesh(lathe([[0, -0.29], [0.04, -0.285], [0.075, -0.265], [0.09, -0.23], [0.09, 0.21], [0.078, 0.255], [0.05, 0.28], [0.02, 0.29], [0, 0.29]], 32), M.paintRed, 'Balines_tanque');
    tank.position.set(-W / 2 - 0.28, BASE + 0.31, LZ - 0.05);
    g.add(tank);
    for (const dy of [-0.15, 0.15]) {
      const band = mesh(new THREE.TorusGeometry(0.092, 0.005, 8, 36), M.brass);
      band.rotation.x = Math.PI / 2;
      band.position.set(tank.position.x, tank.position.y + dy, tank.position.z);
      g.add(band);
    }
    for (let k = 0; k < 3; k++) {
      const an = (k / 3) * Math.PI * 2 + 0.4;
      g.add(rod(V(tank.position.x + Math.cos(an) * 0.06, BASE + 0.05, tank.position.z + Math.sin(an) * 0.06), V(tank.position.x + Math.cos(an) * 0.1, BASE, tank.position.z + Math.sin(an) * 0.1), 0.008, M.darkSteel, 8));
    }
    const tv = mesh(lathe([[0, 0], [0.012, 0], [0.012, 0.02], [0.006, 0.03], [0.006, 0.05], [0, 0.05]], 14), M.brass);
    tv.position.set(tank.position.x, tank.position.y + 0.285, tank.position.z);
    g.add(tv);
    g.add(rod(V(tank.position.x, tank.position.y - 0.12, tank.position.z + 0.06), V(-W / 2 - 0.2, MY, LZ), 0.01, M.copper, 10));
    const gauge = buildGauge({ R: 0.042, name: 'Balines', max: 4, metal: M.chrome });
    gauge.group.position.set(tank.position.x, BASE + 0.36, LZ + 0.045);
    g.add(gauge.group);

    // Canal de retorno, inclinado hacia el elevador
    const cl = xb - xa, ang = Math.atan(slope);
    const ch = new THREE.Group();
    ch.name = 'Balines_canal';
    ch.position.set((xa + xb) / 2, trY((xa + xb) / 2) - R - 0.004, TZ);
    ch.rotation.z = -ang;
    // canalón de latón en U (el balín corre por el fondo, a la misma altura de antes)
    const RC = 0.032, TC = 0.003, cy0 = 0.004 + RC;
    const uS = new THREE.Shape();
    uS.absarc(0, cy0, RC + TC, Math.PI * 0.98, Math.PI * 2.02, false);
    uS.absarc(0, cy0, RC, Math.PI * 2.02, Math.PI * 0.98, true);
    uS.closePath();
    const uG = new THREE.ExtrudeGeometry(uS, { depth: cl, bevelEnabled: false, curveSegments: 24 });
    uG.rotateY(Math.PI / 2);
    uG.translate(-cl / 2, 0, 0);
    ch.add(mesh(uG, M.brass));
    for (const a of [-1, 1]) {
      const lip = mesh(new THREE.CylinderGeometry(0.0045, 0.0045, cl, 10), M.brass);
      lip.rotation.z = Math.PI / 2;
      lip.position.set(0, cy0 + 0.001, a * (RC + TC));
      ch.add(lip);
    }
    const endW = mesh(new THREE.CircleGeometry(RC + TC, 24, Math.PI, Math.PI), M.brass);
    endW.rotation.y = Math.PI / 2;
    endW.position.set(-cl / 2, cy0, 0);
    endW.material = endW.material.clone(); endW.material.side = THREE.DoubleSide;
    ch.add(endW);
    for (let k = 1; k < 6; k++) {
      const strap = mesh(new THREE.TorusGeometry(RC + TC + 0.002, 0.0025, 6, 24, Math.PI), M.darkSteel);
      strap.rotation.set(0, Math.PI / 2, Math.PI);
      strap.position.set(-cl / 2 + (k / 6) * cl, cy0, 0);
      ch.add(strap);
    }
    g.add(ch);
    // Soportes del canal: a los postes
    for (const a of [-1, 1]) {
      const x = a * (W / 2 + 0.16);
      g.add(rod(V(x, trY(x) - 0.03, TZ - 0.03), V(x, trY(x) - 0.03, BZ), 0.008, M.darkSteel, 8));
    }

    // Elevador neumático: soplador abajo, tubo de vidrio y tolva con balines arriba
    const EY0 = trY(xb) - 0.02, EY1 = 2.08;
    const SH = EY0 - 0.21 - BASE;
    const stand = mesh(lathe([[0, 0], [0.06, 0], [0.06, 0.014], [0.036, 0.04], [0.026, 0.08], [0.024, SH - 0.03], [0.04, SH - 0.01], [0.04, SH], [0, SH]], 24), M.paint);
    stand.position.set(XR, BASE, TZ);
    g.add(stand);
    // soplador centrífugo: caracol de hierro, rejilla al frente y motor con aletas detrás
    const blower = mesh(lathe([[0, -0.035], [0.08, -0.035], [0.088, -0.028], [0.09, 0.0], [0.088, 0.028], [0.08, 0.035], [0.06, 0.035]], 36), M.darkSteel, 'Balines_soplador');
    blower.rotation.x = Math.PI / 2;
    blower.position.set(XR, EY0 - 0.13, TZ);
    g.add(blower);
    const guard = mesh(new THREE.TorusGeometry(0.062, 0.004, 8, 32), M.chrome);
    guard.position.set(XR, EY0 - 0.13, TZ + 0.06);
    g.add(guard);
    for (let k = 0; k < 4; k++) {
      const sp = mesh(new THREE.BoxGeometry(0.124, 0.003, 0.003), M.chrome);
      sp.rotation.z = (k / 4) * Math.PI;
      sp.position.set(XR, EY0 - 0.13, TZ + 0.06);
      g.add(sp);
    }
    const motor = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.09, 24), M.paint);
    motor.rotation.x = Math.PI / 2;
    motor.position.set(XR, EY0 - 0.13, TZ - 0.08);
    g.add(motor);
    for (let k = 0; k < 7; k++) {
      const finM = mesh(new THREE.TorusGeometry(0.052, 0.003, 4, 28), M.paint);
      finM.position.set(XR, EY0 - 0.13, TZ - 0.115 + k * 0.012);
      g.add(finM);
    }
    const fan = new THREE.Group();
    fan.name = 'Balines_ventilador';
    fan.position.set(XR, EY0 - 0.13, TZ + 0.04);
    for (let k = 0; k < 8; k++) {
      const blade = mesh(new THREE.BoxGeometry(0.01, 0.055, 0.004), M.chrome);
      blade.position.y = 0.032;
      const arm = new THREE.Group();
      arm.rotation.z = (k / 8) * Math.PI * 2; blade.rotation.z = 0.35;
      arm.add(blade);
      fan.add(arm);
    }
    rig(fan, 'girar', 'rot.z', { velocidad: 9 });
    g.add(fan);
    const funnel = mesh(new THREE.CylinderGeometry(0.065, 0.036, 0.07, 24, 1, true), M.brassOpen);
    funnel.position.set(XR, EY0 + 0.0, TZ);
    g.add(funnel);
    const glass = mesh(new THREE.CylinderGeometry(0.034, 0.034, EY1 - EY0, 24, 1, true), M.glass, 'Balines_elevador');
    glass.position.set(XR, (EY0 + EY1) / 2, TZ);
    glass.castShadow = false;
    g.add(glass);
    for (const y of [EY0 + 0.35, EY0 + 0.75]) {
      const clamp = mesh(new THREE.TorusGeometry(0.038, 0.005, 8, 20), M.chrome);
      clamp.rotation.x = Math.PI / 2;
      clamp.position.set(XR, y, TZ);
      g.add(clamp);
    }
    const HY = EY1 + 0.11;
    const dome = mesh(new THREE.SphereGeometry(0.13, 32, 20), M.glass, 'Balines_tolva');
    dome.position.set(XR, HY, TZ);
    dome.castShadow = false;
    g.add(dome);
    const collar = mesh(new THREE.TorusGeometry(0.1, 0.012, 10, 28), M.brass);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(XR, HY - 0.08, TZ);
    g.add(collar);
    // Montón de balines dentro de la tolva (una sola malla)
    const pile = [];
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 36; k++) {
      const r = 0.085 * Math.sqrt(rnd()), a = rnd() * Math.PI * 2;
      const y = -0.1 + R + Math.floor(k / 9) * 0.036 + (0.085 - r) * 0.25;
      pile.push(new THREE.SphereGeometry(R, 12, 8).translate(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    const heap = mesh(mergeGeometries(pile), ballMat(), 'Balines_monton');
    heap.position.set(XR, HY, TZ);
    g.add(heap);
    // Tubo de alimentación: de la tolva baja por detrás hasta el colector de los cañones
    const FX = XR + 0.17;
    const feed = [V(XR + 0.1, HY - 0.06, TZ), V(FX, HY - 0.1, TZ), V(FX, MY, TZ), V(FX, MY, LZ), V(W / 2 + 0.2, MY, LZ)];
    for (let k = 1; k < feed.length; k++) g.add(rod(feed[k - 1], feed[k], 0.014, M.copper, 12));
    for (const p of feed.slice(1, -1)) { const j = mesh(new THREE.SphereGeometry(0.018, 12, 8), M.copper); j.position.copy(p); g.add(j); }

    // Recorrido de los balines para attach() (también sirve en un modelo de artista)
    const mark = (name, p) => { const o = new THREE.Object3D(); o.name = name; o.position.copy(p); g.add(o); };
    mark('Balines_canal_a', V(xa + 0.02, trY(xa + 0.02), TZ));
    mark('Balines_canal_b', V(xb, trY(xb), TZ));
    mark('Balines_elevador_a', V(XR, EY0 + 0.02, TZ));
    mark('Balines_elevador_b', V(XR, EY1 + 0.04, TZ));
    return g;
  },

  /**
   * Balines en vuelo. Cada nota es un balín con una trayectoria cerrada (función pura de t):
   * espera en el cañón → vuela → golpea la barra en la nota → rebota y cae al canal → rueda →
   * cae al elevador → hace fila → sube → entra a la tolva. Un grupo fijo de balines se reparte
   * las notas (el mismo que se exporta a Blender).
   */
  attach(m) {
    const g = m.group;
    g.updateWorldMatrix(true, true);
    const inv = g.matrixWorld.clone().invert();
    const at = (name) => { const o = g.getObjectByName(name); return o ? o.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv) : null; };
    const A = at('Balines_canal_a'), B = at('Balines_canal_b'), E0 = at('Balines_elevador_a'), E1 = at('Balines_elevador_b');
    if (!A || !B || !E0 || !E1) return null;
    const trough = (x) => A.y + ((x - A.x) / (B.x - A.x)) * (B.y - A.y);
    const ACC = 0.55, V0 = 0.18, LIFT = 1.1, GAP = (2 * R + 0.006) / LIFT, PRE = 0.18;

    const balls = [];
    for (const n of m.notes) {
      const Mz = at(`Balines_boca_${n.note}`), I = at(`Balines_impacto_${n.note}`);
      if (!Mz || !I) continue;
      const { T, v } = flight(Mz, I);
      const tL = n.t - T;
      // Rebote: pierde casi toda la velocidad hacia la barra y cae justo dentro del canal
      const vi = v.clone().add(V(0, -G * T, 0));
      const vy = vi.y * 0.45;
      const Ly = trough(I.x);
      const tf = (vy + Math.sqrt(vy * vy + 2 * G * Math.max(0.01, I.y - Ly))) / G;
      const vz = (A.z - I.z) / tf;
      const tLand = n.t + tf;
      // Rueda hasta el final del canal
      const dist = Math.max(0, B.x - I.x);
      const tRoll = (-V0 + Math.sqrt(V0 * V0 + 2 * ACC * dist)) / ACC;
      const tEnd = tLand + tRoll;
      const tDrop = tEnd + 0.18;
      balls.push({ note: n.note, vel: n.vel, t: n.t, tL, T, M: Mz, v, I, vy, vz, Ly, tf, tLand, tRoll, tEnd, tDrop, dir: v.clone().normalize() });
    }
    // Fila del elevador (orden de llegada, separados al menos un balín)
    balls.sort((a, b) => a.tDrop - b.tDrop);
    let last = -Infinity;
    const rise = (E1.y - E0.y) / LIFT;
    for (const b of balls) { b.tUp = Math.max(b.tDrop, last + GAP); last = b.tUp; b.tOut = b.tUp + rise; }

    // Reparto en un grupo fijo de balines (cada uno toma la siguiente nota cuando queda libre)
    balls.sort((a, b) => a.tL - b.tL);
    const slots = [];
    for (const b of balls) {
      const start = b.tL - PRE;
      let s = slots.find((x) => x.free <= start);
      if (!s) { s = { free: -Infinity, list: [] }; slots.push(s); }
      s.list.push(b);
      s.free = b.tOut + 0.02;
    }
    const geo = new THREE.SphereGeometry(R, 20, 14);
    const mat = ballMat();
    const P = V(0, 0, 0);
    const park = E1.clone().add(V(0, 0.05, 0));
    const nodes = slots.map((s, k) => {
      const o = new THREE.Mesh(geo, mat);
      o.name = `Balines_bola_${k}`;
      o.castShadow = true;
      o.userData.starts = s.list.map((b) => b.tL - PRE);
      o.userData.list = s.list;
      o.position.copy(park);
      o.scale.setScalar(0.0001);
      g.add(o);
      return o;
    });

    const place = (b, t) => {
      if (t < b.tL) return P.copy(b.M).addScaledVector(b.dir, -0.07 * (b.tL - t) / PRE);
      if (t < b.t) { const s = t - b.tL; return P.copy(b.M).addScaledVector(b.v, s).add(V(0, -0.5 * G * s * s, 0)); }
      if (t < b.tLand) { const s = t - b.t; return P.set(b.I.x, b.I.y + b.vy * s - 0.5 * G * s * s, b.I.z + b.vz * s); }
      if (t < b.tEnd) {
        const s = t - b.tLand;
        const x = Math.min(B.x, b.I.x + V0 * s + 0.5 * ACC * s * s);
        const hop = 0.018 * b.vel * Math.exp(-s / 0.09) * Math.abs(Math.sin((s * Math.PI) / 0.085));
        return P.set(x, trough(x) + hop, A.z);
      }
      if (t < b.tDrop) { const f = (t - b.tEnd) / (b.tDrop - b.tEnd); return P.set(B.x + (E0.x - B.x) * f, B.y + (E0.y - B.y) * f * f, B.z + (E0.z - B.z) * f); }
      if (t < b.tUp) return P.copy(E0);
      return P.set(E0.x, E0.y + (t - b.tUp) * LIFT + 0.002 * Math.sin(t * 40), E0.z);
    };

    // Sonidos: el disparo (soplo corto) y el balín cayendo en el canal
    const events = [];
    for (const b of balls) {
      events.push({ t: b.tL, key: 'mech:hiss', vel: 0.05 + 0.07 * b.vel, note: b.note, at: b.t });
      events.push({ t: b.tLand, key: 'mech:clic', vel: 0.1 + 0.12 * b.vel, note: b.note, at: b.t });
    }

    return {
      animated: nodes,
      events,
      balls: balls.length,
      update(t) {
        for (const o of nodes) {
          const i = lastIndexAtOrBefore(o.userData.starts, t);
          const b = i >= 0 ? o.userData.list[i] : null;
          if (!b || t >= b.tOut) { o.position.copy(park); o.scale.setScalar(0.0001); continue; }
          o.position.copy(place(b, t));
          o.scale.setScalar(1);
        }
      },
    };
  },
};
