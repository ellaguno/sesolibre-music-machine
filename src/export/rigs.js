import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { MACHINES, canonicalNotes } from '../machines/index.js';

// Exporta cada máquina procedural, con su rango completo, como rig base para artistas:
// rigs/<id>.glb. Las propiedades smm_* de cada pieza viajan como "extras" de glTF y
// Blender las muestra como propiedades personalizadas.
export async function exportRigs(onProgress) {
  const exporter = new GLTFExporter();
  const out = [];
  for (const def of MACHINES) {
    onProgress?.(`Rig base: ${def.name}…`);
    const g = def.build(canonicalNotes(def));
    g.userData.smm_maquina = def.id;
    g.userData.smm_nombre = def.name;
    g.userData.smm_acepta = Array.isArray(def.accepts) ? def.accepts.join(',') : 'ave_*';
    g.userData.smm_guia = 'docs/RIGS.md';
    const glb = await exporter.parseAsync(g, { binary: true });
    const res = await fetch(`/api/export/rigs/${def.id}.glb`, { method: 'POST', body: glb });
    if (!res.ok) throw new Error(`No se pudo guardar rigs/${def.id}.glb`);
    out.push((await res.json()).path);
  }
  return { files: out, dir: out[0]?.replace(/[\\/][^\\/]+$/, '') };
}
