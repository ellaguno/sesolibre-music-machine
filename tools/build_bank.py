#!/usr/bin/env python3
"""
Arma el banco de sonidos del visor a partir de las muestras crudas.

  python3 tools/build_bank.py            # todo
  python3 tools/build_bank.py violines   # solo algunos instrumentos (por id)

Fuentes (no se copian al repositorio; solo el resultado procesado):
  samples/vsco2-ce/                              VSCO-2 Community Edition (CC0)
  ../sesolibre-music/assets/audio/raw/vsco-256/  VSCO 256-Sample Pack (dominio público de facto)
  ../sesolibre-sonidos/assets/audio/             piano Salamander (CC-BY 3.0), aves de xeno-canto (CC-BY 4.0)
  samples/guitarra-martin/                      guitarra Martin HD28 del Discord SFZ GM Bank (CC0); ver README
  ../sesolibre-music/assets/audio/events/        crujidos (freesound 818587, CC-BY 4.0)

Salida: public/banco/<instrumento>/<articulación>/*.ogg, public/banco/banco.json y docs/INVENTARIO.md.
Cada muestra: recorte de silencio, fundido final, 48 kHz estéreo, Opus. El nivel se iguala por
articulación tomando la capa más fuerte como referencia, así las dinámicas grabadas se conservan.
"""
import os, re, sys, json, glob, subprocess, tomllib
from concurrent.futures import ThreadPoolExecutor
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROY = os.path.dirname(ROOT)
SR = 48000
OUT = os.path.join(ROOT, "public", "banco")
V2 = os.path.join(ROOT, "samples", "vsco2-ce")
V256 = os.path.join(PROY, "sesolibre-music", "assets", "audio", "raw", "vsco-256")
SON = os.path.join(PROY, "sesolibre-sonidos", "assets")
MUS = os.path.join(PROY, "sesolibre-music", "assets")

SOURCES = {
    "vsco2ce": {"name": "VSCO-2 Community Edition", "author": "Versilian Studios (Sam Gossner)", "license": "CC0-1.0", "url": "https://github.com/sgossner/VSCO-2-CE"},
    "vsco256": {"name": "VSCO 256-Sample Pack", "author": "Versilian Studios", "license": "Dominio público de facto (crédito solicitado, no exigido)", "url": "https://vis.versilstudios.net/"},
    "salamander": {"name": "Salamander Grand Piano V3", "author": "Alexander Holm", "license": "CC-BY-3.0", "url": "https://archive.org/details/SalamanderGrandPianoV3"},
    "martin": {"name": "Acoustic Guitar (steel) — Martin HD28, Discord SFZ GM Bank", "author": "Jeff Learman", "license": "CC0-1.0", "url": "https://github.com/sfzinstruments/Discord-SFZ-GM-Bank"},
    "creak": {"name": "Ship creaking sound design", "author": "designerschoice (Nicholas Judy)", "license": "CC-BY-4.0", "url": "https://freesound.org/s/818587/"},
}

# ---------------------------------------------------------------- nombres de archivo
PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
DYN = {"ppp": 1, "pp": 2, "p": 3, "mp": 4, "mf": 5, "f": 6, "ff": 7, "fff": 8, "soft": 3, "medium": 5, "loud": 7}

def parse_name(fname):
    """Nota MIDI, capa de intensidad y repetición a partir del nombre VSCO.
    VSCO nombra una octava abajo de la convención científica (su C3 es el Do central)."""
    base = os.path.splitext(os.path.basename(fname))[0]
    toks = re.split(r"[_\-\s]+", base)
    note = vel = rr = None
    for i, t in enumerate(toks):
        m = re.fullmatch(r"([A-Ga-g])(#|b)?(-?\d)", t)
        if m and note is None:
            n = PC[m.group(1).upper()] + (1 if m.group(2) == "#" else -1 if m.group(2) == "b" else 0)
            note = (int(m.group(3)) + 2) * 12 + n
            continue
        m = re.fullmatch(r"v(\d+)", t, re.I)
        if m: vel = int(m.group(1)); continue
        m = re.fullmatch(r"rr(\d+)", t, re.I)
        if m: rr = int(m.group(1)); continue
        if t.lower() in DYN and vel is None: vel = DYN[t.lower()]; continue
        if re.fullmatch(r"\d{1,2}", t) and i == len(toks) - 1 and rr is None: rr = int(t)
    return note, vel or 1, rr or 1

