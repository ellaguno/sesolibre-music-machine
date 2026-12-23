"""
Render de una actuación exportada desde el visor.

  blender -b -P blender/render.py -- --dir export/Engranajes [opciones]

Opciones:
  --engine eevee|cycles   motor (por defecto eevee)
  --res 1920x1080         resolución
  --samples N             muestras (eevee 64 / cycles 256 por defecto)
  --frames A-B            solo un tramo (para pruebas); el video sale con su parte del audio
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

esc = meta.get("escenario")
if esc and not os.path.exists(os.path.join(src, esc["hdri"])):
    print(f"[render] falta {esc['hdri']}: se usa el teatro oscuro")
    esc = None
focos = esc.get("focos", 1) if esc else 1
area("Clave", (-4, -6, 8), 2200 * focos, 3.0, (1.0, 0.89, 0.76))
area("Contra", (5, 7, 6), 1600 * focos, 2.0, (0.62, 0.74, 1.0))
area("Relleno", (6, -8, 3), 400 * focos, 6.0, (0.9, 0.95, 1.0))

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

# Escenario con HDRI (ver src/scene/escenarios.js): la foto ilumina (mundo) y se proyecta en una
# cúpula con el piso plano, la misma geometría que GroundedSkybox de three.js, así que lo que se
# ve en el visor es lo que sale aquí. Las direcciones de glTF y del Environment de Blender
# coinciden, sólo hay que aplicar el giro.
if esc:
    img = bpy.data.images.load(os.path.join(src, esc["hdri"]))
    giro = math.radians(esc.get("giro", 0))
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    wout = nt.nodes.new("ShaderNodeOutputWorld")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value[2] = -giro
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = img
    nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
    nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], wout.inputs["Surface"])
    bg.inputs["Strength"].default_value = esc.get("luz", 1)

    import bmesh
    R, h = esc["radio"], esc["altura"]
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=192, v_segments=96, radius=R)
    y1 = -h * 1.5
    for v in bm.verts:
        z = v.co.z
        if z < 0:
            v.co *= (-h / z) if z < y1 else (1 - z * z / (3 * y1 * y1))
    me = bpy.data.meshes.new("Escenario_cupula")
    bm.to_mesh(me)
    bm.free()
    for poly in me.polygons:
        poly.use_smooth = True
    dome = bpy.data.objects.new("Escenario_cupula", me)
    dome.location = (0, 0, h + esc.get("piso", 0) - 0.01)
    dome.rotation_euler = (0, 0, giro)
    for attr in ("visible_shadow", "visible_diffuse", "visible_glossy", "visible_transmission", "visible_volume_scatter"):
        if hasattr(dome, attr):
            setattr(dome, attr, False)
    mat = bpy.data.materials.new("Escenario_foto")
    mat.use_nodes = True
    mn = mat.node_tree.nodes
    mn.clear()
    o = mn.new("ShaderNodeOutputMaterial")
    em = mn.new("ShaderNodeEmission")
    tx = mn.new("ShaderNodeTexEnvironment")
    tx.image = img
    co = mn.new("ShaderNodeTexCoord")
    # Aleja el fondo igual que el visor (alejar() en src/scene/stage.js): proyección estereográfica
    # alrededor del eje del fondo, d' = eje·(A − B) + 2k·(d − eje·c), A = 1 + c, B = k²(1 − c)
    k = esc.get("aleja", 1)
    if k == 1:
        mat.node_tree.links.new(co.outputs["Object"], tx.inputs["Vector"])
    else:
        ln = mat.node_tree.links
        eje = (math.sin(giro), math.cos(giro), 0)
        def vec(op, a, b=None, escala=None):
            n = mn.new("ShaderNodeVectorMath")
            n.operation = op
            for i, v in enumerate((a, b)):
                if v is None:
                    continue
                if isinstance(v, tuple):
                    n.inputs[i].default_value = v
                else:
                    ln.new(v, n.inputs[i])
            if escala is not None:
                if isinstance(escala, (int, float)):
                    n.inputs["Scale"].default_value = escala
                else:
                    ln.new(escala, n.inputs["Scale"])
            return n.outputs["Value" if op == "DOT_PRODUCT" else "Vector"]
        d = vec("NORMALIZE", co.outputs["Object"])
        c = vec("DOT_PRODUCT", d, eje)
        ab = mn.new("ShaderNodeMath")  # A − B = c·(1 + k²) + (1 − k²)
        ab.operation = "MULTIPLY_ADD"
        ln.new(c, ab.inputs[0])
        ab.inputs[1].default_value = 1 + k * k
        ab.inputs[2].default_value = 1 - k * k
        perp = vec("SUBTRACT", d, vec("SCALE", eje, escala=c))
        d2 = vec("ADD", vec("SCALE", eje, escala=ab.outputs[0]), vec("SCALE", perp, escala=2 * k))
        ln.new(vec("NORMALIZE", d2), tx.inputs["Vector"])
    mat.node_tree.links.new(tx.outputs["Color"], em.inputs["Color"])
    mat.node_tree.links.new(em.outputs["Emission"], o.inputs["Surface"])
    em.inputs["Strength"].default_value = esc.get("fondo", 1)
    me.materials.append(mat)
    scene.collection.objects.link(dome)
    print(f"[render] escenario: {esc['nombre']} ({esc['hdri']})")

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

# Haces de luz con aspecto de volumen: brillan más en el eje que en los bordes (Layer Weight),
# se desvanecen hacia el piso (coordenada Generated, 1 en la lente, 0 en el extremo) y suman
# luz sin tapar lo que hay detrás.
for mat in bpy.data.materials:
    if not (mat.use_nodes and mat.name.startswith("Haz_")):
        continue
    col = (1, 1, 1, 1)
    for node in mat.node_tree.nodes:
        if node.type == "EMISSION" and not node.inputs["Color"].is_linked:
            col = tuple(node.inputs["Color"].default_value)
        elif node.type == "BSDF_PRINCIPLED" and not node.inputs["Base Color"].is_linked:
            col = tuple(node.inputs["Base Color"].default_value)
    nt_ = mat.node_tree; nt_.nodes.clear()
    hout = nt_.nodes.new("ShaderNodeOutputMaterial")
    add = nt_.nodes.new("ShaderNodeAddShader")
    tr = nt_.nodes.new("ShaderNodeBsdfTransparent")
    em = nt_.nodes.new("ShaderNodeEmission"); em.inputs["Color"].default_value = col
    lw = nt_.nodes.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.5
    core = nt_.nodes.new("ShaderNodeMath"); core.operation = "POWER"; core.inputs[1].default_value = 2.0
    inv = nt_.nodes.new("ShaderNodeMath"); inv.operation = "SUBTRACT"; inv.inputs[0].default_value = 1.0
    nt_.links.new(lw.outputs["Facing"], inv.inputs[1]); nt_.links.new(inv.outputs[0], core.inputs[0])
    tc = nt_.nodes.new("ShaderNodeTexCoord")
    sep = nt_.nodes.new("ShaderNodeSeparateXYZ"); nt_.links.new(tc.outputs["Generated"], sep.inputs[0])
    ramp = nt_.nodes.new("ShaderNodeMapRange"); ramp.interpolation_type = "SMOOTHSTEP"
    ramp.inputs["From Min"].default_value = 0.0; ramp.inputs["From Max"].default_value = 0.75
    nt_.links.new(sep.outputs["Z"], ramp.inputs["Value"])
    mul = nt_.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"
    nt_.links.new(core.outputs[0], mul.inputs[0]); nt_.links.new(ramp.outputs["Result"], mul.inputs[1])
    st_ = nt_.nodes.new("ShaderNodeMath"); st_.operation = "MULTIPLY"; st_.inputs[1].default_value = 2.2
    nt_.links.new(mul.outputs[0], st_.inputs[0]); nt_.links.new(st_.outputs[0], em.inputs["Strength"])
    nt_.links.new(tr.outputs[0], add.inputs[0]); nt_.links.new(em.outputs[0], add.inputs[1])
    nt_.links.new(add.outputs[0], hout.inputs["Surface"])
    if hasattr(mat, "surface_render_method"):
        mat.surface_render_method = "BLENDED"
    else:
        mat.blend_method = "BLEND"
    mat.use_backface_culling = False
    if hasattr(mat, "shadow_method"):
        mat.shadow_method = "NONE"

# Resplandor (láseres, lentes): glare en el compositor
if fx or (meta.get("fireworks") or {}).get("bursts") or any(m.name.startswith("Laser_") for m in bpy.data.materials):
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

# --- Fuegos artificiales: un objeto por estallido, posiciones analíticas con Geometry Nodes ---
# (sin simulación: se ve igual al renderizar un cuadro suelto o toda la animación)
fw = meta.get("fireworks") or {}
if fw.get("bursts"):
    import math, random
    FPS = meta["fps"]
    DRAG = fw.get("drag", 2.2)
    FLIGHT = fw.get("flight", 1.05)
    TRAIL, TRAIL_DT = 4, 0.035

    def fw_nodes():
        g = bpy.data.node_groups.new("SMM_Fuegos", "GeometryNodeTree")
        g.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
        for nm in ("Inicio", "Velocidad", "Gravedad", "Vida", "Radio"):
            g.interface.new_socket(nm, in_out="INPUT", socket_type="NodeSocketFloat")
        g.interface.new_socket("Material", in_out="INPUT", socket_type="NodeSocketMaterial")
        g.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
        N, L = g.nodes, g.links
        gi, go = N.new("NodeGroupInput"), N.new("NodeGroupOutput")

        def attr(name, vec=False):
            n = N.new("GeometryNodeInputNamedAttribute")
            n.data_type = "FLOAT_VECTOR" if vec else "FLOAT"
            n.inputs["Name"].default_value = name
            return n.outputs["Attribute"]

        def m(op, a, b=None, c=None):
            n = N.new("ShaderNodeMath"); n.operation = op
            for i, v in enumerate((a, b, c)):
                if v is None: continue
                if isinstance(v, (int, float)): n.inputs[i].default_value = v
                else: L.new(v, n.inputs[i])
            return n.outputs[0]

        def vm(op, a, b=None, scale=None):
            n = N.new("ShaderNodeVectorMath"); n.operation = op
            L.new(a, n.inputs[0])
            if b is not None: L.new(b, n.inputs[1])
            if scale is not None:
                if isinstance(scale, (int, float)): n.inputs["Scale"].default_value = scale
                else: L.new(scale, n.inputs["Scale"])
            return n.outputs["Vector"]

        st = N.new("GeometryNodeInputSceneTime")
        dirv = N.new("GeometryNodeInputPosition").outputs[0]
        lag, kf, wt = attr("lag"), attr("kf"), attr("w")
        # dt = segundos desde el estallido, menos el retraso de la muestra de estela
        dt = m("SUBTRACT", m("DIVIDE", m("SUBTRACT", st.outputs["Frame"], gi.outputs["Inicio"]), float(FPS)), lag)
        k = m("MULTIPLY", kf, float(DRAG))
        e = m("DIVIDE", m("SUBTRACT", 1.0, m("EXPONENT", m("MULTIPLY", m("MULTIPLY", k, -1.0), dt))), k)
        drop = m("MULTIPLY", m("DIVIDE", gi.outputs["Gravedad"], k), m("SUBTRACT", dt, e))
        off = vm("SCALE", dirv, scale=m("MULTIPLY", gi.outputs["Velocidad"], e))
        cz = N.new("ShaderNodeCombineXYZ"); L.new(m("MULTIPLY", drop, -1.0), cz.inputs["Z"])
        newpos = vm("ADD", off, cz.outputs[0])
        sp = N.new("GeometryNodeSetPosition")
        L.new(gi.outputs["Geometry"], sp.inputs["Geometry"]); L.new(newpos, sp.inputs["Position"])
        # sólo vivas: 0 <= dt <= vida
        u = m("DIVIDE", dt, gi.outputs["Vida"])
        dead = m("MAXIMUM", m("LESS_THAN", dt, 0.0), m("GREATER_THAN", u, 1.0))
        dg = N.new("GeometryNodeDeleteGeometry"); dg.domain = "POINT"
        L.new(sp.outputs[0], dg.inputs["Geometry"]); L.new(dead, dg.inputs["Selection"])
        fade = m("MULTIPLY", m("POWER", m("SUBTRACT", 1.0, u, None), 1.6), wt)
        white = m("SUBTRACT", 1.0, m("MINIMUM", m("DIVIDE", dt, 0.14), 1.0))
        sa = N.new("GeometryNodeStoreNamedAttribute"); sa.data_type = "FLOAT"; sa.domain = "POINT"
        sa.inputs["Name"].default_value = "fade"
        L.new(dg.outputs[0], sa.inputs["Geometry"]); L.new(fade, sa.inputs["Value"])
        sb = N.new("GeometryNodeStoreNamedAttribute"); sb.data_type = "FLOAT"; sb.domain = "POINT"
        sb.inputs["Name"].default_value = "blanco"
        L.new(sa.outputs[0], sb.inputs["Geometry"]); L.new(white, sb.inputs["Value"])
        ico = N.new("GeometryNodeMeshIcoSphere"); ico.inputs["Subdivisions"].default_value = 1
        L.new(gi.outputs["Radio"], ico.inputs["Radius"])
        sm = N.new("GeometryNodeSetMaterial")
        L.new(ico.outputs["Mesh"], sm.inputs["Geometry"]); L.new(gi.outputs["Material"], sm.inputs["Material"])
        iop = N.new("GeometryNodeInstanceOnPoints")
        L.new(sb.outputs[0], iop.inputs["Points"]); L.new(sm.outputs[0], iop.inputs["Instance"])
        sc = N.new("ShaderNodeCombineXYZ")
        for c in ("X", "Y", "Z"): L.new(m("ADD", m("MULTIPLY", wt, 0.7), 0.3), sc.inputs[c])
        L.new(sc.outputs[0], iop.inputs["Scale"])
        L.new(iop.outputs[0], go.inputs["Geometry"])
        return g

    def fw_material(name, col, sec):
        mat = bpy.data.materials.new(name); mat.use_nodes = True
        nt = mat.node_tree; nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        em = nt.nodes.new("ShaderNodeEmission")
        def a(nm):
            n = nt.nodes.new("ShaderNodeAttribute"); n.attribute_type = "INSTANCER"; n.attribute_name = nm
            return n.outputs["Fac"]
        mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"
        nt.links.new(a("sec"), mix.inputs["Factor"])
        mix.inputs[6].default_value = (*col[:3], 1)
        mix.inputs[7].default_value = (*(sec or col)[:3], 1)
        mw = nt.nodes.new("ShaderNodeMix"); mw.data_type = "RGBA"
        nt.links.new(a("blanco"), mw.inputs["Factor"])
        nt.links.new(mix.outputs[2], mw.inputs[6])
        mw.inputs[7].default_value = (1, 0.95, 0.85, 1)
        nt.links.new(mw.outputs[2], em.inputs["Color"])
        mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"; mul.inputs[1].default_value = 14.0
        nt.links.new(a("fade"), mul.inputs[0])
        nt.links.new(mul.outputs[0], em.inputs["Strength"])
        nt.links.new(em.outputs[0], out.inputs["Surface"])
        return mat

    def directions(b, rnd):
        n, out = b["n"], []
        if b["shape"] == "anillo":
            tx, tz = rnd.uniform(-0.6, 0.6), rnd.uniform(-0.6, 0.6)
            for i in range(n):
                a = 2 * math.pi * i / n
                v = (math.cos(a), math.sin(a), 0.0)
                # inclinación del plano del anillo
                x, y, z = v
                y, z = y * math.cos(tx) - z * math.sin(tx), y * math.sin(tx) + z * math.cos(tx)
                x, z = x * math.cos(tz) + z * math.sin(tz), -x * math.sin(tz) + z * math.cos(tz)
                r = 0.95 + 0.1 * rnd.random()
                out.append((x * r, y * r, z * r))
        else:
            for i in range(n):
                zz = 1 - 2 * (i + 0.5) / n; rr = math.sqrt(max(0, 1 - zz * zz)); ph = i * 2.399963 + rnd.random() * 0.3
                r = 0.85 + 0.25 * rnd.random()
                out.append((math.cos(ph) * rr * r, math.sin(ph) * rr * r, zz * r))
        return out

    group = fw_nodes()
    rocket_mat = fw_material("Fuego_cohete", (1.0, 0.75, 0.45), None)
    coll = bpy.data.collections.new("Fuegos"); scene.collection.children.link(coll)
    for bi, b in enumerate(fw["bursts"]):
        rnd = random.Random(bi * 7919 + 17)
        f0 = first + b["t"] * FPS
        dirs = directions(b, rnd)
        verts, lags, kfs, ws, secs = [], [], [], [], []
        for i, d in enumerate(dirs):
            kf = 0.8 + 0.4 * rnd.random()
            sec = 1.0 if (b.get("second") and i % 2) else 0.0
            for j in range(TRAIL):
                verts.append(d); lags.append(j * TRAIL_DT * (1.8 if b["type"] == "palmera" else 1.0))
                kfs.append(kf); ws.append((1 - j / TRAIL) * (0.55 if j else 1.0)); secs.append(sec)
        me = bpy.data.meshes.new(f"Fuego_{bi}")
        me.from_pydata(verts, [], [])
        for nm, vals in (("lag", lags), ("kf", kfs), ("w", ws), ("sec", secs)):
            at = me.attributes.new(nm, "FLOAT", "POINT"); at.data.foreach_set("value", vals)
        ob = bpy.data.objects.new(f"Fuego_{bi}", me)
        ob.location = b["pos"]
        coll.objects.link(ob)
        mod = ob.modifiers.new("Fuegos", "NODES"); mod.node_group = group
        mat = fw_material(f"Fuego_{bi}", b["color"], b.get("second"))
        ids = {it.name: it.identifier for it in group.interface.items_tree if getattr(it, "in_out", "") == "INPUT"}
        for nm, val in (("Inicio", f0), ("Velocidad", b["speed"]), ("Gravedad", b["grav"]), ("Vida", b["life"]), ("Radio", 0.05), ("Material", mat)):
            mod[ids[nm]] = val
        # visible sólo mientras vive (ahorra evaluación)
        for fr, hide in ((f0 - 2, True), (f0 - 1, False), (f0 + b["life"] * FPS + 2, False), (f0 + b["life"] * FPS + 3, True)):
            ob.hide_render = hide; ob.keyframe_insert("hide_render", frame=fr)
            ob.hide_viewport = hide; ob.keyframe_insert("hide_viewport", frame=fr)
        # Cohete: cabeza y estela de esferitas con la trayectoria del visor
        p0, p1 = b["from"], b["pos"]
        fstart = int(math.floor(f0 - FLIGHT * FPS))
        for j in range(6):
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.06 if j == 0 else 0.04 * (1 - j / 7))
            ro = bpy.context.active_object; ro.name = f"Cohete_{bi}_{j}"
            ro.data.materials.append(rocket_mat)
            for c in ro.users_collection: c.objects.unlink(ro)
            coll.objects.link(ro)
            ro.scale = (0, 0, 0); ro.keyframe_insert("scale", frame=fstart - 1)
            for fr in range(fstart, int(math.ceil(f0)) + 1):
                u = (fr - (f0 - FLIGHT * FPS)) / (FLIGHT * FPS) - j * 0.03
                u = max(0.0, min(1.0, u)); s2 = 1 - (1 - u) ** 2
                ro.location = [p0[c] + (p1[c] - p0[c]) * s2 for c in range(3)]
                ro.keyframe_insert("location", frame=fr)
                ro.scale = (1, 1, 1) if fr < f0 else (0, 0, 0)
                ro.keyframe_insert("scale", frame=fr)
        # Destello que ilumina el escenario
        ld = bpy.data.lights.new(f"Destello_{bi}", "POINT"); ld.color = [min(1, c * 0.6 + 0.4) for c in b["color"][:3]]
        ld.shadow_soft_size = 1.0
        lo = bpy.data.objects.new(f"Destello_{bi}", ld); lo.location = p1; coll.objects.link(lo)
        for fr, en in ((f0 - 1, 0), (f0, 40000 * b["strength"]), (f0 + 4, 9000 * b["strength"]), (f0 + 14, 0)):
            ld.energy = en; ld.keyframe_insert("energy", frame=fr)
    print(f"[render] fuegos artificiales: {len(fw['bursts'])} estallidos")

# --- Nieve: los mismos copos del visor (meta.json → nieve), posiciones analíticas con GN ---
#   z = base + alto·frac(p − t·v/alto);  x = x0 + a·sin(w·t + f);  y(three z) = z0 + a·cos(0.7·w·t + f)
nv = meta.get("nieve")
if nv and nv.get("n"):
    g = bpy.data.node_groups.new("SMM_Nieve", "GeometryNodeTree")
    g.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    g.interface.new_socket("Material", in_out="INPUT", socket_type="NodeSocketMaterial")
    g.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    N, L = g.nodes, g.links
    gi, go = N.new("NodeGroupInput"), N.new("NodeGroupOutput")

    def nattr(name):
        n = N.new("GeometryNodeInputNamedAttribute"); n.data_type = "FLOAT"
        n.inputs["Name"].default_value = name
        return n.outputs["Attribute"]

    def nm(op, a, b=None):
        n = N.new("ShaderNodeMath"); n.operation = op
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L.new(v, n.inputs[i])
        return n.outputs[0]

    stn = N.new("GeometryNodeInputSceneTime")
    t = nm("DIVIDE", nm("SUBTRACT", stn.outputs["Frame"], float(first)), float(meta["fps"]))
    sep = N.new("ShaderNodeSeparateXYZ"); L.new(N.new("GeometryNodeInputPosition").outputs[0], sep.inputs[0])
    A, W, F = nattr("a"), nattr("w"), nattr("f")
    alto = float(nv["alto"])
    x = nm("ADD", sep.outputs["X"], nm("MULTIPLY", A, nm("SINE", nm("ADD", nm("MULTIPLY", W, t), F))))
    y = nm("SUBTRACT", sep.outputs["Y"], nm("MULTIPLY", A, nm("COSINE", nm("ADD", nm("MULTIPLY", nm("MULTIPLY", W, 0.7), t), F))))
    z = nm("ADD", float(nv["base"]), nm("MULTIPLY", alto, nm("FRACT", nm("SUBTRACT", nattr("p"), nm("DIVIDE", nm("MULTIPLY", t, nattr("v")), alto)))))
    cmb = N.new("ShaderNodeCombineXYZ")
    for c, v in (("X", x), ("Y", y), ("Z", z)): L.new(v, cmb.inputs[c])
    sp = N.new("GeometryNodeSetPosition")
    L.new(gi.outputs["Geometry"], sp.inputs["Geometry"]); L.new(cmb.outputs[0], sp.inputs["Position"])
    ico = N.new("GeometryNodeMeshIcoSphere"); ico.inputs["Subdivisions"].default_value = 3
    ico.inputs["Radius"].default_value = 0.02  # el borde se desvanece: a la vista queda más chico
    liso = N.new("GeometryNodeSetShadeSmooth")
    L.new(ico.outputs["Mesh"], liso.inputs["Geometry"])
    smat = N.new("GeometryNodeSetMaterial")
    L.new(liso.outputs[0], smat.inputs["Geometry"]); L.new(gi.outputs["Material"], smat.inputs["Material"])
    iop = N.new("GeometryNodeInstanceOnPoints")
    L.new(sp.outputs[0], iop.inputs["Points"]); L.new(smat.outputs[0], iop.inputs["Instance"])
    esc_ = N.new("ShaderNodeCombineXYZ")
    sz = nm("ADD", 1.0, nm("MULTIPLY", nattr("grande"), 0.8))
    for c in ("X", "Y", "Z"): L.new(sz, esc_.inputs[c])
    L.new(esc_.outputs[0], iop.inputs["Scale"])
    L.new(iop.outputs[0], go.inputs["Geometry"])

    mat = bpy.data.materials.new("Nieve"); mat.use_nodes = True
    if hasattr(mat, "surface_render_method"):  # Eevee: mezcla real, sin grano en los copos cercanos
        mat.surface_render_method = "BLENDED"
        mat.use_transparency_overlap = False
    mt = mat.node_tree; mt.nodes.clear()
    o = mt.nodes.new("ShaderNodeOutputMaterial")
    bs = mt.nodes.new("ShaderNodeBsdfPrincipled")
    bs.inputs["Base Color"].default_value = (0.93, 0.95, 1.0, 1)
    bs.inputs["Roughness"].default_value = 0.6
    bs.inputs["Emission Color"].default_value = (0.9, 0.93, 1.0, 1)
    bs.inputs["Emission Strength"].default_value = 0.8
    # Copo esponjoso: opaco al centro y transparente hacia el contorno, como el del visor
    lw = mt.nodes.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.5
    inv = mt.nodes.new("ShaderNodeMath"); inv.operation = "SUBTRACT"; inv.inputs[0].default_value = 1.0
    pw = mt.nodes.new("ShaderNodeMath"); pw.operation = "POWER"; pw.inputs[1].default_value = 3.5
    mt.links.new(lw.outputs["Facing"], inv.inputs[1]); mt.links.new(inv.outputs[0], pw.inputs[0])
    # Los que pasan pegados a la cámara se desvanecen: enormes y nítidos parecerían pelotas
    cd = mt.nodes.new("ShaderNodeCameraData")
    cer = mt.nodes.new("ShaderNodeMapRange")
    for k, v in (("From Min", 0.4), ("From Max", 2.2), ("To Min", 0.0), ("To Max", 0.95)): cer.inputs[k].default_value = v
    alf = mt.nodes.new("ShaderNodeMath"); alf.operation = "MULTIPLY"
    mt.links.new(cd.outputs["View Distance"], cer.inputs["Value"])
    mt.links.new(pw.outputs[0], alf.inputs[0]); mt.links.new(cer.outputs["Result"], alf.inputs[1])
    mt.links.new(alf.outputs[0], bs.inputs["Alpha"])
    mt.links.new(bs.outputs[0], o.inputs["Surface"])

    # three (x, y, z) → Blender (x, −z, y); la altura la calcula el nodo
    verts = [(nv["x"][i], -nv["z"][i], 0.0) for i in range(nv["n"])]
    me = bpy.data.meshes.new("Nieve"); me.from_pydata(verts, [], [])
    for name in ("p", "v", "a", "w", "f", "grande"):
        at = me.attributes.new(name, "FLOAT", "POINT"); at.data.foreach_set("value", [float(v) for v in nv[name]])
    ob = bpy.data.objects.new("Nieve", me)
    scene.collection.objects.link(ob)
    mod = ob.modifiers.new("Nieve", "NODES"); mod.node_group = g
    mid = next(it.identifier for it in g.interface.items_tree if getattr(it, "in_out", "") == "INPUT" and it.name == "Material")
    mod[mid] = mat
    if hasattr(ob, "visible_shadow"): ob.visible_shadow = False
    print(f"[render] nieve: {nv['n']} copos")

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

if not args.no_video and not shutil.which("ffmpeg"):
    print(f"[render] No está ffmpeg: quedan los cuadros en {frames_dir}, sin video")
elif not args.no_video:
    # Un tramo (--frames A-B) lleva su nombre y empieza en el segundo A/fps del audio
    start = scene.frame_start - first
    count = scene.frame_end - scene.frame_start + 1
    mp4 = os.path.join(out, f"{project}_{args.frames}.mp4" if args.frames else f"{project}.mp4")
    subprocess.run([
        "ffmpeg", "-y", "-framerate", str(meta["fps"]), "-start_number", str(scene.frame_start),
        "-i", os.path.join(frames_dir, "f_%04d.png"), "-ss", f"{start / meta['fps']:.6f}", "-i", wav,
        "-frames:v", str(count),
        "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "320k", "-shortest", mp4,
    ], check=True)
    print(f"[render] Video: {mp4}")
