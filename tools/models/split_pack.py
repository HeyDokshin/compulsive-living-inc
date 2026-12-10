# Blender: cut a pack (one mesh of many things, as Meshy makes them) into things, light enough for the game:
# one .glb with a node per thing and one picture for all of them.
# blender -b --factory-startup -P split_pack.py -- pack.glb packs.json name out.glb [preview.png]
# packs.json: name → { axes: 'xy' | 'xz' (which two axes the regions below are on; z up), texture (px),
#   bake (true: a new picture; 'faces': no picture, one colour per face, for blocky things; false: keep the
#   pack's own picture, for packs that are light already), drop? (skip
#   loose pieces lower than this), things: { name: [a0, a1, b0, b1, triangles] } }. A loose piece belongs
#   to the thing whose region its middle is in; the others are left out.
import json
import sys

import bpy
import numpy as np

src, table, name, out = sys.argv[sys.argv.index('--') + 1:][:4]
preview = (sys.argv[sys.argv.index('--') + 1:] + [None])[4]
C = json.load(open(table))[name]
PX = C['texture']

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)


def only(*objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[-1]


whole = next(o for o in bpy.data.objects if o.type == 'MESH')
only(whole)
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply()
bsdf = next(n for n in whole.data.materials[0].node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
picture = bsdf.inputs['Base Color'].links[0].from_node.image


def flat(image):
    """A material that is just the picture."""
    m = bpy.data.materials.new('flat')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = image
    e = nt.nodes.new('ShaderNodeEmission')
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(t.outputs[0], e.inputs[0])
    nt.links.new(e.outputs[0], o.inputs[0])
    return m


whole.data.materials.clear()
whole.data.materials.append(flat(picture))
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.remove_doubles(threshold=1e-5)
bpy.ops.mesh.separate(type='LOOSE')
bpy.ops.object.mode_set(mode='OBJECT')

axes = ['xyz'.index(a) for a in C['axes']]
groups = {n: [] for n in C['things']}
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    P = np.array([v.co for v in o.data.vertices])
    lo, hi = P.min(0), P.max(0)
    a, b = ((lo + hi) / 2)[axes]
    owner = next((n for n, (a0, a1, b0, b1, _) in C['things'].items() if a0 <= a <= a1 and b0 <= b <= b1), None)
    if owner is None or hi[2] - lo[2] < C.get('drop', 0):
        bpy.data.objects.remove(o, do_unlink=True)
    else:
        groups[owner].append(o)

lows, highs = {}, {}
for n, parts in groups.items():
    assert parts, f'nothing in the region of {n}'
    only(*parts)
    if len(parts) > 1:
        bpy.ops.object.join()
    hi = bpy.context.view_layer.objects.active
    hi.name = f'{n}_hi'
    low = hi.copy()
    low.data = hi.data.copy()
    low.name = n
    bpy.context.scene.collection.objects.link(low)
    only(low)
    target = C['things'][n][4]
    tris = sum(len(p.vertices) - 2 for p in low.data.polygons)
    if tris > target:
        d = low.modifiers.new('dec', 'DECIMATE')
        d.ratio = target / tris
        bpy.ops.object.modifier_apply(modifier=d.name)
    print('THING', n, tris, '->', sum(len(p.vertices) - 2 for p in low.data.polygons))
    lows[n], highs[n] = low, hi

if C['bake'] == 'faces':
    from mathutils.bvhtree import BVHTree

    W, H = picture.size
    px = np.empty(W * H * 4, dtype=np.float32)
    picture.pixels.foreach_get(px)
    px = px.reshape(H, W, 4)
    for n, low in lows.items():
        hi = highs[n].data
        hi.calc_loop_triangles()
        tri = np.array([t.vertices for t in hi.loop_triangles])
        loops = np.array([t.loops for t in hi.loop_triangles])
        uvs = np.empty(len(hi.loops) * 2)
        hi.uv_layers.active.data.foreach_get('uv', uvs)
        middle = uvs.reshape(-1, 2)[loops].mean(1)
        tree = BVHTree.FromPolygons([v.co for v in hi.vertices], tri.tolist())
        colour = low.data.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
        for f in low.data.polygons:
            got = []
            ring = [low.data.vertices[v].co for v in f.vertices]
            for at in [f.center] + [f.center.lerp(c, 0.5) for c in ring]:
                _, _, i, _ = tree.find_nearest(at)
                u, v = middle[i]
                got.append(px[int(v * H) % H, int(u * W) % W, :3])
            c = np.median(got, axis=0)
            c = np.round(c * 16) / 16  # few colours: neighbouring faces share their corners
            for li in f.loop_indices:
                colour.data[li].color_srgb = (*c, 1)
        while low.data.uv_layers:
            low.data.uv_layers.remove(low.data.uv_layers[0])
    image = None
elif C['bake']:
    image = bpy.data.images.new('pack', PX, PX)
    for low in lows.values():
        while low.data.uv_layers:
            low.data.uv_layers.remove(low.data.uv_layers[0])
        low.data.uv_layers.new(name='UVMap')
    only(*lows.values())
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=1.2, island_margin=0.0, area_weight=0.5)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=0.0015)
    bpy.ops.object.mode_set(mode='OBJECT')
    m = bpy.data.materials.new('baked')
    m.use_nodes = True
    node = m.node_tree.nodes.new('ShaderNodeTexImage')
    node.image = image
    m.node_tree.nodes.active = node
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 1
    b = sc.render.bake
    b.use_selected_to_active = True
    b.margin = 4
    for n, low in lows.items():
        low.data.materials.clear()
        low.data.materials.append(m)
        size = max(low.dimensions)
        b.cage_extrusion = size * 0.06
        b.max_ray_distance = size * 0.15
        for h in highs.values():
            h.hide_render = h is not highs[n]
        only(highs[n], low)
        b.use_clear = n == next(iter(lows))
        bpy.ops.object.bake(type='EMIT')