# ---------------------------------------------------------------- definición de instrumentos
def v2(*parts): return os.path.join(V2, *parts)

# art: (patrón glob, sostenido)
INSTR = {
    # cuerdas
    "violines":   ("Violines", "cuerdas", "vsco2ce", {"sus": (v2("Strings/Violin Section/susVib/*.wav"), True), "stac": (v2("Strings/Violin Section/Spic/*.wav"), False), "pizz": (v2("Strings/Violin Section/Pizz/*.wav"), False), "trem": (v2("Strings/Violin Section/Trem/*.wav"), True)}),
    "violas":     ("Violas", "cuerdas", "vsco2ce", {"sus": (v2("Strings/Viola Section/susvib/*.wav"), True), "stac": (v2("Strings/Viola Section/spic/*.wav"), False), "pizz": (v2("Strings/Viola Section/pizz/*.wav"), False), "trem": (v2("Strings/Viola Section/trem/*.wav"), True)}),
    "chelos":     ("Chelos", "cuerdas", "vsco2ce", {"sus": (v2("Strings/Cello Section/susvib/*.wav"), True), "stac": (v2("Strings/Cello Section/spic/*.wav"), False), "pizz": (v2("Strings/Cello Section/pizzT/*.wav"), False), "trem": (v2("Strings/Cello Section/trem/*.wav"), True)}),
    "contrabajo": ("Contrabajo", "cuerdas", "vsco2ce", {"sus": (v2("Strings/Solo Contrabass/SusVib/*.wav"), True), "stac": (v2("Strings/Solo Contrabass/Spic/*.wav"), False), "pizz": (v2("Strings/Solo Contrabass/Pizz/*.wav"), False), "trem": (v2("Strings/Solo Contrabass/Trem/*.wav"), True)}),
    "violin":     ("Violín solista", "cuerdas", "vsco2ce", {"sus": (v2("Strings/Solo Violin/Arco Vib/*.wav"), True), "stac": (v2("Strings/Solo Violin/spic/*.wav"), False), "pizz": (v2("Strings/Solo Violin/Pizz/*.wav"), False), "trem": (v2("Strings/Solo Violin/Trem/*.wav"), True)}),
    "arpa":       ("Arpa", "cuerdas", "vsco2ce", {"pulso": (v2("Strings/Harp/*.wav"), False)}),
    # metales
    "trompeta":   ("Trompeta", "metales", "vsco2ce", {"sus": (v2("Brass/Trumpet/susvib/*.wav"), True), "stac": (v2("Brass/Trumpet/stac/*.wav"), False), "sordina": (v2("Brass/Trumpet/straightM-sus/*.wav"), True)}),
    "corno":      ("Corno", "metales", "vsco2ce", {"sus": (v2("Brass/F Horn/sus/*.wav"), True), "stac": (v2("Brass/F Horn/stac/*.wav"), False), "sordina": (v2("Brass/F Horn/mute/*.wav"), True)}),
    "trombon":    ("Trombón", "metales", "vsco2ce", {"sus": (v2("Brass/Tenor Trombone/sus/*.wav"), True), "stac": (v2("Brass/Tenor Trombone/stac/*.wav"), False)}),
    "tuba":       ("Tuba", "metales", "vsco2ce", {"sus": (v2("Brass/Tuba/sus/*.wav"), True), "stac": (v2("Brass/Tuba/stac/*.wav"), False)}),
    # maderas
    "flauta":     ("Flauta", "maderas", "vsco2ce", {"sus": (v2("Woodwinds/Flute/susvib/*.wav"), True), "stac": (v2("Woodwinds/Flute/stac/*.wav"), False)}),
    "flautin":    ("Flautín", "maderas", "vsco2ce", {"sus": (v2("Woodwinds/Piccolo/Sus/*.wav"), True), "stac": (v2("Woodwinds/Piccolo/Stac/*.wav"), False)}),
    "oboe":       ("Oboe", "maderas", "vsco2ce", {"sus": (v2("Woodwinds/Oboe/Vib/*.wav"), True), "stac": (v2("Woodwinds/Oboe/Stacc/*.wav"), False)}),
    "clarinete":  ("Clarinete", "maderas", "vsco2ce", {"sus": (v2("Woodwinds/Clarinet/susLong/*.wav"), True), "stac": (v2("Woodwinds/Clarinet/stac/*.wav"), False)}),
    "fagot":      ("Fagot", "maderas", "vsco2ce", {"sus": (v2("Woodwinds/Bassoon/vib/*.wav"), True), "stac": (v2("Woodwinds/Bassoon/stac/*.wav"), False)}),
    # percusión afinada
    "marimba":    ("Marimba", "percusion_afinada", "vsco2ce", {"golpe": (v2("Percussion/Marimba/*.wav"), False)}),
    "xilofono":   ("Xilófono", "percusion_afinada", "vsco2ce", {"golpe": (v2("Percussion/Xylo/*.wav"), False)}),
    "glockenspiel": ("Glockenspiel", "percusion_afinada", "vsco2ce", {"golpe": (v2("Percussion/Glock/*.wav"), False)}),
    "vibrafono":  ("Vibráfono", "percusion_afinada", "vsco256", {"golpe": (os.path.join(V256, "Vibes_soft*.wav"), False)}),
    "campanas":   ("Campanas tubulares", "percusion_afinada", "vsco256", {"golpe": (os.path.join(V256, "TB_hit*.wav"), False)}),
    "piano":      ("Piano", "teclado", "salamander", {"golpe": (os.path.join(SON, "audio/instruments/piano/*.ogg"), False)}),
    # cuerda pulsada
    "guitarra":   ("Guitarra acústica", "cuerda_pulsada", "martin", {"pulso": (os.path.join(ROOT, "samples/guitarra-martin/MartinGM2_*.wav"), False)}),
}

