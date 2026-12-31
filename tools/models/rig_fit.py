# Blender: put an unrigged T-pose character on the player's skeleton (joints moved to the character's own
# proportions, bone directions kept — so the player's clips play on it, see `skinned.clipsFrom`).
# blender -b --factory-startup -P rig_fit.py -- rig.glb characters.json name out.glb target_tris tex_size [preview.png] [--plain]
# Without an installed Blender: tools/models/fit_character.mjs, the whole way with Blender's Python package (--plain: that
# one has no library to pack meshes with; and no graphics card there means no preview).
# characters.json: name → { src, color? (a detailed model to bake the color from), and the joints, in the
# model's own units with its feet at 0: hip, neck, armZ, armY, shoulder, wrist, leg (x), legR (radius),
# armR (radius), owner? (the rig's own character: joints stay, clips go into the file), remesh? (a voxel size: build a clean low-poly body from a detailed `src`), thin? (thin out what is behind this y first), spread? (degrees the arms are held off the body), rigid? (boxes that follow one bone),
# pieces? (boxes too, but of the source's loose pieces, those that lie in one whole: straps over a shoulder stay on the back
# when the sleeve under them moves), drop? (boxes of loose pieces that are left out: solid lashes, where the game draws the
# lid with its own), boot? (what is lower than this is all foot; without it, than the ankle),
# ankle? (how high the foot's joint is: near the top of a stiff boot, so that its cuff stays round the leg when the heel
# goes up; without it, at 0.22 of the hip), armpit? (under the arm's axis a sleeve begins this far from the middle, and what
# is nearer is the body's side, for one wider than `shoulder`), keep? (boxes whose corners are not thinned out: where the
# picture has a seam across a pattern; not with `thin`), keepLight? (the same for the light copy when close_seams.mjs makes
# it anew out of the full one, which knows nothing of `keep`: fit_character.mjs passes these on), sharp? (where the skin
# turns by more degrees than this, the shading breaks: after `heal` it is one skin, and the hem of an apron or the edge of
# a belt would be shaded as if round),
# scale? (the source is this many times bigger: the numbers in the weights below are for a character about 1.9 high; the
# joints are measured after it, see rig_measure.py), raise? (degrees the source's arms hang below the horizontal: they are
# turned up about the shoulders first, and the joints are those of the raised arms), heal? (join the source's sides along
# the seams of its picture and put lids on its holes, the open ends of pieces that stick in others, before it is thinned:
# DECIMATE then keeps the skin whole and close_seams.mjs has little to do), rims? (with `heal`: a hole whose edge passes
# through one of these boxes gets no lid: an apron that hangs free of the legs, where the lid would be seen from behind),
# lining? (with `heal`: boxes over a hollow piece, a hat's crown, whose inner skin, all that looks down there, is taken out
# first: where the outer skin has a hole the two are joined, and no lid would close it),
# overArm? (with `heal`: boxes over what lies on the shoulders and is one skin with the sleeves, a hood: no arm moves it. No
# box can tell the two apart where they touch, so it is the skin that lies in one whole, up to the fold where the sleeve begins),
# part? (with `skirt`: half the breadth over which its hem passes from one leg to the other, or it breaks in the middle) }
# Afterwards run tools/models/close_seams.mjs on the full file: the importer splits the mesh along the picture's seams and
# DECIMATE below thins each side on its own, which leaves holes between them (not with `remesh`: that skin is closed).
# And tools/models/sleeves.mjs when sleeves are thicker than `armR`: what is past it stays on the spine.
import json
import math
import sys

import bpy
import bmesh  # (after bpy: the package brings it)
import numpy as np
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index('--') + 1:]
plain = '--plain' in argv
argv = [a for a in argv if a != '--plain']
rig_path, table, name, out_path = argv[:4]
target, tex = int(argv[4]), int(argv[5])
preview = argv[6] if len(argv) > 6 else None
C = json.load(open(table))[name]
hip, neck, arm_z, arm_y = C['hip'], C['neck'], C['armZ'], C['armY']
sx, wx, leg = C['shoulder'], C['wrist'], C['leg']
ar = C['armR']
# where the skin turns in by more than this there is a fold (`overArm`)
FOLD = math.radians(40)

