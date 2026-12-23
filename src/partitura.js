// Vista de partitura: la obra escrita con VexFlow, con las notas que suenan encendidas.
//  · franja: un renglón sobre la escena que corre con la música (una parte o la reducción).
//  · página: la partitura completa, todas las partes, que pasa de sistema en sistema.
// VexFlow (MIT) se carga solo cuando se abre la vista.

import { buildScore, pitchName } from './core/cuantiza.js';

let VF = null;
async function vexflow() {
  if (!VF) {
    VF = await import('vexflow/bravura');
    await VF.VexFlow.loadFonts('Bravura', 'Academico');
  }
  return VF;
}

const SP = 10; // espacio entre líneas del pentagrama, en px
const TOP_LINE = { treble: 77, bass: 57 }, BOT_LINE = { treble: 64, bass: 43 };
const steps = (semis) => Math.max(0, semis) * (7 / 12);

/**
 * Dibuja las partes en `el`. width = Infinity: un solo renglón (franja); si no, sistemas que
 * llenan ese ancho (página). Devuelve el mapa tiempo → posición y las notas dibujadas.
 */
async function render(el, S, parts, { width = Infinity, labels = false, title = '' } = {}) {
  const V = await vexflow();
  const { Renderer, Stave, StaveNote, Voice, Formatter, Beam, Accidental, Dot, StaveTie, StaveConnector, Barline } = V;
  el.innerHTML = '';
  const rows = [];
  for (const p of parts) p.staves.forEach((st, si) => rows.push({ part: p, st, si, n: p.staves.length }));
  if (!rows.length) return null;
  // Alto de cada renglón según lo agudo y lo grave que llegue
  for (const r of rows) {
    let hi = -1, lo = 999;
    for (const b of r.st.bars) for (const x of b) for (const k of x.keys) { hi = Math.max(hi, k); lo = Math.min(lo, k); }
    r.top = 16 + SP * 0.5 * steps(hi - TOP_LINE[r.st.clef]);
    r.bot = 22 + SP * 0.5 * steps(BOT_LINE[r.st.clef] - lo);
  }
  const left = labels ? Math.min(200, 26 + 7.6 * Math.max(...parts.map((p) => p.name.length))) : 10, gapPart = labels ? 18 : 4;

  // 1) Figuras de cada compás y su ancho mínimo
  const cols = S.measures.map((m, mi) => {
    const voices = [], cells = [];
    for (const r of rows) {
      const notes = r.st.bars[mi].map((x) => {
        const dur = x.fig.replace('d', ''), dots = x.fig.endsWith('d') ? 1 : 0;
        const n = x.rest
          ? new StaveNote({ keys: [r.st.clef === 'bass' ? 'd/3' : 'b/4'], duration: `${dur}r`, dots, clef: r.st.clef, alignCenter: !!x.whole })
          : new StaveNote({ keys: x.keys.map((k) => pitchName(k, S.key)), duration: dur, dots, clef: r.st.clef, autoStem: true });
        if (dots) Dot.buildAndAttach([n], { all: true });
        return { x, n };
      });
      const voice = new Voice({ numBeats: m.num, beatValue: m.den }).setMode(Voice.Mode.SOFT).addTickables(notes.map((q) => q.n));
      Accidental.applyAccidentals([voice], S.keySpec);
      const beams = Beam.generateBeams(notes.map((q) => q.n), { groups: m.beat === 6 ? [new V.Fraction(3, 8)] : undefined });
      voices.push(voice);
      cells.push({ r, notes, voice, beams });
    }
    const f = new Formatter();
    for (const v of voices) f.joinVoices([v]);
    const minW = f.preCalculateMinTotalWidth(voices);
    return { m, mi, cells, voices, f, w: Math.max(60, minW * 1.08 + 22) };
  });
  // Ancho de clave + armadura (+ compás) al inicio de un sistema
  const headW = (withTime, m) => {
    let w = 0;
    for (const r of rows) {
      const s = new Stave(0, 0, 400).addClef(r.st.clef).addKeySignature(S.keySpec);
      if (withTime) s.addTimeSignature(`${m.num}/${m.den}`);
      w = Math.max(w, s.getNoteStartX());
    }
    return w + 6;
  };
  const tsChange = (i) => i === 0 || S.measures[i].num !== S.measures[i - 1].num || S.measures[i].den !== S.measures[i - 1].den;

  // 2) Sistemas
  const systems = [];
  let cur = null;
  cols.forEach((c, i) => {
    const head = headW(tsChange(i), c.m);
    if (!cur || (width !== Infinity && cur.used + c.w > width - left - 10 && cur.cols.length)) {
      cur = { cols: [], used: 0 };
      systems.push(cur);
      c.head = head;
    } else c.head = tsChange(i) ? headW(true, c.m) - headW(false, c.m) + 8 : 0;
    c.full = c.w + c.head;
    cur.cols.push(c);
    cur.used += c.full;
  });
  let y = title ? 60 : 8;
  const blockH = rows.reduce((s, r, i) => s + r.top + 4 * SP + r.bot + (i && r.si === 0 ? gapPart : 0), 0);
  for (const sys of systems) {
    const avail = width === Infinity ? sys.used : width - left - 10;
    const last = sys === systems[systems.length - 1];
    const stretch = last && sys.used < avail * 0.7 ? 1 : avail / sys.used; // el último sistema no se estira de más
    let x = left;
    for (const c of sys.cols) { c.x = x; c.wd = c.head + c.w * stretch; x += c.wd; }
    sys.y0 = y; sys.y1 = y + blockH; sys.x1 = x;
    y += blockH + (width === Infinity ? 0 : 34);
  }
  const W = width === Infinity ? (systems[0]?.x1 ?? 0) + 20 : width, H = y + 10;
  const renderer = new Renderer(el, Renderer.Backends.SVG);
  renderer.resize(W, H);
  const ctx = renderer.getContext();
  if (title) { ctx.save(); ctx.setFont('Academico', 22, 'bold'); ctx.fillText(title, W / 2 - ctx.measureText(title).width / 2, 34); ctx.restore(); }

  // 3) Dibujo
  const items = [], seqs = rows.map(() => []);
  systems.forEach((sys, si) => {
    let ry = sys.y0;
    const rowY = rows.map((r, i) => { if (i && r.si === 0) ry += gapPart; const yy = ry + r.top; ry += r.top + 4 * SP + r.bot; return yy; });
    sys.rowY = rowY;
    sys.anchors = [];
    sys.cols.forEach((c, ci) => {
      const staves = c.cells.map((cell, ri) => {
        const r = cell.r;
        const st = new Stave(c.x, rowY[ri], c.wd, { spaceAboveStaffLn: 0, spaceBelowStaffLn: 0 });
        if (ci === 0) { st.addClef(r.st.clef).addKeySignature(S.keySpec); if (tsChange(c.mi)) st.addTimeSignature(`${c.m.num}/${c.m.den}`); }
        else if (tsChange(c.mi)) st.addTimeSignature(`${c.m.num}/${c.m.den}`);
        if (ri === 0 && (ci === 0 || width === Infinity)) st.setMeasure(c.mi + 1);
        if (c.mi === S.measures.length - 1) st.setEndBarType(Barline.type.END);
        st.setContext(ctx);
        return st;
      });
      const startX = Math.max(...staves.map((s) => s.getNoteStartX()));
      for (const s of staves) s.setNoteStartX(startX);
      c.f.format(c.voices, c.x + c.wd - startX - 14);
      staves.forEach((s, ri) => {
        s.draw();
        const cell = c.cells[ri];
        cell.voice.draw(ctx, s);
        for (const b of cell.beams) b.setContext(ctx).draw();
        for (const q of cell.notes) {
          const it = { u0: c.m.s + q.x.s, u1: c.m.s + q.x.s + q.x.d, n: q.n, x: q.n.getAbsoluteX(), sys: si, rest: q.x.rest, tie: q.x.tie, keys: q.x.keys };
          seqs[ri].push(it);
          if (!q.x.rest) items.push(it);
          sys.anchors.push([it.u0, it.x]);
        }
      });
      sys.anchors.push([c.m.s, startX - 4], [c.m.e, c.x + c.wd - 2]);
      // Barra que une los pentagramas de cada parte (y de todo el sistema al inicio)
      let k = 0;
      for (const p of parts) {
        const a = staves[k], b = staves[k + p.staves.length - 1];
        if (p.staves.length > 1) new StaveConnector(a, b).setType('singleRight').setContext(ctx).draw();
        if (ci === 0 && p.staves.length > 1) new StaveConnector(a, b).setType('brace').setContext(ctx).draw();
        if (ci === 0 && labels) {
          ctx.save(); ctx.setFont('Academico', 12, 'normal');
          const yy = (a.getYForLine(0) + b.getYForLine(4)) / 2 + 4;
          ctx.fillText(p.name, 8, yy); ctx.restore();
        }
        k += p.staves.length;
      }
      if (ci === 0) {
        new StaveConnector(staves[0], staves[staves.length - 1]).setType('singleLeft').setContext(ctx).draw();
        if (parts.length > 1) new StaveConnector(staves[0], staves[staves.length - 1]).setType('bracket').setContext(ctx).draw();
      }
    });
    // anclas en orden y crecientes
    sys.anchors.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const mono = [];
    for (const [u, x] of sys.anchors) { if (mono.length && u === mono[mono.length - 1][0]) continue; if (mono.length && x <= mono[mono.length - 1][1]) continue; mono.push([u, x]); }
    sys.anchors = mono;
    sys.u0 = sys.cols[0].m.s; sys.u1 = sys.cols[sys.cols.length - 1].m.e;
  });
  // Ligaduras (también de un compás o sistema al siguiente)
  for (const seq of seqs) seq.forEach((a, i) => {
    if (!a.tie || a.rest) return;
    const b = seq[i + 1];
    if (!b || b.rest) return;
    const common = a.keys.filter((k) => b.keys.includes(k));
    if (!common.length) return;
    const fi = common.map((k) => a.keys.indexOf(k)), li = common.map((k) => b.keys.indexOf(k));
    if (a.sys === b.sys) new StaveTie({ firstNote: a.n, lastNote: b.n, firstIndexes: fi, lastIndexes: li }).setContext(ctx).draw();
    else {
      new StaveTie({ firstNote: a.n, firstIndexes: fi, lastIndexes: fi }).setContext(ctx).draw();
      new StaveTie({ lastNote: b.n, firstIndexes: li, lastIndexes: li }).setContext(ctx).draw();
    }
  });
  for (const it of items) it.el = it.n.getSVGElement?.() ?? it.n.getAttribute?.('el');
  items.sort((a, b) => a.u0 - b.u0);
  return { W, H, systems, items, rows, maxD: items.reduce((m, it) => Math.max(m, it.u1 - it.u0), 1) };
}

