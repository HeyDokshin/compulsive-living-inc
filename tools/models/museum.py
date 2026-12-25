#!/usr/bin/env python3
"""
The island museum: a cozy little hall with columns and a gabled roof, 5 × 5 blocks at 1/8 scale.
Writes content/museum/models.json5. Run: python3 tools/models/museum.py
The door faces +z (the front).
"""
import json
import math
import os

from surfaces import surfaces

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'content', 'museum', 'models.json5')

SX, SZ = 40, 40
v = {}


def put(x, y, z, c):
    if 0 <= x < SX and 0 <= z < SZ and y >= 0:
        v[(x, y, z)] = c


def box(x0, x1, y0, y1, z0, z1, c, shell=False):
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            for z in range(z0, z1 + 1):
                if shell and x0 < x < x1 and z0 < z < z1 and y0 < y < y1:
                    continue
                put(x, y, z, c(x, y, z) if callable(c) else c)


# plinth and portico floor, steps at the front
box(1, 38, 0, 2, 1, 32, 'p')
box(3, 36, 0, 2, 33, 36, 'p')
box(12, 27, 0, 1, 37, 37, 'p')
box(12, 27, 0, 0, 38, 38, 'p')

# hall walls (shell) with corner pilasters
def wall(x, y, z):
    corner = x in (2, 37) and z in (2, 30)
    return 'c' if corner else 'w'
box(2, 37, 3, 23, 2, 30, wall, shell=True)

# arched side windows (both sides) and front windows
def window(x_fixed=None, z_fixed=None, a=0, b=0):
    for t in range(a, b + 1):
        for y in range(9, 18):
            mid = (a + b) / 2
            if y >= 16 and abs(t + 0.5 - (mid + 0.5)) > (b - a) / 2 - (y - 15):
                continue
            if x_fixed is not None:
                put(x_fixed, y, t, 'g')
            else:
                put(t, y, z_fixed, 'g')
    # frame standing out of the wall, and glazing bars in the glass
    mid = (a + b) // 2
    for y in range(9, 18):
        for t in range(a - 1, b + 2):
            edge = t in (a - 1, b + 1) and y < 17
            arch = y == 17 and a <= t <= b
            if (edge or arch) and x_fixed is not None:
                put(x_fixed + (1 if x_fixed > 20 else -1), y, t, 'f')
            elif edge or arch:
                put(t, y, z_fixed + 1, 'f')
        if x_fixed is not None:
            put(x_fixed, y, mid, 'f')
        else:
            put(mid, y, z_fixed, 'f')
    if z_fixed is not None:  # (the side ones do without the bar across)
        for t in range(a, b + 1):
            put(t, 13, z_fixed, 'f')
    # sill
    for t in range(a - 1, b + 2):
        if x_fixed is not None:
            put(x_fixed + (1 if x_fixed > 20 else -1), 8, t, 'f')
            put(x_fixed + (1 if x_fixed > 20 else -1), 7, t, 'l' if (t - a) % 2 == 0 else 'h')
        else:
            put(t, 8, z_fixed + 1, 'f')
            put(t, 9, z_fixed + 1, 'l' if (t - a) % 2 == 0 else 'h')

for (a, b) in ((6, 9), (14, 17), (22, 25)):
    window(x_fixed=2, a=a, b=b)
    window(x_fixed=37, a=a, b=b)
window(z_fixed=30, a=6, b=10)
window(z_fixed=30, a=29, b=33)

# door with an arch and a golden handle
for x in range(16, 24):
    for y in range(3, 18):
        if y >= 15 and abs(x + 0.5 - 20) > 4 - (y - 14):
            continue
        put(x, y, 30, 'd' if x != 19 or y < 4 else 'D')
put(22, 9, 31, 'k')
put(17, 9, 31, 'k')
for x in range(15, 25):
    put(x, 3, 31, 'D')  # door mat

# columns with bases and capitals
for cx in (4, 11, 26, 33):
    box(cx, cx + 2, 3, 22, 33, 35, lambda x, y, z: 'c' if (x - cx) % 2 == 0 and (z - 33) % 2 == 0 else 'u')  # fluted: the ribs lighter
    box(cx - 1, cx + 3, 3, 3, 32, 36, 'e')
    box(cx - 1, cx + 3, 4, 4, 33, 35, 'e')
    box(cx - 1, cx + 3, 21, 21, 33, 35, 'e')
    box(cx - 1, cx + 3, 22, 22, 32, 36, 'e')

# sign above the door: three little emblems (fish, bug, bone)
box(12, 27, 19, 22, 31, 31, 'n')
for (x, c) in ((14, 'b'), (15, 'b'), (16, 'b'), (19, 'm'), (20, 'm'), (23, 'a'), (24, 'a'), (25, 'a')):
    put(x, 20 if c != 'm' else 21, 32, c)
put(13, 21, 32, 'b')
put(20, 20, 32, 'm')
put(19, 20, 32, 'k')

# entablature over everything
box(1, 38, 23, 25, 1, 37, lambda x, y, z: {23: 'c', 24: 'u', 25: 'e'}[y])  # (a band of shade under the cornice: dentils would cost too many boxes)

