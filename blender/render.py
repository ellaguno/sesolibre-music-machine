"""
Render de una actuación exportada desde el visor.

  blender -b -P blender/render.py -- --dir export/Engranajes [opciones]

Opciones:
  --engine eevee|cycles   motor (por defecto eevee)
  --res 1920x1080         resolución
  --samples N             muestras (eevee 64 / cycles 256 por defecto)
  --frames A-B            solo un tramo (para pruebas)
  --hdri archivo.hdr      iluminación de ambiente (p. ej. de Poly Haven)
  --out renders/nombre    carpeta de salida (por defecto renders/<proyecto>)
  --save-blend            guarda un .blend empaquetado (para granjas de render) y no renderiza
  --no-video              no une los frames en MP4 al terminar
  --still N               renderiza solo el frame N a PNG (vista previa)
"""
import bpy, sys, os, json, math, argparse, subprocess, shutil
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument("--dir", required=True)
ap.add_argument("--engine", default="eevee")
ap.add_argument("--res", default="1920x1080")
ap.add_argument("--samples", type=int, default=0)
ap.add_argument("--frames", default="")
ap.add_argument("--hdri", default="")
ap.add_argument("--out", default="")
ap.add_argument("--save-blend", action="store_true")
ap.add_argument("--no-video", action="store_true")
ap.add_argument("--still", type=int, default=-1)
args = ap.parse_args(argv)

