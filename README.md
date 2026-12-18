# SesoLibre · Music Machine

Máquinas musicales animadas a partir de una partitura MIDI. El proyecto tiene dos caras:

- **Visor / diseñador en tiempo real** (Three.js): carga un MIDI, lo toca con sonido sintetizado y muestra las máquinas tocándolo. Puedes mover la cámara libre o ver la "cámara de cine".
- **Render final en Blender**: el visor exporta la escena animada (GLB) y el audio (WAV). Un script de Blender la renderiza con EEVEE o Cycles, en tu máquina o en una granja.

## Uso rápido

```bash
npm install
npm run dev          # http://localhost:5178
```

- **Espacio** toca o pausa. Haz clic o arrastra sobre la partitura para saltar.
- Arrastra un `.mid` a la ventana para cargar otra obra, o una imagen para proyectarla en el ciclorama.
- **Exportar para Blender** escribe `export/<obra>/escena.glb`, `audio.wav` y `meta.json`.

Para renderizar:

```bash
# vista previa de un frame
blender -b -P blender/render.py -- --dir export/Engranajes --still 300 --res 1280x720
# video completo (frames PNG reanudables + MP4 con audio vía ffmpeg)
blender -b -P blender/render.py -- --dir export/Engranajes --engine cycles --samples 128
# .blend empaquetado para granja de render (incluye el audio en el secuenciador)
blender -b -P blender/render.py -- --dir export/Engranajes --engine cycles --save-blend
```

Opciones: `--engine eevee|cycles`, `--res 1920x1080`, `--samples N`, `--frames A-B`, `--hdri archivo.hdr`, `--out carpeta`, `--no-video`.

## Cómo está hecho

```
MIDI → src/core/midi.js (notas en segundos, con cambios de tempo)
     → src/core/performance.js (asigna pistas a máquinas: canal 10 → batería, la pista más grave → bajo, el resto → marimba)
     → src/instruments/*  (cada máquina: geometría + update(t) como función pura del tiempo)
     → src/audio/*        (banco sintético: el mismo sonido en vivo y en el WAV exportado)
     → src/export/blender.js (hornea la animación a 30 fps en el GLB, con la cámara de cine)
     → blender/render.py
```

La clave es la **anticipación**: como la obra se conoce completa, cada martillo, pistón o carro empieza a moverse antes de la nota (`strikeCurve` en `src/core/motion.js`) y el contacto cae exactamente en el tiempo de la nota. Toda la animación es una función pura de `t`, así que adelantar o retroceder es instantáneo y el render en Blender es idéntico al visor.

### Máquinas actuales

| Máquina | Mecánica | Sonido |
|---|---|---|
| Marimba de levas | Un martillo por barra, en dos ejes; volante en la caja de levas | Síntesis modal (parciales 1 : 3.93 : 9.2) más resonador |
| Bajo de riel | Carro con banda y poleas que viaja a la cuerda, se inclina por inercia y pulsa | Karplus-Strong con posición de pulsado |
| Batería de pistones | Pistones neumáticos (bombo, caja, toms), brazos para hihat y platillo | Síntesis de percusión más siseo neumático antes de cada golpe |

`npm run demo` regenera la obra demo original *Engranajes* (`tools/make-demo.js`).

### Tiempos medidos (Quadro P1000, 1080p)

| Motor | Configuración | Tiempo por frame | Obra demo (1 236 frames) |
|---|---|---|---|
| EEVEE | 64 muestras, desenfoque de movimiento | ~46 s | ~16 h |
| Cycles (OptiX) | 128 muestras, con denoise | ~60 s | ~20 h |

Para piezas largas conviene una granja (`--save-blend`) o bajar las muestras y la resolución en las pruebas.

## Próximos pasos

- Escenario: HDRI y ciclorama con imagen proyectada también en el render de Blender.
- Modelos de alta calidad hechos en Blender que reemplacen la geometría procedural (el visor los cargaría en glTF).
- Muestras reales (SFZ/SoundFont) como alternativa al banco sintético.
- Editor de cámara y de distribución de las máquinas en el escenario.
- Más máquinas y entrada MIDI en vivo.
