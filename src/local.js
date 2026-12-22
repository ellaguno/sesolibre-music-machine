// ¿Hay API local (servidor de desarrollo o app de escritorio)? Entonces se escribe directo en
// disco: exportación para Blender, rigs, .blend. En la versión web se descarga un .zip.
export const LOCAL = import.meta.env.DEV || import.meta.env.VITE_LOCAL === '1';
export const DESKTOP = import.meta.env.VITE_LOCAL === '1';