// Clave y armadura fijas a la izquierda de la franja, para no perderlas cuando el renglón corre
async function stickyHead(el, S, R) {
  const { Renderer, Stave, StaveConnector } = await vexflow();
  el.innerHTML = '';
  const sys = R.systems[0];
  let w = 0;
  for (const r of R.rows) w = Math.max(w, new Stave(0, 0, 300).addClef(r.st.clef).addKeySignature(S.keySpec).getNoteStartX());
  const renderer = new Renderer(el, Renderer.Backends.SVG);
  renderer.resize(w + 8, R.H);
  const ctx = renderer.getContext();
  const st = R.rows.map((r, i) => new Stave(4, sys.rowY[i], w + 4, { spaceAboveStaffLn: 0, spaceBelowStaffLn: 0 }).addClef(r.st.clef).addKeySignature(S.keySpec).setContext(ctx));
  for (const x of st) x.draw();
  if (st.length > 1) new StaveConnector(st[0], st[st.length - 1]).setType('brace').setContext(ctx).draw();
  return w + 8;
}

// Posición x de un instante u (en semicorcheas) dentro de un sistema
function xAt(sys, u) {
  const A = sys.anchors;
  if (u <= A[0][0]) return A[0][1];
  for (let i = 1; i < A.length; i++) if (u < A[i][0]) {
    const [u0, x0] = A[i - 1], [u1, x1] = A[i];
    return x0 + ((u - u0) / (u1 - u0)) * (x1 - x0);
  }
  return A[A.length - 1][1];
}
function uAt(sys, x) {
  const A = sys.anchors;
  for (let i = 1; i < A.length; i++) if (x < A[i][1]) {
    const [u0, x0] = A[i - 1], [u1, x1] = A[i];
    return u0 + Math.max(0, (x - x0) / (x1 - x0)) * (u1 - u0);
  }
  return A[A.length - 1][0];
}

