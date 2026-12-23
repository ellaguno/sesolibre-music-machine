import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { GroundedSkybox } from 'three/addons/objects/GroundedSkybox.js';
import { materials, mesh, roundedBox } from './materials.js';
import { escenario as escenarioDef } from './escenarios.js';
import { createSnow } from './snow.js';

// Tarima de las máquinas en los escenarios con HDRI: su cara superior queda en y = 0 y el piso
// proyectado de la foto, TARIMA más abajo.
export const TARIMA = 0.28;

// Escenario: piso, iluminación y fondo intercambiable.
// Modos: 'vacio' (piso negro pulido) y 'ciclorama' (pantalla cilíndrica con una imagen).
export function createStage(scene, renderer) {
  const M = materials();
  const group = new THREE.Group();
  group.name = 'Escenario';
  scene.add(group);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const stageEnv = pmrem.fromScene(stageEnvironment(), 0.02).texture;
  scene.environment = stageEnv;
  scene.environmentIntensity = 1;
  scene.background = new THREE.Color(0x050608);
  scene.fog = new THREE.Fog(0x050608, 12, 30);

  const floor = mesh(new THREE.CircleGeometry(16, 96), M.floor, 'Piso');
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  group.add(floor);

  // Luces (no se exportan: Blender arma su propia iluminación)
  const lights = new THREE.Group();
  lights.name = 'Luces';
  scene.add(lights);
  const key = new THREE.SpotLight(0xffe2c0, 420, 30, 0.55, 0.5, 2);
  key.position.set(-4, 8, 6);
  key.target.position.set(0, 0.6, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.02;
  lights.add(key, key.target);
  const rim = new THREE.SpotLight(0x8fb4ff, 260, 30, 0.7, 0.6, 2);
  rim.position.set(5, 6, -7);
  rim.target.position.set(0, 0.8, 0);
  lights.add(rim, rim.target);
  const fill = new THREE.HemisphereLight(0x9fb3c8, 0x2a2018, 0.9);
  lights.add(fill);
  const baseI = [key, rim, fill].map((l) => [l, l.intensity]);

  // Ciclorama
  let cyc = null;
  const cycMat = new THREE.MeshBasicMaterial({ name: 'Ciclorama', side: THREE.BackSide, fog: false, color: 0xffffff });
  function defaultCycImage() {
    const c = document.createElement('canvas');
    c.width = 2048; c.height = 512;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 512);
    grd.addColorStop(0, '#0b1026'); grd.addColorStop(0.55, '#1d2450'); grd.addColorStop(0.8, '#6b3a5a'); grd.addColorStop(1, '#100c14');
    g.fillStyle = grd; g.fillRect(0, 0, 2048, 512);
    let s = 3;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 900; i++) {
      const y = r() * 300, a = r() * 0.8 * (1 - y / 300);
      g.fillStyle = `rgba(255,255,255,${a})`;
      g.fillRect(r() * 2048, y, r() < 0.1 ? 2 : 1, r() < 0.1 ? 2 : 1);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  function ensureCyc() {
    if (cyc) return cyc;
    cyc = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 9, 128, 1, true, Math.PI * 0.15, Math.PI * 1.7), cycMat);
    cyc.name = 'Ciclorama';
    cyc.position.y = 4.4; // la abertura queda al frente, detrás de la cámara
    group.add(cyc);
    return cyc;
  }
  function gradientTexture(top, bottom) {
    const c = document.createElement('canvas');
    c.width = 16; c.height = 512;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 512);
    grd.addColorStop(0, top); grd.addColorStop(1, bottom);
    g.fillStyle = grd; g.fillRect(0, 0, 16, 512);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  function setMap(tex) {
    const old = cycMat.map;
    cycMat.map = tex;
    cycMat.needsUpdate = true;
    if (old && old !== tex && !old.userData.keep) old.dispose();
  }

  /**
   * Fondo. cfg: { mode: 'color' | 'degradado' | 'estrellas' | 'imagen' | 'video', color, top,
   * bottom, image (HTMLImageElement), video (HTMLVideoElement), videoFile (File, para exportar) }.
   * Color: el piso se funde con el color de fondo. Los demás se proyectan en una pantalla
   * cilíndrica (ciclorama) que viaja a Blender en el GLB; el video se sustituye allá por la
   * película original.
   */
  const bg = { mode: 'color', color: '#050608', top: '#0b1026', bottom: '#2a1830' };
  function setBackground(cfg) {
    Object.assign(bg, cfg);
    if (esc.def.hdri) return; // un escenario con HDRI manda sobre el fondo
    if (bg.mode !== 'video' && bg.video) bg.video.pause();
    const c = new THREE.Color(bg.color);
    scene.background = c;
    scene.fog.color = c;
    if (bg.mode === 'color') {
      if (cyc) cyc.visible = false;
      scene.fog.near = 12; scene.fog.far = 30;
      api.mode = 'vacio';
      return;
    }
    ensureCyc().visible = true;
    scene.fog.near = 40; scene.fog.far = 80;
    api.mode = 'ciclorama';
    if (bg.mode === 'degradado') setMap(gradientTexture(bg.top, bg.bottom));
    else if (bg.mode === 'estrellas') { starTex ||= defaultCycImage(); starTex.userData.keep = true; setMap(starTex); }
    else if (bg.mode === 'imagen' && bg.image) {
      const tex = new THREE.Texture(bg.image);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      setMap(tex);
    } else if (bg.mode === 'video' && bg.video) {
      const tex = new THREE.VideoTexture(bg.video);
      tex.colorSpace = THREE.SRGBColorSpace;
      setMap(tex);
    }
  }
  let starTex = null;

  // El video sigue a la música: misma posición al saltar y pausa cuando la obra se detiene.
  function syncVideo(t, playing) {
    const v = bg.mode === 'video' && bg.video;
    if (!v || !v.duration) return;
    const want = t % v.duration;
    if (playing) {
      if (v.paused) { v.currentTime = want; v.play().catch(() => {}); }
      else if (Math.abs(v.currentTime - want) > 0.3) v.currentTime = want;
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - want) > 0.04) v.currentTime = want;
    }
  }
  // Para capturar cuadro por cuadro: espera a que el video muestre exactamente el tiempo t.
  function seekVideo(t) {
    const v = bg.mode === 'video' && bg.video;
    if (!v || !v.duration) return Promise.resolve();
    v.pause();
    return new Promise((res) => { v.addEventListener('seeked', res, { once: true }); v.currentTime = t % v.duration; });
  }

  // ---------- Escenarios con HDRI (ver escenarios.js)
  const esc = { def: escenarioDef('teatro'), sky: null, tex: new Map(), tarima: null, sombra: null };
  const hdr = new HDRLoader();
  function loadHdr(id) {
    if (!esc.tex.has(id)) {
      esc.tex.set(id, hdr.loadAsync(`${import.meta.env.BASE_URL}escenarios/${id}.hdr`).then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; return t; }));
    }
    return esc.tex.get(id);
  }
  function buildTarima(kind) {
    const g = new THREE.Group();
    g.name = 'Escenario_tarima';
    const top = kind === 'metal' ? M.darkSteel : M.rosewood;
    const deck = mesh(roundedBox(11.5, TARIMA, 9, 0.5), top, 'Tarima');
    deck.position.set(0, -TARIMA / 2, -0.7);
    const step = mesh(roundedBox(12.3, TARIMA / 2, 9.8, 0.6), M.darkSteel, 'Tarima_escalon');
    step.position.set(0, -TARIMA * 0.75, -0.7);
    const trim = mesh(roundedBox(11.62, 0.03, 9.12, 0.52), M.brass, 'Tarima_filo');
    trim.position.set(0, -0.03, -0.7);
    for (const m of [deck, step, trim]) { m.castShadow = false; g.add(m); }
    return g;
  }
  /** Cambia de escenario. Devuelve una promesa (el HDRI se baja la primera vez). */
  async function setEscenario(id) {
    const def = escenarioDef(id);
    const tex = def.hdri ? await loadHdr(def.hdri) : null;
    esc.def = def;
    if (esc.sky) { esc.sky.removeFromParent(); esc.sky.geometry.dispose(); esc.sky.material.dispose(); esc.sky = null; }
    if (esc.tarima) { esc.tarima.removeFromParent(); esc.tarima = null; }
    if (esc.sombra) { esc.sombra.removeFromParent(); esc.sombra = null; }
    api.escenario = def;
    refreshSnow();
    if (!tex) {
      floor.visible = true;
      scene.environment = stageEnv;
      scene.environmentIntensity = 1;
      scene.environmentRotation.set(0, 0, 0);
      for (const [l, i] of baseI) l.intensity = i;
      setBackground({});
      return def;
    }
    floor.visible = false;
    if (cyc) cyc.visible = false;
    const rot = THREE.MathUtils.degToRad(def.giro || 0);
    const sky = new GroundedSkybox(tex, def.altura, def.radio, 96);
    alejar(sky.material, def.aleja ?? 1, rot);
    sky.name = 'Escenario_cupula';
    sky.position.y = def.altura - TARIMA - 0.01;
    sky.rotation.y = rot;
    sky.material.color.setScalar(def.fondo ?? 1);
    sky.material.fog = false;
    sky.userData.noExport = true;
    scene.add(sky);
    esc.sky = sky;
    scene.background = null;
    scene.environment = tex;
    scene.environmentIntensity = def.luz ?? 1;
    scene.environmentRotation.set(0, rot, 0);
    scene.fog.near = 500; scene.fog.far = 1000;
    for (const [l, i] of baseI) l.intensity = i * (def.focos ?? 1);
    if (def.tarima) { esc.tarima = buildTarima(def.tarima); group.add(esc.tarima); }
    // Sombras de la tarima y las máquinas sobre el piso de la foto
    const sh = new THREE.Mesh(new THREE.CircleGeometry(14, 64), new THREE.ShadowMaterial({ opacity: 0.45 }));
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = -TARIMA + 0.002;
    sh.receiveShadow = true;
    sh.name = 'Escenario_sombra';
    sh.userData.noExport = true;
    scene.add(sh);
    esc.sombra = sh;
    api.mode = 'escenario';
    return def;
  }
  // ---------- Nieve: 'auto' (sólo en escenarios de invierno), 'si' o 'no'
  let snow = null, snowMode = 'auto';
  function refreshSnow() {
    const want = snowMode === 'si' || (snowMode === 'auto' && !!esc.def.nieve);
    const base = esc.def.hdri ? -TARIMA : 0;
    if (snow && (!want || snow.base !== base)) { snow.dispose(); snow = null; }
    if (want && !snow) {
      snow = createSnow({ base, time: () => api.time() });
      snow.base = base;
      scene.add(snow.group);
    }
  }
  function setSnow(mode) { snowMode = mode; refreshSnow(); }

  // Datos para Blender: qué HDRI, cómo proyectarlo y con qué intensidad
  function escenarioMeta() {
    const d = esc.def;
    if (!d.hdri) return null;
    return { id: d.id, nombre: d.nombre, hdri: `${d.hdri}.hdr`, altura: d.altura, radio: d.radio, aleja: d.aleja ?? 1, giro: d.giro || 0, luz: d.luz ?? 1, fondo: d.fondo ?? 1, focos: d.focos ?? 1, piso: -TARIMA };
  }

  // Compatibilidad con los botones anteriores
  function setMode(mode) { setBackground({ mode: mode === 'ciclorama' ? 'estrellas' : 'color' }); }
  function setImage(img) { setBackground({ mode: 'imagen', image: img }); }

  const api = { group, lights, floor, setMode, setImage, setBackground, setEscenario, escenarioMeta, setSnow, snowMeta: () => snow?.meta() ?? null, time: () => 0, hdrUrl: (d) => `${import.meta.env.BASE_URL}escenarios/${d.hdri}.hdr`, escenario: esc.def, syncVideo, seekVideo, background: bg, cycMaterial: cycMat, mode: 'vacio', exportables: () => group.children.filter((o) => o.visible) };
  return api;
}

