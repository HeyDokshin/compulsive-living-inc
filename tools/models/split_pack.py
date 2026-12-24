# Blender: cut a pack (one mesh of many things, as Meshy makes them) into things, light enough for the game:
# one .glb with a node per thing and one picture for all of them.
# blender -b --factory-startup -P split_pack.py -- pack.glb packs.json name out.glb [preview.png]
# packs.json: name → { axes: 'xy' | 'xz' (which two axes the regions below are on; z up), texture (px),
#   bake (true: a new picture; 'faces': no picture, one colour per face, for blocky things; false: keep the
#   pack's own picture, for packs that are light already), drop? (skip
#   loose pieces lower than this), lod? (also a lighter copy of each thing, `<name>_lod`, with this share of
#   its triangles; or { '*': share, name: share } — a thin flower takes less thinning than a bush), clean? ({ name: [r, g, b] }: what is painted red or pink on it becomes this colour — fruit
#   and stray paint on a tree), normals? (true: also bake the fine relief of the pack into a normal map),
#   even? (true: every thing gets as fine a picture, however big it is in the pack; { name: share } for some
#   less), cage? (how far from the light copy the original is looked for, a share of its size), quality?
#   (of the pictures, 85), weld? ({ name: distance }: join points this near first — loose blades that won't
#   thin out otherwise), bright? ({ name: times }: paint it lighter), trees? (true: print where each stands and where fruit can hang), things: { name: [a0, a1, b0, b1, triangles] } }. A loose piece belongs
#   to the thing whose region its middle is in; the others are left out.
import json
import sys

import bpy
import numpy as np
from mathutils import Matrix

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
relief = None
if C.get('normals'):
    link = bsdf.inputs['Normal'].links[0].from_node
    relief = link.inputs['Color'].links[0].from_node.image
    relief.colorspace_settings.name = 'Non-Color'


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




def bumps(image):
    """A material with the pack's own normal map."""
    m = bpy.data.materials.new('bumps')
    m.use_nodes = True
    nt = m.node_tree
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = image
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(t.outputs[0], nm.inputs['Color'])
    nt.links.new(nm.outputs[0], nt.nodes['Principled BSDF'].inputs['Normal'])
    return m


def cleaned(image, colour):
    """The picture with its reds and pinks painted over (linear colour)."""
    m = flat(image)
    nt = m.node_tree
    t = next(n for n in nt.nodes if n.type == 'TEX_IMAGE')
    e = next(n for n in nt.nodes if n.type == 'EMISSION')
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(t.outputs[0], sep.inputs[0])

    def math(op, a, b):
        n = nt.nodes.new('ShaderNodeMath')
        n.operation = op
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                nt.links.new(v, n.inputs[i])
        return n.outputs[0]

    r, g, b = sep.outputs
    red = math('GREATER_THAN', r, math('MULTIPLY', g, 3.2))
    pink = math('MULTIPLY', math('GREATER_THAN', b, math('MULTIPLY', g, 1.1)), math('GREATER_THAN', r, math('MULTIPLY', g, 1.2)))
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    nt.links.new(math('MAXIMUM', red, pink), mix.inputs[0])
    nt.links.new(t.outputs[0], mix.inputs[6])
    # as light and dark as it was painted
    shade = nt.nodes.new('ShaderNodeVectorMath')
    shade.operation = 'SCALE'
    shade.inputs[0].default_value = colour
    nt.links.new(math('MINIMUM', math('MULTIPLY', r, 2.5), 1.3), shade.inputs['Scale'])
    nt.links.new(shade.outputs[0], mix.inputs[7])
    nt.links.new(mix.outputs[2], e.inputs[0])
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
    if n in C.get('weld', {}):
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.remove_doubles(threshold=C['weld'][n])
        bpy.ops.object.mode_set(mode='OBJECT')
    target = C['things'][n][4]
    tris = sum(len(p.vertices) - 2 for p in low.data.polygons)
    if tris > target:
        d = low.modifiers.new('dec', 'DECIMATE')
        d.ratio = target / tris
        bpy.ops.object.modifier_apply(modifier=d.name)
    print('THING', n, tris, '->', sum(len(p.vertices) - 2 for p in low.data.polygons))
    lows[n], highs[n] = low, hi

