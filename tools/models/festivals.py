#!/usr/bin/env python3
"""
The festival stories' things (1/16 of a block per voxel). «Зимние огни»: the paper lantern one
makes (it also stands around the island to be lit), the lantern of lights, the garland, the snow
globe, Pip's photo and a snow light. Writes content/festivals/models.json5.
Run: python3 tools/models/festivals.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'content', 'festivals', 'models.json5')
ROUND = {'subdiv': 1, 'smooth': 1, 'iso': 0.45}
W, D = '#c99560', '#8f5e3c'  # light and dark wood


def layers(v):
    xs = [k[0] for k in v]
    zs = [k[2] for k in v]
    x0, x1, z0, z1 = min(xs), max(xs), min(zs), max(zs)
    top = max(k[1] for k in v)
    return [[''.join(v.get((x, y, z), '.') for x in range(x0, x1 + 1)) for z in range(z0, z1 + 1)] for y in range(top + 1)]


def box(v, x0, x1, y0, y1, z0, z1, c):
    """Filled, ends included."""
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            for z in range(z0, z1 + 1):
                v[(x, y, z)] = c


def disc(v, cx, cz, y, r, c):
    for x in range(int(cx - r - 1), int(cx + r + 2)):
        for z in range(int(cz - r - 1), int(cz + r + 2)):
            if (x + 0.5 - cx) ** 2 + (z + 0.5 - cz) ** 2 <= r * r:
                v[(x, y, z)] = c


def paper_lantern():
    """A paper lantern on a little foot, 7 × 11 × 7: paper 'p', its ribs 'P', the light 'l' showing through."""
    v = {}
    disc(v, 3.5, 3.5, 0, 2.2, 'd')
    disc(v, 3.5, 3.5, 1, 1.6, 'd')
    for y, r in ((2, 2.2), (3, 3.0), (4, 3.5), (5, 3.5), (6, 3.5), (7, 3.0), (8, 2.2)):
        disc(v, 3.5, 3.5, y, r, 'P' if y in (2, 8) else 'p')
    # the light shows through a band in the middle and a window on each side
    for y in (4, 5, 6):
        for x, z in ((3, 0), (0, 3), (6, 3), (3, 6)):
            v[(x, y, z)] = 'l'
    disc(v, 3.5, 3.5, 9, 1.6, 'd')
    v[(3, 10, 3)] = 'd'
    return v


def lights_lantern():
    """The lantern of lights, 8 × 16 × 8: a post on a foot, a lamp house with a little red roof."""
    v = {}
    disc(v, 4, 4, 0, 3.2, 'm')
    disc(v, 4, 4, 1, 2.2, 'm')
    box(v, 3, 4, 2, 8, 3, 4, 'm')
    box(v, 1, 6, 9, 9, 1, 6, 'm')
    box(v, 2, 5, 10, 12, 2, 5, 'l')
    for x, z in ((1, 1), (6, 1), (1, 6), (6, 6)):
        box(v, x, x, 10, 12, z, z, 'm')
    box(v, 0, 7, 13, 13, 0, 7, 'r')
    box(v, 1, 6, 14, 14, 1, 6, 'r')
    box(v, 3, 4, 15, 15, 3, 4, 'y')
    return v


def garland():
    """A garland between two posts, 16 × 12 × 3: the string sags, bulbs of four colours hang from it."""
    v = {}
    for x in (0, 15):
        box(v, x, x, 0, 11, 1, 1, 'd')
        box(v, x, x, 0, 0, 0, 2, 'd')
    sag = [11, 10, 10, 9, 9, 8, 8, 8, 8, 8, 8, 9, 9, 10, 10, 11]
    bulbs = 'albc'
    for x in range(1, 15):
        y = sag[x]
        v[(x, y, 1)] = 'n'
        if x % 2 == 0:
            c = bulbs[(x // 2) % 4]
            v[(x, y - 1, 1)] = c
            v[(x, y - 2, 1)] = c
    return v


def snow_globe():
    """A snow globe, 9 × 10 × 9: a wooden foot, snow, a little fir with a star, glass ribs around."""
    v = {}
    disc(v, 4.5, 4.5, 0, 3.6, 'w')
    disc(v, 4.5, 4.5, 1, 4.0, 'w')
    disc(v, 4.5, 4.5, 2, 3.4, 'c')
    # the fir
    box(v, 4, 4, 3, 3, 4, 4, 'd')
    disc(v, 4.5, 4.5, 4, 1.6, 'g')
    disc(v, 4.5, 4.5, 5, 1.2, 'g')
    v[(4, 6, 4)] = 'g'
    v[(4, 7, 4)] = 'y'
    # glass: two hoops crossing over the top
    r = 4.0
    for y in range(2, 10):
        h = y - 2
        half = (r * r - (h - 3.2) ** 2) if h > 3.2 else r * r
        if half <= 0:
            continue
        reach = int(round(half ** 0.5))
        for s in (-1, 1):
            x = 4 + s * reach
            z = 4 + s * reach
            if 0 <= x <= 8:
                v.setdefault((x, y, 4), 's')
            if 0 <= z <= 8:
                v.setdefault((4, y, z), 's')
    box(v, 3, 5, 9, 9, 4, 4, 's')
    box(v, 4, 4, 9, 9, 3, 5, 's')
    return v


def pip_photo():
    """Pip's photo in a frame, 9 × 11 × 3: a penguin in a red hat with ear flaps, waving."""
    v = {}
    box(v, 0, 8, 0, 10, 1, 1, 'w')
    box(v, 1, 7, 1, 9, 1, 1, 'e')
    art = [
        '.......',  # y = 9
        '..rrr..',
        '.rrrrr.',
        '.rnnnr.',
        '.rcncr.',
        '..non..',
        '.ncccn.',
        'nncccnn',
        '..o.o..',  # y = 1
    ]
    for i, row in enumerate(art):
        y = 9 - i
        for x, c in enumerate(row):
            if c != '.':
                v[(x + 1, y, 2)] = c
    # the frame stands out around the picture, and leans on a prop behind
    for x in range(9):
        v[(x, 0, 2)] = 'w'
        v[(x, 10, 2)] = 'w'
    for y in range(11):
        v[(0, y, 2)] = 'w'
        v[(8, y, 2)] = 'w'
    box(v, 4, 4, 0, 5, 0, 0, 'd')
    return v