bpy.ops.wm.read_factory_settings(use_empty=True)


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def ss(v, a, b):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def head_share(ax, z):
    """How much of a vertex is head, `ax` from the middle."""
    H = ss(z, neck - 0.04, neck + 0.06)
    # a thick sleeve reaches above the neck line: past the body's edge it is still arm, not head
    return H * (1 - ss(ax, C['bodyX'] - 0.04, C['bodyX'] + 0.04) * (1 - ss(z, arm_z + ar * 1.2, arm_z + ar * 1.5)))


def arm_share(ax, y, z):
    """How much of a vertex is arm: past the shoulder and close to the arm's axis."""
    off = np.hypot(z - arm_z, (y - arm_y) * C.get('armFlat', 0.8))
    root = sx
    if 'armpit' in C:
        # under the arm the body is wider than the shoulder joint is out: its side stays on the spine
        root = sx + (C['armpit'] - sx) * ss(arm_z - z, ar * -0.5, ar * 0.3)
    A = ss(ax, root - 0.07, root + 0.07) * (1 - ss(off, ar, ar * 1.35))
    # past the body's edge everything at arm height is arm (hands may drift off the axis)
    A = np.maximum(A, ss(ax, C['bodyX'], C['bodyX'] + 0.04) * (1 - ss(np.abs(z - arm_z), ar, ar * 1.2)) * (1 - ss(y, arm_y + ar, arm_y + ar * 1.3)))
    return A * (1 - head_share(ax, z))


def raise_arms(o, degrees):
    """Hanging arms turned up to the horizontal about the shoulders."""
    P = np.array([v.co for v in o.data.vertices])
    out, up = np.abs(P[:, 0]) - sx, P[:, 2] - arm_z

    def turned(angle):
        return sx + out * np.cos(angle) - up * np.sin(angle), arm_z + out * np.sin(angle) + up * np.cos(angle)

    # what is arm is told where the arm will be: there it lies along the axis the weights know
    full = math.radians(degrees)
    ax, z = turned(full)
    ax, z = turned(full * arm_share(ax, P[:, 1], z))
    P[:, 0] = np.where(P[:, 0] < 0, -ax, ax)
    P[:, 2] = z
    o.data.vertices.foreach_set('co', P.ravel())
    o.data.update()


def heal(o):
    """The same places are one vertex, and no piece has an open end (a wrist in its sleeve, the back of a beak)."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    if C.get('lining'):
        inside = [f for f in bm.faces if f.normal.z < 0 and any(all(lo <= at <= hi for v in f.verts for at, lo, hi in zip(v.co, box[0::2], box[1::2])) for box in C['lining'])]
        assert inside, 'no inner skin in the lining'
        print('lining', len(inside))
        bmesh.ops.delete(bm, geom=inside, context='FACES')
    lids = bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)['faces']
    if C.get('rims'):
        free = [f for f in lids if any(all(lo <= at <= hi for at, lo, hi in zip(v.co, box[0::2], box[1::2])) for v in f.verts for box in C['rims'])]
        assert free, 'no hole at the rims'
        lids = [f for f in lids if f not in free]
        bmesh.ops.delete(bm, geom=free, context='FACES_ONLY')
    uv = bm.loops.layers.uv.active
    for f in lids:
        # (nobody sees it: one point of the picture beside it, so that it covers nothing there)
        beside = next(l for l in f.loops[0].link_loops)
        at = next(l for l in beside.face.loops if l.vert == f.loops[0].vert)[uv].uv.copy()
        for l in f.loops:
            l[uv].uv = at
    print('lids', len(lids), 'still open', sum(e.is_boundary for e in bm.edges))
    bm.to_mesh(o.data)
    bm.free()


def import_mesh(path):
    """The file's mesh in world space, no parents, as big as asked, feet at 0, arms held out."""
    objs = import_glb(path)
    o = max((o for o in objs if o.type == 'MESH'), key=lambda o: len(o.data.vertices))
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for x in objs:
        if x is not o:
            bpy.data.objects.remove(x, do_unlink=True)
    if C.get('scale'):
        o.scale = (C['scale'],) * 3
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.location.z = -min(v.co.z for v in o.data.vertices)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    if C.get('raise'):
        raise_arms(o, C['raise'])
    if C.get('heal'):
        heal(o)
    return o


