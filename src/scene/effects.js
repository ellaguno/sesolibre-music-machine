import * as THREE from 'three';
import { lastIndexAtOrBefore, clamp } from '../core/motion.js';
import { materials, mesh } from './materials.js';

// Luces y láseres sincronizados con la música. Como las máquinas, todo es función pura del
// tiempo: se ve igual al tocar, al saltar, al capturar cuadro por cuadro y en Blender.
//
// - Una parrilla (truss) sobre el escenario con una cabeza móvil por máquina: apunta a su
//   máquina, se enciende con cada nota y se mece un poco mientras suena. Su haz visible es un
//   cono translúcido; en el visor además ilumina de verdad (SpotLight) y en Blender se crea
//   una luz de foco con la intensidad cuadro por cuadro (meta.json → effects.lights).
// - Un emisor de láser por máquina al fondo del escenario: cada nota dispara un rayo cuyo
//   ángulo depende de la altura de la nota y que barre unos grados mientras se apaga.

const BLENDER = (v) => [v.x, -v.z, v.y]; // ejes three → Blender
const _a = new THREE.Vector3(), _b = new THREE.Vector3();

// Envolvente de luz: ataque corto, sostiene mientras dura la nota (hasta hold) y cae.
function envelope(notes, times, t, { attack = 0.02, hold = 0.25, decay = 0.35 }) {
  const i = lastIndexAtOrBefore(times, t + attack);
  if (i < 0) return 0;
  let e = 0;
  for (let k = i; k >= Math.max(0, i - 3); k--) {
    const n = notes[k], dt = t - n.t;
    const h = Math.min(n.dur, hold);
    let v;
    if (dt < 0) v = 1 + dt / attack;                 // subida justo antes de la nota
    else if (dt < h) v = 1;
    else v = Math.exp(-(dt - h) / decay);
    e = Math.max(e, clamp(v) * (0.45 + 0.55 * n.vel));
  }
  return e;
}

// Distancia de un punto a un segmento, y en qué fracción del segmento cae.
const _ab = new THREE.Vector3(), _ap = new THREE.Vector3();
function segDist(p, a, b) {
  _ab.subVectors(b, a); _ap.subVectors(p, a);
  const s = clamp(_ap.dot(_ab) / _ab.lengthSq());
  return [_ap.sub(_ab.multiplyScalar(s)).length(), s];
}
// Factor 0..1 para apagar un haz cuando la cámara está dentro o muy cerca (si no, llena el cuadro).
function nearFade(cam, a, b, radiusAt, margin) {
  if (!cam) return 1;
  const [d, s] = segDist(cam, a, b);
  const r = radiusAt(s);
  return clamp((d - r) / margin);
}

