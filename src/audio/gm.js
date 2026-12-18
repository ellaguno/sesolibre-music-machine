// Del MIDI al instrumento del banco: por nombre de pista, por programa General MIDI
// o, si el archivo no dice nada, por heurística.

// Secciones que se reparten por registro (una pista de "cuerdas" suena a violines arriba y chelos abajo).
const SPLITS = {
  cuerdas: [[62, 'violines'], [50, 'violas'], [36, 'chelos'], [-1, 'contrabajo']],
  metales: [[58, 'trompeta'], [46, 'corno'], [36, 'trombon'], [-1, 'tuba']],
};
export const splitInstrument = (group, note) => SPLITS[group].find(([lo]) => note >= lo)[1];

// Programa GM → instrumento (o sección) y articulación preferida.
export function fromProgram(p) {
  if (p <= 7) return { inst: 'piano' };
  if (p === 8 || p === 9 || p === 10 || p === 112) return { inst: 'glockenspiel' };
  if (p === 11) return { inst: 'vibrafono' };
  if (p === 12 || p === 114) return { inst: 'marimba' };
  if (p === 13) return { inst: 'xilofono' };
  if (p === 14) return { inst: 'campanas' };
  if (p >= 24 && p <= 31) return { inst: 'guitarra' };
  if (p === 15 || p === 46 || p === 104 || p === 105 || p === 106 || p === 107) return { inst: 'arpa' };
  if (p >= 32 && p <= 39) return { inst: 'contrabajo', art: 'pizz' };
  if (p === 40) return { inst: 'violin' };
  if (p === 41) return { inst: 'violas' };
  if (p === 42) return { inst: 'chelos' };
  if (p === 43) return { inst: 'contrabajo' };
  if (p === 44) return { group: 'cuerdas', art: 'trem' };
  if (p === 45) return { group: 'cuerdas', art: 'pizz' };
  if (p === 47) return { perc: 'timbal' };
  if (p >= 48 && p <= 55) return { group: 'cuerdas' };
  if (p === 56) return { inst: 'trompeta' };
  if (p === 57) return { inst: 'trombon' };
  if (p === 58) return { inst: 'tuba' };
  if (p === 59) return { inst: 'trompeta', art: 'sordina' };
  if (p === 60) return { inst: 'corno' };
  if (p >= 61 && p <= 63) return { group: 'metales' };
  if (p >= 64 && p <= 67) return { inst: 'clarinete' };
  if (p === 68 || p === 69) return { inst: 'oboe' };
  if (p === 70) return { inst: 'fagot' };
  if (p === 71) return { inst: 'clarinete' };
  if (p === 72) return { inst: 'flautin' };
  if (p >= 73 && p <= 79) return { inst: 'flauta' };
  if (p === 113) return { perc: 'cencerro' };
  if (p === 115) return { perc: 'claves' };
  if (p === 116) return { perc: 'bombo_orq' };
  if (p === 117 || p === 118) return { perc: 'tom_grave' };
  if (p === 119) return { perc: 'suspendido' };
  if (p === 123) return { inst: 'ave_blackbird' };
  return { group: 'cuerdas' }; // sintetizadores y demás: colchón de cuerdas
}

// Nombre de pista → instrumento (en español o inglés).
const NAMES = [
  [/mirlo|blackbird/i, 'ave_blackbird'], [/verder[oó]n|greenfinch/i, 'ave_greenfinch'], [/mosquitero|warbler/i, 'ave_willow_warbler'],
  [/campanero|bellbird/i, 'ave_bellbird'], [/pita|pitta/i, 'ave_pitta'], [/chotacabras|nightjar/i, 'ave_nightjar'],
  [/p[aá]jaro|bird|\bave/i, 'ave_blackbird'],
  [/flaut[ií]n|piccolo/i, 'flautin'], [/flaut|flute/i, 'flauta'], [/oboe/i, 'oboe'], [/clarinet/i, 'clarinete'], [/fagot|bassoon/i, 'fagot'],
  [/trompet|trumpet/i, 'trompeta'], [/corno|horn|trompa/i, 'corno'], [/tromb/i, 'trombon'], [/tuba/i, 'tuba'],
  [/contrabaj|double ?bass|contrabass|\bbajo\b|\bbass\b/i, 'contrabajo'], [/chelo|cello/i, 'chelos'], [/viola/i, 'violas'], [/viol[ií]nes|violins/i, 'violines'], [/viol[ií]n/i, 'violin'],
  [/guitarr?a|guitar/i, 'guitarra'],
  [/arpa|harp/i, 'arpa'], [/piano|teclado|keyboard/i, 'piano'], [/marimba/i, 'marimba'], [/xil[oó]f|xylo/i, 'xilofono'], [/glock|celest/i, 'glockenspiel'],
  [/vibr[aá]f|vibes|vibraphone/i, 'vibrafono'], [/campana|bells/i, 'campanas'],
];