// Aleja lo que queda detrás de las máquinas: la foto se remapea con una proyección estereográfica
// alrededor del eje del fondo (−Z), tan(θ'/2) = k·tan(θ/2). Es conforme (no deforma las figuras) y
// el horizonte se queda en su lugar; a cambio, lo que está a espaldas del público se ve más grande.
// blender/render.py hace la misma cuenta con nodos.
function alejar(mat, k, rot) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uAleja = { value: k };
    sh.uniforms.uEje = { value: new THREE.Vector3(Math.sin(rot), 0, -Math.cos(rot)) }; // −Z del mundo, en la cúpula girada
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDirFoto;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDirFoto = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vDirFoto;\nuniform float uAleja;\nuniform vec3 uEje;')
      .replace('#include <map_fragment>', `
        vec3 dF = normalize(vDirFoto);
        float cF = dot(dF, uEje), aF = 1.0 + cF, bF = uAleja * uAleja * (1.0 - cF);
        dF = normalize(uEje * (aF - bF) + 2.0 * uAleja * (dF - uEje * cF));
        diffuseColor *= texture2D(map, vec2(atan(dF.z, dF.x) * RECIPROCAL_PI2 + 0.5, asin(clamp(dF.y, -1.0, 1.0)) * RECIPROCAL_PI + 0.5));
        diffuseColor.rgb = min(diffuseColor.rgb, vec3(1.05)); // que las lámparas de la foto no deslumbren con el resplandor`);
  };
}

