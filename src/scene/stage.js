import * as THREE from 'three';
import { materials, mesh } from './materials.js';

// Escenario: piso, iluminación y fondo intercambiable.
// Modos: 'vacio' (piso negro pulido) y 'ciclorama' (pantalla cilíndrica con una imagen).
export function createStage(scene, renderer) {
  const M = materials();
  const group = new THREE.Group();
  group.name = 'Escenario';
  scene.add(group);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(stageEnvironment(), 0.02).texture;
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

  // Compatibilidad con los botones anteriores
  function setMode(mode) { setBackground({ mode: mode === 'ciclorama' ? 'estrellas' : 'color' }); }
  function setImage(img) { setBackground({ mode: 'imagen', image: img }); }

  const api = { group, lights, floor, setMode, setImage, setBackground, syncVideo, seekVideo, background: bg, cycMaterial: cycMat, mode: 'vacio', exportables: () => group.children.filter((o) => o.visible) };
  return api;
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
