import * as THREE from 'three';
import { MACHINES, machineFor, buildGroup, canonicalNotes, drumVoice } from './machines/index.js';
import { RigMachine } from './rig/animator.js';
import { noteEvents } from './core/performance.js';
import { chooseArt } from './audio/gm.js';

// Taller de instrumentos: una máquina sola en el escenario que se toca en vivo con el ratón o
// el teclado. Cada nota se agenda unas centésimas en el futuro (el reloj es el del audio) para
// que se vea la anticipación del golpe, igual que en una obra.

const DRUM_PADS = [[36, 'Bombo'], [38, 'Caja'], [42, 'Hi-hat'], [46, 'Hi-hat abierto'], [41, 'Tom grave'], [47, 'Tom agudo'], [49, 'Platillo']];
const KEYMAP = {
  KeyZ: 0, KeyS: 1, KeyX: 2, KeyD: 3, KeyC: 4, KeyV: 5, KeyG: 6, KeyB: 7, KeyH: 8, KeyN: 9, KeyJ: 10, KeyM: 11,
  KeyQ: 12, Digit2: 13, KeyW: 14, Digit3: 15, KeyE: 16, KeyR: 17, Digit5: 18, KeyT: 19, Digit6: 20, KeyY: 21, Digit7: 22, KeyU: 23, KeyI: 24,
};
const BLACK = new Set([1, 3, 6, 8, 10]);

