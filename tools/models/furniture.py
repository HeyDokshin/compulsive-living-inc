# Blender: generated pieces of furniture (a mesh and 2048 px pictures each, as Meshy makes them) made into a
# light pack with a mask of zones to paint: a (frame, planks, top, base), b (quilt, shade, legs, fittings), c (linen).
# blender -b --factory-startup -P tools/models/furniture.py -- <folder with the .glb files> out.glb [preview.png]
# Which pieces: by the name of the pack, see PACKS (furniture.glb, furniture_more.glb).
# The pack: a node per thing and `<thing>_lod`; one picture, one relief and the mask in the metal/roughness slot
# (green: b, blue: c, neither: a). A node's extras.mean: how light its zones are (linear), to repaint them evenly.
import glob
import math
import os
import sys

import bpy
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
folder, out = args[:2]
preview = args[2] if len(args) > 2 else None
PX, MASK_PX = 1024, 512
LOD = 0.3


def arch(y):
    """How high the chest's side panel goes under the arch of its lid."""
    return np.interp(y, [-0.42, -0.29, 0.05, 0.37, 0.52], [0.315, 0.44, 0.5, 0.44, 0.29])


# Zones by place (x, y, z; z up, the front is -y) and colour (as painted, 0…1): 0 = a, 1 = b, 2 = c.
def bed(p, c):
    wood = (c.max(1) - c.min(1) > 0.3 * c.max(1)) & (c[:, 0] > c[:, 2] * 1.25)
    wood |= p[:, 2] > 0.3  # the headboard above the pillow, however it is lit
    return np.where(wood, 0, np.where(c[:, 1] > c[:, 0] * 1.03, 1, 2))


def chest(p, c):
    x, y, z = abs(p[:, 0]), p[:, 1], p[:, 2]
    panel = (y > -0.42) & (y < 0.52) & (z < arch(y)) & (x < 0.9)
    lock = (x < 0.157) & (y < -0.5) & (z > -0.115) & (z < 0.268)
    handle = (x > 0.792) & (y > -0.235) & (y < 0.335) & (z > -0.2) & (z < -0.05)
    return np.where(((x > 0.662) & ~panel) | lock | handle, 1, 0)


def lamp(p, c):
    return np.where((p[:, 2] > 0.145) & ((np.hypot(p[:, 0], p[:, 1]) > 0.3) | (p[:, 2] > 0.3)), 1, 0)


def by_colour(wood=0.27):
    """Wood is a lively colour, cloth and paint are pale."""
    return lambda p, c: np.where(c.max(1) - c.min(1) > wood * c.max(1), 0, 1)


def wide_bed(p, c):
    r, g = c[:, 0], c[:, 1]
    wood = by_colour()(p, c) == 0
    across = (p[:, 1] > -0.83) & (p[:, 1] < -0.17) & (p[:, 2] > -0.2)  # where the throw lies
    return np.where(across & (wood | (g > r * 0.985)), 1, np.where(wood, 0, 2))


FIRST = {
    'bed': ('Cozy_Wooden_Bed', 4000, bed),
    'chest': ('Wooden_Treasure_Chest', 2600, chest),
    'coffee_table': ('Golden_Oak_Table', 1600, lambda p, c: np.where(p[:, 2] < 0.295, 1, 0)),
    'stool': ('Wooden_Stool', 1800, lambda p, c: np.where(p[:, 2] < 0.565, 1, 0)),
    'table_lamp': ('Classic_Wooden_Table_Lamp', 1800, lamp),
}
MORE = {
    'rocking_chair': ('Classic_Wooden_Rocking_Chair', 3600, by_colour()),
    'hearth_chair': ('Golden_Hearth_Chair', 2200, by_colour()),
    'cloud_chair': ('Cloudwood_Armchair', 2600, by_colour()),
    'wide_bed': ('Serene_Haven_Bed', 4000, wide_bed),
    'pouf': ('Honeywood_Stool', 1800, lambda p, c: np.where(p[:, 2] > 0.11, 1, 0)),
    'mushroom_lamp': ('Mushroom_Glow_Lamp', 1400, lambda p, c: np.where((p[:, 2] > 0.27) | (np.hypot(p[:, 0], p[:, 1]) > 0.3) & (p[:, 2] > 0), 1, 0)),
    'sideboard': ('Rounded_Reed_Sideboard', 2000, by_colour()),
    'low_bench': ('Nordic_Oak_Bench', 2200, lambda p, c: np.where(p[:, 2] < 0.2, 1, 0)),
    'rack': ('Wooden_Storage_Shelf', 2000, by_colour()),
}


