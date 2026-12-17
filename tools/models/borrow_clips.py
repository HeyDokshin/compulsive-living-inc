# Clips of a Meshy (Mixamo-boned) character for our skeleton, and that character's own mesh stood into a T.
# blender -b --factory-startup -P tools/models/borrow_clips.py -- <rig.glb> <meshy_animate.glb> <walks.glb | -> [tpose.glb]
#
# Both files have some clips in common (COMMON): from them each bone's fixed turn between the two
# skeletons is measured, so nothing about rest poses is guessed. Walks are cut to the one step cycle that
# closes best, started on the same foot as the rig's own `Walking`, and their ends are blended together.
import bpy, sys, math
from mathutils import Matrix, Quaternion, Vector

argv = sys.argv[sys.argv.index('--') + 1:]
rig_path, src_path, out_path = argv[:3]
tpose = argv[3] if len(argv) > 3 else None
COMMON = ['Walking', 'Walk_Slowly_and_Look_Around', 'Running']
WALKS = ['Casual_Walk', 'Funky_Walk', 'Quick_Walk', 'Thoughtful_Walk', 'Walking_Woman']
BONES = {
    'spine': 'Hips', 'spine.001': 'Spine', 'spine.002': 'Spine1', 'spine.003': 'Spine2', 'spine.004': 'Neck', 'spine.005': 'Head',
    **{f'{b}.{s}': f'{"Left" if s == "L" else "Right"}{m}' for s in 'LR' for b, m in (
        ('shoulder', 'Shoulder'), ('upper_arm', 'Arm'), ('forearm', 'ForeArm'), ('hand', 'Hand'),
        ('thigh', 'UpLeg'), ('shin', 'Leg'), ('foot', 'Foot'), ('toe', 'ToeBase'))},
}

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = 30


def load(path):
    had_o, had_a = set(bpy.data.objects), set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=path)
    objs = [o for o in bpy.data.objects if o not in had_o]
    acts = {a.name.split('.')[0]: a for a in bpy.data.actions if a not in had_a}
    return next(o for o in objs if o.type == 'ARMATURE'), [o for o in objs if o.type == 'MESH'], acts


rig, rig_mesh, rig_acts = load(rig_path)
src, src_mesh, src_acts = load(src_path)
short = {pb.name.split(':')[-1]: pb.name for pb in src.pose.bones}
pairs = [(b, short[m]) for b, m in BONES.items() if b in rig.pose.bones and m in short]
print('bones paired', len(pairs), 'of', len(rig.pose.bones))


def play(arm, act):
    arm.animation_data_create()
    arm.animation_data.action = act
    if act.slots:
        arm.animation_data.action_slot = act.slots[0]


def turns(arm, name):
    return (arm.matrix_world.to_3x3().normalized() @ arm.pose.bones[name].matrix.to_3x3().normalized()).to_quaternion()


def mean(qs):
    ref, acc = qs[0], [0.0] * 4
    for q in qs:
        s = -1 if q.dot(ref) < 0 else 1
        acc = [a + s * c for a, c in zip(acc, q)]
    return Quaternion(acc).normalized()


# --- the fixed turn between each pair of bones ---
seen = {b: [] for b, _ in pairs}
for clip in COMMON:
    if clip not in rig_acts or clip not in src_acts:
        continue
    play(rig, rig_acts[clip]), play(src, src_acts[clip])
    a, b = rig_acts[clip].frame_range, src_acts[clip].frame_range
    for i in range(40):
        t = i / 39
        f = b[0] + (b[1] - b[0]) * t
        sc.frame_set(int(f), subframe=f % 1)
        s = {m: turns(src, m) for _, m in pairs}
        f = a[0] + (a[1] - a[0]) * t
        sc.frame_set(int(f), subframe=f % 1)
        for n, m in pairs:
            seen[n].append(s[m].inverted() @ turns(rig, n))


