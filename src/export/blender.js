import * as THREE from 'three';
import { LOCAL } from '../local.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { renderWav } from '../audio/engine.js';
import { CINE_FOV } from '../scene/cinecam.js';

const FPS = 30;

// Hornea la animación (pura función del tiempo) a pistas glTF a 30 fps.
function bake(perf, cine, cam) {
  const objs = perf.animated();
  const frames = Math.ceil(perf.duration * FPS) + 1;
  const times = new Float32Array(frames);
  const rec = objs.map(() => ({ p: new Float32Array(frames * 3), q: new Float32Array(frames * 4), s: new Float32Array(frames * 3) }));
  const cp = new Float32Array(frames * 3), cq = new Float32Array(frames * 4);
  for (let f = 0; f < frames; f++) {
    const t = f / FPS;
    times[f] = t;
    perf.update(t);
    objs.forEach((o, i) => {
      o.position.toArray(rec[i].p, f * 3);
      o.quaternion.toArray(rec[i].q, f * 4);
      o.scale.toArray(rec[i].s, f * 3);
    });
    cine.apply(cam, t);
    cam.position.toArray(cp, f * 3);
    cam.quaternion.toArray(cq, f * 4);
  }
  const varies = (arr, k) => { for (let i = k; i < arr.length; i++) if (Math.abs(arr[i] - arr[i % k]) > 1e-6) return true; return false; };
  const tracks = [];
  objs.forEach((o, i) => {
    const r = rec[i];
    if (varies(r.p, 3)) tracks.push(new THREE.VectorKeyframeTrack(`${o.name}.position`, times, r.p));
    if (varies(r.q, 4)) tracks.push(new THREE.QuaternionKeyframeTrack(`${o.name}.quaternion`, times, r.q));
    if (varies(r.s, 3)) tracks.push(new THREE.VectorKeyframeTrack(`${o.name}.scale`, times, r.s));
  });
  // Cámara con cortes secos: interpolación escalonada (STEP → CONSTANT en Blender)
  tracks.push(new THREE.VectorKeyframeTrack(`${cam.name}.position`, times, cp, THREE.InterpolateDiscrete));
  tracks.push(new THREE.QuaternionKeyframeTrack(`${cam.name}.quaternion`, times, cq, THREE.InterpolateDiscrete));
  return { clip: new THREE.AnimationClip('Actuacion', perf.duration, tracks), frames };
}

