#!/usr/bin/env python3
"""
Hairstyles for the player: heads for the chibi rig made like core:chibi_head (8 wide × 7 deep, face
at the front, z = 6) — soft round shapes, hair as fur that hangs a little, the face drawn over —
so the wardrobe can swap them with model.parts: { head: '<id>' }. Palette chars as in
core:chibi_head: s skin, h hair, e eyes, b blush, m mouth (all recolored by the wardrobe).
Writes content/wardrobe/models.json5. Run: python3 tools/models/wardrobe.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'content', 'wardrobe', 'models.json5')

# core:chibi_head, layer by layer (y up), rows z = 0 (back) … 6 (face), 8 columns x
SHORT = [
    ['........', '.hhhhhh.', '.ssssss.', '.ssssss.', '.ssssss.', '.ssssss.', '........'],
    ['.hhhhhh.', 'hhhhhhhh', 'ssssssss', 'ssssssss', 'ssssssss', 'ssssssss', '.ssmmss.'],
    ['.hhhhhh.', 'hhhhhhhh', 'hssssssh', 'hssssssh', 'hssssssh', 'hssssssh', '.bssssb.'],
    ['.hhhhhh.', 'hhhhhhhh', 'hssssssh', 'hssssssh', 'hssssssh', 'hssssssh', '.sesses.'],
    ['.hhhhhh.', 'hhhhhhhh', 'hssssssh', 'hssssssh', 'hssssssh', 'hssssssh', '.hhsssh.'],
    ['.hhhhhh.', 'hhhhhhhh', 'hhhhhhhh', 'hhhhhhhh', 'hhhhhhhh', 'hhhhhhhh', '.hhhhhh.'],
    ['........', '.hhhhhh.', '.hhhhhh.', '.hhhhhh.', '.hhhhhh.', '.hhhhhh.', '........'],
]


def base():
    v = {}
    for y, layer in enumerate(SHORT):
        for z, row in enumerate(layer):
            for x, c in enumerate(row):
                if c != '.':
                    v[(x, y, z)] = c
    return v


def hair(v, x, y, z):
    """Hair here, unless it would cover the face (eyes, blush, mouth, the cheeks in front)."""
    if v.get((x, y, z)) in ('e', 'b', 'm'):
        return
    if z == 6 and 1 <= x <= 6 and y <= 3:
        return
    v[(x, y, z)] = 'h'


def bob():
    v = base()
    # hair down the sides and the back to the jaw, a straight fringe
    for y in range(1, 6):
        for z in range(0, 6):
            for x in (0, 7):
                hair(v, x, y, z)
    for x in range(8):
        for y in range(1, 6):
            hair(v, x, y, 0)
    for x in range(1, 7):
        hair(v, x, 4, 6)
    return v


def buns():
    v = base()
    for x0 in (1, 5):
        for x in (x0, x0 + 1):
            for y in (7, 8):
                for z in (2, 3):
                    v[(x, y, z)] = 'h'
    return v


def spiky():
    v = base()
    for (x, y, z) in ((1, 7, 2), (3, 7, 1), (5, 7, 2), (6, 7, 4), (2, 7, 4), (4, 7, 3), (3, 8, 2), (5, 8, 3), (2, 8, 3), (4, 7, 5), (1, 7, 5)):
        v[(x, y, z)] = 'h'
    v.pop((3, 4, 6), None)
    v[(2, 4, 6)] = 'h'
    v[(5, 4, 6)] = 'h'
    return v


def long():
    v = bob()
    # past the shoulders: a thick curtain at the back and the sides, down to the bottom
    for x in range(8):
        for z in (0, 1):
            for y in range(0, 6):
                hair(v, x, y, z)
    for z in range(0, 6):
        for x in (0, 7):
            hair(v, x, 0, z)
    # a parting: the fringe opens in the middle
    v.pop((3, 4, 6), None)
    v.pop((4, 4, 6), None)
    v[(3, 4, 6)] = 's'
    v[(4, 4, 6)] = 's'
    return v


def curly():
    v = base()
    # a cloud of curls: bumps all over the top and round the sides
    for x in range(8):
        for z in range(0, 6):
            if (x + z) % 2 == 0:
                v[(x, 7, z)] = 'h'
    for (x, z) in ((2, 2), (4, 3), (5, 1), (1, 4), (6, 4), (3, 5)):
        v[(x, 8, z)] = 'h'
    for y in (3, 4, 5):
        for z in range(1, 6, 2):
            for x in (0, 7):
                hair(v, x, y, z)
    for x in range(1, 7, 2):
        hair(v, x, 4, 6)
    return v


def fringe():
    v = base()
    # a heavy fringe over the brows, a little swept to one side
    for x in range(0, 8):
        hair(v, x, 4, 6)
    for x in range(1, 5):
        v[(x, 4, 7)] = 'h'
    v[(1, 3, 7)] = 'h'
    return v


def beanie():
    """A knitted hat in the shirt's color (t), turned up over the brow, a fluffy pompom (c) on top."""
    v = base()
    for (x, y, z), c in list(v.items()):
        if c == 'h' and y >= 5:
            v[(x, y, z)] = 't'
    for x in range(1, 7):
        for z in range(1, 6):
            v[(x, 7, z)] = 't'
    for (x, z) in ((3, 3), (4, 3), (3, 2), (4, 2)):
        v[(x, 8, z)] = 'c'
    return v


