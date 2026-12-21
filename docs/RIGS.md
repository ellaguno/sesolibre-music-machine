# Rigs de máquinas: guía para artistas

Cada máquina es un modelo 3D normal en el que **algunas piezas llevan propiedades
personalizadas `smm_*`**. Esas propiedades dicen qué hace la pieza cuando suena una nota:
un martillo que golpea, una válvula que baja, un carro que corre a la cuerda.
No hay huesos ni acciones que animar a mano: el programa calcula cada movimiento a partir
del MIDI, con anticipación (la pieza se prepara antes de la nota y toca justo a tiempo).

El artista modela, cambia materiales, agrega o quita piezas y ajusta los números.
El programa se encarga del tiempo.

## Flujo de trabajo

1. **Exportar los rigs base.** En el visor, pulsa **Rigs base para artistas**.
   Se escribe `rigs/<máquina>.glb` con el rango completo de cada máquina:

   | Archivo | Máquina | Toca |
   |---|---|---|
   | `campanas.glb` | Campanas tubulares | campanas tubulares |
   | `balines.glb` | Máquina de balines | glockenspiel, vibráfono |
   | `marimba.glb` | Marimba de levas | marimba, xilófono, vibráfono, glockenspiel |
   | `bajo.glb` | Bajo de riel | contrabajo |
   | `bateria.glb` | Batería de pistones | batería (canal 10) |
   | `piano.glb` | Teclado de martinetes | piano (88 teclas) |
| `violin.glb` | Violín autómata | violín solista |
| `chelo.glb` | Chelo autómata | chelos |
| `guitarra.glb` | Guitarra de atril | guitarra |
| `arpa.glb` | Arpa de pedales | arpa |
| `cuerdas.glb` | Telar de arcos | violines y violas (sección) |
   | `metales.glb` | Fanfarria neumática | trompeta, corno, trombón, tuba |
   | `maderas.glb` | Calíope de maderas | flautín, flauta, oboe, clarinete, fagot |
   | `pajaro.glb` | Pájaro autómata | cantos de aves |

2. **Abrir en Blender** (4.2 o posterior):
   ```bash
   blender -P blender/rig_kit.py -- --abrir rigs/marimba.glb
   ```
   La pestaña **Music Machine** aparece en la barra lateral (tecla N) del visor 3D.
   Muestra las propiedades de la pieza activa y trae los botones **Validar rig**
   y **Exportar al visor**. Si ya tienes Blender abierto, carga `blender/rig_kit.py`
   en el editor de texto y pulsa *Run Script*.

3. **Editar.** Remodela, cambia materiales o reemplaza piezas (ver las reglas abajo).

4. **Exportar al visor.** Con el botón del panel, o desde la terminal:
   ```bash
   blender -b mi_marimba.blend -P blender/rig_kit.py -- --exportar marimba
   ```
   El archivo se escribe en `public/maquinas/marimba.glb`. Al recargar el visor,
   esa máquina usa tu modelo y la lista de partes marca "✎ modelo del artista".
   Para volver a la máquina procedural, borra el archivo.

5. **Render.** "Exportar para Blender" hornea la actuación ya con tu modelo, así que el render en
   Blender (`blender/render.py`) usa tus mallas y materiales.

## Reglas para editar sin romper el rig

- **El origen y la orientación de la pieza son su eje.** Un martillo con `rot_x` gira
  alrededor del eje X *local* del objeto, pasando por su origen. Para mover la bisagra,
  mueve el origen (*Set Origin*), no la malla.
- **Las posiciones de reposo son las del archivo.** Los canales suman al transform
  que dejes (por ejemplo, `smm_reposo: 10` en `rot_x` significa 10° más que la rotación
  que tenga el objeto).
- **Los hijos siguen a su padre.** Para cambiar la forma de un martillo, cambia la malla
  de sus hijos o pon un hijo nuevo debajo del objeto animado. No hace falta tocar sus propiedades.
- **Los nombres importan** solo cuando otra pieza los usa (`smm_fuente`). Por lo demás,
  puedes renombrar libremente.
- **Las piezas sin `smm_accion` son decoración estática:** borra, agrega o reemplaza lo que quieras.
- Aplica la escala (*Apply Scale*) a las mallas que cambies, no a los objetos animados con
  canales de escala.
- Unidades: metros, y ángulos en **grados**. Z hacia arriba, como siempre en Blender.
  La máquina mira hacia −Y (hacia el público).

## Propiedades

### Comunes

| Propiedad | Ejemplo | Significado |
|---|---|---|
| `smm_accion` | `golpe` | Qué hace la pieza (ver tabla de acciones). |
| `smm_canal` | `rot_x` | Qué se mueve: `loc_x/y/z` (metros), `rot_x/y/z` (grados), `escala`, `escala_x`, `escala_xy`… |
| `smm_notas` | `60`, `48-72`, `36,38` | Notas MIDI a las que responde. `*` o vacío = todas. |
| `smm_voces` | `pizz`, `kick,hatO`, `flauta` | Filtro extra: articulación (`sus`, `stac`, `pizz`, `trem`), pieza de batería (`kick`, `snare`, `hatC`, `hatO`, `crash`, `tomL`, `tomH`) o instrumento (`flauta`, `oboe`…). |
| `smm_adelanto` | `0.5` | Segundos que la pieza se adelanta a la nota. Sirve para lo que actúa antes de que suene, como el cañón de la máquina de balines, que dispara medio segundo antes del golpe. |

**Si una nota no tiene pieza,** la máquina la acerca por octavas a la nota más próxima que sí tenga.
Así, una marimba de 2 octavas puede tocar una pieza escrita para 4.