if C.get('even'):
    share = C['even'] if isinstance(C['even'], dict) else {}
    for n in lows:
        k = share.get(n, 1) / max(highs[n].dimensions)
        for o in (highs[n], lows[n]):
            o.data.transform(Matrix.Scale(k, 4))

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
    if relief:
        relief_out = bpy.data.images.new('relief', PX, PX)
        relief_out.colorspace_settings.name = 'Non-Color'
        relief_out.generated_color = (0.5, 0.5, 1, 1)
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
    bpy.ops.uv.pack_islands(margin=C.get('margin', 0.0015), **({'margin_method': 'FRACTION', 'shape_method': 'AABB'} if 'margin' in C else {}))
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
        b.cage_extrusion = size * C.get('cage', 0.06)
        b.max_ray_distance = size * C.get('cage', 0.06) * 2.5
        for h in highs.values():
            h.hide_render = h is not highs[n]
        if n in C.get('bright', {}):
            m2 = flat(picture)
            next(x for x in m2.node_tree.nodes if x.type == 'EMISSION').inputs['Strength'].default_value = C['bright'][n]
            highs[n].data.materials.clear()
            highs[n].data.materials.append(m2)
        if n in C.get('clean', {}):
            highs[n].data.materials.clear()
            highs[n].data.materials.append(cleaned(picture, C['clean'][n]))
        only(highs[n], low)
        b.use_clear = n == next(iter(lows))
        bpy.ops.object.bake(type='EMIT')
        if relief:
            only(low)
            bpy.ops.object.shade_smooth()
            highs[n].data.materials.clear()
            highs[n].data.materials.append(bumps(relief))
            node.image = relief_out
            only(highs[n], low)
            bpy.ops.object.bake(type='NORMAL')
            node.image = image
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
if relief:
    relief_out.pack()
    rt = mat.node_tree.nodes.new('ShaderNodeTexImage')
    rt.image = relief_out
    nm = mat.node_tree.nodes.new('ShaderNodeNormalMap')
    mat.node_tree.links.new(rt.outputs[0], nm.inputs['Color'])
    mat.node_tree.links.new(nm.outputs[0], mat.node_tree.nodes['Principled BSDF'].inputs['Normal'])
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
if C.get('trees'):
    info = {}
    for n, low in lows.items():
        P = np.array([v.co for v in low.data.vertices])
        lo, hi = P.min(0), P.max(0)
        size = (hi - lo).max()
        foot = P[P[:, 2] < lo[2] + 0.05 * (hi[2] - lo[2])]
        foot = (foot.min(0) + foot.max(0)) / 2
        # as the game has it, in shares of the longest side: x, up, z from the least corner
        game = lambda p: [round(float(v), 4) for v in ((p[0] - lo[0]) / size, (p[2] - lo[2]) / size, (hi[1] - p[1]) / size)]
        hang = []
        d = P - foot
        r = np.hypot(d[:, 0], d[:, 1])
        up = (P[:, 2] - lo[2]) / (hi[2] - lo[2])
        for k in range(6):
            turn = np.angle(np.exp(1j * (np.arctan2(d[:, 1], d[:, 0]) - np.pi / 3 * (k + 0.25))))
            ok = (abs(turn) < 0.35) & (up > 0.4) & (up < 0.75)
            if ok.any():
                i = np.argmax(np.where(ok, r / size - 0.6 * abs(up - (0.48 + 0.1 * (k % 2))), -9))
                hang.append(game(P[i]))
        info[n] = {'dims': [round(float(v), 4) for v in ((hi - lo) / size)[[0, 2, 1]]], 'foot': game(foot), 'hang': hang}
    print('TREES', json.dumps(info))

for n, low in list(lows.items()) if C.get('lod') else []:
    far = low.copy()
    far.data = low.data.copy()
    far.name = f'{n}_lod'
    bpy.context.scene.collection.objects.link(far)
    only(far)
    d = far.modifiers.new('dec', 'DECIMATE')
    d.ratio = C['lod'].get(n, C['lod']['*']) if isinstance(C['lod'], dict) else C['lod']
    bpy.ops.object.modifier_apply(modifier=d.name)
    lows[far.name] = far

only(*lows.values())
bpy.ops.export_scene.gltf(
    filepath=out, export_format='GLB', use_selection=True, export_animations=False, export_yup=True,
    export_normals=not C.get('flat'), export_vertex_color='MATERIAL',
    export_image_format='WEBP', export_image_quality=C.get('quality', 85), export_meshopt_compression_enable=True,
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