export function attachEffects(perf, colors, opts = {}) {
  const o = { lights: true, lasers: true, intensity: 1, ...opts };
  const group = new THREE.Group();
  group.name = 'Efectos';
  const M = materials();
  const insts = perf.instruments.filter((m) => m.notes.length);
  const xs = insts.map((m) => m.focus.x);
  const minX = Math.min(-4, ...xs) - 1.2, maxX = Math.max(4, ...xs) + 1.2;
  // fx.camera(t) → posición de la cámara en t (la pone el visor; al exportar, la de cine)
  const fx = { camera: opts.camera || null };
  const rigs = [];   // { update(t) }
  const animated = [];
  const lightsMeta = [];

  // ---------- parrilla
  const TY = 6.2, TZ = -0.6; // por encima de los planos cenitales de la cámara de cine
  if (o.lights && insts.length) {
    const beam = new THREE.BoxGeometry(maxX - minX, 0.18, 0.18);
    const truss = mesh(beam, M.darkSteel, 'Parrilla');
    truss.position.set((minX + maxX) / 2, TY, TZ);
    group.add(truss);
    // Cuelga del techo con cables finos (unas torres en el piso estorbaban a la cámara)
    for (const x of [minX + 0.3, (minX + maxX) / 2, maxX - 0.3]) {
      const cable = mesh(new THREE.CylinderGeometry(0.006, 0.006, 8, 6), M.steel);
      cable.position.set(x, TY + 4, TZ);
      group.add(cable);
    }
  }

  insts.forEach((m, k) => {
    const color = new THREE.Color(colors[m.kind] || '#ffffff');
    const notes = [...m.notes].sort((a, b) => a.t - b.t);
    const times = notes.map((n) => n.t);
    const lo = Math.min(...notes.map((n) => n.note)), hi = Math.max(...notes.map((n) => n.note));
    const tag = `${m.kind}_${k}`;

    // ---------- cabeza móvil
    if (o.lights) {
      const head = new THREE.Group();
      head.name = `Efecto_cabeza_${tag}`;
      head.position.set(clamp(m.focus.x, minX + 0.4, maxX - 0.4), TY - 0.15, TZ);
      group.add(head);
      const yoke = mesh(new THREE.BoxGeometry(0.26, 0.05, 0.12), M.darkSteel);
      yoke.position.y = -0.03;
      head.add(yoke);
      const aim = new THREE.Group(); // gira para apuntar
      aim.name = `Efecto_foco_${tag}`;
      aim.position.y = -0.22;
      head.add(aim);
      const can = mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.26, 20), M.darkSteel);
      aim.add(can);
      const lens = mesh(new THREE.CircleGeometry(0.085, 20).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ name: `Lente_${tag}`, color: color.clone().multiplyScalar(3), toneMapped: false }), `Efecto_lente_${tag}`);
      lens.position.y = -0.131;
      aim.add(lens);
      // Haz visible: cono con el vértice en la lente; se ensancha con la intensidad.
      const target = m.focus.clone();
      const from = new THREE.Vector3();
      head.updateMatrixWorld(true);
      aim.getWorldPosition(from);
      const len = from.distanceTo(target) + 0.4;
      // Las máquinas altas y abiertas (balines) piden un haz más angosto: si no, lo llena todo.
      const hz = m.def?.haze ?? 1;
      const coneGeo = new THREE.ConeGeometry(0.55 * hz, len, 32, 1, true).translate(0, -len / 2, 0); // vértice en 0, base hacia -y
      const hazeMat = new THREE.MeshBasicMaterial({ name: `Haz_${tag}`, color, transparent: true, opacity: 0.11 * o.intensity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      const cone = mesh(coneGeo, hazeMat, `Efecto_haz_${tag}`);
      cone.castShadow = false; cone.receiveShadow = false;
      cone.renderOrder = 10;
      aim.add(cone);
      // Luz real en el visor
      const spot = new THREE.SpotLight(color, 0, 0, 0.17, 0.6, 1.2);
      spot.position.set(0, -0.14, 0);
      const spotTarget = new THREE.Object3D();
      spotTarget.position.set(0, -len, 0);
      aim.add(spot, spotTarget);
      spot.target = spotTarget;
      spot.userData.noExport = true;
      // Orientación de reposo: el cono mira hacia -y del grupo "aim"
      const dir = target.clone().sub(from).normalize();
      const rest = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
      const keys = [];
      lightsMeta.push({ name: `Foco_${tag}`, color: color.toArray(), from: BLENDER(from), target: BLENDER(target), keys });
      const sway = new THREE.Quaternion(), axis = new THREE.Vector3();
      rigs.push({
        keys,
        update(t) {
          const e = envelope(notes, times, t, { hold: 0.3, decay: 0.45 });
          // vaivén suave mientras suena
          const a = e * 0.06 * Math.sin(t * 1.7 + k);
          axis.set(1, 0, 0);
          aim.quaternion.copy(rest).multiply(sway.setFromAxisAngle(axis, a));
          const cam = fx.camera?.(t);
          const f = nearFade(cam, from, target, (u) => 0.55 * hz * u * (0.25 + 0.75 * e) + 0.1, 1.2);
          const w = e > 0.01 ? (0.25 + 0.75 * e) * f : 0;
          cone.scale.set(w, 1, w);
          const ls = e > 0.02 ? 1 : 0; // la lente sólo brilla encendida
          lens.scale.set(ls, ls, ls);
          spot.intensity = 100 * e * o.intensity;
          this.e = e;
        },
      });
      animated.push(aim, cone, lens);
    }

    // ---------- láser
    if (o.lasers) {
      const em = new THREE.Group();
      em.name = `Efecto_laser_${tag}`;
      const ex = minX + 0.8 + ((k + 0.5) / insts.length) * (maxX - minX - 1.6);
      em.position.set(ex, 0.12, -3.4);
      group.add(em);
      em.add(mesh(new THREE.BoxGeometry(0.22, 0.12, 0.22), M.darkSteel));
      const N = 3, beams = [];
      const beamMat = new THREE.MeshBasicMaterial({ name: `Laser_${tag}`, color: color.clone().multiplyScalar(1.7), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, fog: false });
      for (let b = 0; b < N; b++) {
        const piv = new THREE.Group();
        piv.name = `Efecto_rayo_${tag}_${b}`;
        piv.position.y = 0.07;
        const geo = new THREE.CylinderGeometry(0.006, 0.012, 18, 6, 1, true).translate(0, 9, 0);
        const ray = mesh(geo, beamMat, `Efecto_rayo_luz_${tag}_${b}`);
        ray.castShadow = false; ray.receiveShadow = false;
        piv.add(ray);
        em.add(piv);
        // cada nota va al siguiente rayo del emisor
        const own = notes.filter((_, i) => i % N === b);
        beams.push({ piv, ray, own, times: own.map((n) => n.t) });
        animated.push(piv, ray);
      }
      const span = Math.max(1, hi - lo);
      rigs.push({
        update(t) {
          for (const B of beams) {
            const e = envelope(B.own, B.times, t, { hold: 0.12, decay: 0.3 });
            const i = lastIndexAtOrBefore(B.times, t + 0.02);
            const n = i >= 0 ? B.own[i] : null;
            if (!n || e < 0.01) { B.ray.scale.set(0, 1, 0); continue; }
            const u = (n.note - lo) / span;                 // grave → izquierda/abajo, agudo → derecha/arriba
            const since = Math.max(0, t - n.t);
            const az = (u - 0.5) * 1.3 + (i % 2 ? 1 : -1) * Math.min(0.35, since * 0.5);
            const el = 0.35 + 0.6 * u;                      // inclinación hacia el público
            B.piv.rotation.set(el, az, 0, 'YXZ');
            const cam = fx.camera?.(t);
            let f = 1;
            if (cam) {
              B.piv.updateWorldMatrix(true, false);
              _a.setFromMatrixPosition(B.piv.matrixWorld);
              _b.set(0, 18, 0).applyMatrix4(B.piv.matrixWorld);
              f = nearFade(cam, _a, _b, () => 0.3, 3);
            }
            const w = (0.6 + 1.4 * e) * f;
            B.ray.scale.set(w, 1, w);
          }
        },
      });
    }
  });

  perf.root.add(group);
  const baseUpdate = perf.update.bind(perf), baseAnimated = perf.animated.bind(perf);
  perf.update = (t) => { baseUpdate(t); for (const r of rigs) r.update(t); };
  perf.animated = () => [...baseAnimated(), ...animated];
  perf.effects = fx;
  Object.assign(fx, {
    group,
    // Intensidad de cada foco cuadro por cuadro, para crear luces reales en Blender.
    lights(fps, frames) {
      const heads = rigs.filter((r) => r.keys);
      for (const r of heads) r.keys.length = 0;
      for (let f = 0; f < frames; f++) {
        perf.update(f / fps);
        for (const r of heads) r.keys.push(Math.round(r.e * 1000) / 1000);
      }
      return lightsMeta;
    },
  });
  return fx;
}
