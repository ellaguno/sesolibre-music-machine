// Canales de animación expresados en ejes de BLENDER (Z arriba), para que el artista
// los lea y edite tal cual en las propiedades personalizadas del objeto.
//   loc_x, loc_y, loc_z   desplazamiento local (metros)
//   rot_x, rot_y, rot_z   giro local (grados)
//   escala, escala_x, escala_xy, …  multiplicador de escala
// Internamente (three.js, Y arriba): X→x, Y→−z, Z→y.

const B2T = { x: ['x', 1], y: ['z', -1], z: ['y', 1] };
const T2B = { x: ['x', 1], y: ['z', 1], z: ['y', -1] };

export function parseChannel(ch) {
  const [kindRaw, axesRaw = 'xyz'] = String(ch).toLowerCase().split('_');
  const kind = kindRaw === 'loc' ? 'pos' : kindRaw === 'rot' ? 'rot' : 'scale';
  if (kind === 'scale') return { kind, axes: [...axesRaw].map((a) => B2T[a][0]), sign: 1 };
  const [axis, sign] = B2T[axesRaw[0]];
  return { kind, axis, sign };
}

// Claves numéricas que son posiciones o ángulos (cambian de signo con el eje, y los ángulos van en grados).
const SIGNED = ['reposo', 'carga', 'contacto', 'activo', 'amp', 'velocidad'];

/**
 * Para los constructores procedurales: declara un actuador usando ejes de three.js
 * ('rot.x', 'pos.y', 'scale.xz', 'scale') y valores en radianes/metros; se guarda en ejes de Blender.
 */
export function rig(node, accion, threeCh, params = {}) {
  const [kind, axes = 'xyz'] = threeCh.split('.');
  const u = node.userData;
  u.smm_accion = accion;
  let sign = 1, isRot = kind === 'rot';
  if (kind === 'scale') {
    u.smm_canal = axes === 'xyz' ? 'escala' : 'escala_' + [...axes].map((a) => T2B[a][0]).join('');
  } else {
    const [bAxis, s] = T2B[axes];
    sign = s;
    u.smm_canal = (kind === 'pos' ? 'loc_' : 'rot_') + bAxis;
  }
  const conv = (v) => (isRot ? (v * 180) / Math.PI : v) * sign;
  for (const [k, v] of Object.entries(params)) {
    if (v == null) continue;
    if (SIGNED.includes(k) && kind !== 'scale') u['smm_' + k] = round(conv(v));
    else if (k === 'objetivos') u.smm_objetivos = Object.entries(v).map(([n, x]) => `${n}:${round(conv(x))}`).join(';');
    else if (k === 'factor') u.smm_factor = round(v); // ya en unidades de destino / origen (ver seguir)
    else if (k === 'inclinar') {
      const [tk, ta] = v.canal.split('.');
      const [bA, s] = T2B[ta];
      u.smm_canal_inclinar = (tk === 'pos' ? 'loc_' : 'rot_') + bA;
      u.smm_inclinar = round(((v.k * 180) / Math.PI) * s);
    } else u['smm_' + k] = typeof v === 'number' ? round(v) : v;
  }
  return node;
}

const round = (v) => Math.round(v * 1e5) / 1e5;

// Lee los parámetros de un nodo (venga de código o de un .glb) a unidades internas.
export function readRig(node) {
  const u = node.userData;
  if (!u?.smm_accion) return null;
  const ch = parseChannel(u.smm_canal || 'rot_x');
  const isRot = ch.kind === 'rot';
  const toInt = (v) => (v == null ? undefined : (isRot ? (Number(v) * Math.PI) / 180 : Number(v)) * (ch.sign || 1));
  const p = { accion: String(u.smm_accion), ch };
  for (const k of SIGNED) if (u['smm_' + k] != null) p[k] = ch.kind === 'scale' ? Number(u['smm_' + k]) : toInt(u['smm_' + k]);
  for (const k of ['adelanto', 'ventana', 'asiento', 'decay', 'freq', 'ataque', 'suelta', 'max', 'factor', 'fase']) if (u['smm_' + k] != null) p[k] = Number(u['smm_' + k]);
  p.notas = u.smm_notas != null ? String(u.smm_notas) : '*';
  p.voces = u.smm_voces ? String(u.smm_voces).split(',').map((s) => s.trim()).filter(Boolean) : null;
  p.fuente = u.smm_fuente;
  if (u.smm_modo != null) p.modo = String(u.smm_modo);
  if (u.smm_objetivos) {
    p.objetivos = new Map(String(u.smm_objetivos).split(';').filter(Boolean).map((s) => {
      const [n, x] = s.split(':');
      return [Number(n), toInt(x)];
    }));
  }
  if (u.smm_canal_inclinar) {
    const ti = parseChannel(u.smm_canal_inclinar);
    p.inclinar = { ch: ti, k: (Number(u.smm_inclinar || 0) * Math.PI) / 180 * ti.sign };
  }
  return p;
}

// Notas que acepta un actuador: '*', '62', '60-72', '36,38,40'.
export function noteFilter(spec) {
  const s = String(spec ?? '*').trim();
  if (s === '*' || s === '') return { all: true, test: () => true, list: [] };
  const list = [];
  for (const part of s.split(',')) {
    const m = part.trim().match(/^(\d+)\s*-\s*(\d+)$/);
    if (m) for (let n = +m[1]; n <= +m[2]; n++) list.push(n);
    else if (part.trim()) list.push(Number(part));
  }
  const set = new Set(list);
  return { all: false, test: (n) => set.has(n), list };
}
