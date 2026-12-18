// Banco de muestras (public/banco/banco.json, armado por tools/build_bank.py).
// La elección de muestra es determinista: misma partitura → mismas muestras,
// así el WAV exportado suena idéntico a lo que se oye en vivo.

export class Bank {
  constructor(base = `${import.meta.env.BASE_URL}banco/`) {
    this.base = base;
    this.data = null;
    this.buffers = new Map();
    this.rr = new Map();
    this.decoder = null;
  }

  async load() {
    try {
      const r = await fetch(this.base + 'banco.json');
      if (!r.ok) throw new Error(r.status);
      this.data = await r.json();
    } catch {
      console.warn('Sin banco de muestras: se usa el banco sintético. Corre python3 tools/build_bank.py');
      this.data = null;
    }
    return this;
  }

  get ok() { return !!this.data; }
  has(inst, art) { return !!this.data?.instruments[inst]?.arts[art]; }
  arts(inst) { return Object.keys(this.data?.instruments[inst]?.arts || {}); }
  instrument(inst) { return this.data?.instruments[inst]; }

  resetRoundRobin() { this.rr.clear(); }

  /**
   * Elige la muestra para una nota: la zona de altura más cercana, la capa de intensidad
   * según la velocidad y la siguiente repetición (round robin). Devuelve archivo y velocidad de reproducción.
   */
  pick(inst, art, note, vel) {
    const a = this.data?.instruments[inst]?.arts[art];
    if (!a) return null;
    const zones = a.zones; // [nota, capa, rr, archivo, afinación, duración]
    const pitchless = a.pitchless ?? inst === 'percusion';
    let best = Infinity;
    for (const z of zones) best = Math.min(best, Math.abs(z[0] - note));
    // Entre las raíces a la misma distancia, preferir la de abajo (subir de tono suena mejor que bajar en cuerdas)
    const roots = [...new Set(zones.filter((z) => Math.abs(z[0] - note) === best).map((z) => z[0]))].sort((x, y) => x - y);
    const root = pitchless ? zones[0][0] : roots[0];
    const atRoot = pitchless ? zones : zones.filter((z) => z[0] === root);
    const layers = [...new Set(atRoot.map((z) => z[1]))].sort((x, y) => x - y);
    const want = Math.min(a.layers - 1, Math.floor(Math.max(0, Math.min(0.999, vel)) * a.layers));
    const layer = layers.reduce((p, c) => (Math.abs(c - want) < Math.abs(p - want) ? c : p), layers[0]);
    const cands = atRoot.filter((z) => z[1] === layer);
    const key = `${inst}/${art}/${root}/${layer}`;
    const k = this.rr.get(key) || 0;
    this.rr.set(key, k + 1);
    const z = cands[k % cands.length];
    let semis = pitchless ? 0 : note - z[0] + z[4] / 100;
    // Las aves solo se afinan un poco: más allá suena a ardilla o a cinta lenta.
    if (inst.startsWith('ave_')) semis = Math.max(-4, Math.min(4, semis));
    // Compensa el volumen entre capas: dentro de la capa, la velocidad aún modula un poco.
    const layerSpan = 1 / a.layers;
    const within = a.layers > 1 ? (vel - layer * layerSpan) / layerSpan : vel;
    const gain = a.layers > 1 ? 0.75 + 0.35 * Math.max(0, Math.min(1, within)) : Math.pow(vel, 1.3);
    return { file: z[3], rate: Math.pow(2, semis / 12), gain, length: z[5], sustain: a.sustain };
  }

  // Decodifica las muestras pedidas (en paralelo, con caché).
  async ensure(files, onProgress) {
    const need = [...new Set(files)].filter((f) => !this.buffers.has(f));
    if (!need.length) return;
    this.decoder ||= new OfflineAudioContext(2, 1, 48000);
    let done = 0;
    const work = need.map(async (f) => {
      const res = await fetch(this.base + f);
      const buf = await this.decoder.decodeAudioData(await res.arrayBuffer());
      this.buffers.set(f, buf);
      done++;
      if (done % 10 === 0 || done === need.length) onProgress?.(`Cargando sonidos… ${done}/${need.length}`);
    });
    await Promise.all(work);
  }

  // Fuentes de las muestras que realmente usa una obra (para los créditos del video).
  creditsFor(files) {
    if (!this.data) return [];
    const used = new Set(files);
    const ids = new Set();
    for (const inst of Object.values(this.data.instruments)) {
      for (const a of Object.values(inst.arts)) if (a.zones.some((z) => used.has(z[3]))) ids.add(a.source);
    }
    return [...ids].map((id) => this.data.sources[id]);
  }
}
