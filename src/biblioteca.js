// Biblioteca de MIDIs libres: buscador, géneros, época o colección, instrumentos y duración.
// El catálogo (public/biblioteca/catalogo.json) lo escribe tools/bajar-biblioteca.js.
// Campos: f archivo, t título, c compositor, i instrumentos, g género, e época/colección,
//         l licencia, fu fuente, u página de la obra, s segundos, n notas, p partes.

const BASE = `${import.meta.env.BASE_URL}biblioteca/`;
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

// Familias de instrumentos (del texto en inglés de Mutopia)
const INST = [
  ['Piano', /piano|pianoforte/i], ['Clave / órgano', /harpsichord|organ|clavichord|virginal|cembalo/i],
  ['Guitarra / laúd', /guitar|lute|mandolin|banjo|vihuela|theorbo/i], ['Voces / coro', /voice|choir|soprano|alto|tenor|bass voice|satb|chorus|vocal/i],
  ['Cuerdas', /violin|viola|cello|violoncello|double bass|string/i], ['Vientos', /flute|recorder|oboe|clarinet|bassoon|horn|trumpet|trombone|tuba|sax|wind|brass/i],
  ['Orquesta', /orchestra/i], ['Melodía y acordes', /melod[ií]a y acordes/i],
];
const famOf = (i) => INST.filter(([, re]) => re.test(i)).map(([n]) => n);

export function createBiblioteca({ onLoad, status }) {
  const $ = (id) => document.getElementById(id);
  const panel = $('biblio'), q = $('bqText'), gSel = $('bqGen'), eSel = $('bqEra'), iSel = $('bqInst'), dSel = $('bqDur'), oSel = $('bqOrden'), list = $('bqList'), count = $('bqCount');
  let cat = null, shown = 200, current = null;

  async function ensure() {
    if (cat) return cat;
    list.innerHTML = '<p class="dim">Cargando el catálogo…</p>';
    try {
      const r = await fetch(`${BASE}catalogo.json`);
      if (!r.ok) throw new Error(r.status);
      cat = await r.json();
    } catch {
      cat = [];
      list.innerHTML = '<p class="dim">No está la biblioteca. Bájala con <code>node tools/bajar-biblioteca.js</code> (Mutopia Project y Nottingham Music Database, unos 35 MB).</p>';
      return cat;
    }
    for (const x of cat) { x.fam = famOf(x.i); x.k = norm(`${x.t} ${x.c} ${x.i} ${x.g} ${x.e}`); }
    const opts = (sel, vals, all) => { sel.innerHTML = `<option value="">${all}</option>` + vals.map(([v, n]) => `<option value="${esc(v)}">${esc(v)} (${n})</option>`).join(''); };
    const tally = (f) => { const m = new Map(); for (const x of cat) for (const v of [].concat(f(x))) if (v) m.set(v, (m.get(v) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
    opts(gSel, tally((x) => x.g), 'Todos los géneros');
    opts(eSel, tally((x) => x.e), 'Toda época o colección');
    opts(iSel, tally((x) => x.fam), 'Todos los instrumentos');
    return cat;
  }

  function filtered() {
    const words = norm(q.value).split(/\s+/).filter(Boolean);
    const [dmin, dmax] = (dSel.value || '0-1e9').split('-').map(Number);
    let r = cat.filter((x) => (!gSel.value || x.g === gSel.value) && (!eSel.value || x.e === eSel.value) && (!iSel.value || x.fam.includes(iSel.value))
      && x.s >= dmin && x.s < dmax && words.every((w) => x.k.includes(w)));
    const by = oSel.value;
    if (by === 'c') r = r.slice().sort((a, b) => a.c.localeCompare(b.c, 'es') || a.t.localeCompare(b.t, 'es'));
    else if (by === 's') r = r.slice().sort((a, b) => a.s - b.s);
    else if (by === 'p') r = r.slice().sort((a, b) => b.p - a.p || b.n - a.n);
    return r;
  }

  function draw() {
    if (!cat?.length) return;
    const r = filtered();
    count.textContent = `${r.length} de ${cat.length} obras`;
    list.innerHTML = r.slice(0, shown).map((x) => `<li data-f="${esc(x.f)}" class="${current?.f === x.f ? 'on' : ''}">
      <b>${esc(x.t)}</b><span class="dur">${fmt(x.s)}</span>
      <small>${esc(x.c)} · ${esc(x.g)}${x.e && x.e !== x.g ? ` · ${esc(x.e)}` : ''} · ${esc(x.i)} · ${x.p} ${x.p === 1 ? 'parte' : 'partes'}</small>
      <small class="lic">${esc(x.l)} · <a href="${esc(x.u)}" target="_blank" rel="noopener">${esc(x.fu)}</a></small></li>`).join('')
      + (r.length > shown ? `<li class="mas"><button id="bqMas">Mostrar ${Math.min(200, r.length - shown)} más</button></li>` : '');
    const mas = $('bqMas');
    if (mas) mas.onclick = () => { shown += 200; draw(); };
  }

  for (const el of [q, gSel, eSel, iSel, dSel, oSel]) el.addEventListener(el === q ? 'input' : 'change', () => { shown = 200; draw(); });
  list.addEventListener('click', async (e) => {
    if (e.target.closest('a,button')) return;
    const li = e.target.closest('li[data-f]');
    if (!li) return;
    open(cat.find((y) => y.f === li.dataset.f));
  });
  async function open(x) {
    status?.(`Cargando ${x.t}…`);
    try {
      const b = new Uint8Array(await (await fetch(BASE + x.f)).arrayBuffer());
      current = x;
      await onLoad(b, `${x.t || x.c || x.f.replace(/^.*\//, '').replace(/\.midi?$/i, '')}.mid`, x);
      draw();
    } catch (err) { status?.(`Error: ${err.message}`); }
  }
  // Al azar, dentro de lo filtrado
  $('bqAzar').onclick = () => {
    const r = cat?.length ? filtered() : [];
    if (!r.length) return;
    const x = r[Math.floor(Math.random() * r.length)];
    open(x);
  };
  $('closeBiblio').onclick = () => { panel.hidden = true; };

  return {
    async toggle() { panel.hidden = !panel.hidden; if (!panel.hidden) { await ensure(); draw(); q.focus(); } },
    get current() { return current; },
    open,
    async openFile(f) { const x = (await ensure()).find((y) => y.f === f); if (x) await open(x); },
    // Una obra al azar del género dado que no esté en `played` (si ya sonaron todas, vuelve a empezar)
    async pick(g, played) {
      const all = (await ensure()).filter((x) => x.g === g);
      if (!all.length) return null;
      let r = all.filter((x) => !played.has(x.f));
      if (!r.length) { for (const x of all) played.delete(x.f); r = all.filter((x) => x.f !== current?.f); }
      return r[Math.floor(Math.random() * r.length)] || null;
    },
    forget() { current = null; },
  };
}