# gabled roof, ridge front-to-back; the front triangle is the pediment with a round window
for k in range(0, 12):
    y = 26 + k
    lo, hi = 1 + 2 * k, 38 - 2 * k
    if lo > hi:
        break
    for x in range(lo, hi + 1):
        for z in range(1, 38):
            slope = x <= lo + 1 or x >= hi - 1
            face = z in (1, 37)
            if not (slope or face):
                continue
            # rows of tiles: every other row shifted by half a tile, their seams darker, some weathered
            c = 'e'
            if slope:
                seam = (z + (k % 2) * 2) % 4 == 0
                tile = ((z + (k % 2) * 2) // 4 * 7 + k * 5 + (3 if x > 20 else 0)) % 11
                c = 'R' if seam else 't' if tile in (2, 7) else 'r'
            if slope and z == 37:
                c = 'R'
            if face and not slope:
                if math.hypot(x + 0.5 - 20, y + 0.5 - 30) < 2.4:
                    c = 'g'
                elif math.hypot(x + 0.5 - 20, y + 0.5 - 30) < 3.3:
                    c = 'f'
            put(x, y, z, c)
# finial
put(19, 38, 37, 'k')
put(20, 38, 37, 'k')
put(19, 39, 37, 'k')

# chimney: brick, with a cap
for x in range(28, 32):
    for z in range(9, 13):
        for y in range(28, 41):
            put(x, y, z, 'X' if (x + z + y // 2 * 2) % 4 == 0 and y % 2 == 0 else 'x')
box(27, 32, 41, 41, 8, 13, 'u')
box(29, 30, 41, 41, 10, 11, 'D')

# lanterns by the steps
for lx in (10, 29):
    for y in range(0, 7):
        put(lx, y, 38, 'd')
    put(lx, 7, 38, 'L')
    put(lx, 8, 38, 'L')
    put(lx, 9, 38, 'D')

palette = {
    'p': '#d8d0c2',  # plinth stone
    'w': '#f7ecd6',  # walls
    'c': '#fffaf0',  # columns / pilasters
    'u': '#d9cbb0',  # flutes, the shade of mouldings
    'x': '#b9705a',  # chimney bricks
    'X': '#9c5a48',
    't': '#62a99b',  # weathered tiles
    'e': '#ede3cf',  # entablature / pediment
    'g': '#9fd2e4',  # glass
    'f': '#c9b28e',  # frames
    'd': '#8f5e3c',  # door wood
    'D': '#6e4630',
    'k': '#f2c14e',  # gold
    'n': '#c98d5c',  # sign board
    'b': '#5aa8d8',  # emblems: fish, bug, bone
    'm': '#e8645a',
    'a': '#fff4dc',
    'r': '#6fb7a8',  # roof
    'R': '#5aa596',  # roof edge at the front
    'l': '#ff9eb5',  # flowers in the window boxes
    'h': '#7cc45e',
    'L': '#ffe9a8',  # lantern
}

# what each colour is made of (the roof's rows run front to back)
SURFACE = {
    **{c: 'stone' for c in 'pcu'},
    **{c: 'plaster' for c in 'we'},
    **{c: 'brick' for c in 'xX'},
    **{c: 'tiles-z' for c in 'trR'},
    **{c: 'wood' for c in 'fdDn'},
    'k': 'metal',
    **{c: 'plain' for c in 'lhbma'},
}

# the lanterns and the lit doorway light the ground in front (voxels: where, colour, brightness, reach in blocks)
LIGHTS = [
    {'at': [10.5, 8, 38.5], 'color': '#ffb469', 'intensity': 1.9, 'reach': 5},
    {'at': [29.5, 8, 38.5], 'color': '#ffb469', 'intensity': 1.9, 'reach': 5},
]

ys = [k[1] for k in v]
layers = []
for y in range(0, max(ys) + 1):
    rows = []
    for z in range(SZ):
        rows.append(''.join(v.get((x, y, z), '.') for x in range(SX)))
    layers.append(rows)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'w') as f:
    f.write('// Generated by tools/models/museum.py — edit the generator, not this file.\n[\n  {\n')
    f.write("    id: 'museum:building',\n    scale: 0.125,\n")
    # windows light up at dusk
    f.write(f'    palette: {json.dumps(palette)},\n    glow: {{ g: 1, L: 1 }},\n    surface: {json.dumps(SURFACE)},\n    lights: {json.dumps(LIGHTS)},\n    layers: [\n')
    for layer in layers:
        f.write('      [' + ', '.join(f"'{r}'" for r in layer) + '],\n')
    f.write('    ],\n  },\n]\n')
print(f'museum: {SX}×{len(layers)}×{SZ}, {len(v)} voxels → {os.path.relpath(OUT, ROOT)}')


# ---------------------------------------------------------------------------------------------
# Props for the interior (1/16 scale, one block wide): display tank and terrarium frames, placard,
# lamp, potted plant, bell on the reception desk. Written to content/museum/props.json5.

def grid_layers(cells, sx, sy, sz):
    out = []
    for y in range(sy):
        out.append([''.join(cells.get((x, y, z), '.') for x in range(sx)) for z in range(sz)])
    return out


def frame(size=14, height=12, base='b', post='p', rim='p', floor=None, extra=None):
    c = {}
    for x in range(size):
        for z in range(size):
            c[(x, 0, z)] = base
            if floor and 0 < x < size - 1 and 0 < z < size - 1:
                c[(x, 1, z)] = floor(x, z)
            edge = x in (0, size - 1) or z in (0, size - 1)
            if edge:
                c[(x, height - 1, z)] = rim
    for x in (0, size - 1):
        for z in (0, size - 1):
            for y in range(1, height):
                c[(x, y, z)] = post
    if extra:
        extra(c)
    return grid_layers(c, size, height, size)


props = []

# What the props' colours are made of: as a rule, and each one's own (the curator is no thing: he has none).
USUAL = 'bpdf wood, e paper, acghklnoqrstwyAHLPRS plain'
SURFACES = {
    'tank': 'bp wood, sg plain',
    'placard': 'w paper, k paper',
    'plant': 'c clay',
    'bell': 'g metal',
    'stool': 'c cloth',
    'art_tides_1': 'ckw clay',
    'art_tides_2': 'r wicker',
    'art_canopy_1': 'e cloth, w wood, k metal',
    'art_canopy_2': 'h wood, k metal',
    'art_canopy_3': 'b paper',
    'art_canopy_4': 'kK metal',
    'art_stone_1': 'd stone, h wood, mM stone',
    'art_stone_2': 'q paper',
    'art_stone_3': 'bBg stone',
    'art_stone_4': 'g stone',
    'globe': 'D wood, sSl paper, k metal',
    'memory_cabinet': 'D wood',
    'float_lamp': 'r wicker',
    'herbarium': 'f wood, w paper',
    'strata': 'bB stone, cfs plain',
}


def prop(pid, layers, palette):
    m = {'id': pid, 'scale': 0.0625, 'palette': palette, 'layers': layers}
    if 'curator' not in pid:
        m['surface'] = surfaces(palette, SURFACES.get(pid.split(':')[1], ''), USUAL)
    props.append(m)


# fish tank: wooden base, sand and pebbles, posts and rim (the water is a see-through box drawn by the plugin)
prop('museum:tank', frame(floor=lambda x, z: 'g' if (x * 7 + z * 3) % 11 == 0 else 's'),
     {'b': '#9a6a48', 'p': '#c8956a', 's': '#f3e2b8', 'g': '#8fbf6a'})

# terrarium: base with grass, a twig
def twig(c):
    for i in range(7):
        c[(4 + i // 2, 2 + i, 6)] = 't'
    c[(7, 7, 6)] = 'l'
    c[(8, 8, 6)] = 'l'
    c[(6, 5, 7)] = 'l'
prop('museum:terrarium', frame(floor=lambda x, z: 'h' if (x + z) % 3 else 'H', extra=twig),
     {'b': '#9a6a48', 'p': '#d9c3a0', 'h': '#9bd67a', 'H': '#7cc45e', 't': '#8a5a3a', 'l': '#7cc45e'})

# placard on a little stand (an empty spot)
pl = {}
for y in range(0, 4):
    pl[(5, y, 5)] = 'p'
for x in range(2, 9):
    for y in range(4, 8):
        pl[(x, y, 5)] = 'w' if 2 < x < 8 and 4 < y < 7 else 'f'
pl[(4, 6, 6)] = 'k'
pl[(5, 6, 6)] = 'k'
pl[(6, 5, 6)] = 'k'
prop('museum:placard', grid_layers(pl, 11, 8, 11), {'p': '#9a6a48', 'f': '#c8956a', 'w': '#fff8e8', 'k': '#b8a890'})

# lamp post
lp = {}
for y in range(0, 22):
    lp[(3, y, 3)] = 'd' if y > 1 else 'b'
for x in range(1, 6):
    for z in range(1, 6):
        lp[(x, 0, z)] = 'b'
        if 1 < x < 5 and 1 < z < 5:
            lp[(x, 22, z)] = 'l'
            lp[(x, 23, z)] = 'l'
            lp[(x, 24, z)] = 'd'
prop('museum:lamp', grid_layers(lp, 7, 25, 7), {'b': '#6e4630', 'd': '#8f5e3c', 'l': '#ffe9a8'})

# potted plant
pp = {}
for x in range(3, 9):
    for z in range(3, 9):
        for y in range(0, 4):
            if x in (3, 8) or z in (3, 8) or y == 0:
                pp[(x, y, z)] = 'c'
            else:
                pp[(x, y, z)] = 'e'
import random
rnd = random.Random(7)
for y in range(4, 13):
    r = 3.2 - abs(y - 8) * 0.45
    for x in range(12):
        for z in range(12):
            if (x - 5.5) ** 2 + (z - 5.5) ** 2 <= r * r and rnd.random() < 0.85:
                pp[(x, y, z)] = 'l' if rnd.random() < 0.7 else 'L'
prop('museum:plant', grid_layers(pp, 12, 13, 12), {'c': '#e08a5a', 'e': '#7a5232', 'l': '#7cc45e', 'L': '#5aa64a'})

# reception bell
bl = {}
for x in range(3, 8):
    for z in range(3, 8):
        bl[(x, 0, z)] = 'b'
for y in range(1, 4):
    rr = 2.2 - (y - 1) * 0.6
    for x in range(11):
        for z in range(11):
            if (x - 5) ** 2 + (z - 5) ** 2 <= rr * rr:
                bl[(x, y, z)] = 'g'
bl[(5, 4, 5)] = 'g'
prop('museum:bell', grid_layers(bl, 11, 5, 11), {'b': '#6e4630', 'g': '#f2c14e'})

# the curator's tall stool behind the desk: four legs, rungs between them, a cushion with cut corners
SW, SD = 14, 11
st = {}
for x in range(SW):
    for z in range(SD):
        leg = min(x, SW - 1 - x) in (1, 2) and min(z, SD - 1 - z) in (1, 2)
        rung = (min(x, SW - 1 - x) == 1 and 2 < z < SD - 3) or (min(z, SD - 1 - z) == 1 and 2 < x < SW - 3)
        for y in range(10):
            if leg or (rung and y == 4):
                st[(x, y, z)] = 'd'
        st[(x, 10, z)] = 'b'
        cut = min(x, SW - 1 - x) + min(z, SD - 1 - z)
        if cut > 0:
            st[(x, 11, z)] = 'c'
        if cut > 1 and 0 < x < SW - 1 and 0 < z < SD - 1:
            st[(x, 12, z)] = 'c'
prop('museum:stool', grid_layers(st, SW, 13, SD), {'b': '#6e4630', 'd': '#8f5e3c', 'c': '#d47a86'})

# --- the curator: a calm capybara in round glasses and a bow tie (rig: body + head) -----------
body = {}
BW, BH, BD = 10, 9, 8
for x in range(BW):
    for y in range(BH):
        for z in range(BD):
            # rounded corners
            if (x in (0, BW - 1)) and (z in (0, BD - 1)):
                continue
            if y == BH - 1 and (x in (0, BW - 1) or z in (0, BD - 1)):
                continue
            c = 'b'
            if z == BD - 1 and 2 <= x <= BW - 3 and y <= BH - 3:
                c = 'v'  # waistcoat
            if z == BD - 1 and 4 <= x <= 5 and y <= BH - 3 and y % 2 == 0:
                c = 'k'  # buttons
            if y == 0 and (x in (1, 2, BW - 3, BW - 2)) and z in (1, 2, BD - 3, BD - 2):
                c = 'f'  # feet
            body[(x, y, z)] = c
# bow tie
for (x, y) in [(3, 7), (4, 7), (5, 7), (6, 7), (3, 6), (6, 6), (4, 6), (5, 6)]:
    body[(x, y, BD)] = 't'
# little arms at the sides
for y in range(3, 7):
    body[(-1, y, 4)] = 'b'
    body[(BW, y, 4)] = 'b'
body[(-1, 2, 5)] = 'f'
body[(BW, 2, 5)] = 'f'

head = {}
HW, HH, HD = 10, 7, 9
for x in range(HW):
    for y in range(HH):
        for z in range(HD):
            if (x in (0, HW - 1)) and (y in (0, HH - 1)):
                continue
            head[(x, y, z)] = 'b'
# snout
for x in range(2, 8):
    for y in range(0, 4):
        for z in range(HD, HD + 3):
            if (x in (2, 7)) and y == 3:
                continue
            head[(x, y, z)] = 's'
head[(4, 3, HD + 2)] = 'n'
head[(5, 3, HD + 2)] = 'n'
head[(4, 1, HD + 2)] = 'm'
head[(5, 1, HD + 2)] = 'm'
# ears
for (x, z) in [(1, 2), (1, 3), (8, 2), (8, 3)]:
    head[(x, HH, z)] = 'r'
# eyes and round glasses on the front face (z = HD - 1)
for ex in (2, 7):
    head[(ex, 4, HD - 1)] = 'e'
    for (dx, dy) in [(-1, 0), (1, 0), (0, 1), (0, -1), (-1, 1), (1, 1), (-1, -1), (1, -1)]:
        if (ex + dx, 4 + dy) != (ex, 4):
            head[(ex + dx, 4 + dy, HD)] = 'g'
for x in range(4, 6):
    head[(x, 5, HD)] = 'g'  # bridge

def bounds(c):
    xs = [k[0] for k in c]; ys = [k[1] for k in c]; zs = [k[2] for k in c]
    return min(xs), min(ys), min(zs), max(xs), max(ys), max(zs)

def norm(c):
    x0, y0, z0, x1, y1, z1 = bounds(c)
    return {(x - x0, y - y0, z - z0): v for (x, y, z), v in c.items()}, (x1 - x0 + 1, y1 - y0 + 1, z1 - z0 + 1), (x0, y0, z0)

CUR = {'b': '#b9875a', 'v': '#5aa596', 'k': '#f2c14e', 'f': '#8a5a3a', 't': '#e8645a', 's': '#9a6a48', 'n': '#3a2a2a', 'm': '#6e4630', 'r': '#8a5a3a', 'e': '#2a2230', 'g': '#f2c14e'}
bn, bsize, bmin = norm(body)
hn, hsize, hmin = norm(head)
prop('museum:curator_body', grid_layers(bn, *bsize), CUR)
prop('museum:curator_head', grid_layers(hn, *hsize), CUR)
# round rig: short capybara fur and a drawn face behind the glasses (eyes and mouth drawn by the faces plugin)
props[-2]['fur'] = {'keys': {'b': 0.6, 'r': 0.5}, 'length': 0.5, 'density': 6, 'droop': 0.2}
props[-2]['fabric'] = {'keys': {'v': 'core:tweed', 't': 'core:linen'}, 'tile': 3}
props[-1]['fur'] = {'keys': {'b': 0.7, 's': 0.3, 'r': 0.5}, 'length': 0.55, 'density': 6, 'droop': 0.2}
props[-1]['face'] = {'center': [5, 3], 'size': [9.6, 6.6], 'front': 9, 'erase': {'e': 'b', 'm': 's'},
                     'style': {'eyeGap': 2.5, 'eyeY': 4.5, 'eyeSize': 0.6, 'mouthY': 1.5, 'mouthWide': 0.9, 'lids': 0.35}}
# --- the research chains' artifacts (on their pedestals) and the keepsakes ---------------------------

def vbox(c, x0, x1, y0, y1, z0, z1, k):
    """Filled, ends included; `k` a palette character or a function of (x, y, z)."""
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            for z in range(z0, z1 + 1):
                c[(x, y, z)] = k(x, y, z) if callable(k) else k


def vball(c, cx, cy, cz, r, k):
    for x in range(math.floor(cx - r), math.ceil(cx + r) + 1):
        for y in range(max(0, math.floor(cy - r)), math.ceil(cy + r) + 1):
            for z in range(math.floor(cz - r), math.ceil(cz + r) + 1):
                if (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2 <= r * r:
                    c[(x, y, z)] = k(x, y, z) if callable(k) else k


def vcoin(c, cx, cy, r, z0, z1, k):
    """A disc standing on its edge, facing +z."""
    for x in range(math.floor(cx - r), math.ceil(cx + r) + 1):
        for y in range(max(0, math.floor(cy - r)), math.ceil(cy + r) + 1):
            d = math.hypot(x - cx, y - cy)
            if d <= r:
                for z in range(z0, z1 + 1):
                    c[(x, y, z)] = k(x, y, d) if callable(k) else k


def thing(pid, c, palette, pivot=None, glow=None):
    n, size, _ = norm(c)
    prop(f'museum:{pid}', grid_layers(n, *size), palette)
    if pivot == 'wall':
        props[-1]['pivot'] = [size[0] / 2, 0, size[2] - 9]  # as decor.py hangs its wall pieces
    if glow:
        props[-1]['glow'] = glow


def sheet(marks):
    """A drawing on a little easel; `marks` (x, y) → palette character."""
    c = {}
    vbox(c, 0, 12, 0, 0, 0, 3, 'd')
    vbox(c, 0, 12, 1, 10, 1, 1, 'd')
    vbox(c, 1, 11, 2, 9, 2, 2, 'e')
    for (x, y), k in marks.items():
        c[(x, y, 2)] = k
    return c


# the tides: a copper gauge, a glass float in its net, a chart of the grottoes, a keeper's wax seal
c = {}
vbox(c, 0, 6, 0, 0, 0, 4, 'd')
vbox(c, 2, 4, 1, 12, 2, 2, 'c')
for y in range(2, 13, 2):
    c[(4, y, 2)] = 'k'
    if y % 4 == 0:
        c[(3, y, 2)] = 'k'
vbox(c, 1, 5, 6, 6, 3, 3, 'w')
thing('art_tides_1', c, {'d': '#7a5236', 'c': '#d0825a', 'k': '#5a3426', 'w': '#62b8c8'})
c = {}
vball(c, 5, 6, 5, 4.6, lambda x, y, z: 'r' if x == 5 or z == 5 or y == 6 else 'g' if (x + y + z) % 5 else 'h')
vbox(c, 4, 6, 11, 11, 5, 5, 'r')
vbox(c, 2, 8, 0, 1, 2, 8, 'd')
thing('art_tides_2', c, {'g': '#4fc0b8', 'h': '#a6ece2', 'r': '#c9ab78', 'd': '#7a5236'})
marks = {(x, 3 + round(math.sin(x * 0.9) * 0.8)): 'b' for x in range(2, 11)}
marks.update({(x, 6 + round(math.cos(x * 0.8))): 'b' for x in range(2, 11)})
marks.update({(3, 8): 'r', (8, 8): 'r', (9, 4): 'r'})
thing('art_tides_3', sheet(marks), {'d': '#8f5e3c', 'e': '#f5e6c4', 'b': '#4a8ab0', 'r': '#d8503e'})
c = {}
vbox(c, 2, 10, 0, 0, 0, 4, 'd')
vcoin(c, 6, 6, 5, 1, 2, lambda x, y, d: 'R' if d > 4 else 'r')
for x in range(3, 10):  # a scallop: ribs fanning up from the hinge
    for y in range(3, 4 + round(5 - abs(x - 6) * 0.8)):
        if y >= 3 + abs(x - 6) // 2:
            c[(x, y, 3)] = 'p' if x % 2 else 'P'
thing('art_tides_4', c, {'d': '#7a5236', 'r': '#c8443c', 'R': '#9c2f2c', 'p': '#e87a68', 'P': '#d65a4e'})

# the old forest: a petal press, an amber lens, a plan of the alleys, a medallion
c = {}
vbox(c, 0, 10, 0, 1, 0, 8, 'd')
vbox(c, 0, 10, 2, 3, 0, 8, 'e')
vbox(c, 0, 10, 4, 5, 0, 8, 'w')
for x in (1, 9):
    for z in (1, 7):
        vbox(c, x, x, 6, 8, z, z, 'k')
for (x, z, k) in ((5, 4, 'y'), (4, 4, 'f'), (6, 4, 'f'), (5, 3, 'f'), (5, 5, 'f'), (3, 2, 'l'), (7, 6, 'l'), (7, 2, 'l')):
    c[(x, 6, z)] = k
thing('art_canopy_1', c, {'d': '#8f5e3c', 'e': '#f5ecd8', 'w': '#b98258', 'k': '#d8b04a', 'f': '#f09ac0', 'y': '#f6d24a', 'l': '#6cab54'})
c = {}
vbox(c, 3, 9, 0, 0, 0, 4, 'd')
vbox(c, 5, 7, 1, 4, 1, 2, 'h')
vcoin(c, 6, 9, 4.4, 1, 2, lambda x, y, d: 'k' if d > 3.2 else 'A' if x + y < 14 else 'a')
thing('art_canopy_2', c, {'d': '#7a5236', 'h': '#8f5e3c', 'k': '#d8b04a', 'a': '#ffc45a', 'A': '#f09a34'})
marks = {}
for x in (3, 6, 9):
    for y in (3, 7):
        marks.update({(x, y): 't', (x, y + 1): 'l', (x - 1, y + 1): 'l', (x + 1, y + 1): 'l', (x, y + 2): 'f' if (x + y) % 2 else 'l'})
marks.update({(x, 5): 'b' for x in range(2, 11) if x not in (3, 6, 9)})
thing('art_canopy_3', sheet(marks), {'d': '#8f5e3c', 'e': '#f5e6c4', 't': '#8a5a3a', 'l': '#6cab54', 'f': '#f09ac0', 'b': '#d8b98a'})
c = {}
vbox(c, 2, 10, 0, 0, 0, 4, 'd')
vcoin(c, 6, 6, 5, 1, 2, lambda x, y, d: 'K' if d > 4 else 'k')
for y in range(3, 10):  # a fern leaf
    c[(6, y, 3)] = 'l'
    w = 2 if y in (4, 5, 6) else 1 if y in (7, 8) else 0
    for i in range(1, w + 1):
        if (y + i) % 2:
            c[(6 - i, y, 3)] = c[(6 + i, y, 3)] = 'l'
thing('art_canopy_4', c, {'d': '#7a5236', 'k': '#e8bc50', 'K': '#b98a30', 'l': '#5a9a58'})

# the stones: a hammer, a box of samples, a slice of the layers, the crystal of memory
c = {}
vbox(c, 0, 10, 0, 0, 0, 4, 'd')
vbox(c, 5, 6, 1, 9, 2, 2, 'h')
vbox(c, 2, 8, 9, 11, 1, 3, 'm')
vbox(c, 0, 1, 10, 10, 2, 2, 'M')
vbox(c, 9, 9, 9, 11, 1, 3, 'M')
thing('art_stone_1', c, {'d': '#8a8278', 'h': '#b98258', 'm': '#8c96a2', 'M': '#b8c2cc'})
c = {}
vbox(c, 0, 12, 0, 3, 0, 7, lambda x, y, z: 'd' if y == 0 or x in (0, 4, 8, 12) or z in (0, 7) else 'e')
vbox(c, 0, 12, 4, 10, 0, 0, 'd')
vbox(c, 1, 11, 5, 9, 1, 1, 'e')
for x0, k in ((1, 'q'), (5, 'a'), (9, 's')):
    vbox(c, x0, x0 + 2, 3, 4, 2, 5, k)
    c[(x0 + 1, 5, 3)] = k
thing('art_stone_2', c, {'d': '#8f5e3c', 'e': '#f0e2c8', 'q': '#f4e8f6', 'a': '#e08a4a', 's': '#5a86c8'})
BAND = ['b', 'b', 'B', 'o', 'b', 'B', 'B', 'o', 'g', 'g']
c = {}
for x in range(0, 11):
    for y in range(1, 11 - (x * 3 % 5 == 0) - (x > 8)):
        for z in (2, 3):
            c[(x, y, z)] = BAND[(y - 1 + (x + 1) // 4) % len(BAND)]
vbox(c, 1, 9, 0, 0, 0, 5, 'd')
thing('art_stone_3', c, {'d': '#7a5236', 'b': '#4a4652', 'B': '#625c6c', 'o': '#e0784a', 'g': '#a8a0a4'})


def crystal(c, cx, cz, y0, h, r, light='a', dark='b'):
    for y in range(h):
        rr = r if y < h * 0.6 else r * (h - y) / (h * 0.4)
        for x in range(math.floor(cx - r), math.ceil(cx + r) + 1):
            for z in range(math.floor(cz - r), math.ceil(cz + r) + 1):
                if abs(x - cx) + abs(z - cz) <= rr + 0.3:
                    c[(x, y0 + y, z)] = light if x < cx or (x == cx and z > cz) else dark


c = {}
vbox(c, 1, 9, 0, 0, 1, 9, 'd')
vbox(c, 2, 8, 1, 1, 2, 8, 'g')
crystal(c, 5, 5, 1, 12, 3)
crystal(c, 2, 6, 1, 6, 1.4)
crystal(c, 8, 4, 1, 5, 1.4)
thing('art_stone_4', c, {'d': '#7a5236', 'g': '#9a94a0', 'a': '#d8f4ff', 'b': '#9ad0f0'}, glow={'a': 0.35})

# keepsakes. A globe: the sea, the home island and three islets with pins
c = {}
vbox(c, 3, 9, 0, 1, 3, 9, 'd')
vbox(c, 5, 7, 2, 5, 5, 7, 'D')
LAND = ((0, 0.2, 1, 0.55), (-0.8, 0.4, 0.4, 0.4), (0.8, -0.2, 0.5, 0.4), (0.1, 0.9, -0.4, 0.4), (-0.3, -0.6, -0.8, 0.5))
def globe(x, y, z):
    n = math.sqrt((x - 6) ** 2 + (y - 11) ** 2 + (z - 6) ** 2) or 1
    p = ((x - 6) / n, (y - 11) / n, (z - 6) / n)
    for (lx, ly, lz, size) in LAND:
        m = math.sqrt(lx * lx + ly * ly + lz * lz)
        if math.dist(p, (lx / m, ly / m, lz / m)) < size:
            return 'l'
    return 's' if y % 4 else 'S'
vball(c, 6, 11, 6, 5.5, globe)
for y in range(5, 18):  # the brass meridian
    x = 6 + round(math.sqrt(max(0, 6.6 ** 2 - (y - 11) ** 2)))
    vbox(c, x, x, y, y, 6, 6, 'k')
vbox(c, 6, 6, 17, 18, 6, 6, 'k')
for (x, y, z) in ((6, 12, 12), (2, 13, 10), (10, 10, 10)):
    c[(x, y, z)] = 'r'
thing('globe', c, {'d': '#8f5e3c', 'D': '#a87248', 's': '#5aaad0', 'S': '#7cc4e0', 'l': '#8cc46a', 'k': '#e0b04a', 'r': '#e8504a'})

# a cabinet: six little lit windows, something of the island in each
c = {}
vbox(c, 0, 14, 0, 22, 0, 6, lambda x, y, z: 'd' if x in (0, 7, 14) or y in (0, 1, 8, 15, 22) or z == 0 else '.')
c = {k: q for k, q in c.items() if q != '.'}
vbox(c, 1, 13, 2, 21, 0, 0, 'w')
for y in (8, 15):
    vbox(c, 0, 14, y, y, 0, 6, 'd')
vbox(c, 7, 7, 0, 22, 0, 6, 'd')
vbox(c, 0, 14, 23, 23, 0, 7, 'D')
vbox(c, 1, 13, 24, 24, 1, 6, 'D')
vbox(c, 2, 5, 3, 4, 2, 4, 'b'); c[(6, 4, 3)] = c[(6, 3, 3)] = 'b'; c[(2, 4, 5)] = 'n'  # a fish
vball(c, 10.5, 4, 3, 1.9, 'o'); c[(10, 4, 5)] = c[(11, 4, 5)] = 'e'  # an ammonite
vbox(c, 3, 4, 9, 12, 3, 3, 'l'); vbox(c, 2, 5, 11, 11, 3, 3, 'l'); c[(3, 13, 3)] = 'l'  # a leaf
vbox(c, 9, 12, 9, 10, 2, 4, 'a'); vbox(c, 10, 11, 11, 12, 3, 3, 'a')  # a crystal
for (x, y) in ((2, 17), (2, 19), (3, 18), (5, 18), (6, 17), (6, 19)):
    c[(x, y, 3)] = 'y'  # a butterfly
vbox(c, 4, 4, 16, 20, 3, 3, 'n')
vbox(c, 10, 11, 16, 16, 2, 4, 'r'); vbox(c, 10, 11, 17, 19, 3, 3, 'e'); vbox(c, 10, 11, 20, 20, 3, 3, 'r')  # the lighthouse
thing('memory_cabinet', c, {'d': '#8f5e3c', 'D': '#a87248', 'w': '#fbe9c4', 'b': '#5aa8d8', 'n': '#3a2a2a', 'o': '#c98d5c', 'e': '#fff4dc',
                            'l': '#6cab54', 'a': '#b48ae0', 'y': '#f6b43c', 'r': '#e0584a'})

# a lamp made of a net float
c = {}
vbox(c, 2, 8, 0, 0, 2, 8, 'd')
vbox(c, 3, 7, 1, 1, 3, 7, 'd')
vball(c, 5, 6, 5, 4.4, lambda x, y, z: 'r' if x == 5 or z == 5 else 'g')
vbox(c, 4, 6, 11, 11, 4, 6, 'd')
for x, y in ((4, 12), (4, 13), (5, 14), (6, 13), (6, 12)):
    c[(x, y, 5)] = 'r'
thing('float_lamp', c, {'d': '#8f5e3c', 'g': '#8ff0e0', 'r': '#c9ab78'}, glow={'g': 1})

# a framed herbarium (hangs on a wall)
c = {}
vbox(c, 0, 13, 0, 11, 0, 1, lambda x, y, z: 'f' if x in (0, 13) or y in (0, 11) else 'w')
c = {k: q for k, q in c.items() if not (q == 'w' and k[2] == 1)}
for y in range(2, 10):
    c[(3, y, 1)] = 'l'
    if y % 2 and y < 9:
        c[(2, y, 1)] = c[(4, y, 1)] = 'l'
for (x, y) in ((7, 8), (6, 7), (8, 7)):
    c[(x, y, 1)] = 'c'
vbox(c, 7, 7, 2, 6, 1, 1, 'L')
for (x, y) in ((10, 8), (11, 7), (10, 7), (10, 6), (11, 6), (11, 5), (10, 5), (10, 4), (10, 3), (10, 2)):
    c[(x, y, 1)] = 'o' if y > 4 else 'f'
thing('herbarium', c, {'f': '#8f5e3c', 'w': '#f8eed6', 'l': '#5a9a58', 'L': '#7ab46a', 'c': '#8ccc6a', 'o': '#d8904a'}, pivot='wall')

# a slice of the island: sand, clay, basalt, a crystal on top
c = {}
vbox(c, 0, 12, 0, 0, 0, 12, 'd')
for y in range(1, 13):
    k = 'b' if y < 5 else 'o' if y == 5 else 'c' if y < 9 else 's' if y < 12 else 'g'
    for x in range(1, 12):
        for z in range(1, 12):
            if (x in (1, 11) and z in (1, 11)) or (y > 10 and (x in (1, 11) or z in (1, 11))):
                continue
            c[(x, y, z)] = 'B' if k == 'b' and (x * 3 + z * 5 + y) % 7 == 0 else 'f' if k == 'c' and (x * 5 + z * 3 + y) % 13 == 0 else k
crystal(c, 6, 6, 13, 8, 2.2, dark='A')
thing('strata', c, {'d': '#8f5e3c', 'b': '#4a4652', 'B': '#6a6474', 'o': '#e0784a', 'c': '#c07a54', 'f': '#f4e4c4', 's': '#ecd29a', 'g': '#8cc46a', 'a': '#d8f4ff', 'A': '#9ad0f0'}, glow={'a': 0.35})

# rig: body pivot at its bottom center; the head sits on top, pivoting at its back-bottom (nods)
body_pivot = [BW / 2 - bmin[0], 0, BD / 2 - bmin[2]]
head_pivot = [HW / 2 - hmin[0], 0, HD / 2 - hmin[2]]
curator_rig = {'id': 'museum:curator', 'scale': 0.0625, 'parts': [
    {'name': 'body', 'model': 'museum:curator_body', 'pivot': body_pivot, 'at': [0, 0, 0]},
    {'name': 'head', 'model': 'museum:curator_head', 'pivot': head_pivot, 'at': [0, BH - 1, 0.5], 'parent': 'body'},
]}
RIGS = os.path.join(ROOT, 'content', 'museum', 'rigs.json5')
with open(RIGS, 'w') as f:
    f.write('// Generated by tools/models/museum.py — the curator.\n[\n')
    f.write(f"  {{ id: '{curator_rig['id']}', scale: {curator_rig['scale']}, round: {{ subdiv: 3, smooth: 2, iso: 0.42 }}, parts: [\n")
    for part in curator_rig['parts']:
        extra = f", parent: '{part['parent']}'" if 'parent' in part else ''
        f.write(f"    {{ name: '{part['name']}', model: '{part['model']}', pivot: {json.dumps(part['pivot'])}, at: {json.dumps(part['at'])}{extra} }},\n")
    f.write('  ] },\n]\n')

# appended to the same models file (one models.json5 per content pack)
with open(OUT) as f:
    text = f.read().rstrip()
assert text.endswith(']')
with open(OUT, 'w') as f:
    f.write(text[:-1])
    f.write('  // --- interior props ---\n')
    for m in props:
        f.write(f"  {{\n    id: '{m['id']}',\n    scale: {m['scale']},\n    palette: {json.dumps(m['palette'])},\n")
        # the reading lamp's shade lights up
        if m['id'] == 'museum:lamp':
            f.write('    glow: { l: 1 },\n')
        for extra in ('surface', 'fur', 'fabric', 'face', 'pivot', 'glow', 'round'):
            if extra in m:
                f.write(f"    {extra}: {json.dumps(m[extra])},\n")
        f.write("    layers: [\n")
        for layer in m['layers']:
            f.write('      [' + ', '.join(f"'{r}'" for r in layer) + '],\n')
        f.write('    ],\n  },\n')
    f.write(']\n')
print(f'{len(props)} props → {os.path.relpath(OUT, ROOT)}')