# Percusión sin altura: (instrumento, articulación) → patrón. La "nota" es la pieza.
PERC = {
    "bombo_orq":  ("Bombo de concierto", v2("Percussion/BDrumNewhit_*.wav")),
    "caja":       ("Caja", v2("Percussion/Snare2-HitSN_*.wav")),
    "caja_suave": ("Caja sin bordonera", v2("Percussion/Snare2-HitNS_*.wav")),
    "caja_redoble": ("Redoble de caja", v2("Percussion/Snare2-rollSN_*.wav")),
    "platillo":   ("Platillo de choque", v2("Percussion/cymbal-crash1_*.wav")),
    "suspendido": ("Platillo suspendido", v2("Percussion/susCymb1-hitstick_*.wav")),
    "tom_grave":  ("Tom grave", os.path.join(V256, "TomL_HitS*.wav")),
    "tom_agudo":  ("Tom agudo", os.path.join(V256, "TomH_HitS*.wav")),
    "pandero":    ("Pandero", v2("Percussion/Tamb1-Hit_*.wav")),
    "triangulo":  ("Triángulo", v2("Percussion/Triangle3-HitM_*.wav")),
    "cencerro":   ("Cencerro", v2("Percussion/Cowbell1_Hit_*.wav")),
    "claves":     ("Claves", v2("Percussion/Claves1_Hit_*.wav")),
    "conga":      ("Conga", v2("Percussion/Conga-HitN_*.wav")),
    "quinto":     ("Quinto", v2("Percussion/Quinto-HitN_*.wav")),
    "tumba":      ("Tumba", v2("Percussion/Tumba-HitN_*.wav")),
    "yunque":     ("Yunque", v2("Percussion/Anvil_Hit1_*.wav")),
    "gong":       ("Gong", v2("Percussion/gongHit_*.wav")),
    "timbal":     ("Timbal", v2("Percussion/Timpani/Timpani1_Hit_*.wav")),
}

# ---------------------------------------------------------------- audio
def decode(path):
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"], capture_output=True, check=True)
    return np.frombuffer(r.stdout, dtype=np.float32).reshape(-1, 2).copy()

def encode(x, path, bitrate="112k"):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "libopus", "-b:a", bitrate, "-vbr", "on", path],
                   input=np.ascontiguousarray(x, dtype=np.float32).tobytes(), check=True)

def trim(x, max_s):
    env = np.abs(x).max(axis=1)
    peak = env.max() + 1e-12
    on = np.flatnonzero(env > peak * 0.004)
    start = max(0, on[0] - int(0.002 * SR)) if len(on) else 0
    tail = np.flatnonzero(env > peak * 0.0007)
    end = min(len(x), (tail[-1] if len(tail) else len(x)) + int(0.03 * SR), start + int(max_s * SR))
    y = x[start:end].copy()
    f = min(len(y), int(0.04 * SR))
    y[-f:] *= np.linspace(1, 0, f)[:, None] ** 2
    return y

