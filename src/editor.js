import { parseMidi, midiToDoc, tempoMap, writeDoc } from './core/midi.js';

// Editor de MIDI tipo "piano roll". Trabaja sobre el MIDI en ticks (midiToDoc) y, tras cada
// cambio, lo vuelve a escribir y se lo pasa al visor (onChange), que rearma la actuación en el
// mismo punto. Se edita una parte (pista + canal) a la vez; las demás se ven tenues.
//
// Ratón: clic selecciona (Mayús suma), arrastrar mueve, el borde derecho alarga, doble clic en
// vacío agrega, arrastrar en vacío selecciona con un recuadro; la franja de abajo es la fuerza.
// Teclado: Supr borra, Ctrl+Z / Ctrl+Mayús+Z, Ctrl+A, Ctrl+C / Ctrl+V (en el cursor de
// reproducción), flechas ↑↓ transponen (Mayús: octava) y ←→ mueven un paso de rejilla.
// Rueda: desplaza; Mayús+rueda, horizontal; Ctrl+rueda, zoom de tiempo; Alt+rueda, alto de fila.

const KEYW = 46, RULER = 20, VELH = 58;
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const BLACK = new Set([1, 3, 6, 8, 10]);
const noteName = (n) => `${NAMES[n % 12]}${Math.floor(n / 12) - 1}`;
const clone = (doc) => doc.tracks.map((t) => t.notes.map((n) => ({ ...n })));