rig_objs = import_glb(rig_path)
arm = next(o for o in rig_objs if o.type == 'ARMATURE')
for o in rig_objs:
    if o is not arm and o.type == 'MESH':
        bpy.data.objects.remove(o, do_unlink=True)
for pb in arm.pose.bones:
    pb.custom_shape = None
actions = {a.name: a for a in bpy.data.actions}
body = import_mesh(C['src'])
body.name = 'Body'

# --- textures: color (baked from the detailed model, or the file's own) and normal, shrunk ---
src_mat = body.data.materials[0]


def image_behind(sock):
    seen = [sock]
    while seen:
        for link in seen.pop().links:
            if link.from_node.type == 'TEX_IMAGE':
                return link.from_node.image
            seen.extend(i for i in link.from_node.inputs if i.links)
    return None


src_bsdf = next(n for n in src_mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
color = image_behind(src_bsdf.inputs['Base Color'])
normal = image_behind(src_bsdf.inputs['Normal'])
bake_normal = bool(C.get('remesh'))
if C.get('remesh'):
    # a closed low-poly skin around the detailed model, unwrapped anew
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    d = body.modifiers.new('pre', 'DECIMATE')
    d.ratio = min(1.0, 200000 / len(body.data.polygons))
    bpy.ops.object.modifier_apply(modifier=d.name)
    r = body.modifiers.new('remesh', 'REMESH')
    r.mode = 'VOXEL'
    r.voxel_size = C['remesh']
    bpy.ops.object.modifier_apply(modifier=r.name)
    d = body.modifiers.new('dec', 'DECIMATE')
    d.ratio = min(1.0, target / sum(len(p.vertices) - 2 for p in body.data.polygons))
    d.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=d.name)
    bpy.ops.object.shade_smooth()
    body.data.materials.clear()
    src_mat = bpy.data.materials.new('bake')
    src_mat.use_nodes = True
    body.data.materials.append(src_mat)
    while body.data.uv_layers:
        body.data.uv_layers.remove(body.data.uv_layers[0])
    body.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=1.2, island_margin=0.003, area_weight=0.6)
    bpy.ops.uv.pack_islands(margin=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')
    C['color'] = C['src']
if C.get('color'):
    hi = import_mesh(C['color'])
    for m in hi.data.materials:
        for n in m.node_tree.nodes:
            if n.type == 'BSDF_PRINCIPLED':
                for link in list(n.inputs['Metallic'].links):
                    m.node_tree.links.remove(link)
                n.inputs['Metallic'].default_value = 0.0
    # the low model's only image may sit in the color slot: it's the normal map
    if not normal:
        normal = color
    color = bpy.data.images.new('color', 2048, 2048)
    node = src_mat.node_tree.nodes.new('ShaderNodeTexImage')
    node.image = color
    src_mat.node_tree.nodes.active = node
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 1
    b = sc.render.bake
    b.use_selected_to_active = True
    b.cage_extrusion = 0.03
    b.margin = 8
    b.use_pass_direct = b.use_pass_indirect = False
    b.use_pass_color = True
    bpy.ops.object.select_all(action='DESELECT')
    hi.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.bake(type='DIFFUSE')
    if bake_normal:
        normal = bpy.data.images.new('normal', 2048, 2048)
        normal.colorspace_settings.name = 'Non-Color'
        node.image = normal
        bpy.ops.object.bake(type='NORMAL')
    bpy.data.objects.remove(hi, do_unlink=True)
print('images', color and color.name, normal and normal.name)

mat = bpy.data.materials.new('Body')
mat.use_nodes = True
mat.use_backface_culling = True
nt = mat.node_tree
bsdf = nt.nodes['Principled BSDF']
bsdf.inputs['Roughness'].default_value = 0.85
for img, kind in ((color, 'color'), (normal, 'normal')):
    if not img:
        continue
    img.scale(tex, tex)
    img.pack()
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = img
    if kind == 'color':
        nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    else:
        img.colorspace_settings.name = 'Non-Color'
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
body.data.materials.clear()
body.data.materials.append(mat)

# --- loose pieces: told apart now, while every piece is still whole ---
def pieces_in(boxes):
    """For each box the vertices of the source's loose pieces that lie in it whole: [bone, x0, x1, y0, y1, z0, z1]."""
    P = np.array([v.co for v in body.data.vertices])
    # (the importer splits a piece along the picture's seams: the same place is the same vertex)
    place = np.unique(P.round(5), axis=0, return_inverse=True)[1].ravel()
    ends = place[np.array([tuple(e.vertices) for e in body.data.edges])]
    piece = np.arange(place.max() + 1)
    while True:
        low = np.minimum(piece[ends[:, 0]], piece[ends[:, 1]])
        was = piece.copy()
        np.minimum.at(piece, ends[:, 0], low)
        np.minimum.at(piece, ends[:, 1], low)
        piece = piece[piece]
        if (piece == was).all():
            break
    of = piece[place]
    found = []
    for what, *box in boxes:
        lo, hi = np.array(box[0::2]), np.array(box[1::2])
        out_of = np.unique(of[((P < lo) | (P > hi)).any(axis=1)])
        mine = np.nonzero(~np.isin(of, out_of))[0]
        assert len(mine), f'no loose piece in {box}'
        print('pieces', what, len(np.unique(of[mine])))
        found.append(mine.tolist())
    return found


def over_arms(boxes):
    """The vertices of all skin that lies whole in one of the boxes, where a skin also ends at a fold (a hood's edge on a sleeve)."""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    left, found = set(bm.faces), set()
    while left:
        skin, near = [], [left.pop()]
        while near:
            f = near.pop()
            skin.append(f)
            for e in f.edges:
                # (below zero: folded in)
                if e.is_manifold and e.calc_face_angle_signed() > -FOLD:
                    beyond = [g for g in e.link_faces if g in left]
                    left.difference_update(beyond)
                    near += beyond
        mine = {v for f in skin for v in f.verts}
        if any(all(lo <= at <= hi for v in mine for at, lo, hi in zip(v.co, box[0::2], box[1::2])) for box in boxes):
            print('over the arms', len(mine))
            found |= {v.index for v in mine}
    bm.free()
    assert found, 'nothing lies over the arms'
    return sorted(found)


if C.get('drop'):
    gone = {i for mine in pieces_in([['dropped', *box] for box in C['drop']]) for i in mine}
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index in gone], context='VERTS')
    bm.to_mesh(body.data)
    bm.free()