src = os.path.abspath(args.dir)
meta = json.load(open(os.path.join(src, "meta.json")))
project = meta["project"]
out = os.path.abspath(args.out or os.path.join("renders", project))
os.makedirs(out, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = meta["fps"]
scene.render.fps_base = 1

# --- Importar la escena animada ---
bpy.ops.import_scene.gltf(filepath=os.path.join(src, "escena.glb"))

cam = bpy.data.objects.get(meta["camera"])
if cam is None:
    cam = next(o for o in bpy.data.objects if o.type == "CAMERA")
scene.camera = cam
cam.data.clip_start = 0.05
cam.data.clip_end = 200
cam.data.sensor_fit = "VERTICAL"

# Rango de frames según las claves importadas
first = int(round(min((a.frame_range[0] for a in bpy.data.actions), default=0)))
print(f"[render] acciones: {len(bpy.data.actions)}, primer frame: {first}")
scene.frame_start = first
scene.frame_end = first + meta["frames"] - 1
if args.frames:
    a, b = (int(x) for x in args.frames.split("-"))
    scene.frame_start, scene.frame_end = first + a, first + b

# --- Iluminación de estudio (coordenadas Blender: Z arriba) ---
target = bpy.data.objects.new("Centro", None)
target.location = (0, 0, 0.8)
scene.collection.objects.link(target)

def area(name, loc, power, size, color):
    d = bpy.data.lights.new(name, "AREA")
    d.energy = power
    d.size = size
    d.color = color
    o = bpy.data.objects.new(name, d)
    o.location = loc
    c = o.constraints.new("TRACK_TO")
    c.target = target
    c.track_axis = "TRACK_NEGATIVE_Z"
    c.up_axis = "UP_Y"
    scene.collection.objects.link(o)
    return o

area("Clave", (-4, -6, 8), 2200, 3.0, (1.0, 0.89, 0.76))
area("Contra", (5, 7, 6), 1600, 2.0, (0.62, 0.74, 1.0))
area("Relleno", (6, -8, 3), 400, 6.0, (0.9, 0.95, 1.0))

world = bpy.data.worlds.new("Mundo")
scene.world = world
world.use_nodes = True
nt = world.node_tree
nt.nodes.clear()
bg = nt.nodes.new("ShaderNodeBackground")
wout = nt.nodes.new("ShaderNodeOutputWorld")
nt.links.new(bg.outputs["Background"], wout.inputs["Surface"])
if args.hdri:
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(os.path.abspath(args.hdri))
    nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.6
else:
    # Color de fondo elegido en el visor (sRGB → lineal)
    hexc = (meta.get("background") or {}).get("color") or "#050608"
    lin = [((int(hexc[i:i + 2], 16) / 255) ** 2.2) for i in (1, 3, 5)]
    bg.inputs["Color"].default_value = (*lin, 1)
    bg.inputs["Strength"].default_value = 1.0

# Fondo de video: la pantalla cilíndrica trae un cuadro fijo; se cambia por la película,
# sincronizada con la obra (cuadro 1 del video = primer cuadro de la animación) y en bucle.
# La pantalla se ve desde dentro: en el GLB es de una sola cara y EEVEE la descartaría.
for mat in bpy.data.materials:
    if mat.name.startswith("Ciclorama"):
        mat.use_backface_culling = False
bgv = (meta.get("background") or {}).get("video")
if bgv and os.path.exists(os.path.join(src, bgv)):
    movie = bpy.data.images.load(os.path.join(src, bgv))
    movie.source = "MOVIE"
    for mat in bpy.data.materials:
        if not mat.name.startswith("Ciclorama") or not mat.use_nodes:
            continue
        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE":
                node.image = movie
                iu = node.image_user
                iu.frame_duration = movie.frame_duration or meta["frames"]
                iu.frame_start = first
                iu.use_cyclic = True
                iu.use_auto_refresh = True
    print(f"[render] video de fondo: {bgv} ({movie.frame_duration} cuadros)")

# --- Luces de efectos: un foco por cabeza móvil, con la intensidad de cada cuadro ---
fx = (meta.get("effects") or {}).get("lights") or []
for L in fx:
    d = bpy.data.lights.new(L["name"], "SPOT")
    d.color = L["color"][:3]
    d.spot_size = 0.42
    d.spot_blend = 0.6
    d.shadow_soft_size = 0.05
    o = bpy.data.objects.new(L["name"], d)
    o.location = L["from"]
    tgt = bpy.data.objects.new(L["name"] + "_objetivo", None)
    tgt.location = L["target"]
    scene.collection.objects.link(tgt)
    c = o.constraints.new("TRACK_TO")
    c.target = tgt
    c.track_axis = "TRACK_NEGATIVE_Z"
    c.up_axis = "UP_Y"
    scene.collection.objects.link(o)
    prev = None
    keys = L["keys"]
    for i, e in enumerate(keys):
        # sólo donde cambia (y el cuadro anterior, para que las subidas no se suavicen de más)
        if prev is None or abs(e - prev) > 0.015 or i == len(keys) - 1:
            if i > 0 and prev is not None and abs(e - prev) > 0.3:
                d.energy = prev * 900
                d.keyframe_insert("energy", frame=first + i - 1)
            d.energy = e * 900
            d.keyframe_insert("energy", frame=first + i)
            prev = e
if fx:
    print(f"[render] luces de efectos: {len(fx)}")

# Láseres y lentes emiten de verdad (en el GLB son materiales sin luz de color plano)
for mat in bpy.data.materials:
    if mat.use_nodes and mat.name.startswith(("Laser_", "Lente_", "Haz_")):
        for node in mat.node_tree.nodes:
            if node.type == "EMISSION":
                node.inputs["Strength"].default_value = 1.5 if mat.name.startswith("Haz_") else 8.0

# Resplandor (láseres, lentes): glare en el compositor
if fx or any(m.name.startswith("Laser_") for m in bpy.data.materials):
    try:
        scene.use_nodes = True
        tree = scene.node_tree
        rl = next((n for n in tree.nodes if n.type == "R_LAYERS"), None) or tree.nodes.new("CompositorNodeRLayers")
        comp = next((n for n in tree.nodes if n.type == "COMPOSITE"), None) or tree.nodes.new("CompositorNodeComposite")
        glare = tree.nodes.new("CompositorNodeGlare")
        for kind in ("BLOOM", "FOG_GLOW"):
            try:
                glare.glare_type = kind
                break
            except TypeError:
                continue
        for name, val in (("Threshold", 1.0), ("Strength", 0.6), ("Size", 0.5)):
            if name in glare.inputs:
                glare.inputs[name].default_value = val
        if hasattr(glare, "threshold"):
            glare.threshold = 1.0
        if hasattr(glare, "size") and isinstance(getattr(glare, "size"), int):
            glare.size = 8
        tree.links.new(rl.outputs["Image"], glare.inputs["Image"])
        tree.links.new(glare.outputs["Image"], comp.inputs["Image"])
    except Exception as err:  # el compositor cambió entre versiones: sin resplandor no pasa nada
        print(f"[render] sin resplandor: {err}")

# --- Motor y calidad ---
w, h = (int(x) for x in args.res.lower().split("x"))
scene.render.resolution_x, scene.render.resolution_y = w, h
scene.render.resolution_percentage = 100
scene.render.use_motion_blur = True
scene.view_settings.view_transform = "AgX"
try:
    scene.view_settings.look = "AgX - Medium High Contrast"
except TypeError:
    pass

if args.engine == "cycles":
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for dev_type in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
        try:
            prefs.compute_device_type = dev_type
            prefs.get_devices()
            if any(d.type == dev_type for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == dev_type
                scene.cycles.device = "GPU"
                print(f"[render] Cycles en GPU ({dev_type})")
                break
        except TypeError:
            continue
    scene.cycles.samples = args.samples or 256
    scene.cycles.use_denoising = True
    scene.cycles.use_adaptive_sampling = True
else:
    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scene.render.engine = eng
            break
        except TypeError:
            continue
    ee = scene.eevee
    ee.taa_render_samples = args.samples or 64
    for attr, val in (("use_raytracing", True), ("use_shadows", True), ("shadow_ray_count", 2), ("use_gtao", True)):
        if hasattr(ee, attr):
            setattr(ee, attr, val)

# --- Audio en el secuenciador (lo usan las granjas y el MP4 de Blender) ---
wav = os.path.join(src, "audio.wav")
seq = scene.sequence_editor_create()
strips = getattr(seq, "strips", None) or seq.sequences
snd = strips.new_sound("Audio", wav, channel=1, frame_start=first)

if args.save_blend:
    bpy.ops.file.pack_all()
    path = os.path.join(out, f"{project}.blend")
    scene.render.filepath = os.path.join(out, "frames", "f_")
    scene.render.image_settings.file_format = "PNG"
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)
    print(f"[render] Guardado {path} (frames {scene.frame_start}-{scene.frame_end})")
    sys.exit(0)

scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"

if args.still >= 0:
    scene.frame_set(first + args.still)
    scene.render.filepath = os.path.join(out, f"still_{args.still:05d}.png")
    bpy.ops.render.render(write_still=True)
    print(f"[render] {scene.render.filepath}")
    sys.exit(0)

frames_dir = os.path.join(out, "frames")
os.makedirs(frames_dir, exist_ok=True)
scene.render.filepath = os.path.join(frames_dir, "f_")
scene.render.use_overwrite = False  # se puede reanudar
scene.render.use_placeholder = True
bpy.ops.render.render(animation=True)

if not args.no_video and shutil.which("ffmpeg") and not args.frames:
    mp4 = os.path.join(out, f"{project}.mp4")
    subprocess.run([
        "ffmpeg", "-y", "-framerate", str(meta["fps"]), "-start_number", str(scene.frame_start),
        "-i", os.path.join(frames_dir, "f_%04d.png"), "-i", wav,
        "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "320k", "-shortest", mp4,
    ], check=True)
    print(f"[render] Video: {mp4}")