def loudness_db(x):
    m = x.mean(axis=1)
    w = int(0.4 * SR)
    if len(m) <= w: return 20 * np.log10(np.sqrt((m ** 2).mean()) + 1e-12)
    c = np.concatenate([[0], np.cumsum(m ** 2)])
    rms = np.sqrt((c[w:] - c[:-w]) / w)
    return 20 * np.log10(rms.max() + 1e-12)

def pitch_midi(x, sustain):
    """Altura aproximada por autocorrelación (solo para verificar y afinar finamente)."""
    m = x.mean(axis=1)
    a = int(0.06 * SR) if not sustain else len(m) // 4
    seg = m[a:a + 8192]
    if len(seg) < 4096: return None
    seg = seg * np.hanning(len(seg))
    f = np.fft.rfft(seg, 2 * len(seg))
    ac = np.fft.irfft(f * np.conj(f))[: len(seg)]
    lo, hi = int(SR / 4500), int(SR / 25)
    if ac[0] <= 0 or hi >= len(ac): return None
    i = lo + int(np.argmax(ac[lo:hi]))
    if ac[i] < 0.3 * ac[0] or i <= lo or i >= hi - 1: return None
    p = i + 0.5 * (ac[i - 1] - ac[i + 1]) / (ac[i - 1] - 2 * ac[i] + ac[i + 1])
    return 69 + 12 * np.log2(SR / p / 440)

# ---------------------------------------------------------------- proceso
def process_set(inst_id, art, files, sustain, pitched, source, max_s, names=None):
    items = []
    for f in sorted(files):
        note, vel, rr = parse_name(f)
        if names: note = names(f)
        if pitched and note is None:
            print(f"  ! sin nota: {os.path.basename(f)}"); continue
        items.append({"src": f, "note": note if note is not None else 0, "vel": vel, "rr": rr})
    if not items: return None
    # capas: índices densos por intensidad
    vels = sorted({i["vel"] for i in items})
    for i in items: i["layer"] = vels.index(i["vel"])

    def load(it):
        x = trim(decode(it["src"]), max_s)
        it["x"] = x
        it["db"] = loudness_db(x)
        it["peak"] = float(np.abs(x).max())
        it["pitch"] = pitch_midi(x, sustain) if pitched else None
        return it
    with ThreadPoolExecutor(8) as ex: items = list(ex.map(load, items))

    top = [i["db"] for i in items if i["layer"] == len(vels) - 1]
    gain_db = -16.0 - float(np.median(top))
    zones, warns = [], []
    for it in items:
        g = 10 ** (gain_db / 20)
        if it["peak"] * g > 0.98: g = 0.98 / it["peak"]
        tune = 0.0
        if it["pitch"] is not None:
            d = it["pitch"] - it["note"]
            dm = (d + 6) % 12 - 6  # error dentro de la octava
            if abs(dm) > 0.6: warns.append(f"{os.path.basename(it['src'])}: nombre {it['note']}, se oye ~{it['pitch']:.1f}")
            elif abs(dm) < 0.5: tune = int(max(-30, min(30, round(-dm * 100))))  # centésimas para corregir
        rel = f"{inst_id}/{art}/{it['note']}_{it['layer']}_{it['rr']}.ogg"
        encode(it["x"] * g, os.path.join(OUT, rel))
        zones.append([it["note"], it["layer"], it["rr"], rel, tune, round(len(it["x"]) / SR, 2)])
    notes = [z[0] for z in zones]
    return {"sustain": sustain, "layers": len(vels), "range": [min(notes), max(notes)], "zones": sorted(zones), "warnings": warns, "source": source}

