"""
Kit de rigs de SesoLibre Music Machine para Blender (4.2+).

Desde la terminal:
  blender -P blender/rig_kit.py -- --abrir rigs/marimba.glb
      abre el rig base listo para editar (y deja el panel "Music Machine" en la barra N)
  blender -b mi_maquina.blend -P blender/rig_kit.py -- --exportar marimba
      valida y exporta a public/maquinas/marimba.glb (el visor la usa al recargar)
  blender -b -P blender/rig_kit.py -- --validar rigs/marimba.glb

Dentro de Blender: abre este archivo en el editor de texto y pulsa "Run Script";
aparece la pestaña "Music Machine" en la barra lateral (N) del visor 3D.

Las piezas animadas son objetos (mallas o empties) con propiedades personalizadas smm_*.
Ver docs/RIGS.md.
"""
import os
import sys

import bpy

ACCIONES = {
    'golpe': 'golpe con anticipación: reposo → carga → contacto en el instante de la nota',
    'sostener': 'pasa de reposo a activo mientras la nota suena',
    'arco': 'vaivén ±amp a lo largo de cada nota (alterna dirección)',
    'vibrar': 'escala 1 + amp mientras la nota vibra (cuerdas)',
    'resonar': 'pequeño hundimiento al golpe (barras, parches)',
    'oscilar': 'bamboleo amortiguado tras el golpe (platillos)',
    'girar': 'giro continuo: velocidad en grados por segundo',
    'carro': 'se desplaza al objetivo de cada nota antes de que suene',
    'mirar': 'gira hacia un lado distinto en cada nota (cabezas)',
    'actividad': 'sigue cuántas notas suenan a la vez (fuelles, agujas)',
    'seguir': 'copia la salida de otra pieza (smm_fuente) × smm_factor',
}
CANALES = ['loc_x', 'loc_y', 'loc_z', 'rot_x', 'rot_y', 'rot_z', 'escala', 'escala_x', 'escala_y', 'escala_z', 'escala_xy', 'escala_xz', 'escala_yz']

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def piezas(objs=None):
    return [o for o in (objs or bpy.data.objects) if 'smm_accion' in o.keys()]


def validar(report=print):
    errores = 0
    nombres = {o.name for o in bpy.data.objects}
    ps = piezas()
    for o in ps:
        a = str(o['smm_accion'])
        if a not in ACCIONES:
            report(f'  ✗ {o.name}: acción desconocida "{a}"'); errores += 1
        c = str(o.get('smm_canal', 'rot_x'))
        if c not in CANALES:
            report(f'  ✗ {o.name}: canal desconocido "{c}"'); errores += 1
        if a == 'seguir' and str(o.get('smm_fuente', '')) not in nombres:
            report(f'  ✗ {o.name}: smm_fuente "{o.get("smm_fuente")}" no existe'); errores += 1
        if a == 'carro' and not o.get('smm_objetivos'):
            report(f'  ✗ {o.name}: un carro necesita smm_objetivos ("nota:metros;…")'); errores += 1
    dup = [n for n in nombres if '.0' in n[-4:] and n[:-4] in nombres]
    for n in dup:
        report(f'  ⚠ {n}: nombre duplicado (Blender añadió sufijo); revisa smm_fuente que apunten a él')
    raiz = [o for o in bpy.data.objects if 'smm_maquina' in o.keys()]
    if not raiz:
        report('  ⚠ ningún objeto tiene smm_maquina (la raíz de la máquina)')
    report(f'{len(ps)} piezas animadas, {errores} errores')
    return errores


def abrir(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(path))
    for area in bpy.context.screen.areas if bpy.context.screen else []:
        if area.type == 'VIEW_3D':
            area.spaces.active.shading.type = 'MATERIAL'
    validar()