def steady_mean(qs):
    """The mean of the half that agree best (feet are planted by each character's own leg length)."""
    for _ in range(4):
        m = mean(qs if _ == 0 else near)
        near = sorted(qs, key=lambda q: -abs(q.dot(m)))[:len(qs) // 2]
    return mean(near)


fixed = {n: steady_mean(q) for n, q in seen.items()}
for n, q in seen.items():
    off = sorted(math.degrees(2 * math.acos(min(1, abs(x.dot(fixed[n]))))) for x in q)
    print(f'  {n:12s} off by {off[len(off) // 2]:5.1f} deg (worst {off[-1]:.1f})')

rest = {b.name: (rig.matrix_world.to_3x3().normalized() @ b.matrix_local.to_3x3().normalized()).to_quaternion() for b in rig.data.bones}

# --- the character's own mesh, stood as our skeleton rests ---
if tpose:
    src.animation_data_clear()
    for pb in src.pose.bones:
        pb.matrix_basis = Matrix()
    inv = src.matrix_world.to_3x3().normalized().to_quaternion().inverted()
    for n, m in sorted(pairs, key=lambda p: len(src.pose.bones[p[1]].parent_recursive)):
        pb = src.pose.bones[m]
        bpy.context.view_layer.update()
        mat = (inv @ rest[n] @ fixed[n].inverted()).to_matrix().to_4x4()
        mat.translation = pb.matrix.translation
        pb.matrix = Matrix.LocRotScale(mat.translation, mat.to_quaternion(), pb.matrix.to_scale())
    bpy.context.view_layer.update()
    for n, m in pairs:
        p = src.matrix_world @ src.pose.bones[m].matrix.translation
        print('  joint', n, [round(c, 3) for c in p])
    body = max(src_mesh, key=lambda o: len(o.data.vertices))
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    for mod in [m for m in body.modifiers if m.type == 'ARMATURE']:
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    body.vertex_groups.clear()
    bpy.ops.export_scene.gltf(filepath=tpose, export_format='GLB', use_selection=True, export_animations=False, export_skins=False)
    print('t-pose', tpose)

if out_path == '-':
    sys.exit()

# --- the walks on our skeleton ---
def sample(clip):
    """Every 1/30 s: our bones' own turns, the hips' height, how far apart the feet are."""
    act = src_acts[clip]
    play(src, act)
    a, b = act.frame_range
    out = []
    for f in range(round(a), round(b) + 1):
        sc.frame_set(f)
        world = {n: turns(src, m) @ fixed[n] for n, m in pairs}
        own = {}
        for bone in rig.data.bones:
            p = bone.parent
            while p and p.name not in world:
                p = p.parent
            if bone.name in world:
                up = world[p.name] if p else rig.matrix_world.to_3x3().normalized().to_quaternion()
                own[bone.name] = up.inverted() @ world[bone.name]
        at = lambda m: src.matrix_world @ src.pose.bones[short[m]].matrix.translation
        out.append((own, at('Hips').z, at('LeftFoot').y - at('RightFoot').y))
    return out


def apart(a, b):
    return sum(2 * math.acos(min(1, abs(a[0][n].dot(b[0][n])))) for n in a[0]) / len(a[0])


# where in its swing the rig's own walk starts
play(rig, rig_acts['Walking'])
a, b = rig_acts['Walking'].frame_range
feet = []
for i in range(32):
    f = a + (b - a) * i / 32
    sc.frame_set(int(f), subframe=f % 1)
    feet.append((rig.matrix_world @ rig.pose.bones['foot.L'].matrix.translation).y - (rig.matrix_world @ rig.pose.bones['foot.R'].matrix.translation).y)


def like(swing):
    """How well a cycle's swing of the feet goes with the rig's."""
    n = len(swing)
    s = [swing[int(i * n / 32) % n] for i in range(32)]
    size = math.sqrt(sum(x * x for x in s) * sum(x * x for x in feet)) or 1
    return sum(x * y for x, y in zip(s, feet)) / size


src_hip = (src.matrix_world @ src.data.bones[short['Hips']].head_local).z
rig_hip = (rig.matrix_world @ rig.data.bones['spine'].head_local).z
made = []
for clip in WALKS:
    frames = sample(clip)
    n = len(frames)
    best = None
    for length in range(20, min(64, n - 1) + 1):
        swing = [frames[i][2] for i in range(n)]
        for at in range(0, n - length):
            part_ = swing[at:at + length]
            # a whole cycle: each foot leads once
            signs = sum(1 for i in range(length) if (part_[i] > 0) != (part_[(i + 1) % length] > 0))
            if signs != 2:
                continue
            cost = apart(frames[at], frames[at + length]) + 0.12 * (1 - like(part_))
            if best is None or cost < best[0]:
                best = (cost, at, length)
    if not best:
        print('no cycle in', clip)
        continue
    cost, at, length = best
    ease = max(2, length // 5)
    act = bpy.data.actions.new(clip)
    play_on = rig.animation_data_create()
    play_on.action = act
    base = {bone.name: (bone.parent.matrix_local.inverted() @ bone.matrix_local if bone.parent else bone.matrix_local).to_quaternion() for bone in rig.data.bones}
    for pb in rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.matrix_basis = Matrix()
    last = {}
    for i in range(length + 1):
        j = i % length
        here = frames[at + j]
        # the end runs into what came just before the start (or, with nothing before it, leans to the start)
        k = max(0.0, (j - (length - ease)) / ease)
        k = k * k * (3 - 2 * k)
        before = frames[at + j - length] if at + j - length >= 0 else frames[at]
        for bone, q in here[0].items():
            q = q.slerp(before[0][bone], k) if k else q
            q = base[bone].inverted() @ q
            if bone in last and last[bone].dot(q) < 0:
                q = -q
            last[bone] = q
            pb = rig.pose.bones[bone]
            pb.rotation_quaternion = q
            pb.keyframe_insert('rotation_quaternion', frame=i)
        up = (here[1] + (before[1] - here[1]) * k - src_hip) * rig_hip / src_hip
        root = rig.pose.bones['spine']
        root.location = root.bone.matrix_local.to_3x3().inverted() @ (rig.matrix_world.to_3x3().inverted() @ Vector((0, 0, up)))
        root.keyframe_insert('location', frame=i)
    made.append(act)
    print(f'{clip}: frames {at}..{at + length} of {n}, seam {math.degrees(apart(frames[at], frames[at + length])):.1f} deg, like the rig\'s {like([f[2] for f in frames[at:at + length]]):.2f}')

for o in [*rig_mesh, *src_mesh, src]:
    if o.name in bpy.data.objects:
        bpy.data.objects.remove(o, do_unlink=True)
for act in list(bpy.data.actions):
    if act not in made:
        bpy.data.actions.remove(act)
for act in made:
    act.name = act.name.split('.')[0]  # free again now that the file's own are gone
rig.animation_data.action = made[0]
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(
    filepath=out_path, export_format='GLB', use_selection=True, export_animations=True, export_animation_mode='ACTIONS',
    export_force_sampling=True, export_optimize_animation_size=True, export_skins=True, export_meshopt_compression_enable=True,
    export_yup=True, export_def_bones=False, export_rest_position_armature=True,
)
print('exported', out_path)
