// Medidas de la máquina de campanas tubulares. Las usan dos lados:
//   tools/sculta-campanas.js  → escribe el modelo en Sculta (modelos/campanas.sculta → .glb)
//   src/machines/campanas.js  → arma los pivotes y el rig sobre ese .glb
// Ejes de Blender/Sculta: X a la derecha, Y hacia el fondo (el público está en −Y), Z arriba. Metros.

export const LO = 60, HI = 77;           // do4 … fa5, 18 tubos, como un juego de orquesta
export const R = 0.019, RI = 0.0165;     // tubo de 38 mm
export const S = 0.088;                  // separación entre naturales
export const Y_BACK = 0.11;              // fila de las alteradas, detrás
export const TOP_FRONT = 2.02, TOP_BACK = 2.13;
export const HEAD_R = 0.017, HEAD_W = 0.036; // cabeza del martillo (cilindro a lo largo de X)
export const ARM = 0.16;                 // del eje del martillo a la cara del tubo

const NAT = [0, 2, 4, 5, 7, 9, 11];
export const isSharp = (n) => !NAT.includes(((n % 12) + 12) % 12);
// Naturales: 11 posiciones en X; cada alterada queda entre sus vecinas.
const naturals = [];
for (let n = LO; n <= HI; n++) if (!isSharp(n)) naturals.push(n);
export const WIDTH = (naturals.length - 1) * S;
export const notes = () => Array.from({ length: HI - LO + 1 }, (_, i) => LO + i);

// Largo: la frecuencia de un tubo libre va con 1/L², así que L ∝ 2^(−n/24).
export const length = (n) => 1.5 * Math.pow(2, (LO - n) / 24);

export function tube(n) {
  const back = isSharp(n);
  const k = naturals.indexOf(back ? n - 1 : n);
  const x = -WIDTH / 2 + k * S + (back ? S / 2 : 0);
  const y = back ? Y_BACK : 0;
  const top = back ? TOP_BACK : TOP_FRONT;
  const L = length(n);
  // Cuelga de una argolla sobre la tapa; ahí está el pivote del vaivén.
  const hang = [x, y, top + 0.03];
  // El martillo pega en el collar, justo bajo la tapa: los de adelante desde el frente,
  // los de atrás desde el fondo.
  const strikeZ = top - 0.045;
  const side = back ? 1 : -1;            // hacia dónde queda el martillo (en Y)
  const headY = y + side * (R + HEAD_R + 0.002);
  const axle = [x, y + side * (R + ARM), strikeZ];
  return { n, back, x, y, top, L, hang, strikeZ, side, headY, axle };
}

export const RAIL_Z = { front: TOP_FRONT + 0.075, back: TOP_BACK + 0.075 };
export const AXLE_Y = { front: -(R + ARM), back: Y_BACK + R + ARM };
export const FRAME_X = WIDTH / 2 + 0.16;
