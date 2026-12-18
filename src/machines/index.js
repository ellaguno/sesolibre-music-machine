import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { marimba } from './marimba.js';
import { railbass } from './railbass.js';
import { pistondrums, drumVoice } from './pistondrums.js';
import { cuerdas } from './cuerdas.js';
import { metales } from './metales.js';
import { maderas } from './maderas.js';
import { pajaro } from './pajaro.js';

// Orden = prioridad: la primera máquina que acepta un instrumento se lo queda.
export const MACHINES = [marimba, railbass, pistondrums, cuerdas, metales, maderas, pajaro];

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
  await Promise.all(MACHINES.map(async (def) => {
    try {
      const res = await fetch(`/maquinas/${def.id}.glb`);
      if (!res.ok) return;
      const buf = await res.arrayBuffer();
      // el servidor de desarrollo responde index.html a rutas inexistentes: verificar la firma glTF
      if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== 'glTF') return;
      const gltf = await loader.parseAsync(buf, '/maquinas/');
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

export { drumVoice, THREE };