def legs(below, longer):
    """Everything under `below` drawn out so many times."""
    return lambda p: np.where(p[:, 2] < below, below + (p[:, 2] - below) * longer, p[:, 2])


def pole(p, lo=-0.6, hi=0.1, longer=3.3):
    """A lamp's stem drawn out; the shade and its chain only go up."""
    grow = (hi - lo) * (longer - 1)
    z = p[:, 2]
    stem = np.hypot(p[:, 0], p[:, 1]) < 0.27
    return np.where(z < lo, z, np.where(stem, z + np.clip((z - lo) / (hi - lo), 0, 1) * grow, z + grow))


# The same things in other proportions (and the same picture).
SHAPES = {'table': ('coffee_table', legs(0.17, 1.77)), 'bar_stool': ('stool', legs(0.5, 1.81)), 'floor_lamp': ('table_lamp', pole)}
# Pack → its things, those told by colour (specks go with what is around them), other proportions.
PACKS = {
    'furniture.glb': (FIRST, {'bed'}, SHAPES),
    'furniture_more.glb': (MORE, {'rocking_chair', 'hearth_chair', 'cloud_chair', 'wide_bed', 'sideboard', 'rack'}, {}),
}
THINGS, SPECKLED, SHAPES = PACKS[os.path.basename(out)]

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def only(*objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[-1]


def pixels(image):
    w, h = image.size
    px = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(px)
    return px.reshape(h, w, 4)


def places(mesh, size):
    """Where in space each texel of the mesh's own picture is, and which texels are used."""
    mesh.calc_loop_triangles()
    co = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    uv = np.empty(len(mesh.loops) * 2)
    mesh.uv_layers.active.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2) * size - 0.5
    at = np.zeros((size, size, 3), dtype=np.float32)
    used = np.zeros((size, size), dtype=bool)
    for t in mesh.loop_triangles:
        a, b, c = uv[list(t.loops)]
        lo = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1, 0)
        hi = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 2, size)
        det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(det) < 1e-9 or (hi <= lo).any():
            continue
        ys, xs = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]
        u = ((xs - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (ys - a[1])) / det
        v = ((b[0] - a[0]) * (ys - a[1]) - (xs - a[0]) * (b[1] - a[1])) / det
        # a little past the edge, so that no seam is left between triangles
        inside = (u > -0.1) & (v > -0.1) & (u + v < 1.1)
        p = co[list(t.vertices)]
        at[ys[inside], xs[inside]] = p[0] + u[inside][:, None] * (p[1] - p[0]) + v[inside][:, None] * (p[2] - p[0])
        used[ys[inside], xs[inside]] = True
    return at, used


def blur(a, r):
    for axis in (0, 1):
        a = sum(np.roll(a, k, axis) for k in range(-r, r + 1)) / (2 * r + 1)
    return a


def flat(image):
    m = bpy.data.materials.new('flat')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    t, e, o = (nt.nodes.new(k) for k in ('ShaderNodeTexImage', 'ShaderNodeEmission', 'ShaderNodeOutputMaterial'))
    t.image = image
    nt.links.new(t.outputs[0], e.inputs[0])
    nt.links.new(e.outputs[0], o.inputs[0])
    return m


def bumps(image):
    m = bpy.data.materials.new('bumps')
    m.use_nodes = True
    nt = m.node_tree
    t, n = nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeNormalMap')
    image.colorspace_settings.name = 'Non-Color'
    t.image = image
    nt.links.new(t.outputs[0], n.inputs['Color'])
    nt.links.new(n.outputs[0], nt.nodes['Principled BSDF'].inputs['Normal'])
    return m


def triangles(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def lighter(o, count):
    d = o.modifiers.new('dec', 'DECIMATE')
    d.ratio = min(1, count / triangles(o))
    only(o)
    bpy.ops.object.modifier_apply(modifier=d.name)


highs, lows, looks = {}, {}, {}
for name, (source, count, zones) in THINGS.items():
    found = glob.glob(os.path.join(folder, f'Meshy_AI_{source}_*.glb'))
    assert found, f'no {source} in {folder}'
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=found[0])
    hi = next(o for o in set(bpy.data.objects) - before if o.type == 'MESH')
    only(hi)
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply()
    bsdf = next(n for n in hi.data.materials[0].node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    picture = bsdf.inputs['Base Color'].links[0].from_node.image
    relief = bsdf.inputs['Normal'].links[0].from_node.inputs['Color'].links[0].from_node.image
    size = picture.size[0]
    at, used = places(hi.data, size)
    zone = np.zeros((size, size), dtype=int)
    zone[used] = zones(at[used], pixels(picture)[..., :3][used])
    shares = [(zone == k) & used for k in range(3)]
    if name in SPECKLED:
        shares = [blur(s.astype(np.float32), 8) for s in shares]
        zone = np.argmax(shares, axis=0)
    mask = np.zeros((size, size, 4), dtype=np.float32)
    mask[..., 1], mask[..., 2], mask[..., 3] = zone == 1, zone == 2, 1
    image = bpy.data.images.new(f'{name}_mask', size, size)
    image.colorspace_settings.name = 'Non-Color'
    image.pixels.foreach_set(mask.ravel())
    image.update()
    looks[name] = [flat(picture), bumps(relief), flat(image)]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.object.mode_set(mode='OBJECT')
    low = hi.copy()
    low.data = hi.data.copy()
    low.name = name
    hi.name = f'{name}_hi'
    sc.collection.objects.link(low)
    lighter(low, count - 4)
    while low.data.uv_layers:
        low.data.uv_layers.remove(low.data.uv_layers[0])
    low.data.uv_layers.new(name='UVMap')
    highs[name], lows[name] = hi, low

only(*lows.values())
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=1.2, island_margin=0.0)
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(margin=0.002)
bpy.ops.object.mode_set(mode='OBJECT')

baked = []
for title, px, kind in (('picture', PX, 'EMIT'), ('relief', PX, 'NORMAL'), ('mask', PX, 'EMIT')):
    image = bpy.data.images.new(title, px, px)
    if title != 'picture':
        image.colorspace_settings.name = 'Non-Color'
    baked.append((image, kind))
target = bpy.data.materials.new('baked')
target.use_nodes = True
node = target.node_tree.nodes.new('ShaderNodeTexImage')
target.node_tree.nodes.active = node
sc.render.engine = 'CYCLES'
sc.cycles.samples = 4
b = sc.render.bake
b.use_selected_to_active = True
b.margin = 6
first = next(iter(lows))
for name, low in lows.items():
    low.data.materials.clear()
    low.data.materials.append(target)
    only(low)
    bpy.ops.object.shade_smooth()
    b.cage_extrusion = max(low.dimensions) * 0.025
    b.max_ray_distance = max(low.dimensions) * 0.07
    for n, h in highs.items():
        h.hide_render = n != name
    for look, (image, kind) in zip(looks[name], baked):
        highs[name].data.materials.clear()
        highs[name].data.materials.append(look)
        node.image = image
        b.use_clear = name == first
        only(highs[name], low)
        bpy.ops.object.bake(type=kind)
for h in highs.values():
    bpy.data.objects.remove(h, do_unlink=True)
picture, relief, mask = (image for image, _ in baked)

# How light each zone is.
px, zones = pixels(picture)[..., :3], pixels(mask)
linear = np.where(px <= 0.04045, px / 12.92, ((px + 0.055) / 1.055) ** 2.4) @ np.array([0.2126, 0.7152, 0.0722])
for name, low in lows.items():
    _, used = places(low.data, PX)
    g, bl = zones[..., 1] > 0.5, zones[..., 2] > 0.5
    low['mean'] = [float(linear[used & z].mean()) if (used & z).any() else 0.0 for z in (~g & ~bl, g, bl)]
    print('THING', name, triangles(low), [round(v, 3) for v in low['mean']])
mask.scale(MASK_PX, MASK_PX)
for image in (picture, relief, mask):
    image.pack()

mat = bpy.data.materials.new('furniture')
mat.use_nodes = True
nt = mat.node_tree
bsdf = nt.nodes['Principled BSDF']
tex = []
for image in (picture, relief, mask):
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = image
    tex.append(t)
nm, split = nt.nodes.new('ShaderNodeNormalMap'), nt.nodes.new('ShaderNodeSeparateColor')
nt.links.new(tex[0].outputs[0], bsdf.inputs['Base Color'])
nt.links.new(tex[1].outputs[0], nm.inputs['Color'])
nt.links.new(nm.outputs[0], bsdf.inputs['Normal'])
nt.links.new(tex[2].outputs[0], split.inputs[0])
nt.links.new(split.outputs['Green'], bsdf.inputs['Roughness'])
nt.links.new(split.outputs['Blue'], bsdf.inputs['Metallic'])


def coords(o):
    p = np.empty(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get('co', p)
    return p.reshape(-1, 3)


def twin(o, name):
    t = o.copy()
    t.data = o.data.copy()
    t.name = name
    sc.collection.objects.link(t)
    return t


for name, (source, shape) in SHAPES.items():
    o = twin(lows[source], name)
    p = coords(o)
    p[:, 2] = shape(p)
    o.data.vertices.foreach_set('co', p.ravel())
    o.data.update()
    lows[name] = o
for name, low in list(lows.items()):
    low.data.materials.clear()
    low.data.materials.append(mat)
    p = coords(low)
    lo, hi = p.min(0), p.max(0)
    p -= [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]
    low.data.vertices.foreach_set('co', p.ravel())
    low.data.update()
    far = twin(low, f'{name}_lod')
    lighter(far, triangles(low) * LOD)
    lows[far.name] = far

only(*lows.values())
bpy.ops.export_scene.gltf(
    filepath=out, export_format='GLB', use_selection=True, export_animations=False, export_yup=True, export_extras=True,
    export_image_format='WEBP', export_image_quality=85, export_meshopt_compression_enable=True,
)
print('exported', out, os.path.getsize(out))

if preview:  # each thing in three sharply different paints
    PAINTS = [None, ('#f6f1e8', '#c0392b', '#34508a'), ('#4a3020', '#f2c14e', '#ffffff'), ('#8fc79a', '#34508a', '#f6bccb')]
    rgb = lambda h: [(int(h[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5)] + [1]

    def painted(o, paint):
        m = flat(picture)
        if not paint:
            return m
        nt = m.node_tree
        t = next(n for n in nt.nodes if n.type == 'TEX_IMAGE')
        e = next(n for n in nt.nodes if n.type == 'EMISSION')
        mk, sp, bw = (nt.nodes.new(k) for k in ('ShaderNodeTexImage', 'ShaderNodeSeparateColor', 'ShaderNodeRGBToBW'))
        mk.image = mask
        nt.links.new(mk.outputs[0], sp.inputs[0])
        nt.links.new(t.outputs[0], bw.inputs[0])
        last = None
        for k, colour in enumerate(paint):
            d, w, s = (nt.nodes.new(x) for x in ('ShaderNodeMath', 'ShaderNodeMath', 'ShaderNodeVectorMath'))
            d.operation, w.operation, s.operation = 'DIVIDE', 'POWER', 'SCALE'
            d.inputs[1].default_value = o['mean'][k] or 1
            w.inputs[1].default_value = 0.75
            s.inputs[0].default_value = rgb(colour)[:3]
            nt.links.new(bw.outputs[0], d.inputs[0])
            nt.links.new(d.outputs[0], w.inputs[0])
            nt.links.new(w.outputs[0], s.inputs['Scale'])
            if last is None:
                last = s.outputs[0]
                continue
            mix = nt.nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            nt.links.new(sp.outputs[k], mix.inputs[0])
            nt.links.new(last, mix.inputs[6])
            nt.links.new(s.outputs[0], mix.inputs[7])
            last = mix.outputs[2]
        nt.links.new(last, e.inputs[0])
        return m

    shown = [o for n, o in lows.items() if not n.endswith('_lod')]
    for i, o in enumerate(shown):
        for j, paint in enumerate(PAINTS):
            t = twin(o, f'preview_{i}_{j}')
            t.data.materials.clear()
            t.data.materials.append(painted(o, paint))
            t.scale = [1 / max(o.dimensions)] * 3
            t.location = (i * 1.25, 0, -j * 1.3)
            t.rotation_euler = (0, 0, math.radians(-25 if j % 2 else 25))
    for o in lows.values():
        o.hide_render = True
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 8
    sc.render.resolution_x, sc.render.resolution_y = 2000, 1150
    sc.view_settings.view_transform = 'Standard'
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 1.275 * len(shown)
    cam.location = (0.625 * (len(shown) - 1), -10, 1.3)
    cam.rotation_euler = (math.radians(75), 0, 0)
    sc.render.filepath = preview
    bpy.ops.render.render(write_still=True)