export function resolvePart(part) {
  if (part.drums) return { drums: true };
  for (const [re, inst] of NAMES) if (re.test(part.name || '')) {
    const r = { inst };
    const byProg = part.program != null ? fromProgram(part.program) : null;
    if (byProg?.inst === inst && byProg.art) r.art = byProg.art;
    if (/pizz/i.test(part.name)) r.art = 'pizz';
    if (/tr[eé]m/i.test(part.name)) r.art = 'trem';
    if (/cuerdas|strings/i.test(part.name)) return { group: 'cuerdas', art: r.art };
    return r;
  }
  if (/cuerdas|strings/i.test(part.name || '')) return { group: 'cuerdas', art: /pizz/i.test(part.name) ? 'pizz' : undefined };
  if (/metales|brass/i.test(part.name || '')) return { group: 'metales' };
  if (part.program != null) return fromProgram(part.program);
  return null; // sin datos: decide la heurística
}

// Articulación según la duración de la nota.
export function chooseArt(bank, inst, preferred, dur, beat) {
  const arts = bank.arts(inst);
  if (preferred && arts.includes(preferred)) return preferred;
  if (arts.includes('sus') && arts.includes('stac')) return dur < Math.min(0.28, beat * 0.45) ? 'stac' : 'sus';
  return arts.includes('sus') ? 'sus' : arts[0];
}

// Ubicación en el panorama, como una orquesta vista desde el público.
const PAN = {
  violines: -0.55, violin: -0.35, violas: -0.15, chelos: 0.3, contrabajo: 0.5, arpa: -0.65,
  flauta: -0.1, flautin: -0.1, oboe: 0.08, clarinete: -0.18, fagot: 0.15,
  trompeta: 0.25, corno: -0.3, trombon: 0.4, tuba: 0.5, piano: 0, guitarra: 0.2, campanas: 0.2, glockenspiel: -0.25, vibrafono: 0.1, xilofono: -0.2,
};
export const panOf = (inst) => PAN[inst] ?? (inst.startsWith('ave_') ? -0.6 : 0);

// Cuánta reverberación recibe cada familia (más sala para cuerdas y aves, menos para percusión).
export function sendOf(family) {
  return { cuerdas: 0.32, metales: 0.26, maderas: 0.28, aves: 0.45, percusion: 0.15, percusion_afinada: 0.2, teclado: 0.22, mecanica: 0.1 }[family] ?? 0.2;
}

// Percusión General MIDI (canal 10) → pieza del banco. Bombo y hi-hat siguen sintetizados.
export const GM_DRUMS = {
  37: 'claves', 38: 'caja', 40: 'caja', 39: 'caja_suave',
  41: 'tom_grave', 43: 'tom_grave', 45: 'tom_grave', 47: 'tom_agudo', 48: 'tom_agudo', 50: 'tom_agudo',
  49: 'platillo', 52: 'platillo', 57: 'platillo', 51: 'suspendido', 53: 'suspendido', 55: 'suspendido', 59: 'suspendido',
  54: 'pandero', 56: 'cencerro', 60: 'quinto', 61: 'quinto', 62: 'conga', 63: 'conga', 64: 'tumba',
  75: 'claves', 76: 'claves', 77: 'claves', 80: 'triangulo', 81: 'triangulo',
};