else:
    image = picture
for h in highs.values():
    bpy.data.objects.remove(h, do_unlink=True)
if image:
    image.scale(PX, PX)
    image.pack()

mat = bpy.data.materials.new('pack')
mat.use_nodes = True
t = mat.node_tree.nodes.new('ShaderNodeTexImage' if image else 'ShaderNodeVertexColor')
if image:
    t.image = image
else:
    t.layer_name = 'Color'
mat.node_tree.links.new(t.outputs[0], mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
for n, low in lows.items():
    low.data.materials.clear()
    low.data.materials.append(mat)
    P = np.array([v.co for v in low.data.vertices])
    lo, hi = P.min(0), P.max(0)
    for v in low.data.vertices:
        v.co.x -= (lo[0] + hi[0]) / 2
        v.co.y -= (lo[1] + hi[1]) / 2
        v.co.z -= lo[2]
    only(low)
    (bpy.ops.object.shade_flat if C.get('flat') else bpy.ops.object.shade_smooth)()
only(*lows.values())
bpy.ops.export_scene.gltf(
    filepath=out, export_format='GLB', use_selection=True, export_animations=False, export_yup=True,
    export_normals=not C.get('flat'), export_vertex_color='MATERIAL',
    export_image_format='WEBP', export_image_quality=85, export_meshopt_compression_enable=True,
)
print('exported', out)

if preview:
    for i, low in enumerate(lows.values()):
        size = max(low.dimensions)
        low.scale = [1 / size] * 3
        low.location = ((i % 7) * 1.25, 0, -(i // 7) * 1.25)
        if image:
            low.data.materials[0] = flat(image)
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.color_type = 'TEXTURE' if image else 'VERTEX'
    sc.render.resolution_x, sc.render.resolution_y = 1400, 800
    sc.view_settings.view_transform = 'Standard'
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 9.5
    cam.location = (3.75, -10, 2)
    cam.rotation_euler = (1.25, 0, 0)
    sc.render.filepath = preview
    bpy.ops.render.render(write_still=True)