# ---------------------------------------------------------------- aves y mecánica
def bird_calls(path, max_calls=10, strict=True):
    x = decode(path)
    m = np.abs(x.mean(axis=1))
    w = int(0.01 * SR)
    env = np.sqrt(np.convolve(m ** 2, np.ones(w) / w, mode="same"))
    floor = np.percentile(env, 30)
    thr = max(floor * 5, env.max() * 0.05) if strict else max(floor * 2.5, env.max() * 0.02)
    above = env > thr
    segs, i, n = [], 0, len(env)
    gap = int(0.12 * SR)
    while i < n:
        if above[i]:
            j = i
            last = i
            while j < n and (above[j] or j - last < gap):
                if above[j]: last = j
                j += 1
            segs.append((i, last))
            i = j
        else: i += 1
    calls = []
    for a, b in segs:
        dur = (b - a) / SR
        if dur < 0.12 or dur > (2.8 if strict else 4.0): continue
        a2, b2 = max(0, a - int(0.03 * SR)), min(n, b + int(0.08 * SR))
        y = x[a2:b2].copy()
        f = int(0.02 * SR); y[:f] *= np.linspace(0, 1, f)[:, None]; y[-f:] *= np.linspace(1, 0, f)[:, None]
        # altura: mediana de la frecuencia pico por ventanas con energía
        mono, freqs = y.mean(axis=1), []
        for k in range(0, len(mono) - 2048, 1024):
            s = np.abs(np.fft.rfft(mono[k:k + 2048] * np.hanning(2048)))
            if s.max() > 0: freqs.append(np.argmax(s[20:]) + 20)
        if not freqs: continue
        hz = np.median(freqs) * SR / 2048
        calls.append((float(env[a:b].max()), y, 69 + 12 * np.log2(hz / 440)))
    calls.sort(key=lambda c: -c[0])
    return calls[:max_calls]

def build_birds(manifest):
    son = tomllib.load(open(os.path.join(SON, "manifest.toml"), "rb"))
    species = {"blackbird": "Mirlo", "greenfinch": "Verderón", "willow_warbler": "Mosquitero", "bellbird": "Campanero", "pitta": "Pita", "nightjar": "Chotacabras"}
    for key, nombre in species.items():
        path = os.path.join(SON, "audio", "ambience", f"{key}.ogg")
        if not os.path.exists(path): continue
        asset = next((a for a in son.get("asset", []) if a.get("path", "").endswith(f"{key}.ogg")), {})
        src_id = f"xc_{key}"
        SOURCES[src_id] = {"name": f"{nombre} ({asset.get('source', 'xeno-canto')})", "author": asset.get("author", "?"), "license": asset.get("license", "CC-BY-4.0"), "url": asset.get("source", "")}
        calls = bird_calls(path)
        if len(calls) < 3: calls = bird_calls(path, strict=False)
        if not calls:
            print(f"  {nombre}: sin llamadas aisladas, se omite"); continue
        zones = []
        for k, (_, y, midi) in enumerate(calls):
            g = 10 ** ((-16.0 - loudness_db(y)) / 20)
            g = min(g, 0.98 / (np.abs(y).max() + 1e-9))
            rel = f"ave_{key}/canto/{k}.ogg"
            encode(y * g, os.path.join(OUT, rel))
            # Las aves cantan 2–3 octavas arriba de la música: la "nota" de cada llamada se baja dos octavas.
            zones.append([int(round(midi)) - 24, 0, k + 1, rel, 0, round(len(y) / SR, 2)])
        manifest["instruments"][f"ave_{key}"] = {"name": nombre, "family": "aves", "arts": {"canto": {"sustain": False, "layers": 1, "range": [min(z[0] for z in zones), max(z[0] for z in zones)], "zones": sorted(zones), "warnings": [], "source": src_id}}}
        print(f"  {nombre}: {len(zones)} llamadas, notas {sorted(z[0] for z in zones)}")

def build_mech(manifest):
    files = sorted(glob.glob(os.path.join(MUS, "audio", "events", "creak_*.ogg")))
    zones = []
    for k, f in enumerate(files):
        y = trim(decode(f), 3)
        g = min(10 ** ((-20.0 - loudness_db(y)) / 20), 0.98 / (np.abs(y).max() + 1e-9))
        rel = f"mecanica/crujido/{k}.ogg"
        encode(y * g, os.path.join(OUT, rel))
        zones.append([60, 0, k + 1, rel, 0, round(len(y) / SR, 2)])
    if zones:
        manifest["instruments"]["mecanica"] = {"name": "Mecánica", "family": "mecanica", "arts": {"crujido": {"sustain": False, "layers": 1, "range": [60, 60], "zones": zones, "warnings": [], "source": "creak"}}}