if C.get('pieces'):
    for i, mine in enumerate(pieces_in(C['pieces'])):
        body.vertex_groups.new(name=f'piece{i}').add(mine, 1.0, 'REPLACE')

if C.get('overArm'):
    body.vertex_groups.new(name='overArm').add(over_arms(C['overArm']), 1.0, 'REPLACE')

# --- triangles ---
tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
if tris > target * 1.05:
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    d = body.modifiers.new('dec', 'DECIMATE')
    d.ratio = target / tris
    keep = C.get('keep')
    if keep:
        # the corners in these boxes stay as they are: across a seam the picture would jump where one is taken away
        P = np.array([v.co for v in body.data.vertices])
        others = body.vertex_groups.new(name='others')
        kept = np.zeros(len(P), bool)
        for x0, x1, y0, y1, z0, z1 in keep:
            kept |= ((P >= (x0, y0, z0)) & (P <= (x1, y1, z1))).all(axis=1)
        others.add(np.nonzero(~kept)[0].tolist(), 1.0, 'REPLACE')
        d.vertex_group = 'others'
    thin = 'thin' in C and target > 20000
    if thin:
        # thin out the back (quills) and leave the face as it is: y past this, the whole budget's worth
        back = body.vertex_groups.new(name='thin')
        back.add([v.index for v in body.data.vertices if v.co.y > C['thin']], 1.0, 'REPLACE')
        d.vertex_group = 'thin'
    bpy.ops.object.modifier_apply(modifier=d.name)
    if keep:
        body.vertex_groups.remove(body.vertex_groups['others'])
    if thin:
        body.vertex_groups.remove(back)
