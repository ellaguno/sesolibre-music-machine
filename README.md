# SesoLibre · Music Machine

Máquinas musicales animadas a partir de una partitura MIDI. El proyecto tiene dos caras:

- **Visor / diseñador en tiempo real** (Three.js): carga un MIDI, lo toca con grabaciones reales y muestra las máquinas tocándolo. Puedes mover la cámara libre o ver la "cámara de cine".
- **Render final en Blender**: el visor exporta la escena animada (GLB) y el audio (WAV). Un script de Blender la renderiza con EEVEE o Cycles, en tu máquina o en una granja.

![Escenario con luces y láseres sincronizados con la música (visor)](docs/img/escenario-luces.jpg)

| | |
|---|---|
| ![Batería de pistones: tensores, aros y parches con movimiento](docs/img/bateria.jpg) | ![Mirlo autómata en su jaula](docs/img/mirlo.jpg) |
| *Batería: tensores, aros y parches que se mueven* | *Mirlo autómata con plumaje procedural* |
| ![Platillo con surcos de torno y martillado](docs/img/platillo.jpg) | ![Render en Blender: The First Noel](docs/img/blender-primera-noel.jpg) |
| *Platillo con surcos de torno y martillado* | *Render en Blender (EEVEE): The First Noel* |
| ![Render en Blender: La fragua](docs/img/blender-fragua.jpg) | ![Render en Blender: fuegos artificiales, láseres y focos](docs/img/blender-fuegos.jpg) |
| ![Máquina de balines: cañones neumáticos, barras colgantes y elevador (visor)](docs/img/balines.jpg) | ![Render en Blender: máquina de balines](docs/img/blender-balines.jpg) |
| ![Render en Blender: escenario plaza nevada de noche](docs/img/blender-plaza.jpg) | ![Render en Blender: tarima en la plaza nevada](docs/img/blender-tarima.jpg) |
| *Render en Blender: La fragua, maderas procedurales* | *Render en Blender: fuegos artificiales, láseres y focos* |

## Uso rápido

```bash
npm install
python3 tools/build_bank.py   # arma el banco de sonidos (una vez; ver "Sonido")
npm run escenarios            # baja los 7 escenarios HDRI de Poly Haven (una vez, ~48 MB)
npm run biblioteca            # baja ~3000 MIDIs libres para la biblioteca (una vez, ~35 MB, ~1 h)
npm run dev                   # http://localhost:5178
```