export function createTaller({ scene, camera, controls, bank, player, getOverrides, onStatus }) {
  const $ = (id) => document.getElementById(id);
  const root = new THREE.Group();
  root.name = 'Taller';
  scene.add(root);
  root.visible = false;

  const S = { def: null, group: null, rig: null, rest: null, notes: [], inst: null, art: null, lo: 48, hi: 72, base: 48, active: false, lit: new Map(), timers: [] };

  // Instrumentos del banco que esta máquina sabe tocar
  function instrumentsFor(def) {
    if (def.id === 'bateria') return ['bateria'];
    const ids = Object.keys(bank.data?.instruments || {});
    return ids.filter((id) => machineFor(id)?.id === def.id);
  }
  const nameOf = (id) => (id === 'bateria' ? 'Batería' : bank.instrument(id)?.name || id);

  function snapshot(group) {
    const out = [];
    group.traverse((o) => out.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]));
    return out;
  }
  function restore() { for (const [o, p, q, s] of S.rest) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(s); } }
  function rebuildRig() {
    for (const o of S.rig?.extra?.animated || []) o.removeFromParent();
    restore();
    S.rig = new RigMachine(S.group, S.notes, S.def);
    if (S.def.attach) S.rig.attachExtra(S.def.attach(S.rig));
  }

  function open(id) {
    clearTimers();
    if (S.group) root.remove(S.group);
    S.def = MACHINES.find((m) => m.id === id);
    const canon = canonicalNotes(S.def);
    S.group = buildGroup(S.def, canon, getOverrides());
    S.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    root.add(S.group);
    S.rest = snapshot(S.group);
    S.notes = [];
    rebuildRig();
    const ns = canon.map((n) => n.note);
    S.lo = Math.min(...ns); S.hi = Math.max(...ns);
    S.base = Math.max(S.lo, Math.min(S.hi - 11, 48 + 12 * Math.round((((S.lo + S.hi) / 2) - 54) / 12)));
    // Encuadre
    const box = new THREE.Box3().setFromObject(S.group);
    const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z);
    controls.target.copy(c);
    camera.position.set(c.x + r * 0.55, c.y + r * 0.45, c.z + r * 1.35);
    controls.update();
    // Sonidos
    const insts = instrumentsFor(S.def);
    $('tInst').innerHTML = insts.map((i) => `<option value="${i}">${nameOf(i)}</option>`).join('');
    setInst(insts[0]);
    drawKeys();
  }

  function setInst(id) {
    S.inst = id;
    $('tInst').value = id;
    const arts = id === 'bateria' ? [] : bank.arts(id);
    const artName = (a) => bank.instrument(id)?.arts[a]?.name || a;
    $('tArt').innerHTML = arts.map((a) => `<option value="${a}">${artName(a)}</option>`).join('');
    $('tArt').disabled = !arts.length;
    S.art = arts.length ? chooseArt(bank, id, null, 1, 0.5) : null;
    if (S.art) $('tArt').value = S.art;
    preload();
  }

  async function preload() {
    let files = [];
    if (S.inst === 'bateria') files = Object.values(bank.instrument('percusion')?.arts || {}).flatMap((a) => a.zones.map((z) => z[3]));
    else if (S.art) files = bank.instrument(S.inst).arts[S.art].zones.map((z) => z[3]);
    if (files.length) { await bank.ensure(files, onStatus); onStatus(''); }
  }

  const now = () => player.ensure().currentTime;

  function play(note, vel = Number($('tVel').value)) {
    if (!S.def || note < S.lo || note > S.hi) return;
    const drums = S.inst === 'bateria';
    const lead = S.def.lead ?? (drums ? 0.3 : 0.12);
    const t = now() + lead;
    const dur = S.art === 'sus' || S.art === 'trem' ? 1.2 : 0.5;
    const voice = drums ? drumVoice(note) : undefined;
    const r = { n: { t, dur, vel, note }, inst: S.inst, art: S.art, voice, machine: S.def.id };
    if (!drums) {
      r.pick = bank.pick(S.inst, S.art, note, vel);
      if (r.pick && S.inst.startsWith('ave_')) r.soundDur = Math.min(2.5, r.pick.length / r.pick.rate);
    }
    for (const ev of noteEvents(r, bank, S.rig.panOf(note))) player.playAt(ev, ev.t);
    S.notes.push({ t, dur, vel, note, inst: S.inst, art: S.art, voice, soundDur: r.soundDur });
    S.notes = S.notes.filter((n) => n.t > t - 15);
    rebuildRig();
    // Sonidos propios de la máquina para esta nota (el disparo y la caída del balín)
    for (const ev of S.rig.extra?.events || []) if (ev.at === t) player.playAt({ ...ev, pan: S.rig.panOf(note) }, ev.t);
    S.lit.set(note, t + Math.max(0.25, Math.min(dur, 0.6)));
  }

  // ---------- teclado en pantalla
  const cv = $('tKeys');
  function layout() {
    if (S.inst === 'bateria') return DRUM_PADS.map(([n, label], i, a) => ({ n, label, x: i / a.length, w: 1 / a.length, black: false }));
    const whites = [];
    for (let n = S.lo; n <= S.hi; n++) if (!BLACK.has(n % 12)) whites.push(n);
    const W = 1 / whites.length, keys = [];
    whites.forEach((n, i) => keys.push({ n, x: i * W, w: W, black: false }));
    for (let n = S.lo; n <= S.hi; n++) if (BLACK.has(n % 12)) {
      const left = whites.indexOf(n - 1);
      if (left >= 0) keys.push({ n, x: (left + 0.68) * W, w: W * 0.64, black: true });
    }
    return keys;
  }
  function drawKeys() {
    const dpr = devicePixelRatio;
    cv.width = cv.clientWidth * dpr; cv.height = cv.clientHeight * dpr;
    const g = cv.getContext('2d'), W = cv.width, H = cv.height, tn = S.active ? now() : 0;
    g.clearRect(0, 0, W, H);
    const keys = layout();
    g.font = `${11 * dpr}px system-ui`;
    g.textAlign = 'center';
    for (const k of keys) {
      const lit = (S.lit.get(k.n) ?? 0) > tn;
      const inRange = k.n >= S.base && k.n < S.base + 25;
      if (S.inst === 'bateria') {
        g.fillStyle = lit ? '#e0a64b' : '#2a2826';
        g.fillRect(k.x * W + 3 * dpr, 3 * dpr, k.w * W - 6 * dpr, H - 6 * dpr);
        g.fillStyle = lit ? '#1a1206' : '#e9e6df';
        g.fillText(k.label, (k.x + k.w / 2) * W, H / 2 + 4 * dpr);
        continue;
      }
      const h = k.black ? H * 0.6 : H;
      g.fillStyle = lit ? '#e0a64b' : k.black ? '#111' : inRange ? '#f2efe6' : '#c9c5bb';
      g.fillRect(k.x * W + (k.black ? 0 : 0.5 * dpr), 0, k.w * W - (k.black ? 0 : 1 * dpr), h);
      if (!k.black && k.n % 12 === 0) { g.fillStyle = '#6b6863'; g.fillText(`Do${Math.floor(k.n / 12) - 1}`, (k.x + k.w / 2) * W, H - 8 * dpr); }
    }
  }
  function keyAt(e) {
    const r = cv.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    const keys = layout();
    return (keys.find((k) => k.black && y < 0.6 && x >= k.x && x < k.x + k.w) || keys.find((k) => !k.black && x >= k.x && x < k.x + k.w))?.n;
  }
  let dragging = false, lastKey = null;
  cv.addEventListener('pointerdown', (e) => { dragging = true; cv.setPointerCapture(e.pointerId); lastKey = keyAt(e); if (lastKey != null) play(lastKey); });
  cv.addEventListener('pointermove', (e) => { if (!dragging) return; const k = keyAt(e); if (k != null && k !== lastKey) { lastKey = k; play(k); } });
  cv.addEventListener('pointerup', () => { dragging = false; lastKey = null; });

  addEventListener('keydown', (e) => {
    if (!S.active || e.repeat || e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;
    if (e.code === 'ArrowLeft' || e.code === 'ArrowDown') { S.base = Math.max(S.lo, S.base - 12); drawKeys(); e.preventDefault(); return; }
    if (e.code === 'ArrowRight' || e.code === 'ArrowUp') { S.base = Math.min(S.hi - 11, S.base + 12); drawKeys(); e.preventDefault(); return; }
    const k = KEYMAP[e.code];
    if (k == null) return;
    e.preventDefault();
    if (S.inst === 'bateria') { const pad = DRUM_PADS[k % DRUM_PADS.length]; play(pad[0]); }
    else play(S.base + k);
  });

  // ---------- demostración
  function clearTimers() { S.timers.forEach(clearTimeout); S.timers = []; }
  function demo() {
    clearTimers();
    const seq = [];
    if (S.inst === 'bateria') {
      const bar = [[36, 0], [42, 0.5], [38, 1], [42, 1.5], [36, 2], [36, 2.5], [38, 3], [42, 3.5]];
      for (let b = 0; b < 2; b++) for (const [n, t] of bar) seq.push([n, (b * 4 + t) * 0.32]);
      for (const [n, t] of [[41, 8], [41, 8.5], [47, 9], [47, 9.5], [49, 10], [36, 10]]) seq.push([n, t * 0.32]);
    } else {
      // Escala y arpegio en el centro del registro, luego un salto a los extremos
      const root = Math.max(S.lo, Math.min(S.hi - 12, S.base));
      const scale = [0, 2, 4, 5, 7, 9, 11, 12].map((d) => root + d).filter((n) => n <= S.hi);
      scale.forEach((n, i) => seq.push([n, i * 0.22]));
      const arp = [0, 4, 7, 12, 7, 4, 0].map((d) => root + d).filter((n) => n <= S.hi);
      arp.forEach((n, i) => seq.push([n, 2 + i * 0.18]));
      seq.push([S.lo, 3.6], [S.hi, 4.2], [root, 4.9]);
    }
    for (const [n, t] of seq) S.timers.push(setTimeout(() => play(n), t * 1000));
  }

  // ---------- interfaz
  $('tMachine').innerHTML = MACHINES.map((m) => `<option value="${m.id}">${m.name}</option>`).join('');
  $('tMachine').onchange = (e) => open(e.target.value);
  $('tInst').onchange = (e) => { setInst(e.target.value); drawKeys(); };
  $('tArt').onchange = (e) => { S.art = e.target.value; preload(); };
  $('tDemo').onclick = demo;
  addEventListener('resize', () => S.active && drawKeys());

  return {
    get active() { return S.active; },
    enter(id) {
      S.active = true;
      root.visible = true;
      player.ensure().resume();
      open(id || S.def?.id || MACHINES[0].id);
      $('tMachine').value = S.def.id;
    },
    exit() { S.active = false; root.visible = false; clearTimers(); },
    update() {
      if (!S.active || !S.rig) return;
      S.rig.update(now());
      drawKeys();
    },
  };
}