// Enciende las notas que suenan en u; devuelve el nuevo conjunto encendido
function light(R, u, prev) {
  const on = new Set();
  let lo = 0, hi = R.items.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (R.items[mid].u0 <= u) lo = mid + 1; else hi = mid; }
  for (let i = lo - 1; i >= 0 && R.items[i].u0 > u - R.maxD - 1; i--) if (R.items[i].u1 > u && R.items[i].el) on.add(R.items[i].el);
  for (const e of prev) if (!on.has(e)) e.classList.remove('suena');
  for (const e of on) if (!prev.has(e)) e.classList.add('suena');
  return on;
}

export function createPartitura({ getT, seek, title = () => '' }) {
  const $ = (id) => document.getElementById(id);
  const franja = $('partFranja'), fIn = $('partFranjaIn'), fSel = $('partSel'), fHd = $('partFranjaClave');
  const pagina = $('partPagina'), pIn = $('partPaginaIn'), pHead = $('partPaginaHead');
  let bytes = null, names = {}, S = null, mode = 'off', part = '*';
  const pWrap = $('partPaginaWrap'), zSel = $('partZoom');
  let zoom = +(localStorage.getItem('smm_partitura_zoom') || 0.8);
  zSel.value = String(zoom);
  zSel.onchange = () => { zoom = +zSel.value; localStorage.setItem('smm_partitura_zoom', zoom); RP = null; build(); };
  let RF = null, RP = null, onF = new Set(), onP = new Set(), sysP = -1, busy = false, pW = 0;

  const score = () => (S ||= buildScore(bytes, names));
  async function build() {
    if (!bytes || busy) return;
    busy = true;
    try {
      const sc = score();
      if (mode === 'franja') {
        fSel.innerHTML = [sc.reduction, ...sc.parts].filter(Boolean).map((p) => `<option value="${p.key}">${p.name}</option>`).join('');
        if (![sc.reduction, ...sc.parts].some((p) => p?.key === part)) part = '*';
        fSel.value = part;
        const p = part === '*' ? sc.reduction : sc.parts.find((q) => q.key === part);
        fIn.textContent = 'Escribiendo la partitura…';
        RF = await render(fIn, sc, [p]);
        const h = RF ? RF.H : 100, k = Math.min(1, 190 / h);
        fIn.style.transform = `scale(${k})`; fIn.dataset.k = k;
        if (RF) { const hw = await stickyHead(fHd, sc, RF); fHd.style.transform = `scale(${k})`; fHd.dataset.w = hw * k; }
        franja.style.height = `${h * k}px`;
        onF = new Set();
      } else if (mode === 'pagina') {
        pIn.textContent = 'Escribiendo la partitura…';
        pW = pagina.clientWidth;
        pWrap.style.zoom = zoom;
        RP = await render(pIn, sc, sc.parts, { width: Math.max(700, (pW - 44) / zoom), labels: true, title: title() });
        onP = new Set(); sysP = -1;
      }
    } catch (e) {
      console.error(e);
      (mode === 'pagina' ? pIn : fIn).textContent = `No se pudo escribir la partitura: ${e.message}`;
    } finally { busy = false; }
  }

  fSel.onchange = () => { part = fSel.value; localStorage.setItem('smm_partitura_parte', part); RF = null; build(); };
  part = localStorage.getItem('smm_partitura_parte') || '*';
  $('partPaginaClose').onclick = () => api.setMode('off');
  pIn.addEventListener('click', (e) => {
    if (!RP || !S) return;
    const r = pIn.getBoundingClientRect(), x = (e.clientX - r.left) / zoom, y = (e.clientY - r.top) / zoom;
    const sys = RP.systems.find((s) => y >= s.y0 - 10 && y <= s.y1 + 10);
    if (sys) seek(S.toSec(uAt(sys, x)));
  });
  let rz = 0;
  addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (mode === 'pagina' && Math.abs(pagina.clientWidth - pW) > 30) { RP = null; build(); } }, 300); });

  const api = {
    get mode() { return mode; },
    setSource(b, n = {}) { bytes = b; names = n; S = null; RF = RP = null; if (mode !== 'off') build(); },
    setMode(m, guardar = true) {
      mode = m;
      if (guardar) localStorage.setItem('smm_partitura', m);
      franja.hidden = m !== 'franja';
      pagina.hidden = m !== 'pagina';
      document.body.classList.toggle('con-franja', m === 'franja');
      for (const b of document.querySelectorAll('#partSeg button')) b.classList.toggle('on', b.dataset.v === m);
      if ((m === 'franja' && !RF) || (m === 'pagina' && !RP)) build();
    },
    update() {
      if (!S || busy) return;
      const u = S.toUnit(getT());
      if (mode === 'franja' && RF) {
        const k = +fIn.dataset.k || 1, sys = RF.systems[0];
        const x = xAt(sys, u) * k;
        fIn.style.transform = `translateX(${franja.clientWidth * 0.3 - x}px) scale(${k})`;
        onF = light(RF, u, onF);
      } else if (mode === 'pagina' && RP) {
        let si = RP.systems.findIndex((s) => u < s.u1);
        if (si < 0) si = RP.systems.length - 1;
        const sys = RP.systems[si];
        const ph = $('partPaginaCursor');
        ph.style.left = `${xAt(sys, u) - 1}px`; ph.style.top = `${sys.y0}px`; ph.style.height = `${sys.y1 - sys.y0}px`;
        if (si !== sysP) { sysP = si; pagina.scrollTo({ top: pWrap.offsetTop + sys.y0 * zoom - pHead.offsetHeight - 24, behavior: 'smooth' }); }
        onP = light(RP, u, onP);
      }
    },
  };
  return api;
}
