import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { marimba } from './marimba.js';
import { railbass } from './railbass.js';
import { pistondrums, drumVoice } from './pistondrums.js';
import { cuerdas } from './cuerdas.js';
import { metales } from './metales.js';
import { maderas } from './maderas.js';
import { pajaro } from './pajaro.js';
import { piano } from './piano.js';
import { violin, chelo } from './arco.js';
import { guitarra } from './guitarra.js';
import { balines } from './balines.js';
import { campanas } from './campanas.js';
import { arpa } from './arpa.js';

// Orden = prioridad: la primera máquina que acepta un instrumento se lo queda.
export const MACHINES = [campanas, balines, marimba, railbass, pistondrums, piano, violin, chelo, guitarra, arpa, cuerdas, metales, maderas, pajaro];

export const accepts = (def, inst) => (typeof def.accepts === 'function' ? def.accepts(inst) : def.accepts.includes(inst));
export const machineFor = (inst) => MACHINES.find((d) => accepts(d, inst)) || null;

// Notas sintéticas que cubren todo el rango de una máquina (para exportar su rig base).
export function canonicalNotes(def) {
  if (def.canonicalNotes) return def.canonicalNotes();
  if (def.id === 'bateria') return [36, 38, 42, 46, 49, 41, 47].map((n) => ({ note: n, voice: drumVoice(n), inst: 'bateria' }));
  const [a, b] = def.canonical;
  const out = [];
  for (let n = a; n <= b; n++) out.push({ note: n, inst: Array.isArray(def.accepts) ? def.accepts[0] : '' });
  return out;
}

// Modelos hechos por un artista: public/maquinas/<id>.glb reemplaza a la máquina procedural.
export async function loadOverrides() {
  const loader = new GLTFLoader();
  const found = new Map();
  // En la versión web, build:web deja maquinas/lista.json con los modelos que hay (así no se
  // piden once archivos que casi nunca existen y el hosting no registra errores 404).
  let only = null;
  if (!import.meta.env.DEV && import.meta.env.VITE_LOCAL !== '1') {
    try { const r = await fetch(`${import.meta.env.BASE_URL}maquinas/lista.json`); only = r.ok ? await r.json() : []; } catch { only = []; }
  }
  // Modelos propios de una máquina (hechos con Sculta, public/modelos/): el constructor los usa
  await Promise.all(MACHINES.filter((def) => def.model && !def.modelScene).map(async (def) => {
    try {
      const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}modelos/${def.model}`);
      def.modelScene = gltf.scene;
    } catch (e) { console.warn(`No se pudo cargar modelos/${def.model}`, e); }
  }));
  await Promise.all(MACHINES.filter((def) => !only || only.includes(def.id)).map(async (def) => {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}maquinas/${def.id}.glb`);
      if (!res.ok) return;
      const buf = await res.arrayBuffer();
      // el servidor de desarrollo responde index.html a rutas inexistentes: verificar la firma glTF
      if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== 'glTF') return;
      const gltf = await loader.parseAsync(buf, `${import.meta.env.BASE_URL}maquinas/`);
      found.set(def.id, gltf.scene);
      console.info(`Máquina "${def.name}" cargada de /maquinas/${def.id}.glb`);
    } catch (e) { console.warn(`No se pudo cargar /maquinas/${def.id}.glb`, e); }
  }));
  return found;
}

export function buildGroup(def, notes, overrides) {
  const src = overrides?.get(def.id);
  if (src) {
    const g = src.clone(true);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.name = g.name || def.name;
    return g;
  }
  const g = def.build(notes);
  g.userData.smm_maquina = def.id;
  g.userData.smm_acepta = Array.isArray(def.accepts) ? def.accepts.join(',') : 'ave_*';
  return g;
}

/**
 * Acomoda las máquinas presentes en filas (0 al frente, 2 al fondo). Dentro de cada fila se
 * ordenan por su preferencia (hint: −1 izquierda … 1 derecha) y se reparten según su ancho
 * real, con una ligera curva para que todas miren al centro.
 */
export function layoutMachines(items) {
  const GAP = 0.75;
  const box = new THREE.Box3(), size = new THREE.Vector3(), center = new THREE.Vector3();
  const rows = new Map();
  for (const it of items) {
    it.group.position.set(0, 0, 0);
    it.group.rotation.set(0, 0, 0);
    it.group.updateMatrixWorld(true);
    box.setFromObject(it.group);
    box.getSize(size); box.getCenter(center);
    it.w = size.x; it.d = size.z; it.cx = center.x; it.cz = center.z;
    const r = it.def.row ?? 0;
    if (!rows.has(r)) rows.set(r, []);
    rows.get(r).push(it);
  }
  const order = [...rows.keys()].sort((a, b) => a - b);
  // Profundidad de cada fila y su posición en z (la primera fila presente queda al frente)
  let zEdge = 2.6;
  for (const r of order) {
    const row = rows.get(r).sort((a, b) => (a.def.hint ?? 0) - (b.def.hint ?? 0));
    const depth = Math.max(...row.map((i) => i.d));
    const zc = zEdge - depth / 2;
    zEdge -= depth + 0.8;
    const total = row.reduce((s, i) => s + i.w, 0) + GAP * (row.length - 1);
    let x = -total / 2;
    for (const it of row) {
      const cx = x + it.w / 2;
      x += it.w + GAP;
      const ry = -cx * 0.07;
      it.group.rotation.y = ry;
      it.group.position.set(cx - it.cx, 0, zc - it.cz - 0.04 * cx * cx);
    }
  }
}

export { drumVoice, THREE };
