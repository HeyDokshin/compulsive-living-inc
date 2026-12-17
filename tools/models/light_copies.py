# The Blender half of light_copies.mjs: every thing of a plain .glb thinned out to a share of its triangles.
# blender -b --factory-startup -P light_copies.py -- in.glb out.glb share
import sys

import bpy

src, out, share = sys.argv[sys.argv.index('--') + 1:][:3]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
    bpy.context.view_layer.objects.active = o
    # corners split along the seams of the picture are one again (each face keeps its place in the picture)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.object.mode_set(mode='OBJECT')
    m = o.modifiers.new('thin', 'DECIMATE')
    m.ratio = float(share)
    m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=m.name)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_materials='NONE', export_yup=True)