### Acciones

| `smm_accion` | Movimiento | Propiedades (por defecto) |
|---|---|---|
| `golpe` | Se prepara (carga) antes de la nota, golpea exactamente a tiempo y rebota amortiguado. | `reposo`, `carga`, `contacto`, `ventana` (0.4 s de anticipación), `asiento` (0.2 s de rebote) |
| `sostener` | Pasa de `reposo` a `activo` mientras la nota suena (válvulas, tapas, picos, arcos apoyados). | `reposo`, `activo`, `ataque` (0.08 s), `suelta` (0.12 s) |
| `arco` | Vaivén de −amp a +amp durante cada nota, alternando dirección (arcos). Con trémolo, vibra rápido. | `amp` (m o °) |
| `vibrar` | Escala `1 + amp` mientras la nota vibra (cuerdas: el ensanchamiento simula el desenfoque). | `amp`, `decay` (s) |
| `resonar` | Pequeño hundimiento al golpe que se apaga rápido (barras, parches). | `amp`, `decay` |
| `oscilar` | Bamboleo amortiguado después del golpe (platillos, cuerpos de tambor). | `amp`, `freq` (Hz), `decay` |
| `girar` | Giro continuo, aunque no haya notas (volantes, engranes, llaves de cuerda). | `velocidad` (°/s) |
| `carro` | Viaja a la posición de cada nota antes de que suene. | `objetivos` (`"nota:valor;nota:valor"`), opcionales `canal_inclinar` y `inclinar` (inercia) |
| `mirar` | Gira hacia una dirección distinta en cada nota (cabezas, sensores). | `amp`, `reposo` |
| `actividad` | Sigue cuántas notas suenan a la vez (fuelles, agujas de manómetro). | `amp`, `max` (notas para llegar al tope), `reposo` |
| `elevador` | Sube y baja la máquina entera con su plataforma (lo pone el visor en la raíz, según Configuración → Plataformas). | `modo`: `entrada` (sube antes de su primera nota), `frases` (arriba mientras toca, abajo en silencios de más de 7 s) u `ola` (se mece); `amp` (recorrido en m), `fase` |
| `seguir` | Copia el movimiento de otra pieza multiplicado por un factor (poleas que siguen al carro). | `fuente` (nombre del objeto), `factor` (unidades propias por unidad de la fuente) |

Todas las propiedades llevan el prefijo `smm_` (`smm_reposo`, `smm_carga`…).

### En la raíz de la máquina

| Propiedad | Significado |
|---|---|
| `smm_maquina` | Identificador (`campanas`, `balines`, `marimba`, `bajo`, `bateria`, `piano`, `violin`, `chelo`, `guitarra`, `arpa`, `cuerdas`, `metales`, `maderas`, `pajaro`). Define el nombre del archivo al exportar. |
| `smm_acepta` | Solo informativo: qué instrumentos le asigna el programa. |

### Máquina de balines

Los balines no son una pieza con un solo canal. Cada uno sigue una trayectoria completa: vuelo, rebote, canal, elevador y tolva. Por eso el programa los crea y los anima por su cuenta a partir de objetos vacíos con nombre fijo. Si el modelo de un artista los tiene, los balines funcionan igual:

| Objeto | Dónde va |
|---|---|
| `Balines_boca_<nota>` | Boca del cañón de esa nota: desde ahí sale el balín. |
| `Balines_impacto_<nota>` | Punto de la barra donde pega el balín (el centro del balín al tocarla). |
| `Balines_canal_a`, `Balines_canal_b` | Principio (alto) y final (bajo) del canal por donde rueda el balín. |
| `Balines_elevador_a`, `Balines_elevador_b` | Pie y tope del tubo del elevador. |

El tiempo de vuelo sale de la altura entre la boca y el impacto. Al exportar, los balines van como `Balines_bola_0…N`, ya horneados.

## Hacer una pieza nueva

Selecciona el objeto. En el panel **Music Machine**, usa **Hacer pieza animada…** y elige la acción.
Se agregan las propiedades con valores iniciales; ajústalos en el mismo panel.
Ejemplo: una campanita que se mueve con cada `do` agudo:

```
smm_accion   = golpe
smm_canal    = rot_y
smm_notas    = 72,84
smm_reposo   = 0
smm_carga    = -25
smm_contacto = 8
```

## Ubicación en el escenario

No hay posiciones fijas: cada obra acomoda solo las máquinas que usa, en filas (`row`: 0 al frente,
1 en medio, 2 al fondo), de izquierda a derecha según su preferencia (`hint`, de −1 a 1) y separadas
según su ancho real. Un modelo más grande o más chico se acomoda solo.

## Una máquina completamente nueva

Los rigs base sirven de plantilla. Para un instrumento que todavía no tiene máquina
(por ejemplo, arpa o timbales), hacen falta dos cosas:

- **El modelo:** cualquier modelo con piezas `smm_*`. Puedes partir de una copia de un rig parecido.
- **Una entrada en `src/machines/`** (unas líneas: id, nombre, qué instrumentos acepta y su lugar
  en el escenario: `row` y `hint`). Si solo existe el `.glb`, la entrada puede tener un `build` vacío.
  Esta parte la hace programación.

## Comprobación

```bash
blender -b -P blender/rig_kit.py -- --validar public/maquinas/marimba.glb
```

Este comando revisa:

- que las acciones y los canales existan;
- que cada `smm_fuente` apunte a un objeto que exista;
- que los carros tengan `smm_objetivos`;
- que no haya nombres duplicados que Blender haya renombrado.