print('tris', tris, '->', sum(len(p.vertices) - 2 for p in body.data.polygons))

# --- joints ---
elbow = sx + (wx - sx) * 0.48
knee, ankle = hip * 0.55, hip * 0.22
if 'ankle' in C:
    # (the knee keeps its place between the hip and the ankle)
    ankle = C['ankle']
    knee = ankle + (hip - ankle) * 0.42
chest = arm_z - 0.04
mid = C.get('midY', 0.0)
J = {
    'spine': (0, mid, hip + 0.04),
    'spine.001': (0, mid, hip + 0.04 + (chest - hip) * 0.3),
    'spine.002': (0, mid, hip + 0.04 + (chest - hip) * 0.6),
    'spine.003': (0, mid, chest),
    'spine.004': (0, mid, neck),
    'spine.005': (0, mid, neck + 0.08),
}
for side, s in (('L', 1), ('R', -1)):
    J[f'shoulder.{side}'] = (s * sx * 0.35, arm_y, arm_z)
    J[f'upper_arm.{side}'] = (s * sx, arm_y, arm_z)
    J[f'forearm.{side}'] = (s * elbow, arm_y, arm_z)
    J[f'hand.{side}'] = (s * wx, arm_y, arm_z)
    for i, f in enumerate(('f_middle.01', 'f_middle.02', 'f_middle.03')):
        J[f'{f}.{side}'] = (s * (wx + 0.06 + 0.03 * i), arm_y, arm_z)
    for i, f in enumerate(('thumb.01', 'thumb.02', 'thumb.03')):
        J[f'{f}.{side}'] = (s * (wx + 0.03 + 0.02 * i), arm_y - 0.04 - 0.02 * i, arm_z)
    J[f'thigh.{side}'] = (s * leg, mid, hip)
    J[f'shin.{side}'] = (s * leg, mid, knee)
    J[f'foot.{side}'] = (s * leg, mid, ankle)
    J[f'toe.{side}'] = (s * leg, mid - 0.14, 0.02)

if C.get('owner'):
    J = {b.name: tuple(b.head_local) for b in arm.data.bones}
    elbow, knee, ankle = J['forearm.L'][0], J['shin.L'][2], J['foot.L'][2]
boy_rest = {b.name: b.matrix_local.copy() for b in arm.data.bones}
boy_hip = boy_rest['spine'].translation.z
bpy.ops.object.select_all(action='DESELECT')
arm.select_set(True)
bpy.context.view_layer.objects.active = arm
print('armature scale', tuple(arm.scale), 'loc', tuple(arm.location))
bpy.ops.object.mode_set(mode='EDIT')
for eb in arm.data.edit_bones:
    eb.use_connect = False
spread = math.radians(C.get('spread', 0))
for eb in arm.data.edit_bones:
    head = Vector(J[eb.name])
    m = boy_rest[eb.name].to_3x3()
    if spread and eb.name[:-2] in ('upper_arm', 'forearm', 'hand', 'f_middle.01', 'f_middle.02', 'f_middle.03', 'thumb.01', 'thumb.02', 'thumb.03'):
        # the bones rest lower than the mesh's arms: every clip then holds the arms that much higher
        m = Matrix.Rotation(spread if eb.name.endswith('.L') else -spread, 3, 'Y') @ m
    length = eb.length
    m4 = m.to_4x4()
    m4.translation = head
    eb.matrix = m4
    eb.length = length
bpy.ops.object.mode_set(mode='OBJECT')

# --- weights, by where a vertex is ---
def taken(name):
    """Which vertices are in a group made before the thinning (1 or 0 of each); the group goes."""
    group = body.vertex_groups[name]
    q = np.array([any(g.group == group.index and g.weight > 0.5 for g in v.groups) for v in body.data.vertices], float)
    body.vertex_groups.remove(group)
    return q


P = np.array([v.co for v in body.data.vertices])
x, y, z = P[:, 0], P[:, 1], P[:, 2]
ax = np.abs(x)

W = {b.name: np.zeros(len(P)) for b in arm.data.bones}
H = head_share(ax, z)
A = arm_share(ax, y, z)
if C.get('overArm'):
    A *= 1 - taken('overArm')
