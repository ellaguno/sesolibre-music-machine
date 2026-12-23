import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { parseMidi, midiToScore } from './core/midi.js';
import { createPartitura } from './partitura.js';
import { createBiblioteca } from './biblioteca.js';
import { ESTILOS, FORMAS, ELEVADOR } from './scene/plataformas.js';
import { buildPerformance } from './core/performance.js';
import { RealtimePlayer, prepare } from './audio/engine.js';
import { Bank } from './audio/bank.js';
import { createStage } from './scene/stage.js';
import { createCineCam } from './scene/cinecam.js';
import { exportForBlender } from './export/blender.js';
import { loadOverrides } from './machines/index.js';
import { exportRigs } from './export/rigs.js';
import { createTaller } from './taller.js';
import { createEditor } from './editor.js';
import { attachEffects } from './scene/effects.js';
import { ESCENARIOS } from './scene/escenarios.js';
import { attachFireworks } from './scene/fireworks.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { MACHINES } from './machines/index.js';
import { LOCAL, DESKTOP } from './local.js';
import { leerEnlace, crearEnlace, CFG_FABRICA } from './compartir.js';

const enlace = leerEnlace(location.search);

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.3;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 200);
camera.position.set(-6, 3.4, 9.8);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 0.8, 0);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.495;
controls.minDistance = 0.6;
controls.maxDistance = 25;

const stage = createStage(scene, renderer);
// Resplandor: sólo lo muy brillante (láseres, lentes) se derrama.
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.35, 1.3);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const draw = () => (bloom.strength > 0 ? composer.render() : renderer.render(scene, camera));
const bank = new Bank();
const player = new RealtimePlayer(bank);
const COLORS = { marimba: '#e0a64b', bajo: '#6fb3d9', bateria: '#d9685f', cuerdas: '#c9a0e8', metales: '#f2c94c', maderas: '#7ed3a8', pajaro: '#f08fb3', piano: '#e8e2d0', violin: '#d98a4e', chelo: '#a8583a', guitarra: '#c7b28a' };
const colorOf = (name) => { const m = state.perf?.instruments.find((i) => i.name === name); return m ? COLORS[m.kind] : 'transparent'; };
let overrides = new Map();

const state = { perf: null, cine: null, t: 0, camMode: 'cine', project: 'engranajes', busy: false, bytes: null, name: '', partInst: {} };

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const roll = $('roll');
  roll.width = roll.clientWidth * devicePixelRatio;
  roll.height = roll.clientHeight * devicePixelRatio;
  drawRoll();
}
addEventListener('resize', resize);