async function save(project, file, data, type) {
  if (LOCAL) try {
    const res = await fetch(`/api/export/${encodeURIComponent(project)}/${encodeURIComponent(file)}`, { method: 'POST', body: data });
    if (res.ok) return (await res.json()).path;
  } catch { /* sin servidor de desarrollo: se descarga */ }
  // Sin servidor local (versión web): se junta todo y al final se descarga un .zip
  pending.push({ name: `${project}/${file}`, data });
  return `descargado: ${project}/${file}`;
}
let pending = [];
async function downloadZip(project) {
  const { makeZip } = await import('./zip.js');
  const blob = await makeZip(pending);
  pending = [];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${project}_blender.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

export async function exportForBlender({ perf, bank, cine, stage, project, currentT, onProgress }) {
  pending = [];
  onProgress?.('Horneando animación…');
  await new Promise((r) => setTimeout(r, 30));
  const cam = new THREE.PerspectiveCamera(CINE_FOV, 16 / 9, 0.05, 200);
  cam.name = 'CamaraCine';
  // Los haces se desvanecen según la cámara de cine (la del render), no la del visor
  const viewCam = perf.effects?.camera;
  if (perf.effects) perf.effects.camera = (t) => cine.at(t).pos;
  const { clip, frames } = bake(perf, cine, cam);
  perf.update(currentT);

  onProgress?.('Generando GLB…');
  const exporter = new GLTFExporter();
  // Un solo nodo raíz: el exportador busca las pistas dentro del primer objeto.
  const root = new THREE.Group();
  root.name = 'Actuacion';
  const parents = [perf.root.parent, stage.group.parent];
  root.add(perf.root, stage.group, cam);
  // Un video no cabe en el GLB: va un cuadro fijo y Blender lo cambia por la película.
  const bgc = stage.background, cm = stage.cycMaterial, liveMap = cm.map;
  if (bgc.mode === 'video' && bgc.video) {
    const c = document.createElement('canvas');
    c.width = bgc.video.videoWidth || 1280; c.height = bgc.video.videoHeight || 720;
    c.getContext('2d').drawImage(bgc.video, 0, 0, c.width, c.height);
    cm.map = new THREE.CanvasTexture(c);
    cm.map.colorSpace = THREE.SRGBColorSpace;
  }
  // Las luces del visor no viajan (Blender crea las suyas a partir de meta.json)
  const detached = [];
  root.traverse((o) => { if (o.userData.noExport) detached.push([o, o.parent]); });
  for (const [o] of detached) o.removeFromParent();
  let glb;
  try {
    glb = await exporter.parseAsync(root, { binary: true, animations: [clip], onlyVisible: true });
  } finally {
    for (const [o, parent] of detached) parent.add(o);
    parents[0]?.add(perf.root);
    parents[1]?.add(stage.group);
    if (cm.map !== liveMap) { cm.map.dispose(); cm.map = liveMap; }
  }
  let videoName = null;
  if (bgc.mode === 'video' && bgc.videoFile) {
    onProgress?.('Copiando el video de fondo…');
    videoName = 'fondo' + (bgc.videoFile.name.match(/\.\w+$/)?.[0] || '.mp4');
    await save(project, videoName, bgc.videoFile, bgc.videoFile.type || 'video/mp4');
  }
  // Escenario con HDRI: va el archivo, para que Blender ilumine y proyecte la misma foto
  const esc = stage.escenarioMeta?.();
  let escCred = null;
  if (esc) {
    onProgress?.('Copiando el escenario…');
    await save(project, esc.hdri, await (await fetch(stage.hdrUrl(stage.escenario))).blob(), 'image/vnd.radiance');
    try { escCred = (await (await fetch(`${import.meta.env.BASE_URL}escenarios/creditos.json`)).json()).find((c) => `${c.id}.hdr` === esc.hdri); } catch { /* sin créditos */ }
  }
  const glbPath = await save(project, 'escena.glb', glb, 'model/gltf-binary');

  onProgress?.('Renderizando audio…');
  const wav = await renderWav(perf, bank, 48000, onProgress);
  await save(project, 'audio.wav', wav, 'audio/wav');

  const meta = {
    project, fps: FPS, frames, duration: perf.duration, bpm: perf.score.bpm,
    camera: cam.name, stage: stage.mode,
    background: { mode: bgc.mode, color: bgc.color, video: videoName },
    escenario: esc,
    nieve: stage.snowMeta?.() ?? null,
    effects: perf.effects ? { lights: perf.effects.lights(FPS, frames) } : null,
    fireworks: perf.fireworks ? perf.fireworks.meta() : null,
    instruments: perf.instruments.map((i) => ({ name: i.name, kind: i.kind, notes: i.notes.length, focus: i.focus.toArray() })),
    parts: perf.parts,
    credits: bank.creditsFor(perf.files),
    exportedAt: new Date().toISOString(),
  };
  if (perf.effects) perf.effects.camera = viewCam;
  await save(project, 'meta.json', JSON.stringify(meta), 'application/json');
  // Texto listo para la descripción del video (las licencias CC-BY exigen crédito).
  const lines = [`Sonidos de "${project}":`, ...meta.credits.map((c) => `- ${c.name}, de ${c.author} (${c.license}) ${c.url}`)];
  if (escCred) lines.push('', 'Escenario:', `- ${escCred.nombre}, de ${escCred.autores.join(', ')} (CC0, Poly Haven) ${escCred.url}`);
  await save(project, 'creditos.txt', lines.join('\n') + '\n', 'text/plain');
  if (pending.length) await downloadZip(project);
  return { glbPath, frames, dir: /^descargado/.test(glbPath) ? null : glbPath.replace(/[\\/][^\\/]+$/, '') };
}
