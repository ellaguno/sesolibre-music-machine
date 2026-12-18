import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { parseMidi, midiToScore } from './core/midi.js';
import { buildPerformance } from './core/performance.js';
import { RealtimePlayer, prepare } from './audio/engine.js';
import { Bank } from './audio/bank.js';
import { createStage } from './scene/stage.js';
import { createCineCam } from './scene/cinecam.js';
import { exportForBlender } from './export/blender.js';
import { loadOverrides } from './machines/index.js';
import { exportRigs } from './export/rigs.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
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
const bank = new Bank();
const player = new RealtimePlayer(bank);
const COLORS = { marimba: '#e0a64b', bajo: '#6fb3d9', bateria: '#d9685f', cuerdas: '#c9a0e8', metales: '#f2c94c', maderas: '#7ed3a8', pajaro: '#f08fb3', piano: '#e8e2d0', violin: '#d98a4e', chelo: '#a8583a', guitarra: '#c7b28a' };
const colorOf = (name) => { const m = state.perf?.instruments.find((i) => i.name === name); return m ? COLORS[m.kind] : 'transparent'; };
let overrides = new Map();

const state = { perf: null, cine: null, t: 0, camMode: 'cine', project: 'engranajes', busy: false };

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const roll = $('roll');
  roll.width = roll.clientWidth * devicePixelRatio;
  roll.height = roll.clientHeight * devicePixelRatio;
  drawRoll();
}
addEventListener('resize', resize);

function fmt(t) { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(1).padStart(4, '0')}`; }

async function load(bytes, name) {
  player.stop();
  if (state.perf) scene.remove(state.perf.root);
  const score = midiToScore(parseMidi(bytes));
  if (!score.notes.length) throw new Error('El MIDI no tiene notas');
  const perf = buildPerformance(score, bank, overrides);
  scene.add(perf.root);
  state.perf = perf;
  state.cine = createCineCam(perf);
  state.t = 0;
  state.project = name.replace(/\.(mid|midi)$/i, '').replace(/[^\w\-áéíóúñ]+/gi, '_');
  player.setPerformance(perf);
  state.busy = true;
  await prepare(perf, bank, status);
  state.busy = false;
  status(bank.ok ? '' : 'Sin banco de muestras: sonido sintético (python3 tools/build_bank.py)');
  $('piece').textContent = name.replace(/\.(mid|midi)$/i, '');
  $('meta').textContent = `${score.notes.length} notas · ${Math.round(score.bpm)} bpm · ${fmt(perf.duration)}`;
  $('insts').innerHTML = perf.parts.map((p) => `<li><i style="background:${p.machines.length ? colorOf(p.machines[0]) : 'transparent'};border:1px solid #555"></i>${p.name}: ${p.what} <em>→ ${p.machines.length ? p.machines.join(', ') : 'solo sonido'}</em></li>`).join('')
    + perf.instruments.filter((m) => m.fromArtist).map((m) => `<li class="art">✎ ${m.name}: modelo del artista</li>`).join('');
  perf.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  drawRoll();
}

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

function seek(t) {
  state.t = Math.max(0, Math.min(state.perf.duration, t));
  if (player.playing) player.play(state.t); else player.t0 = state.t;
}

function togglePlay() {
  if (!state.perf || state.busy) return;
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
segmented('camSeg', (v) => {
  state.camMode = v;
  if (v === 'libre') { camera.fov = 40; camera.updateProjectionMatrix(); controls.target.set(0, 0.8, 0); }
});
segmented('stageSeg', (v) => stage.setMode(v));

async function openFile(file) {
  if (/\.midi?$/i.test(file.name)) {
    try { await load(new Uint8Array(await file.arrayBuffer()), file.name); }
    catch (err) { status(`Error: ${err.message}`); }
  } else if (file.type.startsWith('image/')) {
    const img = new Image();
    img.onload = () => {
      stage.setImage(img); stage.setMode('ciclorama');
      $('stageSeg').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.v === 'ciclorama'));
    };
    img.src = URL.createObjectURL(file);
  }
}
$('openMidi').onclick = () => $('fileMidi').click();
$('openImg').onclick = () => $('fileImg').click();
$('fileMidi').onchange = (e) => e.target.files[0] && openFile(e.target.files[0]);
$('fileImg').onchange = (e) => e.target.files[0] && openFile(e.target.files[0]);
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('dragging'); const f = e.dataTransfer.files[0]; if (f) openFile(f); });

function status(s) { $('status').textContent = s; }

$('export').onclick = async () => {
  if (!state.perf || state.busy) return;
  state.busy = true;
  player.stop(); $('play').textContent = '▶';
  try {
    const r = await exportForBlender({ perf: state.perf, bank, cine: state.cine, stage, project: state.project, currentT: state.t, onProgress: status });
    status(`Listo: ${r.frames} frames → export/${state.project}/`);
  } catch (err) {
    console.error(err);
    status(`Error al exportar: ${err.message}`);
  } finally { state.busy = false; }
};

$('rigs').onclick = async () => {
  if (state.busy) return;
  state.busy = true;
  try { const f = await exportRigs(status); status(`Listo: ${f.length} rigs → rigs/`); }
  catch (err) { console.error(err); status(`Error: ${err.message}`); }
  finally { state.busy = false; }
};

function frame() {
  requestAnimationFrame(frame);
  const perf = state.perf;
  if (perf) {
    if (player.playing) {
      state.t = player.time();
      if (state.t >= perf.duration) { player.stop(); state.t = perf.duration; $('play').textContent = '▶'; }
    }
    perf.update(state.t);
    if (state.camMode === 'cine') state.cine.apply(camera, state.t);
    $('time').textContent = `${fmt(state.t)} / ${fmt(perf.duration)}`;
    drawPlayhead();
  }
  if (state.camMode === 'libre') controls.update();
  renderer.render(scene, camera);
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
  return fetch(`/demo/${id}.mid`).then((r) => r.arrayBuffer()).then((b) => load(new Uint8Array(b), `${DEMOS[id]}.mid`));
}
demoSel.onchange = () => { if (!state.busy) loadDemo(demoSel.value); };
const firstDemo = new URLSearchParams(location.search).get('demo');
Promise.all([bank.load(), loadOverrides().then((o) => (overrides = o))]).then(() => loadDemo(DEMOS[firstDemo] ? firstDemo : 'engranajes'));
frame();
window.__smm = { state, player, scene, camera, controls, renderer };