function fmt(t) { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(1).padStart(4, '0')}`; }

// Instrumentos elegidos por pista, guardados por obra.
const PI_KEY = (name) => `smm:instrumentos:${name}`;
function loadPartInst(name) {
  // Los instrumentos de un enlace compartido valen para su obra, sin tocar los guardados
  if (enlace.inst) { enlace.nombre ??= name; if (enlace.nombre === name) return enlace.inst; }
  try { return JSON.parse(localStorage.getItem(PI_KEY(name)) || '{}'); } catch { return {}; }
}

async function load(bytes, name, keepT = false, fromEditor = false) {
  if (!keepT) cancelNext();
  $('compartirOut').textContent = '';
  player.stop();
  $('play').textContent = '▶';
  if (state.perf) scene.remove(state.perf.root);
  const score = midiToScore(parseMidi(bytes));
  if (!score.notes.length) throw new Error('El MIDI no tiene notas');
  if (state.name !== name) state.partInst = loadPartInst(name);
  state.bytes = bytes; state.name = name;
  if (!fromEditor) editor.setSource(bytes, name);
  const perf = buildPerformance(score, bank, overrides, state.partInst, cfg.plataformas);
  attachEffects(perf, COLORS, { lights: cfg.fxLights, lasers: cfg.fxLasers, intensity: cfg.fxIntensity,
    camera: (t) => (state.camMode === 'cine' && state.cine ? state.cine.at(t).pos : camera.position) });
  if (cfg.fxFireworks) attachFireworks(perf, COLORS, { intensity: cfg.fxIntensity, density: cfg.fxDensity });
  scene.add(perf.root);
  state.perf = perf;
  state.cine = createCineCam(perf);
  state.t = keepT ? Math.min(state.t, perf.duration) : 0;
  perf.root.visible = !taller?.active;
  state.project = name.replace(/\.(mid|midi)$/i, '').replace(/[^\w\-áéíóúñ]+/gi, '_');
  player.setPerformance(perf);
  state.busy = true;
  await prepare(perf, bank, status);
  state.busy = false;
  status(bank.ok ? '' : 'Sin banco de muestras: sonido sintético (python3 tools/build_bank.py)');
  $('piece').textContent = name.replace(/\.(mid|midi)$/i, '');
  const fu = state.fuente;
  $('pieceLic').innerHTML = fu ? `${esc(fu.c)} · ${esc(fu.l)} · <a href="${esc(fu.u)}" target="_blank" rel="noopener">${esc(fu.fu)}</a>` : '';
  $('meta').textContent = `${score.notes.length} notas · ${Math.round(score.bpm)} bpm · ${fmt(perf.duration)}`;
  $('insts').innerHTML = perf.parts.map((p) => `<li class="${p.user ? 'user' : ''}"><i style="background:${p.machines.length ? colorOf(p.machines[0]) : 'transparent'};border:1px solid #555"></i>${p.name}: ${p.drums ? p.what : instSelect(p)} <em>→ ${p.machines.length ? p.machines.join(', ') : 'solo sonido'}</em></li>`).join('')
    + perf.instruments.filter((m) => m.fromArtist).map((m) => `<li class="art">✎ ${m.name}: modelo del artista</li>`).join('');
  for (const sel of $('insts').querySelectorAll('select[data-part]')) sel.value = state.partInst[sel.dataset.part] || '';
  perf.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  drawRoll();
  drawPlataformas(perf);
  partitura.setSource(bytes, Object.fromEntries(perf.parts.map((p) => [p.key, p.name || p.what])));
}

// Selector del instrumento de cada pista: "automático" (lo que dice el MIDI) o cualquiera del banco.
function instOptions() {
  const ids = Object.entries(bank.data?.instruments || {}).filter(([id]) => id !== 'percusion' && id !== 'mecanica');
  const fam = {};
  for (const [id, d] of ids) (fam[d.family] ||= []).push([id, d.name]);
  const FAM = { cuerdas: 'Cuerdas', cuerda_pulsada: 'Cuerda pulsada', metales: 'Metales', maderas: 'Maderas', teclado: 'Teclado', percusion_afinada: 'Percusión afinada', aves: 'Aves' };
  let html = '<optgroup label="Secciones"><option value="grupo:cuerdas">Sección de cuerdas</option><option value="grupo:metales">Sección de metales</option></optgroup>';
  for (const [f, list] of Object.entries(fam)) html += `<optgroup label="${FAM[f] || f}">${list.map(([id, n]) => `<option value="${id}">${n}</option>`).join('')}</optgroup>`;
  return html;
}
let instOptionsHtml = null;
function instSelect(p) {
  instOptionsHtml ||= instOptions();
  return `<select data-part="${p.key}" title="Instrumento de esta pista"><option value="">${p.user ? 'Automático' : `${p.what} (auto)`}</option>${instOptionsHtml}</select>`;
}
$('insts').addEventListener('change', async (e) => {
  const sel = e.target.closest('select[data-part]');
  if (!sel || state.busy) return;
  if (sel.value) state.partInst[sel.dataset.part] = sel.value; else delete state.partInst[sel.dataset.part];
  if (state.partInst !== enlace.inst) localStorage.setItem(PI_KEY(state.name), JSON.stringify(state.partInst));
  await load(state.bytes, state.name, true);
});

// Mini partitura: cada máquina en su franja, con los cortes de cámara.
function drawRoll() {
  const c = $('roll'), g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  const perf = state.perf;
  if (!perf) return;
  const W = c.width, H = c.height, D = perf.duration;
  const lanes = perf.instruments.length;
  perf.instruments.forEach((inst, li) => {
    const y0 = (li / lanes) * H, lh = H / lanes;
    const ps = inst.notes.map((n) => n.note);
    const lo = Math.min(...ps), hi = Math.max(...ps);
    g.fillStyle = COLORS[inst.kind];
    for (const n of inst.notes) {
      const x = (n.t / D) * W, w = Math.max(1.5, (n.dur / D) * W);
      const y = y0 + lh - 3 - ((n.note - lo) / Math.max(1, hi - lo)) * (lh - 6);
      g.globalAlpha = 0.35 + 0.6 * n.vel;
      g.fillRect(x, y - 1, w, 2 * devicePixelRatio);
    }
  });
  g.globalAlpha = 0.25;
  g.fillStyle = '#fff';
  for (const s of state.cine.shots) g.fillRect((s.t0 / D) * W, 0, 1, H);
  g.globalAlpha = 1;
  rollBase = g.getImageData(0, 0, W, H);
}
let rollBase = null;
function drawPlayhead() {
  const c = $('roll'), g = c.getContext('2d');
  if (!rollBase || !state.perf) return;
  g.putImageData(rollBase, 0, 0);
  const x = (state.t / state.perf.duration) * c.width;
  g.fillStyle = '#fff';
  g.fillRect(x - 1, 0, 2 * devicePixelRatio, c.height);
}

// Editor MIDI: cada cambio rearma la actuación en el mismo punto (y sigue sonando si sonaba)
const editor = createEditor({
  getT: () => state.t,
  seek: (t) => state.perf && seek(t),
  isPlaying: () => player.playing,
  status,
  colorOfPart: (key) => { const p = state.perf?.parts.find((x) => x.key === key); return p?.machines.length ? colorOf(p.machines[0]) : null; },
  // Suena la nota tocada en el editor, con el instrumento y la máquina de su parte
  onPreview: async (key, notes) => {
    const perf = state.perf;
    if (!perf?.preview) return;
    // sin los ruidos previos de la máquina (soplido del pistón): la nota suena en cuanto se toca
    const evs = notes.slice(0, 6).flatMap((n) => perf.preview(key, n.note, n.vel / 127, Math.min(1.2, Math.max(0.25, n.dur))) || []).filter((e) => e.t >= 0);
    const files = evs.filter((e) => e.file).map((e) => e.file);
    if (files.length) await bank.ensure(files);
    const ctx = player.ensure();
    const t0 = ctx.currentTime + 0.04;
    for (const ev of evs) player.playAt({ ...ev, gainMul: (ev.gainMul ?? 1) * 0.9 }, t0 + ev.t);
  },
  onChange: async (bytes) => {
    if (!state.name) return;
    const was = player.playing;
    if (was) state.t = player.time();
    while (state.busy) await new Promise((r) => setTimeout(r, 50));
    await load(bytes, state.name, true, true);
    if (was) { player.play(state.t); $('play').textContent = '❚❚'; }
  },
});
$('openEditor').onclick = () => (editor.active ? editor.close() : editor.open());
$('closeEditor').onclick = () => editor.close();

function seek(t) {
  state.t = Math.max(0, Math.min(state.perf.duration, t));
  if (player.playing) player.play(state.t); else player.t0 = state.t;
}

function togglePlay() {
  if (!state.perf || state.busy) return;
  cancelNext();
  if (player.playing) { player.stop(); state.t = player.time(); }
  else { if (state.t >= state.perf.duration - 0.05) state.t = 0; player.play(state.t); }
  $('play').textContent = player.playing ? '❚❚' : '▶';
}

$('play').onclick = togglePlay;
addEventListener('keydown', (e) => { if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); togglePlay(); } });
{
  const roll = $('roll');
  let drag = false;
  const at = (e) => { const r = roll.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * state.perf.duration); };
  roll.addEventListener('pointerdown', (e) => { drag = true; roll.setPointerCapture(e.pointerId); at(e); });
  roll.addEventListener('pointermove', (e) => drag && at(e));
  roll.addEventListener('pointerup', () => { drag = false; });
}

function segmented(id, fn) {
  const el = $(id);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    el.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    fn(b.dataset.v);
  });
}
// Partitura: franja que corre sobre la escena o página completa (tecla P)
const partitura = createPartitura({ getT: () => state.t, seek: (t) => seek(t), title: () => $('piece').textContent });
segmented('partSeg', (v) => partitura.setMode(v));
const PART_MODES = ['off', 'franja', 'pagina'];
addEventListener('keydown', (e) => {
  if ((e.key === 'p' || e.key === 'P') && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && !e.ctrlKey && !e.metaKey)
    partitura.setMode(PART_MODES[(PART_MODES.indexOf(partitura.mode) + 1) % 3]);
});
if (enlace.partitura) partitura.setMode(enlace.partitura, false);
else partitura.setMode(localStorage.getItem('smm_partitura') || 'off');
segmented('camSeg', (v) => {
  state.camMode = v;
  if (v === 'libre') { camera.fov = 40; camera.updateProjectionMatrix(); controls.target.set(0, 0.8, 0); }
});

async function openFile(file) {
  if (/\.midi?$/i.test(file.name)) {
    try { state.fuente = null; state.origen = null; await load(new Uint8Array(await file.arrayBuffer()), file.name); }
    catch (err) { status(`Error: ${err.message}`); }
  } else if (file.type.startsWith('image/')) {
    const img = new Image();
    img.onload = () => { $('imgName').textContent = file.name; applyBg({ mode: 'imagen', image: img }); };
    img.src = URL.createObjectURL(file);
  } else if (file.type.startsWith('video/')) {
    const v = document.createElement('video');
    v.muted = true; v.loop = true; v.playsInline = true; v.crossOrigin = 'anonymous';
    v.src = URL.createObjectURL(file);
    v.addEventListener('loadeddata', () => { $('videoName').textContent = file.name; applyBg({ mode: 'video', video: v, videoFile: file }); }, { once: true });
  }
}
$('openMidi').onclick = () => $('fileMidi').click();
$('pickImg').onclick = () => $('fileImg').click();
$('pickVideo').onclick = () => $('fileVideo').click();
$('fileVideo').onchange = (e) => e.target.files[0] && openFile(e.target.files[0]);
$('fileMidi').onchange = (e) => e.target.files[0] && openFile(e.target.files[0]);
$('fileImg').onchange = (e) => e.target.files[0] && openFile(e.target.files[0]);
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('dragging'); const f = e.dataTransfer.files[0]; if (f) openFile(f); });

// ---------- Configuración: fondo y exposición (se recuerda entre visitas, salvo los archivos)
const CFG_KEY = 'smm:config';
// Con un enlace que trae configuración, ésta vale sólo en la visita: no se guarda nada.
const cfg = Object.assign({}, CFG_FABRICA, JSON.parse(localStorage.getItem(CFG_KEY) || '{}'), enlace.cfg);
function saveCfg() { if (!enlace.hayCfg) localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); }
function showRows() {
  for (const r of $('config').querySelectorAll('[data-for]')) r.hidden = !r.dataset.for.split(' ').includes($('bgMode').value);
}
function applyBg(extra = {}) {
  const mode = extra.mode || $('bgMode').value;
  if ((mode === 'imagen' && !extra.image && !stage.background.image) || (mode === 'video' && !extra.video && !stage.background.video)) {
    $(mode === 'imagen' ? 'fileImg' : 'fileVideo').click();
    $('bgMode').value = stage.background.mode;
    showRows();
    return;
  }
  $('bgMode').value = mode;
  stage.setBackground({ mode, color: $('bgColor').value, top: $('bgTop').value, bottom: $('bgBottom').value, ...extra });
  Object.assign(cfg, { mode: mode === 'imagen' || mode === 'video' ? cfg.mode : mode, color: $('bgColor').value, top: $('bgTop').value, bottom: $('bgBottom').value });
  saveCfg();
  showRows();
}
$('bgMode').value = cfg.mode; $('bgColor').value = cfg.color; $('bgTop').value = cfg.top; $('bgBottom').value = cfg.bottom;
$('exposure').value = cfg.exposure;
const setExposure = () => { renderer.toneMappingExposure = Number($('exposure').value); $('expVal').textContent = Number($('exposure').value).toFixed(2); cfg.exposure = renderer.toneMappingExposure; saveCfg(); };
$('exposure').oninput = setExposure;
setExposure();
applyBg({ mode: cfg.mode });
$('bgMode').onchange = () => applyBg();
// Escenario: teatro (con el fondo de arriba) o una foto HDRI de Poly Haven
$('escena').innerHTML = ESCENARIOS.map((e) => `<option value="${e.id}">${e.nombre}</option>`).join('');
async function applyEscena(id) {
  $('escena').value = id;
  $('escena').disabled = true;
  try { await stage.setEscenario(id); }
  catch (e) { console.warn('No se pudo cargar el escenario', e); status("No se pudo cargar el escenario (¿falta npm run escenarios?)"); await stage.setEscenario('teatro'); id = 'teatro'; $('escena').value = id; }
  $('escena').disabled = false;
  const hdri = !!stage.escenario.hdri;
  $('bgBlock').hidden = hdri;
  $('escenaNota').hidden = !hdri;
  if (!hdri) applyBg({ mode: stage.background.mode });
  cfg.escena = id;
  saveCfg();
}
$('escena').onchange = () => applyEscena($('escena').value);
// Ocultar/mostrar los tres paneles (obra, cámara y reproductor) para ver sólo la escena
const setLimpia = (on) => document.body.classList.toggle('limpia', on);
$('ocultar').onclick = () => setLimpia(true);
$('mostrar').onclick = () => setLimpia(false);
addEventListener('keydown', (e) => {
  if ((e.key === 'h' || e.key === 'H') && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && !e.ctrlKey && !e.metaKey) setLimpia(!document.body.classList.contains('limpia'));
});
stage.time = () => state.t;
$('nieve').value = cfg.nieve || 'auto';
stage.setSnow($('nieve').value);
$('nieve').onchange = () => { cfg.nieve = $('nieve').value; stage.setSnow(cfg.nieve); saveCfg(); };
applyEscena(cfg.escena || 'teatro');
for (const id of ['bgColor', 'bgTop', 'bgBottom']) $(id).oninput = () => applyBg({ mode: stage.background.mode });
// Efectos: cambiar luces/láseres/intensidad rearma la obra en el mismo punto
$('fxLights').checked = cfg.fxLights; $('fxLasers').checked = cfg.fxLasers; $('fxFireworks').checked = cfg.fxFireworks; $('fxDensity').value = cfg.fxDensity; $('fxIntensity').value = cfg.fxIntensity; $('fxBloom').value = cfg.fxBloom;
bloom.strength = cfg.fxBloom;
for (const id of ['fxLights', 'fxLasers', 'fxFireworks', 'fxDensity', 'fxIntensity']) $(id).onchange = async () => {
  Object.assign(cfg, { fxLights: $('fxLights').checked, fxLasers: $('fxLasers').checked, fxFireworks: $('fxFireworks').checked, fxDensity: Number($('fxDensity').value), fxIntensity: Number($('fxIntensity').value) });
  saveCfg();
  if (state.bytes && !state.busy) await load(state.bytes, state.name, true);
};
$('fxBloom').oninput = () => { cfg.fxBloom = bloom.strength = Number($('fxBloom').value); saveCfg(); };
$('openConfig').onclick = () => { $('config').hidden = !$('config').hidden; $('creditos').hidden = true; $('biblio').hidden = true; showRows(); };
$('closeConfig').onclick = () => { $('config').hidden = true; };

// ---------- Taller de instrumentos
const taller = createTaller({ scene, camera, controls, bank, player, getOverrides: () => overrides, onStatus: (s) => status(s) });
let camBefore = null;
$('openTaller').onclick = () => {
  if (state.busy) return;
  player.stop(); $('play').textContent = '▶';
  camBefore = { mode: state.camMode, pos: camera.position.clone(), target: controls.target.clone(), fov: camera.fov };
  state.camMode = 'libre'; camera.fov = 40; camera.updateProjectionMatrix();
  if (state.perf) state.perf.root.visible = false;
  document.body.classList.add('taller');
  $('taller').hidden = false;
  const first = state.perf?.instruments[0]?.kind;
  taller.enter(MACHINES.some((m) => m.id === first) ? first : undefined);
};
$('closeTaller').onclick = () => {
  taller.exit();
  document.body.classList.remove('taller');
  $('taller').hidden = true;
  if (state.perf) state.perf.root.visible = true;
  if (camBefore) {
    state.camMode = camBefore.mode; camera.position.copy(camBefore.pos); controls.target.copy(camBefore.target); camera.fov = camBefore.fov; camera.updateProjectionMatrix();
  }
};

function status(s) { $('status').textContent = s; }
// Aviso al terminar con la carpeta donde quedaron los archivos y un botón para abrirla.
function done(text, dir, extra = '') {
  const el = $('status');
  el.textContent = '';
  el.append(text);
  if (!dir) return;
  const code = document.createElement('code');
  code.textContent = dir;
  el.append(document.createElement('br'), code);
  if (extra) { const p = document.createElement('div'); p.textContent = extra; el.append(p); }
  const b = document.createElement('button');
  b.textContent = 'Abrir carpeta';
  b.onclick = () => fetch('/api/open', { method: 'POST', body: JSON.stringify({ dir }) }).then((r) => { if (!r.ok) status('No se pudo abrir la carpeta'); });
  el.append(b);
}

// En local, después de exportar: Blender arma la escena completa y la guarda como <obra>.blend
// junto a los archivos (luces, cámara, efectos, escenario y audio ya puestos).
async function makeBlend(project) {
  const line = document.createElement('div');
  line.className = 'blend';
  $('status').append(line);
  const say = (t) => { line.textContent = t; };
  let j;
  try {
    j = await (await fetch('/api/blend', { method: 'POST', body: JSON.stringify({ project }) })).json();
  } catch { return say(''); }
  if (j.estado === 'sin-blender') return say('Para tener también un .blend listo para abrir, instala Blender (o indica su ruta con BLENDER=… al arrancar el visor).');
  if (j.error) return say(`No se generó el .blend: ${j.error}`);
  const t0 = Date.now();
  while (j.estado === 'trabajando') {
    say(`Generando ${project}.blend con Blender… ${Math.round((Date.now() - t0) / 1000)} s (puedes seguir usando el visor)`);
    await new Promise((r) => setTimeout(r, 2000));
    try { j = await (await fetch(`/api/blend?project=${encodeURIComponent(project)}`)).json(); } catch { break; }
  }
  if (j.estado === 'listo') say(`También quedó ${j.path} (${j.segundos} s): ábrelo con doble clic; ya trae escena, cámara, luces, efectos y audio.`);
  else { const i = await apiInfo, d = `${i.exportDir || 'export'}/${project}`; say(`No se pudo generar el .blend. Se puede hacer a mano: blender -b -P "${i.blenderScript || 'blender/render.py'}" -- --dir "${d}" --out "${d}" --save-blend`); }
}

$('export').onclick = async () => {
  if (!state.perf || state.busy) return;
  state.busy = true;
  player.stop(); $('play').textContent = '▶';
  try {
    const r = await exportForBlender({ perf: state.perf, bank, cine: state.cine, stage, project: state.project, currentT: state.t, onProgress: status });
    if (!r.dir) status(`Listo: ${r.frames} cuadros. Se descargó ${state.project}_blender.zip (escena.glb, audio.wav, meta.json, creditos.txt). Descomprímelo y renderiza con blender/render.py del proyecto: --dir la carpeta ${state.project}.`);
    else {
      const i = await apiInfo;
      done(`Listo: ${r.frames} cuadros. Archivos (escena.glb, audio.wav, meta.json, creditos.txt) en:`, r.dir,
        `Para el video: blender -b -P "${i.blenderScript || 'blender/render.py'}" -- --dir "${r.dir}"`);
      makeBlend(state.project);
    }
  } catch (err) {
    console.error(err);
    status(`Error al exportar: ${err.message}`);
  } finally { state.busy = false; }
};

$('rigs').onclick = async () => {
  if (state.busy) return;
  state.busy = true;
  try { const r = await exportRigs(status); done(`Listo: ${r.files.length} rigs (.glb) en:`, r.dir, 'Ábrelos en Blender con el panel de blender/rig_kit.py (ver docs/RIGS.md).'); }
  catch (err) { console.error(err); status(`Error: ${err.message}`); }
  finally { state.busy = false; }
};

function frame() {
  requestAnimationFrame(frame);
  const perf = state.perf;
  if (taller.active) {
    taller.update();
    controls.update();
    draw();
    return;
  }
  if (perf) {
    if (player.playing) {
      state.t = player.time();
      if (state.t >= perf.duration) { player.stop(); state.t = perf.duration; $('play').textContent = '▶'; scheduleNext(); }
    }
    perf.update(state.t);
    partitura.update();
    stage.syncVideo(state.t, player.playing);
    if (state.camMode === 'cine') state.cine.apply(camera, state.t);
    $('time').textContent = chain.at ? `Sigue en ${Math.max(0, Math.ceil((chain.at - performance.now()) / 1000))} s` : `${fmt(state.t)} / ${fmt(perf.duration)}`;
    drawPlayhead();
    if (editor.active) editor.frame();
  }
  if (state.camMode === 'libre') controls.update();
  draw();
}

// Arranque con la obra demo
resize();
const DEMOS = {
  engranajes: 'Engranajes',
  fragua: 'La fragua',
  'primera-noel': 'The First Noel (villancico)',
  'villancico-willis': 'Carol, R. S. Willis (villancico)',
  'nuz-my-dzis': 'Nuż my dziś krześcijani (villancico polaco)',
  kontakion: 'Kontakion de Navidad, Bortniansky',
};
const demoSel = $('demoSel');
for (const [id, name] of Object.entries(DEMOS)) demoSel.add(new Option(name, id));
function loadDemo(id) {
  demoSel.value = id;
  state.fuente = null;
  state.demo = id;
  biblioteca?.forget();
  return fetch(`${import.meta.env.BASE_URL}demo/${id}.mid`).then((r) => r.arrayBuffer()).then((b) => {
    const bytes = new Uint8Array(b);
    state.origen = { demo: id, bytes };
    return load(bytes, `${DEMOS[id]}.mid`);
  });
}
demoSel.onchange = () => { if (!state.busy) loadDemo(demoSel.value); };
Promise.all([bank.load(), loadOverrides().then((o) => (overrides = o))]).then(async () => {
  if (enlace.obra) {
    await biblioteca.openFile(enlace.obra);
    if (!state.perf) { enlace.inst = null; await loadDemo('engranajes'); status('No se encontró la obra del enlace en la biblioteca.'); }
  } else await loadDemo(Object.hasOwn(DEMOS, enlace.demo || '') ? enlace.demo : 'engranajes');
  if (enlace.cam) {
    $('camSeg').querySelector('[data-v=libre]').click();
    camera.position.fromArray(enlace.cam); controls.target.fromArray(enlace.cam, 3);
  }
});
frame();
// ---------- Plataformas y elevadores (Configuración)
cfg.plataformas ||= { estilo: 'plano', maquinas: {} };
$('plEstilo').innerHTML = Object.entries(ESTILOS).map(([v, n]) => `<option value="${v}">${n}</option>`).join('');
$('plEstilo').value = cfg.plataformas.estilo;
let plTimer = 0;
function rebuildStage() {
  saveCfg();
  clearTimeout(plTimer);
  plTimer = setTimeout(async () => { if (state.bytes && !state.busy) await load(state.bytes, state.name, true, true); }, 250);
}
$('plEstilo').onchange = () => { cfg.plataformas.estilo = $('plEstilo').value; rebuildStage(); };
$('plReset').onclick = () => { cfg.plataformas.maquinas = {}; rebuildStage(); };
const opt = (o, v) => Object.entries(o).map(([k, n]) => `<option value="${k}"${k === v ? ' selected' : ''}>${n}</option>`).join('');
function drawPlataformas(perf) {
  $('plList').innerHTML = (perf.plataformas || []).map((p) => `<div class="pl" data-id="${p.id}">
    <b>${p.name}${cfg.plataformas.maquinas[p.id] ? ' ✎' : ''}</b>
    <select data-k="forma" title="Forma">${opt(FORMAS, p.forma)}</select>
    <select data-k="elevador" title="Elevador">${opt(ELEVADOR, p.elevador)}</select>
    <label>Altura <input type="range" data-k="alto" min="0" max="2" step="0.05" value="${p.alto.toFixed(2)}" /><em>${p.alto.toFixed(2)} m</em></label></div>`).join('');
}
$('plList').addEventListener('input', (e) => { if (e.target.dataset.k === 'alto') e.target.nextElementSibling.textContent = `${(+e.target.value).toFixed(2)} m`; });
$('plList').addEventListener('change', (e) => {
  const k = e.target.dataset.k, id = e.target.closest('.pl')?.dataset.id;
  if (!k || !id) return;
  const m = (cfg.plataformas.maquinas[id] ||= {});
  // al ajustar una máquina se fijan sus tres valores, para que no cambien si luego cambia el estilo
  const row = e.target.closest('.pl');
  for (const el of row.querySelectorAll('[data-k]')) m[el.dataset.k] = el.dataset.k === 'alto' ? +el.value : el.value;
  rebuildStage();
});
// ---------- Biblioteca de MIDIs libres
const biblioteca = createBiblioteca({
  status,
  onLoad: async (bytes, name, entry) => { if (state.busy) return; state.fuente = entry; state.demo = null; state.origen = { obra: entry.f, bytes }; demoSel.value = ''; await load(bytes, name); },
});

// ---------- Compartir: copia un enlace con la obra, los instrumentos y la configuración
$('compartir').onclick = async () => {
  if (!state.perf || state.busy) return;
  cancelNext();
  const out = $('compartirOut'); // bajo el botón: el estado general puede quedar tapado por la partitura
  const o = state.origen;
  if (!o) return void (out.textContent = 'Este MIDI es un archivo tuyo y no cabe en un enlace. Se pueden compartir las obras del menú y las de la biblioteca.');
  const url = crearEnlace({ origen: o, cfg, inst: state.partInst, partitura: partitura.mode, local: LOCAL,
    cam: state.camMode === 'libre' ? [...camera.position.toArray(), ...controls.target.toArray()] : null });
  let copiado = true;
  try { await navigator.clipboard.writeText(url); } catch { copiado = false; }
  const avisos = [];
  if (state.bytes.length !== o.bytes.length || state.bytes.some((b, i) => b !== o.bytes[i])) avisos.push('Abre la obra original: tus cambios en las notas no viajan.');
  if (['imagen', 'video'].includes(stage.background.mode) && !stage.escenario.hdri) avisos.push('Tu imagen o video de fondo no viaja.');
  out.textContent = [copiado ? 'Enlace copiado.' : 'Copia este enlace:', ...avisos].join(' ');
  const campo = document.createElement('input');
  campo.readOnly = true; campo.value = url; campo.className = 'enlace'; campo.setAttribute('aria-label', 'Enlace para compartir');
  campo.onfocus = () => campo.select();
  out.append(campo);
  if (!copiado) campo.focus();
  if (navigator.share) {
    const b = document.createElement('button');
    b.textContent = 'Enviar…';
    b.onclick = () => navigator.share({ title: `${$('piece').textContent} · Music Machine`, url }).catch(() => {});
    out.append(b);
  }
};

// ---------- Encadenar obras: si la obra llega a su fin (no se detuvo), a los 10 s sigue otra.
// Desde las demos se recorre el menú en orden; al acabarse, o desde la biblioteca, se elige al
// azar otra obra del mismo género que no haya sonado todavía.
const NEXT_WAIT = 10000;
const DEMO_GEN = { 'primera-noel': 'Navidad', 'villancico-willis': 'Navidad', 'nuz-my-dzis': 'Navidad', kontakion: 'Navidad' };
const chain = { at: 0, timer: 0, played: new Set() };
function cancelNext() {
  if (!chain.timer) return;
  clearTimeout(chain.timer);
  chain.timer = 0; chain.at = 0;
  status('');
}
async function scheduleNext() {
  if (chain.timer || editor.active || taller.active) return;
  const ids = Object.keys(DEMOS);
  if (state.demo) chain.played.add(`demo:${state.demo}`);
  else if (biblioteca.current) chain.played.add(biblioteca.current.f);
  let next = null;
  const di = state.demo ? ids.indexOf(state.demo) : -1;
  if (di >= 0 && di < ids.length - 1) {
    const id = ids[di + 1];
    next = { name: DEMOS[id], go: () => loadDemo(id) };
  } else {
    const gen = state.demo ? DEMO_GEN[state.demo] || DEMO_GEN[ids[ids.length - 1]] : biblioteca.current?.g;
    const x = gen && (await biblioteca.pick(gen, chain.played));
    if (x) next = { name: x.t || x.c, go: () => biblioteca.open(x) };
  }
  if (!next || player.playing || chain.timer) return;
  chain.at = performance.now() + NEXT_WAIT;
  $('status').innerHTML = `A continuación: <b>${esc(next.name)}</b> <button id="chainNo" title="Quedarse en esta obra">No seguir</button>`;
  $('chainNo').onclick = cancelNext;
  chain.timer = setTimeout(async () => {
    chain.timer = 0; chain.at = 0;
    if (player.playing || state.busy) return;
    await next.go();
    if (!player.playing && !state.busy && state.perf) { player.play(0); $('play').textContent = '❚❚'; }
  }, NEXT_WAIT);
}
$('openBiblio').onclick = () => { biblioteca.toggle(); $('config').hidden = true; $('creditos').hidden = true; };
// ---------- Créditos (obligatorios para las muestras CC-BY al publicar)
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const link = (url, text) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;
let escCreditos = null;
fetch(`${import.meta.env.BASE_URL}escenarios/creditos.json`).then((r) => (r.ok ? r.json() : [])).then((c) => { escCreditos = c; }).catch(() => { escCreditos = []; });
// Tarjetas de quién lo hizo, como en los créditos del Trineo nocturno: [imagen, nombre, papel, dirección visible, enlace]
const TARJETAS = [
  ['eduardo', 'Eduardo Llaguno', 'idea, dirección y pruebas', 'linkedin.com/in/<wbr>eduardollaguno', 'https://www.linkedin.com/in/eduardollaguno/'],
  ['sesolibre', 'SesoLibre', 'el proyecto', 'SesoLibre.com', 'https://SesoLibre.com'],
  ['iurefficient', 'Iurefficient', 'publicación', 'Iurefficient.com', 'https://Iurefficient.com'],
];
const DONAR = 'https://buymeacoffee.com/ellaguno';
function renderCredits() {
  const src = Object.values(bank.data?.sources || {});
  $('credList').innerHTML = `
    <div class="tarjetas">${TARJETAS.map(([img, name, role, shown, url]) => `<a href="${url}" target="_blank" rel="noopener"><img src="${import.meta.env.BASE_URL}creditos/${img}.webp" alt="" width="104" height="104" /><b>${name}</b><span>${role}</span><em>${shown}</em></a>`).join('')}</div>
    <div class="apoyo"><span>¿Te gusta la Music Machine? Es libre y gratuita; tu apoyo ayuda a que siga creciendo.</span><a href="${DONAR}" target="_blank" rel="noopener">☕ Invítame un café</a></div>
    <h4>Programa</h4>
    <ul>
      <li>${link('https://github.com/ellaguno/sesolibre-music-machine', 'SesoLibre · Music Machine')}: código bajo licencia Apache 2.0.</li>
      <li>Programación: Claude, de Anthropic.</li>
    </ul>
    <h4>Sonidos</h4>
    <ul>${src.map((x) => `<li>${link(x.url, x.name)}, de ${esc(x.author)} (${esc(x.license)})</li>`).join('') || '<li>Sin banco de muestras: sonido sintético.</li>'}</ul>
    <h4>Música</h4>
    <ul>
      <li>Engranajes y La fragua: obras originales del proyecto.</li>
      <li>Villancicos de dominio público del ${link('https://www.mutopiaproject.org', 'Mutopia Project')}: The First Noel (tradicional), Carol (Richard Storrs Willis), Nuż my dziś krześcijani (anónimo, 1586) y Kontakion de Navidad (Dmitri Bortniansky), orquestados para las máquinas.</li>
    </ul>
    <h4>Biblioteca</h4>
    <ul>
      ${state.fuente ? `<li>Obra cargada: ${link(state.fuente.u, state.fuente.t)}, ${esc(state.fuente.c)} (${esc(state.fuente.l)}, ${esc(state.fuente.fu)}).</li>` : ''}
      <li>${link('https://www.mutopiaproject.org', 'Mutopia Project')}: obras en dominio público, CC BY o CC BY-SA; la licencia de cada una se ve en la biblioteca y en su página.</li>
      <li>${link('https://github.com/jukedeck/nottingham-dataset', 'Nottingham Music Database')}, versión limpia de Jukedeck sobre la colección de Eric Foxley: tonadas tradicionales, conjunto bajo GPL-3.0.</li>
    </ul>
    <h4>Escenarios</h4>
    <ul>${(escCreditos || []).map((c) => `<li>${link(c.url, c.nombre)}, de ${esc(c.autores.join(', '))} (CC0, Poly Haven)</li>`).join('') || '<li>Sin fotos de escenario (npm run escenarios).</li>'}</ul>
    <h4>Software</h4>
    <ul><li>${link('https://threejs.org', 'three.js')} (MIT), ${link('https://www.vexflow.com', 'VexFlow')} (MIT) y ${link('https://vite.dev', 'Vite')} (MIT).</li></ul>`;
}
$('openCreditos').onclick = () => { renderCredits(); $('creditos').hidden = !$('creditos').hidden; $('config').hidden = true; $('biblio').hidden = true; };
$('closeCreditos').onclick = () => { $('creditos').hidden = true; };
// Versión web (sin servidor local): oculta lo que escribe en el disco del proyecto
if (!LOCAL) document.body.classList.add('web');
if (DESKTOP) document.body.classList.add('escritorio');
// Carpetas y guion de Blender que usa la API local (para los avisos)
const apiInfo = LOCAL ? fetch('/api/info').then((r) => r.json()).catch(() => ({})) : Promise.resolve({});
// En la web, "Exportar para Blender" baja un .zip de decenas de MB que sólo sirve con Blender:
// oculto por omisión, se activa en Configuración.
$('showExport').checked = !!cfg.showExport;
document.body.classList.toggle('sin-export', !cfg.showExport);
$('showExport').onchange = () => { cfg.showExport = $('showExport').checked; document.body.classList.toggle('sin-export', !cfg.showExport); saveCfg(); };

window.__smm = { state, player, scene, camera, controls, renderer, stage, taller, editor, draw, composer };
