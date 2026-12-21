// Modelo de la máquina de campanas tubulares, hecho con Sculta (https://github.com/wrong-nebula/sculta,
// GPL-3.0: se usa como herramienta externa; el .glb que produce es nuestro).
//   npm run modelo:campanas        → modelos/campanas.sculta y public/modelos/campanas.glb
// Requiere sculta: SCULTA=/ruta/a/sculta.mjs, o lo baja npx (paquete sculta-3d).
// Las medidas salen de src/machines/campanas-layout.js, el mismo archivo con que el visor
// arma los pivotes; los nombres de las piezas dicen qué se mueve (ver campanas.js).
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as C from '../src/machines/campanas-layout.js';

const root = resolve(import.meta.dirname, '..');
const f = (v) => +v.toFixed(4);
const P = (...a) => `(${a.map(f).join(', ')})`;
const MAT = {
  acero: 'mat("acero", color=(0.83, 0.85, 0.88), metallic=1, roughness=0.24)',
  laton: 'mat("laton", color=(0.86, 0.64, 0.32), metallic=1, roughness=0.3)',
  oscuro: 'mat("acero_oscuro", color=(0.11, 0.11, 0.12), metallic=0.8, roughness=0.45)',
  cuero: 'mat("cuero", color=(0.72, 0.58, 0.4), metallic=0, roughness=0.75)',
};
const L = [];
const part = (name, expr, mat) => L.push(`Campanas_${name} = ${expr}\n  | smooth(35)\n  | ${MAT[mat]}`);

// ---------- Estructura
const FX = C.FRAME_X, YM = (C.AXLE_Y.front + C.AXLE_Y.back) / 2;
const TOPZ = C.RAIL_Z.back + 0.05;
for (const sx of [-1, 1]) {
  const x = sx * FX, s = sx < 0 ? 'izq' : 'der';
  part(`pie_${s}`, `box(0.11, 0.72, 0.05) | bevel(vertical, 0.012) | move${P(x, YM, 0.025)}`, 'oscuro');
  part(`poste_${s}`, `box(0.05, 0.05, ${f(TOPZ - 0.05)}) | bevel(vertical, 0.006) | move${P(x, YM, 0.05 + (TOPZ - 0.05) / 2)}`, 'oscuro');
  // Ménsulas que sostienen rieles y ejes
  for (const [y, z] of [[0, C.RAIL_Z.front], [C.Y_BACK, C.RAIL_Z.back], [C.AXLE_Y.front, C.TOP_FRONT - 0.045], [C.AXLE_Y.back, C.TOP_BACK - 0.045]]) {
    const len = Math.abs(y - YM) + 0.03;
    L.push(`Campanas_mensula_${s}_${L.length} = box(0.03, ${f(len)}, 0.03) | move${P(x, (y + YM) / 2, z)} | ${MAT.oscuro}`);
  }
  part(`perilla_${s}`, `sphere(0.03, segs=24, rings=12) | move${P(x, YM, TOPZ + 0.02)}`, 'laton');
}
const RL = 2 * FX + 0.06;
part('riel_frente', `cyl(0.011, ${f(RL)}, segs=24, axis=x) | move${P(0, 0, C.RAIL_Z.front)}`, 'acero');
part('riel_fondo', `cyl(0.011, ${f(RL)}, segs=24, axis=x) | move${P(0, C.Y_BACK, C.RAIL_Z.back)}`, 'acero');
part('eje_frente', `cyl(0.005, ${f(RL)}, segs=16, axis=x) | move${P(0, C.AXLE_Y.front, C.TOP_FRONT - 0.045)}`, 'acero');
part('eje_fondo', `cyl(0.005, ${f(RL)}, segs=16, axis=x) | move${P(0, C.AXLE_Y.back, C.TOP_BACK - 0.045)}`, 'acero');
part('travesano', `cyl(0.014, ${f(2 * FX)}, segs=20, axis=x) | move${P(0, YM, 0.32)}`, 'oscuro');

// ---------- Tubos y martillos
for (const n of C.notes()) {
  const t = C.tube(n);
  // Tubo, tapa, collar y argolla cuelgan juntos (vaivén)
  part(`tubo_${n}`, `pipe(${C.R}, ${C.RI}, ${f(t.L)}, segs=28) | move${P(t.x, t.y, t.top - t.L / 2)}`, 'acero');
  part(`tapa_${n}`, `revolve([(0, 0), (${C.R + 0.0005}, 0), (${C.R + 0.0005}, 0.004), (0.017, 0.008), (0.006, 0.0095), (0, 0.0095)], segs=28) | move${P(t.x, t.y, t.top)}`, 'acero');
  part(`collar_${n}`, `pipe(0.0235, 0.0188, 0.026, segs=28) | move${P(t.x, t.y, t.strikeZ)}`, 'laton');
  part(`argolla_${n}`, `torus(0.009, 0.0022, segs=24, rings=10) | rot(90, 0, 0) | add(cyl(0.0035, 0.016, segs=12), at=${P(0, 0, -0.016)}) | move${P(...t.hang)}`, 'laton');
  // Gancho fijo del riel a la argolla
  const rz = t.back ? C.RAIL_Z.back : C.RAIL_Z.front;
  const gz0 = t.hang[2] + 0.008;
  part(`gancho_${n}`, `cyl(0.0022, ${f(rz - gz0)}, segs=10) | move${P(t.x, t.y, (gz0 + rz) / 2)}`, 'acero');
  // Martillo: cubo en el eje, brazo y cabeza de cuero
  const ay = t.axle[1], hy = t.headY, z = t.strikeZ;
  part(`cubo_${n}`, `cyl(0.011, 0.022, segs=20, axis=x) | move${P(t.x, ay, z)}`, 'laton');
  part(`brazo_${n}`, `cyl(0.0042, ${f(Math.abs(ay - hy))}, segs=12, axis=y) | move${P(t.x, (ay + hy) / 2, z)}`, 'acero');
  part(`cabeza_${n}`, `cyl(${C.HEAD_R}, ${C.HEAD_W}, segs=24, axis=x) | bevel(outer_rim, 0.0009) | move${P(t.x, hy, z)}`, 'cuero');
  // Solenoide que lo acciona (fijo, sobre el eje)
  part(`solenoide_${n}`, `box(0.032, 0.032, 0.05) | bevel(vertical, 0.004) | add(cyl(0.012, 0.008, segs=20), at=${P(0, 0, 0.029)}) | move${P(t.x, ay + t.side * 0.012, z + 0.038)}`, 'oscuro');
}

const src = join(root, 'modelos/campanas.sculta');
const out = join(root, 'public/modelos/campanas.glb');
mkdirSync(join(root, 'modelos'), { recursive: true });
mkdirSync(join(root, 'public/modelos'), { recursive: true });
writeFileSync(src, `# Máquina de campanas tubulares (generado por tools/sculta-campanas.js; no editar a mano)\n${L.join('\n')}\n`);
const [cmd, pre] = process.env.SCULTA ? ['node', [process.env.SCULTA]] : ['npx', ['-y', 'sculta-3d']];
execFileSync(cmd, [...pre, 'eval', '--strict', '--scene', '--pivot', 'origin', '--out', out, src], { stdio: 'inherit' });
console.log(`\n${out} (${(statSync(out).size / 1024).toFixed(0)} KB)`);