// Entorno para reflejos: un escenario oscuro con pocas fuentes suaves, alineadas con las luces
// (clave cálida arriba a la izquierda y al frente, contra fría detrás, una franja cenital y un
// rebote tenue del piso). Así los barnices muestran un brillo localizado en vez de reflejar
// una habitación iluminada entera, y los metales conservan reflejos.
function stageEnvironment() {
  const env = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ color: 0x3a3a42, side: THREE.BackSide }));
  env.add(room);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(19, 32), new THREE.MeshBasicMaterial({ color: 0x302b26 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -3;
  env.add(floor);
  const panel = (w, h, color, pos, look) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(...look);
    env.add(m);
  };
  panel(5, 3, new THREE.Color(0xffe2c0).multiplyScalar(5), [-8, 12, 10], [0, 0, 0]);   // clave
  panel(4, 2.5, new THREE.Color(0x8fb4ff).multiplyScalar(3), [9, 9, -12], [0, 0, 0]);  // contra
  panel(14, 0.8, new THREE.Color(0xffffff).multiplyScalar(1.2), [0, 16, 0], [0, 0, 0]); // franja cenital
  panel(3, 6, new THREE.Color(0xffffff).multiplyScalar(0.6), [14, 4, 6], [0, 0, 0]);   // relleno lateral
  return env;
}
