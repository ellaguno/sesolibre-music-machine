import * as THREE from 'three';
import { materials, mesh, rod, roundedBox } from '../scene/materials.js';
import { rig } from '../rig/channels.js';
import { PERFIL_GUITARRA, bodyGeo, outlineShape } from './cuerpos.js';
import { stringFor } from './arco.js';
import { buildHeadstock, buildBridge, buildRosette, buildBinding, buildPickguard, buildNeck } from './guitarra-detalles.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const OPENS = [40, 45, 50, 55, 59, 64];
const K = 4, KTOP = 12;

// Guitarra de atril: la guitarra descansa inclinada hacia el público; una fila de dedos por
// cuerda pisa los trastes y una púa por cuerda, sobre la boca, la pulsa.
export const guitarra = {
  id: 'guitarra',
  name: 'Guitarra de atril',
  accepts: ['guitarra'],
  canonicalNotes() {
    const out = [];
    for (let n = OPENS[0]; n <= OPENS[5] + KTOP; n++) out.push({ note: n, inst: 'guitarra' });
    return out;
  },
  row: 0, hint: 0.25,
  focus: [0, 1.0, 0.1],
  dist: 2.0,
  build() {
    const M = materials();
    const g = new THREE.Group();
    g.name = 'Guitarra';
    const s = 1.2;
    const L = 0.49 * s, ribs = 0.1 * s, arch = 0.004 * s, scaleLen = 0.65 * s;
    const zTop = ribs + 2 * arch;
    const yB = 0.2 * L, saddle = 0.012 * s;
    const fbTh = 0.007 * s;
    const zB = zTop + saddle, zN = zTop + fbTh + 0.0035 * s;
    const yN = yB + scaleLen;
    const phi = Math.atan2(zN - zB, yN - yB), D = Math.hypot(yN - yB, zN - zB);
    const spB = 0.0105 * s, spN = 0.0072 * s, n = OPENS.length;
    const xs = (i, sp) => (i - (n - 1) / 2) * sp;

    // Atril
    const H = 0.95;
    for (const sx of [-1, 1]) {
      g.add(rod(V(sx * 0.3, 0, 0.15), V(sx * 0.18, H - 0.25, -0.05), 0.016, M.darkSteel, 12));
      g.add(rod(V(sx * 0.35, 0, -0.4), V(sx * 0.18, H - 0.25, -0.05), 0.016, M.darkSteel, 12));
    }
    const shelf = mesh(roundedBox(0.9, 0.03, 0.08, 0.01), M.rosewood);
    shelf.position.set(-0.1, H - 0.26, 0.0);
    shelf.rotation.x = -0.55;
    g.add(shelf);

    // Marco de la guitarra: mástil hacia la izquierda, tapa hacia el público y arriba
    const inst = new THREE.Group();
    inst.position.set(0.32, H - 0.24, 0.05);
    inst.rotation.set(-0.95, 0, Math.PI / 2);
    g.add(inst);

    const body = mesh(bodyGeo(L, PERFIL_GUITARRA, ribs, arch), M.rosewood, 'Guitarra_caja');
    inst.add(body);
    // Tapa de abeto, clara, sobre la caja de palisandro
    const topPlate = mesh(new THREE.ExtrudeGeometry(outlineShape(L, PERFIL_GUITARRA), { depth: 0.001, bevelEnabled: false }), M.spruce);
    topPlate.position.z = zTop;
    inst.add(topPlate);
    const holeY = 0.66 * L, holeR = 0.085 * L;
    const hole = mesh(new THREE.CircleGeometry(holeR, 40), M.keyBlack);
    hole.position.set(0, holeY, zTop + 0.0015);
    inst.add(hole);
    inst.add(buildRosette({ R: holeR, y: holeY, z: zTop + 0.0015, M, name: 'Guitarra' }));
    inst.add(buildPickguard({ R: holeR, y: holeY, z: zTop + 0.0012, name: 'Guitarra' }));
    inst.add(buildBinding({ L, perfil: PERFIL_GUITARRA, zTop, s, M, name: 'Guitarra' }));
    // Fondo de dos piezas: tira central de marquetería; botón de correa en la cola
    const strip = mesh(new THREE.BoxGeometry(0.006 * s, L * 0.985, 0.0006 * s), M.maple, 'Guitarra_tira_fondo');
    strip.position.set(0, L / 2, -0.0003 * s);
    inst.add(strip);
    const endpin = mesh(new THREE.CylinderGeometry(0.0035 * s, 0.0045 * s, 0.009 * s, 16), M.ebony, 'Guitarra_boton');
    endpin.position.set(0, -0.004 * s, ribs / 2 + arch);
    inst.add(endpin);
    // Puente de panza con pines y hueso
    const BR = buildBridge({ s, zTop, saddleY: yB, pinX: (i) => xs(i, spB) * 1.03, M, name: 'Guitarra' });
    inst.add(BR.group);
    const sad = mesh(new THREE.BoxGeometry(spB * 6.6, 0.003 * s, saddle), M.ivory, 'Guitarra_hueso');
    sad.position.set(0, yB, zTop + saddle / 2);
    sad.rotation.z = 0.035; // compensado: más largo hacia los graves
    inst.add(sad);

    const plane = new THREE.Group();
    plane.position.set(0, yB, zB);
    plane.rotation.x = phi;
    inst.add(plane);
    const strPt = (i, d) => { const t = d / D; return V(xs(i, spB) * (1 - t) + xs(i, spN) * t, d, 0); };
    const fretD = (k) => D * (1 - Math.pow(2, -k / 12));

    // Diapasón, trastes, mango y pala
    const dJoin = (L - yB) / Math.cos(phi);
    const fbS = new THREE.Shape();
    const wE = spB * n * 0.62, wN = spN * n * 0.62;
    const d0 = (holeY + holeR * 1.12 - yB) / Math.cos(phi); // el diapasón termina al borde de la boca
    fbS.moveTo(-wE, d0); fbS.lineTo(wE, d0); fbS.lineTo(wN, D); fbS.lineTo(-wN, D); fbS.lineTo(-wE, d0);
    const fb = mesh(new THREE.ExtrudeGeometry(fbS, { depth: fbTh, bevelEnabled: false }), M.ebony, 'Guitarra_diapason');
    fb.position.z = -fbTh - 0.0035 * s;
    plane.add(fb);
    for (let k = 1; k <= 19; k++) {
      const d = D - fretD(k);
      if (d < d0) break;
      const w = wE + (wN - wE) * (d - d0) / (D - d0);
      const fret = mesh(new THREE.CylinderGeometry(0.0009 * s, 0.0009 * s, w * 2, 6), M.silver);
      fret.rotation.z = Math.PI / 2;
      fret.position.set(0, d, -0.0035 * s + 0.0006 * s);
      plane.add(fret);
      if ([3, 5, 7, 9, 12, 15].includes(k)) {
        const dot = mesh(new THREE.CircleGeometry(0.0022 * s, 12), M.ivory);
        const dp = d + (fretD(k) - fretD(k - 1)) * 0.5;
        dot.position.set(0, dp, -0.0035 * s + 0.0002);
        plane.add(dot);
      }
    }
    const nut = mesh(new THREE.BoxGeometry(wN * 2.1, 0.004 * s, 0.006 * s), M.ivory);
    nut.position.set(0, D, -0.001 * s);
    plane.add(nut);
    // Mango en C que se engrosa hacia la caja y termina en un talón que baja hasta el fondo
    const zf = fb.position.z;
    const zBack = (d) => (0.002 * s - zB - d * Math.sin(phi)) / Math.cos(phi); // fondo de la caja en z del plano
    const heelLen = 0.075 * s, dIn = dJoin - 0.012 * s;
    const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const neckDepth = (d) => (0.0205 + 0.003 * (D - d) / (D - dJoin)) * s;
    const hk = (d) => sm(dJoin + heelLen, dJoin, d);
    const neckG = buildNeck({
      d0: dIn, d1: D + 0.012 * s, zf,
      widthAt: (d) => { const t = Math.min(1, Math.max(0, (D - d) / (D - dJoin))); return (wN + (wE - wN) * t * 0.55) * 2.15 * (1 - 0.12 * hk(d)); },
      depthAt: (d) => neckDepth(d) + (zf - zBack(d) - neckDepth(d)) * Math.pow(hk(d), 1.6),
      narrowAt: hk,
    });
    plane.add(mesh(neckG, M.rosewood, 'Guitarra_mango'));
    // Pala con clavijeros 3 + 3
    const HS = buildHeadstock({ s, wNeck: wN * 2.2, zFace: fb.position.z + fbTh - 0.0025 * s, M, name: 'Guitarra' });
    HS.head.position.y = D;
    plane.add(HS.head);

    // Notas por cuerda
    const per = OPENS.map(() => []);
    for (let m = OPENS[0]; m <= OPENS[n - 1] + KTOP; m++) {
      const sf = stringFor(OPENS, KTOP, m);
      if (sf.i < n - 1 && sf.k > K) continue;
      per[sf.i].push(m);
    }
    // Cuerdas
    for (let i = 0; i < n; i++) {
      const r = (0.0005 + 0.00028 * (n - 1 - i)) * s;
      const st = rod(strPt(i, 0), strPt(i, D), r, i < 4 ? M.copper : M.steel, 8);
      st.name = `Guitarra_cuerda_${OPENS[i]}`;
      rig(st, 'vibrar', 'scale.xz', { notas: per[i].join(','), amp: 2.2, decay: 1.1 });
      plane.add(st);
      // Tramos fijos: de la cejuela al poste de su clavijero y del hueso a su pin
      const rr = r * 0.9, mt = i < 4 ? M.copper : M.steel;
      plane.add(rod(strPt(i, D), HS.post(i), rr, mt, 6));
      plane.updateMatrix();
      const pinP = BR.pin(i).applyMatrix4(plane.matrix.clone().invert());
      plane.add(rod(strPt(i, 0), pinP, rr, mt, 6));
    }
    // Dedos sobre los trastes
    const railH = 0.035 * s, rest = 0.01 * s;
    for (let i = 0; i < n; i++) {
      const kMax = i === n - 1 ? KTOP : K;
      const a = strPt(i, D - fretD(kMax + 0.6)), b = strPt(i, D);
      plane.add(rod(V(a.x, a.y, railH), V(b.x, b.y, railH), 0.0013 * s, M.darkSteel, 6));
      for (let k = 1; k <= kMax; k++) {
        const p = strPt(i, D - fretD(k - 0.35));
        const sleeve = mesh(new THREE.CylinderGeometry(0.003 * s, 0.003 * s, 0.01 * s, 10), M.brass);
        sleeve.rotation.x = Math.PI / 2;
        sleeve.position.set(p.x, p.y, railH);
        plane.add(sleeve);
        const f = new THREE.Group();
        f.name = `Guitarra_dedo_${OPENS[i] + k}`;
        f.position.set(p.x, p.y, rest);
        const shaft = mesh(new THREE.CylinderGeometry(0.0011 * s, 0.0011 * s, railH, 6), M.chrome);
        shaft.rotation.x = Math.PI / 2;
        shaft.position.z = railH / 2;
        const tip = mesh(new THREE.SphereGeometry(0.0024 * s, 10, 8), M.felt);
        f.add(shaft, tip);
        rig(f, 'sostener', 'pos.z', { notas: OPENS[i] + k, reposo: 0, activo: -(rest - 0.0024 * s - 0.0008 * s), ataque: 0.05, suelta: 0.08 });
        plane.add(f);
      }
    }
    // Rieles sostenidos por dos travesaños sobre el mango
    for (const d of [D - fretD(KTOP + 0.6), D + 0.01 * s]) {
      plane.add(rod(V(-wE * 1.4, d, railH), V(wE * 1.4, d, railH), 0.002 * s, M.darkSteel, 6));
      for (const sx of [-1, 1]) plane.add(rod(V(sx * wE * 1.4, d, railH), V(sx * wE * 1.4, d, -0.03 * s), 0.002 * s, M.darkSteel, 6));
    }
    // Púas sobre la boca, colgadas de un puente transversal
    const dPick = (0.56 * L - yB) / Math.cos(phi);
    const pickH = 0.04 * s;
    plane.add(rod(V(-0.2 * L, dPick, pickH + 0.01 * s), V(0.2 * L, dPick, pickH + 0.01 * s), 0.004 * s, M.brass, 10));
    for (const sx of [-1, 1]) plane.add(rod(V(sx * 0.2 * L, dPick, pickH + 0.01 * s), V(sx * 0.2 * L, dPick, -saddle), 0.004 * s, M.brass, 10));
    for (let i = 0; i < n; i++) {
      const p = strPt(i, dPick);
      const pick = new THREE.Group();
      pick.name = `Guitarra_pua_${OPENS[i]}`;
      pick.position.set(p.x, p.y, 0.002 * s);
      const arm = mesh(new THREE.CylinderGeometry(0.0012 * s, 0.0012 * s, pickH, 6), M.chrome);
      arm.rotation.x = Math.PI / 2;
      arm.position.z = pickH / 2 + 0.003 * s;
      const tooth = mesh(new THREE.CylinderGeometry(0.004 * s, 0.004 * s, 0.0012 * s, 3), M.paintRed);
      tooth.rotation.x = Math.PI / 2;
      tooth.position.z = 0.002 * s;
      pick.add(arm, tooth);
      const sp = (spB + (spN - spB) * dPick / D) * 0.8;
      rig(pick, 'golpe', 'pos.x', { notas: per[i].join(','), reposo: sp * 0.5, carga: sp * 0.85, contacto: -sp * 0.45, ventana: 0.2, asiento: 0.12 });
      plane.add(pick);
    }
    return g;
  },
};