rest = 1 - A
# the torso up the spine
hs = [J[f'spine.00{i}'][2] if i else J['spine'][2] for i in range(6)]
bands = [np.ones(len(P))]
for i in range(1, 4):
    bands.append(ss(z, hs[i] - 0.06, hs[i] + 0.06))
bands.append(H)
bands.append(ss(z, neck + 0.02, neck + 0.12))
names = ['spine'] + [f'spine.00{i}' for i in range(1, 6)]
# legs: below the hips; clothes and fur away from a leg follow it less and never its shin
Lg = 1 - ss(z, hip - 0.08, hip + 0.07)
part = 0.035
if 'part' in C:
    # (what hangs over both legs passes from one to the other over a breadth, not in a step)
    part = part + (C['part'] - part) * ss(z, C['skirt'] - 0.02, C['skirt'] + 0.02)
side_l = ss(x, -part, part)
for i, n in enumerate(names):
    up = bands[i + 1] if i + 1 < len(bands) else 0
    W[n] += rest * (bands[i] - np.minimum(bands[i], up)) * (1 - Lg)
W['spine'] *= 1
lr = C['legR']
for side, s, share in (('L', 1, side_l), ('R', -1, 1 - side_l)):
    d = np.hypot(x - s * leg, (y - mid) * 0.7)
    near = 1 - ss(d, lr, lr * 1.6)
    if C.get('skirt'):
        near = near * (1 - ss(z, C['skirt'] - 0.02, C['skirt'] + 0.02))
    # a skirt sways half with the legs
    loose = C.get('loose', 0.55)
    k = rest * Lg * share
    hold = loose + (1 - loose) * near
    shin = 1 - ss(z, knee - 0.05, knee + 0.05)
    foot = 1 - (ss(z, C['boot'] - 0.02, C['boot'] + 0.02) if 'boot' in C else ss(z, ankle - 0.04, ankle + 0.04))
    W[f'thigh.{side}'] += k * hold * (1 - shin * near)
    W[f'shin.{side}'] += k * hold * shin * near * (1 - foot)
    W[f'foot.{side}'] += k * hold * shin * near * foot
    W['spine'] += k * (1 - hold)
    m = (x * s > 0).astype(float)
    fore = ss(ax, elbow - 0.06, elbow + 0.06)
    hand = ss(ax, wx - 0.04, wx + 0.04)
    W[f'upper_arm.{side}'] += A * m * (1 - fore)
    W[f'forearm.{side}'] += A * m * fore * (1 - hand)
    W[f'hand.{side}'] += A * m * hand
# boxes that follow one bone (a tail, a bag, a pack of quills): [bone, x0, x1, y0, y1, z0, z1]
for bone, x0, x1, y0, y1, z0, z1 in C.get('rigid', []):
    e = 0.03
    q = ss(x, x0 - e, x0 + e) * (1 - ss(x, x1 - e, x1 + e)) * ss(y, y0 - e, y0 + e) * (1 - ss(y, y1 - e, y1 + e)) * ss(z, z0 - e, z0 + e) * (1 - ss(z, z1 - e, z1 + e))
    for n in W:
        W[n] *= 1 - q
    W[bone] += q
for i, (bone, *_) in enumerate(C.get('pieces', [])):
    q = taken(f'piece{i}')
    for n in W:
        W[n] *= 1 - q
    W[bone] += q
total = sum(W.values())
assert total.min() > 0.9, total.min()
for n, w in W.items():
    g = body.vertex_groups.new(name=n)
    for i in np.nonzero(w > 0.01)[0]:
        g.add([int(i)], float(w[i]), 'REPLACE')
bpy.ops.object.select_all(action='DESELECT')
body.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
bpy.ops.object.vertex_group_normalize_all(lock_active=False)
bpy.ops.object.shade_smooth()
if 'sharp' in C:
    # (the source's own normals are of corners that are no more)
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(C['sharp']))
body.parent = arm
body.matrix_parent_inverse = arm.matrix_world.inverted()
am = body.modifiers.new('arm', 'ARMATURE')
am.object = arm