- **Espacio** toca o pausa. Haz clic o arrastra sobre la partitura para saltar.
- **H** (o el botón ⤢ del panel Cámara) oculta los tres paneles para ver sólo la escena; el botón ☰ de la esquina los vuelve a mostrar.
- Arrastra un `.mid` a la ventana para cargar otra obra, o una imagen o un video para usarlos de fondo.
- **Instrumentos de cada pista:** en el panel de la obra, cada pista tiene una lista para cambiar su instrumento (cualquiera del banco, o una sección de cuerdas o metales); la máquina cambia con él. La elección se recuerda por obra en el navegador; "Automático" vuelve a lo que dice el MIDI.
- **⚙ Configuración:** fondo de color sólido (el piso se funde con él), degradado, noche estrellada, imagen o video, y la exposición. El video sigue a la música al tocar y al saltar. Al exportar, Blender recibe el color y, si el fondo es un video, el archivo original (`export/<obra>/fondo.*`), que `render.py` pone como película en la pantalla cilíndrica, sincronizada y en bucle.
- **Dónde quedan los archivos:** "Exportar para Blender" escribe `escena.glb`, `audio.wav`, `meta.json` y `creditos.txt` en `export/<obra>/`. Si Blender está instalado (en el PATH, o con `BLENDER=/ruta/a/blender npm run dev`), en seguida lo llama en segundo plano y deja también `export/<obra>/<obra>.blend` (1 a 2 minutos; el visor muestra el avance): se abre con doble clic y ya trae la escena completa, cámara, luces, efectos, escenario y el audio empacado. El `.glb` solo trae las máquinas animadas; lo demás lo arma `render.py`, y "Rigs base para artistas" escribe `rigs/*.glb`. Al terminar, el visor muestra la ruta completa y un botón **Abrir carpeta** que la abre en el explorador de archivos.
- **Escenarios** (⚙ Configuración → Escenario): además del teatro oscuro, siete lugares de verdad tomados de fotos panorámicas HDRI de [Poly Haven](https://polyhaven.com) (CC0): plaza nevada de noche con su árbol de Navidad, noche con la Vía Láctea, sala de música, taller de aviones, arena de circo, bosque nevado y palacio iluminado. La foto se proyecta sobre una cúpula con el piso plano, así que las máquinas quedan *dentro* del lugar y no delante de un telón; además ilumina y se refleja en los metales. Las máquinas van sobre una tarima de madera con filo de latón, que proyecta su sombra en el piso de la foto. Cada escenario tiene su orientación, tamaño y brillo en `src/scene/escenarios.js`; se elige también con `?escena=plaza` en la dirección. Al exportar viaja el `.hdr` y `render.py` arma en Blender la misma cúpula, con el mismo giro, y usa la foto como luz del mundo. Los créditos aparecen en el panel Créditos y en `creditos.txt`. **Nieve:** en los escenarios de invierno (plaza, bosque y palacio) cae nieve: 8 000 copos que se mecen al caer y vuelven a empezar arriba al tocar el piso. Cada copo es una función del tiempo, así que saltar en la obra o renderizar un cuadro suelto da lo mismo. En Configuración se elige "Automática" (sólo en invierno), "Siempre" o "Nunca". Blender recibe los mismos copos (`meta.json` → `nieve`) y los arma con Geometry Nodes.
- **Luces y láseres:** cada máquina tiene una cabeza móvil en una parrilla colgada sobre el escenario, que la ilumina con su color en cada nota, y un emisor de láser al fondo que dispara un rayo por nota, con un ángulo que depende de la altura de la nota. Cada haz baja hasta el piso y se ve como luz en el aire: más denso en el centro que en los bordes, se desvanece hacia abajo y lleva rayos tenues y polvo que flota. Los haces se desvanecen cuando la cámara se les acerca. En Configuración se activan, se ajusta su intensidad y el resplandor. En Blender son mallas animadas más una luz de foco real por cabeza, con su intensidad cuadro por cuadro (`meta.json` → `effects.lights`), y un resplandor (glare) en el compositor.
- **Fuegos artificiales:** cada estallido cae exactamente sobre un acento de la música: acordes fuertes, golpes de bombo o platillo, y una ráfaga en el último acento de la obra. El cohete sale antes, lo justo para llegar arriba en ese instante. Hay cinco tipos (peonía, anillo, sauce dorado, palmera y crisantemo), con el color de la máquina que manda en ese acento, estelas y un destello que ilumina el escenario. La cámara de cine agrega un plano abierto y bajo, que mira hacia arriba, en los tramos con los estallidos más fuertes. En Configuración se activan y se ajusta su cantidad. En Blender (`meta.json` → `fireworks`) cada estallido es un objeto con Geometry Nodes que calcula las posiciones de forma analítica, sin simulación, así que un cuadro suelto se ve igual que en la animación; además lleva su cohete y su destello de luz.
- **Plataformas** (⚙ Configuración → Plataformas): alturas para las máquinas. Estilos: *Plano* (como antes), *Gradas* (cada fila más alta que la de enfrente), *Islas* (cada máquina en su cilindro) y *Caprichoso* (cilindros, hexágonos, octágonos y plataformas escalonadas de alturas variadas, con elevadores). Cada máquina se ajusta en "Ajustar por máquina": forma, altura (hasta 2 m) y elevador: *fija*, *sube al entrar* (sale del foso antes de su primera nota), *sube cuando toca* (arriba en sus pasajes, abajo en sus silencios largos) u *ola suave*. Abajo, la máquina queda a ras del piso con la plataforma escondida. Los ajustes se guardan en el navegador y viajan a Blender: la plataforma va con su máquina y el movimiento queda horneado en la animación.
- **Biblioteca…:** miles de obras con licencia libre, listas para tocar. Buscador (título, compositor, instrumento, sin importar acentos), filtros por género, época o colección, instrumentos y duración, orden por título, compositor, duración o número de partes, y "Al azar". Cada obra muestra su compositor, licencia y fuente; la de la obra cargada queda bajo su título y en Créditos. Fuentes:
  - [Mutopia Project](https://www.mutopiaproject.org): ~2100 obras de lo medieval a lo moderno, ragtime, himnos y canciones; cada una en dominio público, CC BY o CC BY-SA (dar crédito; las BY-SA se comparten igual). Las obras con varios movimientos se separan en uno por archivo.
  - [Nottingham Music Database](https://github.com/jukedeck/nottingham-dataset) (versión limpia de Jukedeck, GPL-3.0): 1034 tonadas folclóricas británicas e irlandesas (jigs, reels, hornpipes, valses, morris, Playford, villancicos). Traen melodía y acordes sin instrumento: al bajarlas se asignan violín y guitarra.
  - `npm run biblioteca` las baja a `public/biblioteca/` (no van en git) y escribe `catalogo.json`; se puede interrumpir y volver a correr. A Mutopia se le pide un archivo por segundo.
- **Partitura** (panel Cámara → Partitura, o tecla P): la obra escrita en notación con [VexFlow](https://www.vexflow.com/) (MIT), con las notas que suenan encendidas en naranja. *Franja*: un renglón sobre la escena que corre con la música, con la clave y la armadura fijas a la izquierda; muestra la reducción (todo en sistema de piano) o una sola parte. *Página*: la partitura completa, con todas las partes de agudo a grave, sus nombres, llaves y número de compás; pasa sola de sistema en sistema, un clic en un compás salta ahí y el tamaño se elige arriba. El MIDI se cuantiza a semicorcheas por compás (respeta los cambios de compás y la armadura del archivo o la deduce), con una voz por pentagrama, silencios, puntillos y ligaduras escritos según los tiempos del compás. Está en sonido real (sin transportar) y la batería no se escribe. Es una vista del visor: no sale en el video de Blender.
- **Editor MIDI** (✎ Editor MIDI): un piano roll para la obra cargada. Se edita una parte (pista y canal) a la vez y las demás se ven tenues. Puedes mover notas y alargarlas por el borde derecho; doble clic agrega una nota; un recuadro selecciona varias; la franja de abajo cambia la fuerza. La rejilla va de negra a fusa, con tresillos o libre. Atajos: Supr, Ctrl+Z/Ctrl+Mayús+Z, Ctrl+A, Ctrl+C/V (pega en el cursor de reproducción) y flechas (↑↓ transponen, Mayús una octava; ←→ un paso de rejilla). Con "Escuchar" activo, la nota suena con el instrumento y el paneo de su parte al seleccionarla, agregarla, cambiarla de altura o de fuerza (al transponer suena el acorde). Cada cambio rearma la actuación en el mismo punto, y sigue sonando si sonaba. "Original" vuelve al MIDI cargado y "Guardar .mid" descarga el editado. El MIDI se reescribe con su mapa de tempo, nombres, programas y el mismo orden de pistas, así que tus elecciones de instrumento por pista se conservan; se pierden los controladores (pedal, volumen) y el pitch bend, que el visor no usa.
- **Taller de instrumentos:** muestra una máquina sola para verla y tocarla con el ratón o el teclado de la computadora (Z S X D C… y Q 2 W 3 E…, flechas para la octava), con su sonido, articulaciones, intensidad y una demostración.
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

Opciones: `--engine eevee|cycles`, `--res 1920x1080`, `--samples N`, `--frames A-B` (un tramo; el video sale con su parte del audio), `--hdri archivo.hdr`, `--out carpeta`, `--no-video`.


## Versión de escritorio

La misma app, en una ventana propia y sin servidor (Electron). A diferencia de la web, escribe
directo a disco como la versión de desarrollo: **Exportar para Blender** deja los archivos y, si
Blender está instalado, también el `.blend` listo para abrir; **Rigs base para artistas** también
funciona. Todo queda en `Documentos/SesoLibre Music Machine/`:

- `export/<obra>/`: escena, audio, meta y `.blend` de cada exportación;
- `rigs/`: los rigs base;
- `maquinas/<id>.glb`: modelos de artista que reemplazan a una máquina procedural;
- `blender/`: `render.py` y sus módulos, para renderizar a mano.

```bash
npm run escritorio            # compila y abre la app
npm run escritorio:paquete    # release/…AppImage (en Linux)
```

Blender se busca en el `PATH`, en `BLENDER=/ruta` o en la ruta habitual de Windows y macOS.
Teclas: F11 pantalla completa, Ctrl+Mayús+I herramientas de desarrollo. Con `SMM_DATOS=/carpeta`
se usa otra carpeta de datos.

Los instaladores de Windows y macOS los hace GitHub Actions (`.github/workflows/escritorio.yml`):
a mano desde la pestaña Actions, o al subir una etiqueta `v*`, que deja los tres en un borrador de
Release. Toma el banco de sonidos, la biblioteca y los escenarios de la rama `gh-pages`. No van
firmados: Windows avisa con SmartScreen («Más información → Ejecutar de todas formas») y macOS
pide abrirla con clic derecho → Abrir la primera vez.

## Instalar en un hosting (cPanel, Apache)

El visor es una página estática, así que funciona en un hosting compartido como HostGator. Allí funciona todo lo que corre en el navegador: obras, máquinas, sonido, efectos, configuración, taller y editor MIDI. Lo que no puede vivir ahí es el render en Blender (necesita Blender y GPU), que se hace en tu máquina o en una granja de render.

```bash
python3 tools/build_bank.py   # si aún no tienes el banco de sonidos (va dentro del .zip)
npm run escenarios            # si aún no tienes los escenarios HDRI (también van dentro, ~48 MB)
npm run biblioteca            # si aún no tienes la biblioteca de MIDIs (también va dentro)
npm run build:web             # → web/sesolibre-music-machine-web.zip (~135 MB con escenarios)
```

1. En cPanel, abre el **Administrador de archivos** y entra a `public_html`, o a una subcarpeta, por ejemplo `public_html/musica`. Las rutas son relativas: funciona en la raíz o en cualquier subcarpeta, sin configurar nada.
2. **Cargar** el .zip y luego **Extraer**. Incluye un `.htaccess` (archivo oculto) con los tipos de archivo (`.ogg`, `.glb`, `.mid`), caché para las muestras y sin listado de carpetas.
3. Abre `https://tu-dominio/musica/`. Con `?demo=primera-noel` (u otra demo) se abre directo en esa obra.

Diferencias con el modo local:
- "Exportar para Blender" está oculto por omisión (se activa en Configuración → Mostrar "Exportar para Blender"). Descarga un solo `<obra>_blender.zip` con `escena.glb`, `audio.wav`, `meta.json`, `creditos.txt` y, si hay escenario, su `.hdr`. Lo descomprimes y renderizas con `blender/render.py --dir <carpeta>` en una máquina con Blender.
- "Rigs base para artistas" y "Abrir carpeta" no aparecen, porque escriben en el disco del proyecto.
- Los modelos de artista (`public/maquinas/*.glb`) se incluyen si existen al compilar.
- El botón **Créditos** lista las fuentes de cada sonido con su licencia (las CC-BY exigen crédito visible), los villancicos de Mutopia y el software. Todas las fuentes del banco permiten redistribuir (CC0, CC-BY, dominio público).

### O en GitHub Pages

```bash
npm run pages                 # compila y sube dist-web como único commit de la rama gh-pages
npm run pages -- --sin-build  # sube dist-web tal como está
```

El script agrega el archivo `CNAME` con `maquina.sesolibre.com` (cámbialo con `--dominio otro.com`, o `--dominio ""` para usar `usuario.github.io/repo`) y reemplaza la rama en cada publicación, así no acumula historia. En el DNS del dominio basta un registro **CNAME** `maquina` → `ellaguno.github.io`. Si el DNS está en Cloudflare, déjalo en "solo DNS" (nube gris) hasta que GitHub emita el certificado HTTPS; luego se puede activar "Enforce HTTPS" en Settings → Pages. Límites de Pages: ~1 GB por sitio y ~100 GB de transferencia al mes (cada visita baja decenas de MB de muestras y fotos).

## Cómo está hecho

```
MIDI → src/core/midi.js (notas en segundos, con cambios de tempo)
     → src/core/performance.js (instrumento de cada pista → la máquina que lo acepta, src/machines/index.js)
     → src/machines/*     (cada máquina construye su modelo y marca sus piezas con propiedades smm_*)
     → src/rig/*          (animador genérico: cada acción —golpe, sostener, arco, carro…— es función pura de t)
     → src/audio/*        (banco de muestras + síntesis: el mismo sonido en vivo y en el WAV exportado)
     → src/export/blender.js (hornea la animación a 30 fps en el GLB, con la cámara de cine)
     → blender/render.py
```

La clave es la **anticipación**: como la obra se conoce completa, cada martillo, pistón o carro empieza a moverse antes de la nota (`strikeCurve` en `src/core/motion.js`) y el contacto cae exactamente en el tiempo de la nota. Toda la animación es una función pura de `t`, así que adelantar o retroceder es instantáneo y el render en Blender es idéntico al visor.

## Sonido

Las notas suenan con grabaciones reales. `tools/build_bank.py` lee las muestras crudas y deja en `public/banco/` un banco en Opus con su índice `banco.json`. El inventario completo, con fuentes y licencias, está en [docs/INVENTARIO.md](docs/INVENTARIO.md).

Fuentes (no se versionan; solo el script). Para bajar la selección de VSCO-2 CE:

```bash
git clone --filter=blob:none --no-checkout --depth 1 https://github.com/sgossner/VSCO-2-CE.git samples/vsco2-ce
cd samples/vsco2-ce && git sparse-checkout set --cone Strings "Brass/Trumpet" "Brass/F Horn" "Brass/Tenor Trombone" "Brass/Tuba" Woodwinds "Percussion/Marimba" "Percussion/Xylo" "Percussion/Glock" "Percussion/Timpani" "VSCO 1 Percussion/drums" && git checkout master
# guitarra (15 WAV, unos 3 MB)
mkdir -p samples/guitarra-martin && for n in 040__E2 043__G2 046_Bb2 049_Db3 052__E3 055__G3 058_Bb3 061_Db4 064__E4 068_Ab4 071__B4 074__D5 077__F5 080_Ab5 083__B5; do curl -sfL -o samples/guitarra-martin/MartinGM2_${n}_1.wav "https://raw.githubusercontent.com/sfzinstruments/Discord-SFZ-GM-Bank/master/Discord%20GM/Melodic/026-Acoustic%20Guitar%20(steel)/MartinGM2_${n}_1.wav"; done
```


- `samples/vsco2-ce/`: selección de [VSCO-2 CE](https://github.com/sgossner/VSCO-2-CE) (CC0), con cuerdas, metales, maderas y percusión.
- `samples/guitarra-martin/`: guitarra Martin HD28 de Jeff Learman, del [Discord SFZ GM Bank](https://github.com/sfzinstruments/Discord-SFZ-GM-Bank) (CC0).
- `../sesolibre-music/assets/audio/raw/vsco-256/`: vibráfono, campanas y toms.
- `../sesolibre-sonidos/assets/`: piano Salamander (CC-BY 3.0) y cantos de aves de xeno-canto (CC-BY 4.0).
- `../sesolibre-music/assets/audio/events/`: crujidos de madera (CC-BY 4.0).

Las fuentes **CC-BY exigen crédito**: el visor las incluye en `meta.json` al exportar, para la descripción del video.

Cómo se elige qué suena:

- **Instrumento:** primero por el nombre de la pista ("Flauta", "Mirlo", "Cuerdas pizzicato"…), luego por el programa General MIDI. Las pistas de "cuerdas" o "metales" se reparten por registro entre las secciones. Un MIDI sin programas ni nombres usa la heurística original: la pista más grave va al bajo y el resto a la marimba.
- **Articulación:** las notas cortas usan staccato y las largas, sostenido, que dura lo que la nota y se apaga con naturalidad.
- **Muestra:** la grabación de altura más cercana, la capa de intensidad según la velocidad y repeticiones alternadas. La elección es determinista, así que el WAV exportado suena igual que el visor.
- **Mezcla:** panorama de orquesta vista desde el público y reverberación de sala, con más envío para cuerdas y aves.
- **Aves:** cada canto se recortó en llamadas sueltas que se disparan como notas, afinadas como máximo ±4 semitonos. Program 123 de GM o una pista llamada "Mirlo", "Pájaro", etc.

Cada parte muestra en el visor qué máquina la toca; las que no tienen máquina (percusión orquestal suelta) aparecen como "solo sonido".

### Máquinas

| Máquina | Mecánica | Sonido |
|---|---|---|
| Campanas tubulares | 18 tubos de acero (do4–fa5) colgados de dos rieles por argollas de latón, las naturales al frente y las alteradas atrás. Cada tubo tiene un martillo de cuero movido por un solenoide que se carga, pega en el collar justo en la nota, y el tubo queda meciéndose como péndulo. Modelada con [Sculta](https://github.com/wrong-nebula/sculta) (ver abajo) | Campanas tubulares (program 14 de GM) |
| Máquina de balines | Barras de acero (latón las alteradas) colgadas de una viga; un cañón neumático por barra dispara un balín que vuela en parábola y la golpea justo en la nota. El balín rebota, cae al canal inclinado, rueda hasta el elevador de aire, sube por un tubo de vidrio y vuelve a la tolva | Glockenspiel o vibráfono reales; soplo de cada disparo y chasquido del balín al caer en el canal |
| Marimba de levas | Un martillo por barra, en dos ejes; volante en la caja de levas | Marimba o xilófono reales |
| Bajo de riel | Carro con banda y poleas que viaja a la cuerda, se inclina por inercia y pulsa | Contrabajo pizzicato real y crujidos en los saltos largos |
| Batería de pistones | Pistones neumáticos (bombo, caja, toms), brazos para hihat y platillo | Caja, toms, platillo y pandero reales; bombo y hi-hat sintéticos; siseo neumático antes de cada golpe |
| Telar de arcos | Una cuerda por nota en un arpa acostada; arco mecánico que se apoya y frota (trémolo = vaivén rápido), dedo de latón para el pizzicato | Violines, violas y chelos (sus, stac, trem, pizz) |
| Fanfarria neumática | Campanas de latón en gradas, válvula por nota, fuelle de cuero y manómetro que siguen el aire usado | Trompeta, corno, trombón, tuba |
| Calíope de maderas | Un registro de tubos por instrumento, tapas con bisagra que se abren al sonar, fuelle central | Flautín, flauta, oboe, clarinete, fagot |
| Pájaro autómata | Ave de latón en jaula: abre el pico durante cada llamada, gira la cabeza, sacude la cola; llave de cuerda | Cantos reales de aves (xeno-canto) |
| Teclado de martinetes | Piano de cola sin caja: la tecla baja, el martillo de fieltro sube a la cuerda y el apagador se levanta mientras suena | Piano Salamander |
| Violín autómata | Dedos de latón en rieles sobre cada cuerda; arco en un yugo que gira para cambiar de cuerda, se apoya y frota; púas para el pizzicato | Violín solista (sus, stac, trem, pizz) |
| Chelo autómata | La misma mecánica, a tamaño de chelo, con pica al suelo | Chelos |
| Guitarra de atril | Guitarra inclinada hacia el público: dedos que pisan los trastes y una púa por cuerda sobre la boca | Guitarra acústica Martin HD28 (CC0) |
| Arpa de pedales | Arpa de concierto: caja inclinada con bocas en el dorso, cuello en S, columna acanalada con corona y base con siete pedales; cuerdas diatónicas (do rojas, fa azules), los sostenidos pulsan la natural de abajo como al subir el pedal. Un dedo de fieltro por cuerda, en un riel curvo, la pulsa y la cuerda vibra | Arpa |

### Rigs para artistas

Cada máquina se puede rehacer en Blender sin programar: **Rigs base para artistas** escribe `rigs/<máquina>.glb`, se edita con el panel de `blender/rig_kit.py` y se exporta a `public/maquinas/<máquina>.glb`, que el visor usa en lugar del modelo procedural. Guía completa: [docs/RIGS.md](docs/RIGS.md).

### Modelos con Sculta

Algunas piezas se modelan con [Sculta](https://github.com/wrong-nebula/sculta), un modelador 3D por guion (booleanas, biseles, roscas, perfiles de revolución) que escribe GLB. Se usa como herramienta externa (es GPL-3.0; los modelos que produce son nuestros y no se incluye su código en el visor). La primera es la de campanas tubulares:

```bash
npm run modelo:campanas   # tools/sculta-campanas.js → modelos/campanas.sculta → public/modelos/campanas.glb
```

El generador toma las medidas de `src/machines/campanas-layout.js`, el mismo archivo con que `src/machines/campanas.js` arma los pivotes del vaivén y de los martillos y les pone su rig por el nombre de cada pieza (`Campanas_tubo_<nota>`, `Campanas_cabeza_<nota>`…). Usa `npx sculta-3d`, o `SCULTA=/ruta/a/sculta.mjs` si ya está instalado.

`npm run demo` regenera las dos obras demo originales: *Engranajes*, orquestal (`tools/make-demo.js`), y *La fragua*, de cámara, para teclado, guitarra, violín, chelo y mirlo (`tools/make-demo-fragua.js`). También orquesta cuatro villancicos de dominio público del Mutopia Project (`tools/orquestar-villancicos.js`, créditos en [public/obras/villancicos/LEEME.md](public/obras/villancicos/LEEME.md)): separa las cuatro voces corales, las reparte entre violín, flauta, corno, chelo, contrabajo, marimba, teclado, campanitas (glockenspiel, para la máquina de balines), campanas tubulares (en la última estrofa), arpa (acordes rasgueados y, al final, arpegios) y mirlo, y toca dos estrofas, la segunda con todo el conjunto. En el visor se eligen en **Obra demo**, o con `?demo=fragua`, `?demo=primera-noel`, `?demo=villancico-willis`, `?demo=nuz-my-dzis` o `?demo=kontakion` en la dirección.

Las máquinas se acomodan solas en filas según las que use cada obra (`layoutMachines` en `src/machines/index.js`).

### Tiempos medidos (Quadro P1000, 1080p)

| Motor | Configuración | Tiempo por frame | Obra demo (1 236 frames) |
|---|---|---|---|
| EEVEE | 64 muestras, desenfoque de movimiento | ~46 s | ~16 h |
| Cycles (OptiX) | 128 muestras, con denoise | ~60 s | ~20 h |

Para piezas largas conviene una granja (`--save-blend`) o bajar las muestras y la resolución en las pruebas.

## Próximos pasos

- Escenario: decorados 3D propios por escenario y efectos de agua.
- Modelos de alta calidad hechos por artistas sobre los rigs base.
- Máquinas para arpa y percusión orquestal (timbales).
- Editor de cámara y de distribución de las máquinas en el escenario.
- Más máquinas y entrada MIDI en vivo.

## Apoya este proyecto

☕ Si este proyecto te sirve, puedes apoyarlo: [cómprame un café](https://buymeacoffee.com/ellaguno).
