import * as THREE from 'three';
import { materials, mesh } from './materials.js';
import { rig } from '../rig/channels.js';

// Escenario con alturas: cada máquina puede ir sobre una plataforma (caja, cilindro, prisma de
// seis u ocho lados, o escalonada) y la plataforma puede ser un elevador que sube y baja.
// La plataforma es hija del grupo de la máquina y baja hasta el piso, así que al animar el
// grupo en y la máquina y su plataforma suben juntas; lo que queda bajo el piso no se ve, como
// en un elevador de foso. La animación es una función del tiempo: va igual al video de Blender.

export const FORMAS = { ninguna: 'Sin plataforma', caja: 'Caja', cilindro: 'Cilindro', hexagono: 'Hexágono', octagono: 'Octágono', escalonada: 'Escalonada' };
export const ELEVADOR = { fija: 'Fija', entrada: 'Sube al entrar', frases: 'Sube cuando toca', ola: 'Ola suave' };
export const ESTILOS = { plano: 'Plano', gradas: 'Gradas', islas: 'Islas', caprichoso: 'Caprichoso' };
export const PROF = 2.2; // hasta dónde baja la plataforma bajo su tapa (cubre la subida más alta)

const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 1000) / 1000; };

/** Lo que propone cada estilo para una máquina (antes de los ajustes propios de la máquina) */
export function propuesta(estilo, def, x) {
  const r = hash(def.id), row = def.row ?? 0;
  switch (estilo) {
    case 'gradas': return { forma: 'caja', alto: row * 0.4, elevador: 'fija' };
    case 'islas': return { forma: 'cilindro', alto: 0.12 + 0.18 * row + 0.25 * r, elevador: 'fija' };
    case 'caprichoso': {
      const formas = ['cilindro', 'hexagono', 'octagono', 'escalonada', 'cilindro', 'caja'];
      // de adelante hacia atrás sube; el azar (fijo por máquina) y el centro le dan capricho
      const alto = 0.08 + 0.5 * row + 0.32 * r + 0.18 * Math.max(0, 1 - Math.abs(x) / 4);
      return { forma: formas[Math.floor(r * formas.length)], alto, elevador: r < 0.45 ? 'frases' : r < 0.75 ? 'entrada' : 'ola' };
    }
    default: return { forma: 'ninguna', alto: 0, elevador: 'fija' };
  }
}

let mats = null;
function plataMats() {
  if (mats) return mats;
  const M = materials();
  mats = {
    cuerpo: new THREE.MeshPhysicalMaterial({ name: 'Plataforma', color: 0x15171c, metalness: 0.35, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.15 }),
    tapa: new THREE.MeshPhysicalMaterial({ name: 'PlataformaTapa', color: 0x23262d, metalness: 0.1, roughness: 0.55, clearcoat: 0.4 }),
    borde: M.brass,
    luz: new THREE.MeshStandardMaterial({ name: 'PlataformaLuz', color: 0x111111, emissive: 0xffc27a, emissiveIntensity: 2.2 }),
  };
  return mats;
}

// Contorno (en planta) de la tapa, centrado: devuelve [Shape, radio de la franja de luz]
function contorno(forma, w, d) {
  const s = new THREE.Shape();
  if (forma === 'caja') {
    const r = Math.min(w, d) * 0.08, x = -w / 2, y = -d / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + d - r);
    s.quadraticCurveTo(x + w, y + d, x + w - r, y + d); s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    return s;
  }
  const n = forma === 'hexagono' ? 6 : forma === 'octagono' ? 8 : 64;
  // óvalo o polígono que cubre la huella (w × d)
  const rx = (w / 2) * (n === 64 ? 1.12 : 1.18), rz = (d / 2) * (n === 64 ? 1.12 : 1.18);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (n === 8 ? Math.PI / 8 : 0);
    const p = [Math.cos(a) * rx, Math.sin(a) * rz];
    if (i) s.lineTo(...p); else s.moveTo(...p);
  }
  s.closePath();
  return s;
}

// Prisma vertical de y0 a y1 con el contorno dado (extrusión hacia arriba)
function prisma(shape, y0, y1, mat, bevel = 0) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0 - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 48 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0 + bevel, 0);
  g.userData.grain = true;
  return mesh(g, mat);
}

// Franja de luz o filete: tubo por el contorno a la altura y
function filete(shape, y, r, mat) {
  const pts = shape.getSpacedPoints(160).map((p) => new THREE.Vector3(p.x, y, -p.y));
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 160, r, 6, true);
  return mesh(g, mat);
}

/**
 * Pone las plataformas. items: [{ def, group, notes }] ya acomodados por layoutMachines.
 * ajustes: { estilo, maquinas: { [id]: { forma, alto, elevador } } }
 */
export function aplicarEscenario(items, ajustes = {}) {
  const estilo = ajustes.estilo || 'plano';
  const P = plataMats();
  const box = new THREE.Box3(), size = new THREE.Vector3(), c = new THREE.Vector3();
  const out = [];
  for (const it of items) {
    const g = it.group;
    const conf = { ...propuesta(estilo, it.def, g.position.x), ...(ajustes.maquinas?.[it.def.id] || {}) };
    it.plataforma = conf;
    out.push({ id: it.def.id, name: it.def.name, ...conf, alto: Math.max(0, conf.alto || 0) });
    if (conf.forma === 'ninguna' && !(conf.alto > 0)) continue;
    // Huella en el marco local de la máquina (sin su giro ni posición)
    const pos = g.position.clone(), rot = g.rotation.y;
    g.position.set(0, 0, 0); g.rotation.y = 0; g.updateMatrixWorld(true);
    box.setFromObject(g); box.getSize(size); box.getCenter(c);
    g.position.copy(pos); g.rotation.y = rot;
    const w = size.x + 0.3, d = size.z + 0.3, h = Math.max(0, conf.alto || 0);
    const pl = new THREE.Group();
    pl.name = `${g.name || it.def.id}_plataforma`;
    pl.position.set(c.x, 0, c.z);
    if (conf.forma !== 'ninguna') {
      const sh = contorno(conf.forma, w, d);
      // cuerpo desde el foso hasta la tapa; la tapa con canto; filete de latón y franja de luz
      pl.add(prisma(sh, -h - PROF, -0.045, P.cuerpo));
      pl.add(prisma(sh, -0.05, 0, P.tapa, 0.008));
      pl.add(filete(sh, -0.05, 0.008, P.borde));
      pl.add(filete(contorno(conf.forma, w * 0.985, d * 0.985), -0.11, 0.006, P.luz));
      if (conf.forma === 'escalonada') {
        // un escalón ancho a media altura (o en el piso si es baja)
        const sh2 = contorno('cilindro', w * 1.25, d * 1.25), y2 = -Math.max(0.12, h * 0.5);
        pl.add(prisma(sh2, -h - PROF, y2, P.cuerpo));
        pl.add(prisma(sh2, y2 - 0.04, y2, P.tapa, 0.006));
        pl.add(filete(sh2, y2 - 0.04, 0.007, P.borde));
      }
    }
    g.add(pl);
    g.position.y += h;
    // abajo, la máquina queda a ras del piso (la plataforma entera en el foso); si es muy baja, baja un poco más
    const lift = conf.elevador === 'ola' ? Math.min(0.12, 0.05 + h * 0.08) : Math.max(h, 0.25);
    if (conf.elevador && conf.elevador !== 'fija') {
      rig(g, 'elevador', 'pos.y', { modo: conf.elevador, amp: lift, fase: hash(it.def.id) * 6.28 });
    }
  }
  return out;
}
