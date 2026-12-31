# Blender: how wide and deep an unrigged character is at each height and where its arms run, for the joints in
# characters.json (rig_fit.py). Units are those of the table: the source times `scale`, feet at 0, front to -y.
# <python with bpy> -I tools/models/rig_measure.py incoming/name.glb 1.9
# blender -b --factory-startup -P tools/models/rig_measure.py -- incoming/name.glb 1.9
# The rows of an arm begin at ARM_FROM, still inside the body: the first of them are trunk, a backpack too. The arm's axis
# (`armZ`, `armY`) is read only from the rows past the body's edge, whose half breadth the first table tells (`bodyX`).
import sys

import bpy
import numpy as np

path, scale = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]

LAYER = 0.1
STEP = 0.08
# where arms are looked for: from this far out, between these heights, however deep
ARM_FROM = 0.2
ARM_LOW, ARM_HIGH = 0.6, 1.25

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)
o = max((o for o in bpy.data.objects if o.type == 'MESH'), key=lambda o: len(o.data.vertices))
P = np.array([o.matrix_world @ v.co for v in o.data.vertices]) * float(scale)
P[:, 2] -= P[:, 2].min()


def span(v):
    return f'{v.min():6.2f} ..{v.max():6.2f}'


print('height        width (x)         depth (y)')
for z in np.arange(0, P[:, 2].max(), LAYER):
    q = P[(P[:, 2] >= z) & (P[:, 2] < z + LAYER)]
    if len(q):
        print(f'{z:4.1f}   {span(q[:, 0])}   {span(q[:, 1])}')

for side, s in (('left', 1), ('right', -1)):
    print(f'{side} arm: x     axis z   height            axis y   depth')
    for x in np.arange(ARM_FROM, (P[:, 0] * s).max(), STEP):
        out = P[:, 0] * s
        q = P[(out >= x) & (out < x + STEP) & (P[:, 2] > ARM_LOW) & (P[:, 2] < ARM_HIGH)]
        if len(q):
            print(f'     {x + STEP / 2:10.2f} {np.median(q[:, 2]):10.2f}   {span(q[:, 2])} {np.median(q[:, 1]):10.2f}   {span(q[:, 1])}')