export function createEditor({ getT, seek, isPlaying, onChange, onPreview, colorOfPart, status }) {
  const $ = (id) => document.getElementById(id);
  const panel = $('editor'), cv = $('edRoll'), g = cv.getContext('2d');
  const partSel = $('edPart'), gridSel = $('edGrid'), velIn = $('edVel'), info = $('edInfo');
  let doc = null, map = null, name = '', original = null;
  let part = null;          // { track, ch }
  let sel = new Set();      // ids seleccionados
  let undo = [], redo = [];
  let view = { x0: 0, pps: 90, top: 84, rowH: 12 };
  let drag = null, clip = [], lastLen = null, lastVel = 96, dirty = false, timer = 0;

  // ---------- datos
  const partNotes = () => (part ? doc.tracks[part.track].notes.filter((n) => n.ch === part.ch) : []);
  const gridTicks = () => { const v = Number(gridSel.value); return v > 0 ? Math.max(1, Math.round(doc.division * v)) : 1; };
  const snap = (tick) => { const q = gridTicks(); return Math.round(tick / q) * q; };
  const findNote = (id) => { for (const t of doc.tracks) for (const n of t.notes) if (n.id === id) return n; return null; };
  const selected = () => partNotes().filter((n) => sel.has(n.id));
  // Hace sonar notas de la parte actual (si "Escuchar" está activo)
  function hear(notes) {
    if (!onPreview || !$('edHear').checked || !notes.length) return;
    onPreview(`${part.track}:${part.ch}`, notes.map((n) => ({ note: n.note, vel: n.vel, dur: map.toSec(n.tick + n.len) - map.toSec(n.tick) })));
  }

  function parts() {
    const out = [];
    doc.tracks.forEach((t, ti) => {
      const chs = [...new Set(t.notes.map((n) => n.ch))].sort((a, b) => a - b);
      for (const ch of chs) out.push({ track: ti, ch, key: `${ti}:${ch}`, name: t.name || `Pista ${ti + 1}`, n: t.notes.filter((n) => n.ch === ch).length });
    });
    return out;
  }
  function fillParts(keep) {
    const ps = parts();
    partSel.innerHTML = ps.map((p) => `<option value="${p.key}">${p.name}${p.ch === 9 ? ' (batería)' : ''} · ${p.n}</option>`).join('');
    const k = keep && ps.find((p) => p.key === keep) ? keep : ps[0]?.key;
    partSel.value = k || '';
    part = k ? { track: Number(k.split(':')[0]), ch: Number(k.split(':')[1]) } : null;
  }
  function centerOnPart() {
    const ns = partNotes();
    if (!ns.length) return;
    const avg = ns.reduce((a, n) => a + n.note, 0) / ns.length;
    const rows = (cv.clientHeight - RULER - VELH) / view.rowH;
    view.top = Math.min(127, Math.round(avg + rows / 2));
  }

  function snapshot() { return { notes: clone(doc), sel: [...sel] }; }
  function restore(s) { s.notes.forEach((ns, i) => (doc.tracks[i].notes = ns.map((n) => ({ ...n })))); sel = new Set(s.sel); }
  function commit(before) {
    undo.push(before); if (undo.length > 200) undo.shift();
    redo = [];
    changed();
  }
  function changed() {
    for (const t of doc.tracks) t.notes.sort((a, b) => a.tick - b.tick || a.note - b.note);
    dirty = true;
    fillParts(part && `${part.track}:${part.ch}`);
    updateInfo();
    render();
    clearTimeout(timer);
    timer = setTimeout(apply, 350); // agrupa cambios seguidos
  }
  async function apply() {
    if (!dirty) return;
    dirty = false;
    await onChange(writeDoc(doc));
  }

  // ---------- coordenadas (px CSS)
  const W = () => cv.clientWidth, H = () => cv.clientHeight;
  const rollH = () => H() - RULER - VELH;
  const xOf = (sec) => KEYW + (sec - view.x0) * view.pps;
  const secOf = (x) => view.x0 + (x - KEYW) / view.pps;
  const yOf = (note) => RULER + (view.top - note) * view.rowH;
  const noteAt = (y) => Math.floor(view.top + 1 - (y - RULER) / view.rowH);
  const rectOf = (n) => { const x = xOf(map.toSec(n.tick)), x2 = xOf(map.toSec(n.tick + n.len)); return { x, y: yOf(n.note), w: Math.max(3, x2 - x), h: view.rowH }; };

  // ---------- dibujo
  function render() {
    if (panel.hidden || !doc) return;
    const dpr = devicePixelRatio, w = W(), h = H();
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.font = '10px system-ui, sans-serif';
    const rh = rollH();
    // filas
    g.save(); g.beginPath(); g.rect(0, RULER, w, rh); g.clip();
    const lo = Math.max(0, Math.floor(view.top - rh / view.rowH) - 1);
    for (let n = Math.min(127, Math.ceil(view.top)); n >= lo; n--) {
      const y = yOf(n);
      g.fillStyle = BLACK.has(n % 12) ? '#101217' : '#171a21';
      g.fillRect(KEYW, y, w - KEYW, view.rowH);
      if (n % 12 === 0) { g.fillStyle = '#2a2f3a'; g.fillRect(KEYW, y + view.rowH - 1, w - KEYW, 1); }
      // teclado
      g.fillStyle = BLACK.has(n % 12) ? '#2b2b30' : '#d8d6cf';
      g.fillRect(0, y, KEYW - 2, view.rowH - 0.5);
      if (n % 12 === 0 && view.rowH >= 8) { g.fillStyle = '#333'; g.fillText(noteName(n), 4, y + view.rowH - 2); }
    }
    // rejilla: compases (4/4), tiempos y subdivisión
    const t0 = Math.max(0, map.toTick(view.x0)), t1 = map.toTick(secOf(w));
    const beat = doc.division;
    const q = gridTicks(), sub = q >= 1 && view.pps * map.toSec(q) - 0 > 6 && q < beat ? q : beat;
    for (let tk = Math.floor(t0 / sub) * sub; tk <= t1; tk += sub) {
      const x = xOf(map.toSec(tk));
      g.fillStyle = tk % (beat * 4) === 0 ? '#3c4250' : tk % beat === 0 ? '#262a33' : '#1d2028';
      g.fillRect(x, RULER, 1, rh);
    }
    // notas: las otras partes tenues, la actual completa
    const sec0 = view.x0, sec1 = secOf(w);
    doc.tracks.forEach((t, ti) => {
      for (const n of t.notes) {
        const mine = part && ti === part.track && n.ch === part.ch;
        if (mine) continue;
        const s = map.toSec(n.tick);
        if (s > sec1 || map.toSec(n.tick + n.len) < sec0) continue;
        const r = rectOf(n);
        g.globalAlpha = 0.16;
        g.fillStyle = colorOfPart(`${ti}:${n.ch}`) || '#888';
        g.fillRect(r.x, r.y + 1, r.w, r.h - 2);
      }
    });
    g.globalAlpha = 1;
    const col = (part && colorOfPart(`${part.track}:${part.ch}`)) || '#e0a64b';
    for (const n of partNotes()) {
      const s = map.toSec(n.tick);
      if (s > sec1 || map.toSec(n.tick + n.len) < sec0) continue;
      const r = rectOf(n);
      g.globalAlpha = 0.45 + 0.55 * (n.vel / 127);
      g.fillStyle = col;
      g.fillRect(r.x, r.y + 1, r.w, r.h - 2);
      g.globalAlpha = 1;
      if (sel.has(n.id)) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.strokeRect(r.x + 0.5, r.y + 1.5, r.w - 1, r.h - 3); }
      if (r.w > 26 && view.rowH >= 10) { g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillText(noteName(n.note), r.x + 3, r.y + view.rowH - 3); }
    }
    if (drag?.mode === 'box') {
      g.strokeStyle = '#e0a64b'; g.setLineDash([4, 3]);
      g.strokeRect(Math.min(drag.x0, drag.x), Math.min(drag.y0, drag.y), Math.abs(drag.x - drag.x0), Math.abs(drag.y - drag.y0));
      g.setLineDash([]);
    }
    g.restore();
    // regla con números de compás
    g.fillStyle = '#0d0f13'; g.fillRect(0, 0, w, RULER);
    for (let tk = Math.floor(t0 / (beat * 4)) * beat * 4; tk <= t1; tk += beat * 4) {
      const x = xOf(map.toSec(tk));
      if (x < KEYW) continue;
      g.fillStyle = '#5a6070'; g.fillRect(x, 10, 1, RULER - 10);
      g.fillStyle = '#9aa0ad'; g.fillText(String(tk / (beat * 4) + 1), x + 3, 12);
    }
    // fuerza (velocity)
    const vy = H() - VELH;
    g.fillStyle = '#0d0f13'; g.fillRect(0, vy, w, VELH);
    g.fillStyle = '#9aa0ad'; g.fillText('Fuerza', 4, vy + 14);
    for (const n of partNotes()) {
      const x = xOf(map.toSec(n.tick));
      if (x < KEYW || x > w) continue;
      const hh = (n.vel / 127) * (VELH - 8);
      g.fillStyle = sel.has(n.id) ? '#fff' : col;
      g.fillRect(x, vy + VELH - 2 - hh, 3, hh);
      g.fillRect(x - 2, vy + VELH - 2 - hh, 7, 2);
    }
    // cursor de reproducción
    const px = xOf(getT());
    if (px >= KEYW) { g.fillStyle = '#fff'; g.fillRect(px, 0, 1.5, h); }
    g.fillStyle = '#0d0f13'; g.fillRect(0, 0, KEYW, RULER);
  }

  function updateInfo() {
    const s = selected();
    info.textContent = s.length ? `${s.length} seleccionada${s.length > 1 ? 's' : ''}${s.length === 1 ? ` · ${noteName(s[0].note)} · fuerza ${s[0].vel}` : ''}` : `${partNotes().length} notas`;
    if (s.length) velIn.value = Math.round(s.reduce((a, n) => a + n.vel, 0) / s.length);
    $('edUndo').disabled = !undo.length; $('edRedo').disabled = !redo.length;
    $('edDel').disabled = !s.length;
    $('edRevert').disabled = !undo.length && !dirtySinceLoad();
  }
  const dirtySinceLoad = () => doc && original && writeDoc(doc).length !== original.length;

  // ---------- ratón
  function hit(x, y) {
    const ns = partNotes();
    for (let i = ns.length - 1; i >= 0; i--) {
      const r = rectOf(ns[i]);
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y < r.y + r.h) return { n: ns[i], edge: x > r.x + r.w - 6 && r.w > 10 };
    }
    return null;
  }
  const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  cv.addEventListener('pointerdown', (e) => {
    if (!doc || !part) return;
    cv.setPointerCapture(e.pointerId);
    const { x, y } = pos(e);
    if (y < RULER) { drag = { mode: 'seek' }; seek(Math.max(0, secOf(x))); return; }
    if (x < KEYW) return;
    const before = snapshot();
    if (y > H() - VELH) {
      // fuerza: la nota bajo el cursor (o toda la selección si está seleccionada)
      drag = { mode: 'vel', before };
      setVel(x, y, true);
      return;
    }
    const h = hit(x, y);
    if (h) {
      if (e.shiftKey) { sel.has(h.n.id) ? sel.delete(h.n.id) : sel.add(h.n.id); }
      else if (!sel.has(h.n.id)) sel = new Set([h.n.id]);
      const orig = new Map(selected().map((n) => [n.id, { tick: n.tick, len: n.len, note: n.note }]));
      drag = { mode: h.edge ? 'len' : 'move', n: h.n, before, orig, grab: map.toTick(secOf(x)), grabNote: noteAt(y), moved: false, heard: h.n.note };
      if (sel.has(h.n.id)) hear([h.n]);
      lastLen = h.n.len; lastVel = h.n.vel;
    } else {
      if (!e.shiftKey) sel.clear();
      drag = { mode: 'box', x0: x, y0: y, x, y, base: new Set(sel) };
    }
    updateInfo(); render();
  });
  cv.addEventListener('pointermove', (e) => {
    const { x, y } = pos(e);
    if (!drag) {
      const h = y > RULER && y < H() - VELH && x > KEYW && hit(x, y);
      cv.style.cursor = h ? (h.edge ? 'ew-resize' : 'grab') : y < RULER ? 'pointer' : 'default';
      return;
    }
    if (drag.mode === 'seek') { seek(Math.max(0, secOf(x))); return; }
    if (drag.mode === 'vel') { setVel(x, y, false); return; }
    if (drag.mode === 'box') {
      Object.assign(drag, { x, y });
      const xa = Math.min(drag.x0, x), xb = Math.max(drag.x0, x), ya = Math.min(drag.y0, y), yb = Math.max(drag.y0, y);
      sel = new Set(drag.base);
      for (const n of partNotes()) { const r = rectOf(n); if (r.x < xb && r.x + r.w > xa && r.y < yb && r.y + r.h > ya) sel.add(n.id); }
      updateInfo(); render();
      return;
    }
    const o0 = drag.orig.get(drag.n.id);
    if (drag.mode === 'move') {
      const raw = map.toTick(secOf(x)) - drag.grab;
      let dt = snap(o0.tick + raw) - o0.tick;
      const minTick = Math.min(...[...drag.orig.values()].map((o) => o.tick));
      dt = Math.max(dt, -minTick);
      const dn = noteAt(y) - drag.grabNote;
      for (const [id, o] of drag.orig) { const n = findNote(id); n.tick = o.tick + dt; n.note = Math.max(0, Math.min(127, o.note + dn)); }
      drag.moved = drag.moved || dt !== 0 || dn !== 0;
      if (drag.n.note !== drag.heard) { drag.heard = drag.n.note; hear([drag.n]); }
    } else {
      const end = Math.max(o0.tick + 1, snap(map.toTick(secOf(x))));
      const dl = end - (o0.tick + o0.len);
      for (const [id, o] of drag.orig) { const n = findNote(id); n.len = Math.max(Math.min(gridTicks(), o.len), o.len + dl); }
      drag.moved = drag.moved || dl !== 0;
      lastLen = drag.n.len;
    }
    updateInfo(); render();
  });
  cv.addEventListener('pointerup', () => {
    const d = drag; drag = null;
    if (!d) return;
    if ((d.mode === 'move' || d.mode === 'len') && d.moved) commit(d.before);
    else if (d.mode === 'vel' && d.changed) { commit(d.before); hear(d.targets.slice(0, 1)); }
    render();
  });
  function setVel(x, y, first) {
    const v = Math.max(1, Math.min(127, Math.round(((H() - 2 - y) / (VELH - 8)) * 127)));
    let targets;
    if (first) {
      // la nota más cercana en x
      let best = null, bd = 8;
      for (const n of partNotes()) { const d = Math.abs(xOf(map.toSec(n.tick)) - x); if (d < bd) { bd = d; best = n; } }
      if (!best) { drag.targets = []; return; }
      drag.targets = sel.has(best.id) ? selected() : [best];
    }
    targets = drag.targets;
    for (const n of targets) n.vel = v;
    if (targets.length) { drag.changed = true; lastVel = v; }
    updateInfo(); render();
  }
  cv.addEventListener('dblclick', (e) => {
    if (!doc || !part) return;
    const { x, y } = pos(e);
    if (y < RULER || y > H() - VELH || x < KEYW || hit(x, y)) return;
    const before = snapshot();
    const tick = Math.max(0, Math.floor(map.toTick(secOf(x)) / gridTicks()) * gridTicks());
    const len = lastLen || Math.max(gridTicks(), doc.division / 2);
    const n = { id: doc.nextId++, tick, len, note: noteAt(y), vel: lastVel, ch: part.ch };
    doc.tracks[part.track].notes.push(n);
    sel = new Set([n.id]);
    commit(before);
    hear([n]);
  });
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const { x } = pos(e);
    if (e.ctrlKey || e.metaKey) {
      const s = secOf(x);
      view.pps = Math.max(8, Math.min(1200, view.pps * Math.exp(-e.deltaY * 0.0015)));
      view.x0 = Math.max(0, s - (x - KEYW) / view.pps);
    } else if (e.altKey) {
      view.rowH = Math.max(5, Math.min(28, view.rowH * Math.exp(-e.deltaY * 0.0015)));
    } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      view.x0 = Math.max(0, view.x0 + (e.deltaX || e.deltaY) / view.pps);
    } else {
      view.top = Math.max(10, Math.min(127, view.top - e.deltaY / view.rowH / 2));
    }
    render();
  }, { passive: false });

  // ---------- teclado y botones
  function del() {
    const ids = new Set(selected().map((n) => n.id));
    if (!ids.size) return;
    const before = snapshot();
    doc.tracks[part.track].notes = doc.tracks[part.track].notes.filter((n) => !ids.has(n.id));
    sel.clear();
    commit(before);
  }
  function nudge(dt, dn) {
    const s = selected();
    if (!s.length) return;
    if (dt < 0 && Math.min(...s.map((n) => n.tick)) + dt < 0) return;
    const before = snapshot();
    for (const n of s) { n.tick += dt; n.note = Math.max(0, Math.min(127, n.note + dn)); }
    commit(before);
    if (dn) hear(s);
  }
  function doUndo() { if (!undo.length) return; redo.push(snapshot()); restore(undo.pop()); changed(); }
  function doRedo() { if (!redo.length) return; undo.push(snapshot()); restore(redo.pop()); changed(); }
  function paste() {
    if (!clip.length) return;
    const before = snapshot();
    const at = snap(map.toTick(getT()));
    const min = Math.min(...clip.map((n) => n.tick));
    sel = new Set();
    for (const c of clip) {
      const n = { ...c, id: doc.nextId++, tick: at + c.tick - min, ch: part.ch };
      doc.tracks[part.track].notes.push(n);
      sel.add(n.id);
    }
    commit(before);
  }
  addEventListener('keydown', (e) => {
    if (panel.hidden || !doc || !part) return;
    if (e.target.closest?.('input, select, textarea')) return;
    const k = e.key, ctrl = e.ctrlKey || e.metaKey;
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); del(); }
    else if (ctrl && k.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
    else if (ctrl && k.toLowerCase() === 'y') { e.preventDefault(); doRedo(); }
    else if (ctrl && k.toLowerCase() === 'a') { e.preventDefault(); sel = new Set(partNotes().map((n) => n.id)); updateInfo(); render(); }
    else if (ctrl && k.toLowerCase() === 'c') { clip = selected().map((n) => ({ ...n })); status?.(`${clip.length} notas copiadas`); }
    else if (ctrl && k.toLowerCase() === 'v') { e.preventDefault(); paste(); }
    else if (k === 'ArrowUp' || k === 'ArrowDown') { e.preventDefault(); nudge(0, (k === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 12 : 1)); }
    else if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); nudge((k === 'ArrowRight' ? 1 : -1) * gridTicks(), 0); }
    else if (k === 'Escape') { sel.clear(); updateInfo(); render(); }
  });
  partSel.onchange = () => {
    const [t, c] = partSel.value.split(':').map(Number);
    part = { track: t, ch: c }; sel.clear(); centerOnPart(); updateInfo(); render();
  };
  gridSel.onchange = () => render();
  velIn.onchange = () => {
    const s = selected();
    if (!s.length) return;
    const before = snapshot();
    for (const n of s) n.vel = Number(velIn.value);
    lastVel = Number(velIn.value);
    commit(before);
  };
  $('edUndo').onclick = doUndo;
  $('edRedo').onclick = doRedo;
  $('edDel').onclick = del;
  $('edRevert').onclick = () => {
    if (!original) return;
    undo.push(snapshot());
    const d = midiToDoc(parseMidi(original));
    d.tracks.forEach((t, i) => { if (doc.tracks[i]) doc.tracks[i].notes = t.notes.map((n) => ({ ...n, id: doc.nextId++ })); });
    sel.clear();
    changed();
  };
  $('edSave').onclick = async () => {
    clearTimeout(timer); await apply();
    const bytes = writeDoc(doc);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'audio/midi' }));
    a.download = `${name.replace(/\.(mid|midi)$/i, '')} (editado).mid`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  // Sigue al cursor de reproducción mientras suena
  function follow() {
    if (panel.hidden || !doc) return;
    const t = getT(), w = W();
    if (isPlaying() && !drag && (xOf(t) > w - 40 || xOf(t) < KEYW)) view.x0 = Math.max(0, t - 0.1 * (w - KEYW) / view.pps);
    render();
  }

  return {
    // Una obra nueva (no un cambio del propio editor): se empieza de cero
    setSource(bytes, fileName) {
      original = bytes; name = fileName;
      doc = midiToDoc(parseMidi(bytes)); map = tempoMap(doc);
      undo = []; redo = []; sel.clear(); dirty = false; clearTimeout(timer);
      const keep = part && `${part.track}:${part.ch}`;
      fillParts(keep);
      if (!keep) { view.x0 = 0; }
      if (!panel.hidden) { centerOnPart(); updateInfo(); render(); }
    },
    open() {
      panel.hidden = false;
      document.body.classList.add('editando');
      centerOnPart(); updateInfo();
      requestAnimationFrame(render);
    },
    close() { panel.hidden = true; document.body.classList.remove('editando'); },
    get active() { return !panel.hidden; },
    frame: follow,
    flush: () => { clearTimeout(timer); return apply(); },
  };
}