def snow_light():
    """A snow light, 5 × 5 × 5: a glowing heart with six short rays."""
    v = {}
    box(v, 1, 3, 1, 3, 1, 3, 'c')
    v[(2, 2, 2)] = 'l'
    for x, y, z in ((0, 2, 2), (4, 2, 2), (2, 0, 2), (2, 4, 2), (2, 2, 0), (2, 2, 4)):
        v[(x, y, z)] = 'l'
    for x in (1, 3):
        for y in (1, 3):
            for z in (1, 3):
                del v[(x, y, z)]
    return v


def model(name, v, palette):
    return {'id': f'festivals:{name}', 'scale': 0.0625, 'palette': palette, 'layers': layers(v)}


models = [
    model('paper_lantern', paper_lantern(), {'d': D, 'p': '#fff0d0', 'P': '#e8645a', 'l': '#ffd27a'}),
    model('lights_lantern', lights_lantern(), {'m': '#4a4a58', 'l': '#ffe08a', 'r': '#d8504a', 'y': '#f2c84e'}),
    model('garland', garland(), {'d': D, 'n': '#4a4a58', 'a': '#e8645a', 'l': '#ffd27a', 'b': '#6aa8e8', 'c': '#7ac87a'}),
    model('snow_globe', snow_globe(), {'w': W, 'd': D, 'c': '#ffffff', 'g': '#4a9a6a', 'y': '#ffd24a', 's': '#bfe4f4'}),
    model('pip_photo', pip_photo(), {'w': W, 'd': D, 'e': '#dff0fa', 'n': '#3a3a48', 'c': '#fffaf0', 'o': '#ffb34a', 'r': '#e8645a'}),
    model('snow_light', snow_light(), {'c': '#e8f6ff', 'l': '#bfe8ff'}),
]


def dump(ms):
    out = ['// Generated by tools/models/festivals.py — edit the generator, not this file.', '[']
    for m in ms:
        out.append('  {')
        out.append(f"    id: '{m['id']}',")
        out.append(f"    scale: {m['scale']},")
        out.append(f"    palette: {json.dumps(m['palette'])},")
        out.append(f"    round: {{ subdiv: {ROUND['subdiv']}, smooth: {ROUND['smooth']}, iso: {ROUND['iso']} }},")
        out.append('    layers: [')
        for layer in m['layers']:
            out.append('      [' + ', '.join(f"'{r}'" for r in layer) + '],')
        out.append('    ],')
        out.append('  },')
    out.append(']')
    return '\n'.join(out) + '\n'


os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'w') as f:
    f.write(dump(models))
print(f'{len(models)} models → {os.path.relpath(OUT, ROOT)}')
for m in models:
    L = m['layers']
    print(f"  {m['id']:26} {len(L[0][0])}×{len(L)}×{len(L[0])}")