def beret():
    """A soft felt beret in the shirt's color (t), worn tilted to one side, with a little stalk."""
    v = base()
    for x in range(8):
        for z in range(0, 7):
            if (x, z) not in ((0, 0), (7, 0), (0, 6), (7, 6)):
                v[(x, 6, z)] = 't'
    for x in range(0, 5):
        for z in range(1, 6):
            v[(x, 7, z)] = 't'
    v[(2, 8, 3)] = 't'
    return v


STYLES = [('bob', bob), ('buns', buns), ('spiky', spiky), ('long', long), ('curly', curly), ('fringe', fringe), ('beanie', beanie), ('beret', beret)]
PAL = {'s': '#ffdcc4', 'h': '#8a5a48', 'e': '#3d2b3a', 'b': '#ffadbb', 'm': '#e8899a'}
# hats: the shirt's color (recolored with it) and a white pompom
HAT_PAL = {'t': '#9fd0ff', 'c': '#ffffff'}
ROUND = {'subdiv': 3, 'smooth': 3, 'iso': 0.4}
FUR = {'keys': {'h': 1}, 'length': 1.3, 'density': 6, 'droop': 0.8, 'thickness': 0.45}
# per style: more fur keys and the fabric of the hat (procedural materials, see content/core/materials.json5)
HATS = {
    'beanie': {'fur': {'t': 0.25, 'c': 0.7}, 'fabric': {'keys': {'t': 'core:knit'}, 'tile': 2.5}},
    'beret': {'fur': {}, 'fabric': {'keys': {'t': 'core:felt'}, 'tile': 2}},
}
FACE = {'center': [4, 2.7], 'size': [7.4, 5.2], 'front': 7, 'erase': {'e': 's', 'm': 's', 'b': 's'}, 'style': {'eyeGap': 1.5, 'eyeY': 3.5, 'mouthY': 1.5}}

models = []
for name, fn in STYLES:
    v = fn()
    xs = [k[0] for k in v]; ys = [k[1] for k in v]; zs = [k[2] for k in v]
    assert min(xs) >= 0 and min(ys) >= 0 and min(zs) >= 0 and max(xs) <= 7, name
    W, H, D = 8, max(ys) + 1, max(zs) + 1
    layers = [[''.join(v.get((x, y, z), '.') for x in range(W)) for z in range(D)] for y in range(H)]
    models.append({'id': f'core:chibi_head_{name}', 'layers': layers, 'hat': HATS.get(name)})

with open(OUT, 'w') as f:
    f.write('// Generated by tools/models/wardrobe.py — hairstyles for the chibi rig (model.parts: { head: <id> }),\n')
    f.write('// soft like core:chibi_head: round shapes, hair as fur, the face drawn over.\n[\n')
    for m in models:
        hat = m['hat']
        pal = {**PAL, **HAT_PAL} if hat else PAL
        fur = {**FUR, 'keys': {**FUR['keys'], **hat['fur']}} if hat else FUR
        f.write(f"  {{\n    id: '{m['id']}',\n    palette: {json.dumps(pal)},\n    round: {json.dumps(ROUND)},\n")
        f.write(f"    fur: {json.dumps(fur)},\n")
        if hat:
            f.write(f"    fabric: {json.dumps(hat['fabric'])},\n")
        f.write(f"    face: {json.dumps(FACE)},\n    layers: [\n")
        for layer in m['layers']:
            f.write('      [' + ', '.join(f"'{r}'" for r in layer) + '],\n')
        f.write('    ],\n  },\n')
    f.write(']\n')
print(f'{len(models)} hairstyles → {os.path.relpath(OUT, ROOT)}')