def exportar(maquina, carpeta=None):
    carpeta = carpeta or os.path.join(ROOT, 'public', 'maquinas')
    os.makedirs(carpeta, exist_ok=True)
    if validar():
        print('Corrige los errores antes de exportar.')
        return None
    out = os.path.join(carpeta, f'{maquina}.glb')
    bpy.ops.export_scene.gltf(
        filepath=out, export_format='GLB', export_extras=True, export_yup=True,
        export_animations=False, export_cameras=False, export_lights=False, use_visible=True,
    )
    print(f'Exportado: {out}')
    return out


# ---------------------------------------------------------------- panel en la barra lateral

class SMM_OT_validar(bpy.types.Operator):
    bl_idname = 'smm.validar'
    bl_label = 'Validar rig'

    def execute(self, ctx):
        lines = []
        n = validar(lines.append)
        for l in lines:
            self.report({'ERROR' if '✗' in l else 'INFO'}, l)
        return {'FINISHED'} if n == 0 else {'CANCELLED'}


class SMM_OT_exportar(bpy.types.Operator):
    bl_idname = 'smm.exportar'
    bl_label = 'Exportar al visor'

    def execute(self, ctx):
        raiz = [o for o in bpy.data.objects if 'smm_maquina' in o.keys()]
        if not raiz:
            self.report({'ERROR'}, 'Falta la propiedad smm_maquina en la raíz'); return {'CANCELLED'}
        out = exportar(str(raiz[0]['smm_maquina']))
        if not out:
            self.report({'ERROR'}, 'El rig tiene errores (ver consola)'); return {'CANCELLED'}
        self.report({'INFO'}, f'Exportado {out}: recarga el visor')
        return {'FINISHED'}


class SMM_OT_pieza(bpy.types.Operator):
    """Convierte el objeto activo en pieza animada (agrega propiedades smm_*)"""
    bl_idname = 'smm.pieza'
    bl_label = 'Hacer pieza animada'
    accion: bpy.props.EnumProperty(items=[(k, k, v) for k, v in ACCIONES.items()])

    def execute(self, ctx):
        o = ctx.active_object
        if not o:
            return {'CANCELLED'}
        o['smm_accion'] = self.accion
        o.setdefault('smm_canal', 'rot_x')
        o.setdefault('smm_notas', '*')
        if self.accion == 'golpe':
            for k, v in (('smm_reposo', 10.0), ('smm_carga', 45.0), ('smm_contacto', 0.0), ('smm_ventana', 0.4), ('smm_asiento', 0.2)):
                o.setdefault(k, v)
        elif self.accion == 'sostener':
            for k, v in (('smm_reposo', 0.0), ('smm_activo', 30.0), ('smm_ataque', 0.06), ('smm_suelta', 0.1)):
                o.setdefault(k, v)
        return {'FINISHED'}


class SMM_PT_panel(bpy.types.Panel):
    bl_label = 'Music Machine'
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = 'Music Machine'

    def draw(self, ctx):
        L = self.layout
        o = ctx.active_object
        if o and 'smm_accion' in o.keys():
            box = L.box()
            box.label(text=f'{o.name}: {o["smm_accion"]}')
            box.label(text=ACCIONES.get(str(o['smm_accion']), '?'))
            for k in sorted(o.keys()):
                if k.startswith('smm_'):
                    box.prop(o, f'["{k}"]', text=k[4:])
        elif o:
            L.operator_menu_enum('smm.pieza', 'accion', text='Hacer pieza animada…')
        L.separator()
        L.label(text=f'{len(piezas())} piezas animadas')
        L.operator('smm.validar')
        L.operator('smm.exportar', icon='EXPORT')


CLASSES = (SMM_OT_validar, SMM_OT_exportar, SMM_OT_pieza, SMM_PT_panel)


def register():
    for c in CLASSES:
        try:
            bpy.utils.unregister_class(c)
        except RuntimeError:
            pass
        bpy.utils.register_class(c)


if __name__ == '__main__':
    register()
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if '--abrir' in argv:
        abrir(argv[argv.index('--abrir') + 1])
    if '--validar' in argv:
        abrir(argv[argv.index('--validar') + 1])
    if '--exportar' in argv:
        exportar(argv[argv.index('--exportar') + 1])
