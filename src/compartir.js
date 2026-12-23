// Enlaces para compartir: obra, instrumentos y configuración visual en la dirección.
// `v=1` marca un enlace completo: lo que no trae vale lo de fábrica, no lo guardado por quien lo abre.
// Un enlace escrito a mano (?demo=…&escena=…) sólo cambia lo que nombra.
import { ESCENARIOS } from './scene/escenarios.js';
import { ESTILOS, FORMAS, ELEVADOR } from './scene/plataformas.js';

const SITIO = 'https://maquina.sesolibre.com/';
export const CFG_FABRICA = { mode: 'color', color: '#050608', top: '#0b1026', bottom: '#2a1830', exposure: 1.3, fxLights: true, fxLasers: true, fxFireworks: true, fxDensity: 1, fxIntensity: 1, fxBloom: 0.6 };

// Lo que llega en una dirección no es de fiar: cada valor se valida y lo inválido se ignora.
const uno = (...vals) => ({ de: (s) => (vals.includes(s) ? s : undefined), a: String });
const num = (min, max) => ({ de: (s) => (s.trim() && Number.isFinite(+s) ? Math.min(max, Math.max(min, +s)) : undefined), a: (n) => String(+(+n).toFixed(3)) });
const si = { de: (s) => (s === '1' ? true : s === '0' ? false : undefined), a: (b) => (b ? '1' : '0') };
const color = { de: (s) => (/^[0-9a-f]{6}$/i.test(s) ? `#${s}` : undefined), a: (c) => c.replace('#', '') };
const CAMPOS = { // parámetro: [clave de cfg, tipo]
  escena: ['escena', uno(...ESCENARIOS.map((e) => e.id))],
  nieve: ['nieve', uno('auto', 'si', 'no')],
  fondo: ['mode', uno('color', 'degradado', 'estrellas')],
  color: ['color', color], arriba: ['top', color], abajo: ['bottom', color],
  exposicion: ['exposure', num(0.5, 2.2)],
  luces: ['fxLights', si], laseres: ['fxLasers', si], fuegos: ['fxFireworks', si],
  cantidad: ['fxDensity', num(0.3, 2.5)], intensidad: ['fxIntensity', num(0.2, 2)], resplandor: ['fxBloom', num(0, 1.5)],
};
const FABRICA = { ...CFG_FABRICA, escena: 'teatro', nieve: 'auto' };
const tiene = (o, k) => Object.hasOwn(o, k);

export function leerEnlace(search) {
  const q = new URLSearchParams(search);
  const completo = q.get('v') === '1';
  const cfg = completo ? { ...FABRICA, plataformas: { estilo: 'plano', maquinas: {} } } : {};
  for (const [p, [k, tipo]] of Object.entries(CAMPOS)) {
    const v = q.has(p) ? tipo.de(q.get(p)) : undefined;
    if (v !== undefined) cfg[k] = v;
  }
  if (tiene(ESTILOS, q.get('plataformas') || '')) cfg.plataformas = { estilo: q.get('plataformas'), maquinas: {} };
  for (const s of (q.get('alturas') || '').split(',')) {
    const [id, forma, elevador, alto] = s.split('~');
    const h = num(0, 2).de(alto || '');
    if (!/^[a-z]+$/.test(id) || !tiene(FORMAS, forma || '') || !tiene(ELEVADOR, elevador || '') || h === undefined) continue;
    cfg.plataformas ||= { estilo: 'plano', maquinas: {} };
    cfg.plataformas.maquinas[id] = { forma, elevador, alto: h };
  }
  const inst = {};
  for (const s of (q.get('inst') || '').split(',')) {
    const [k, v] = s.split('~');
    if (/^[\w:.-]+$/.test(k) && k !== '__proto__' && /^[\w:]+$/.test(v || '')) inst[k] = v;
  }
  const cam = (q.get('cam') || '').split(',').map((s) => num(-60, 60).de(s));
  const part = q.get('partitura');
  return {
    demo: q.get('demo'), obra: q.get('obra'), cfg,
    hayCfg: Object.keys(cfg).length > 0,
    inst: completo || Object.keys(inst).length ? inst : null,
    partitura: ['off', 'franja', 'pagina'].includes(part) ? part : completo ? 'off' : null,
    cam: cam.length === 6 && !cam.includes(undefined) ? cam : null,
  };
}

// origen: { demo } o { obra: archivo de la biblioteca }
export function crearEnlace({ origen, cfg, inst, partitura, cam, local }) {
  const q = new URLSearchParams({ v: '1' });
  if (origen.demo) q.set('demo', origen.demo); else q.set('obra', origen.obra);
  for (const [p, [k, tipo]] of Object.entries(CAMPOS)) if (cfg[k] !== undefined && cfg[k] !== FABRICA[k]) q.set(p, tipo.a(cfg[k]));
  const pl = cfg.plataformas;
  if (pl && pl.estilo !== 'plano') q.set('plataformas', pl.estilo);
  const alturas = Object.entries(pl?.maquinas || {}).map(([id, m]) => [id, m.forma, m.elevador, m.alto].join('~'));
  if (alturas.length) q.set('alturas', alturas.join(','));
  const is = Object.entries(inst || {}).map(([k, v]) => `${k}~${v}`);
  if (is.length) q.set('inst', is.join(','));
  if (partitura !== 'off') q.set('partitura', partitura);
  if (cam) q.set('cam', cam.map((n) => +n.toFixed(2)).join(','));
  const base = local ? SITIO : location.origin + location.pathname;
  // Estos signos son válidos en la consulta: sin escapar, el enlace queda legible
  return `${base}?${q.toString().replace(/%2F/g, '/').replace(/%3A/g, ':').replace(/%2C/g, ',').replace(/%7E/g, '~')}`;
}