# --- export: the bind pose, no clips ---
if arm.animation_data and not C.get('owner'):
    arm.animation_data_clear()
for pb in arm.pose.bones:
    pb.matrix_basis = Matrix()
bpy.ops.object.select_all(action='DESELECT')
arm.select_set(True)
body.select_set(True)
if out_path != '-':
    bpy.ops.export_scene.gltf(
        filepath=out_path, export_format='GLB', use_selection=True, export_animations=bool(C.get('owner')), export_animation_mode='ACTIONS',
        export_force_sampling=True, export_optimize_animation_size=True, export_skins=True,
        export_image_format='WEBP', export_image_quality=86, export_meshopt_compression_enable=not plain, export_yup=True,
        export_def_bones=False, export_rest_position_armature=True,
    )
    print('exported', out_path)

# --- preview: the clips as the game plays them (the player's local bone rotations) ---
if preview:
    arm.animation_data_clear()
    ghost = import_glb(rig_path)
    g_arm = next(o for o in ghost if o.type == 'ARMATURE')
    for o in ghost:
        if o.type == 'MESH':
            o.hide_render = True
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'
    sc.display.shading.color_type = 'TEXTURE'
    sc.render.resolution_x = sc.render.resolution_y = 300
    sc.view_settings.view_transform = 'Standard'
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 2.3
    k = J['spine'][2] / boy_hip
    g_arm.animation_data_create()
    acts = {a.name.split('.')[0]: a for a in bpy.data.actions}
    EV = np.array([tuple(e.vertices) for e in body.data.edges])
    R0 = np.array([v.co for v in body.data.vertices])
    L0 = np.linalg.norm(R0[EV[:, 0]] - R0[EV[:, 1]], axis=1)
    # every clip, a few frames of each, for spikes (edges pulled far out); then the pictures
    sweep = [(None, n, int(a.frame_range[0] + (a.frame_range[1] - a.frame_range[0]) * q / 8), 0) for n, a in acts.items() for q in range(9)]
    worst = [0.0]
    for tag, act, frame, deg in sweep + list((('0idle', 'Idle_12', 20, 25), ('1idleb', 'Idle_12', 20, 205), ('2walk', 'Walking', 4, 25), ('3walk', 'Walking', 14, 90), ('4run', 'Running', 4, 40), ('5sit', 'Stand_to_Sit_Transition_M', 112, 40))):
        g_arm.animation_data.action = acts[act]
        if hasattr(g_arm.animation_data, 'action_slot') and acts[act].slots:
            g_arm.animation_data.action_slot = acts[act].slots[0]
        sc.frame_set(frame)
        bpy.context.view_layer.update()
        dg = g_arm.evaluated_get(bpy.context.evaluated_depsgraph_get())
        for pb in arm.pose.bones:
            gp = dg.pose.bones[pb.name]
            local = (gp.parent.matrix.inverted() @ gp.matrix) if gp.parent else gp.matrix
            own = pb.bone.matrix_local
            ol = (pb.parent.bone.matrix_local.inverted() @ own) if pb.parent else own
            m = local.to_quaternion().to_matrix().to_4x4()
            t = ol.translation.copy()
            if not pb.parent:
                t.z += (gp.matrix.translation.z - boy_rest['spine'].translation.z) * k
            m.translation = t
            pb.matrix_basis = ol.inverted() @ m
        if tag is None:
            bpy.context.view_layer.update()
            ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.vertices
            Q = np.array([v.co for v in ev])
            grew = np.linalg.norm(Q[EV[:, 0]] - Q[EV[:, 1]], axis=1) - L0
            spikes = int((grew > 0.12).sum())
            if grew.max() > worst[0]:
                worst = [float(grew.max()), act, frame, spikes, R0[EV[int(grew.argmax()), 0]].round(2).tolist()]
            continue
        r = math.radians(deg)
        cam.location = (5 * math.sin(r), -5 * math.cos(r), 0.95)
        cam.rotation_euler = (math.pi / 2, 0, r)
        sc.render.filepath = preview.replace('.png', f'_{tag}.png')
        bpy.ops.render.render(write_still=True)
    print('most pulled edge', worst)