# ---------------------------------------------------------------- principal
def main():
    only = set(sys.argv[1:])
    path_json = os.path.join(OUT, "banco.json")
    manifest = json.load(open(path_json)) if (only and os.path.exists(path_json)) else {"version": 1, "sampleRate": SR, "instruments": {}}
    for iid, (name, family, src, arts) in INSTR.items():
        if only and iid not in only: continue
        print(f"{name}")
        entry = {"name": name, "family": family, "arts": {}}
        for art, (pattern, sustain) in arts.items():
            files = glob.glob(pattern)
            if not files: print(f"  - {art}: sin archivos ({pattern})"); continue
            if iid == "piano":  # ya procesado: el nombre es la nota MIDI
                r = process_set(iid, art, files, sustain, True, src, 8, names=lambda f: int(os.path.splitext(os.path.basename(f))[0]))
            elif iid == "guitarra":  # MartinGM2_040__E2_1.wav: el segundo campo es la nota MIDI
                r = process_set(iid, art, files, sustain, True, src, 7, names=lambda f: int(os.path.basename(f).split("_")[1]))
            else:
                r = process_set(iid, art, files, sustain, True, src, 9 if sustain else 5)
            if r:
                entry["arts"][art] = r
                print(f"  {art}: {len(r['zones'])} muestras, {r['layers']} capas, {r['range']}" + (f", {len(r['warnings'])} avisos" if r["warnings"] else ""))
        if entry["arts"]: manifest["instruments"][iid] = entry
    if not only or "percusion" in only:
        print("Percusión")
        entry = {"name": "Percusión", "family": "percusion", "arts": {}}
        for pid, (name, pattern) in PERC.items():
            files = glob.glob(pattern)
            if not files: print(f"  - {pid}: sin archivos"); continue
            r = process_set("percusion", pid, files, False, False, "vsco256" if V256 in pattern else "vsco2ce", 6)
            r["name"] = name
            r["pitchless"] = True
            entry["arts"][pid] = r
            print(f"  {name}: {len(r['zones'])} muestras, {r['layers']} capas")
        manifest["instruments"]["percusion"] = entry
    if not only or "aves" in only:
        print("Aves"); build_birds(manifest)
    if not only or "mecanica" in only:
        build_mech(manifest)
    manifest["sources"] = {**manifest.get("sources", {}), **SOURCES}  # en reconstrucciones parciales conserva las demás
    os.makedirs(OUT, exist_ok=True)
    json.dump(manifest, open(path_json, "w"), ensure_ascii=False, indent=1)
    write_inventory(manifest)

def write_inventory(m):
    lines = ["# Inventario del banco de sonidos", "", "Generado por `tools/build_bank.py`. Notas en MIDI (60 = Do central).", ""]
    fams = {}
    for iid, inst in m["instruments"].items(): fams.setdefault(inst["family"], []).append((iid, inst))
    total, size = 0, 0
    for fam, insts in fams.items():
        lines += [f"## {fam.replace('_', ' ').capitalize()}", "", "| Instrumento | Articulación | Muestras | Capas | Rango | Fuente |", "|---|---|---|---|---|---|"]
        for iid, inst in insts:
            for art, a in inst["arts"].items():
                total += len(a["zones"])
                for z in a["zones"]:
                    p = os.path.join(OUT, z[3])
                    if os.path.exists(p): size += os.path.getsize(p)
                lines.append(f"| {inst['name']} (`{iid}`) | {a.get('name', art)} | {len(a['zones'])} | {a['layers']} | {a['range'][0]}–{a['range'][1]} | {m['sources'][a['source']]['name']} |")
        lines.append("")
    warns = [(iid, art, w) for iid, inst in m["instruments"].items() for art, a in inst["arts"].items() for w in a["warnings"]]
    if warns:
        lines += ["## Avisos de afinación", "", "Muestras cuya altura medida no coincide con su nombre (puede ser un error de la medición).", ""]
        lines += [f"- `{iid}/{art}`: {w}" for iid, art, w in warns]
        lines.append("")
    lines += ["## Fuentes y licencias", "", "| Fuente | Autor | Licencia |", "|---|---|---|"]
    lines += [f"| [{s['name']}]({s['url']}) | {s['author']} | {s['license']} |" for s in m["sources"].values()]
    lines += ["", f"**Total:** {total} muestras, {size / 1e6:.0f} MB en Opus.", ""]
    os.makedirs(os.path.join(ROOT, "docs"), exist_ok=True)
    open(os.path.join(ROOT, "docs", "INVENTARIO.md"), "w").write("\n".join(lines))
    print(f"\n{total} muestras, {size / 1e6:.0f} MB → public/banco/ · docs/INVENTARIO.md")

if __name__ == "__main__":
    main()
