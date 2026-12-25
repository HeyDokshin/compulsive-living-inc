#!/usr/bin/env python3
"""
The expedition islets' things (1/16 of a block per voxel): decor by season, the puzzles' things, the
researcher's notes and each route's goal. Writes content/expeditions/models.json5.
Run: python3 tools/models/expeditions.py
"""
import json
import math
import os

from surfaces import surfaces

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'content', 'expeditions', 'models.json5')


def h01(x, y, z, s=0):
    n = (x * 374761393 + y * 668265263 + z * 2147483647 + s * 1442695041) & 0xFFFFFFFF
    n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65536


def layers(v):
    xs = [k[0] for k in v]
    zs = [k[2] for k in v]
    x0, x1, z0, z1 = min(xs), max(xs), min(zs), max(zs)
    top = max(k[1] for k in v)
    return [[''.join(v.get((x, y, z), '.') for x in range(x0, x1 + 1)) for z in range(z0, z1 + 1)] for y in range(top + 1)]


# What their colours are made of: as a rule (stones; all that grows), and each thing's own.
USUAL = 'ad stone, msgGbBfFpPykKcet plain'
SURFACE = {
    'icicles': 'm plain',
    'cairn': 'w wood, l plain, r cloth',
    'basin': 'q plain',
    'net': 'n cloth, f wood',
    'nest': 'n wicker, e plain',
    'nest_staked': 'n wicker, e plain, w wood, r cloth',
    'chime': 'w wood, m metal, b metal',
    'debris': 'wW wood, b plain, r cloth',
    'clog': 'lL bark, t bark',
    'frog_stone': 'fe plain',
    'note': 'g plain, p paper, c wood',
    'bush': 't bark',
    'bush_red': 't bark',
    'stone_spot': 'd stone',
    'shells': 'abc plain',
    'starfish': 'ab plain',
    'anemone': 'ab plain',
    'crystals': 'ab plain',
}


def model(mid, v, palette):
    surface = surfaces(palette, SURFACE.get(mid.split(':')[1], ''), USUAL)
    return {'id': mid, 'scale': 0.0625, 'palette': palette, 'surface': surface, 'layers': layers(v)}


def ball(v, cx, cy, cz, r, c, sy=1.0, sz=1.0):
    for x in range(int(cx - r - 1), int(cx + r + 2)):
        for y in range(int(cy - r * sy - 1), int(cy + r * sy + 2)):
            for z in range(int(cz - r * sz - 1), int(cz + r * sz + 2)):
                if y >= 0 and ((x + 0.5 - cx) ** 2 + ((y + 0.5 - cy) / sy) ** 2 + ((z + 0.5 - cz) / sz) ** 2) <= r * r:
                    v[(x, y, z)] = c(x, y, z) if callable(c) else c


def disc(v, cx, cz, y, r, c):
    for x in range(int(cx - r - 1), int(cx + r + 2)):
        for z in range(int(cz - r - 1), int(cz + r + 2)):
            if (x + 0.5 - cx) ** 2 + (z + 0.5 - cz) ** 2 <= r * r:
                v[(x, y, z)] = c


def column(v, x, z, y0, y1, c):
    for y in range(y0, y1):
        v[(x, y, z)] = c


def blade(v, x, z, h, lean, c, s=0):
    """A grass blade / frond: up `h`, leaning by `lean` (dx, dz) over its height."""
    for y in range(h):
        t = y / max(1, h - 1)
        v[(round(x + lean[0] * t * t), y, round(z + lean[1] * t * t))] = c


C = 7.5  # the middle of a 16-wide cell
models = []

# --- decor --------------------------------------------------------------------------------------


def kelp():
    v = {}
    for i, (x, z) in enumerate([(6, 7), (8, 8), (9, 6), (7, 9)]):
        h = 7 + int(h01(i, 0, 0, 1) * 5)
        for y in range(h):
            v[(x + round(math.sin(y * 0.7 + i) * 0.8), y, z)] = 'k' if y < h - 2 else 'K'
    return v


def shells():
    v = {}
    for i, (x, z) in enumerate([(5, 6), (9, 9), (10, 5)]):
        disc(v, x, z, 0, 1.6, 'a' if i % 2 else 'b')
        v[(x, 1, z)] = 'c'
    return v


def boulder():
    v = {}
    ball(v, C, 2.6, C, 4.4, lambda x, y, z: 'd' if y < 2 else ('m' if y >= 4 and h01(x, y, z, 2) < 0.35 else 'a'), sy=0.7)
    ball(v, C + 3.5, 1.4, C + 2, 2.2, 'a', sy=0.7)
    return v


def icicles():
    v = boulder()
    top = {}
    for (x, y, z), c in v.items():
        top[(x, z)] = max(top.get((x, z), 0), y)
    for (x, z), y in top.items():
        v[(x, y + 1, z)] = 's'
    return v


def anemone():
    v = {}
    disc(v, C, C, 0, 2.2, 'a')
    disc(v, C, C, 1, 1.8, 'a')
    for k in range(10):
        a = k / 10 * math.tau
        blade(v, C + math.cos(a) * 1.6, C + math.sin(a) * 1.6, 4, (math.cos(a) * 1.4, math.sin(a) * 1.4), 'b')
    return v


def grass(dry=False, snow=False):
    v = {}
    for i in range(9):
        a = h01(i, 0, 0, 3) * math.tau
        r = h01(i, 0, 0, 4) * 3.2
        x, z = C + math.cos(a) * r, C + math.sin(a) * r
        h = 5 + int(h01(i, 1, 0, 5) * 5)
        blade(v, x, z, h, (math.cos(a) * 1.5, math.sin(a) * 1.5), 'g' if i % 3 else 'G')
    if snow:
        for (x, y, z) in list(v):
            if (x, y + 1, z) not in v and y >= 3:
                v[(x, y + 1, z)] = 's'
    return v


def heather():
    v = {}
    ball(v, C, 2.4, C, 3.6, lambda x, y, z: ('f' if h01(x, y, z, 7) < 0.55 else 'F') if y >= 2 else 'g', sy=0.75)
    return v


def fern():
    v = {}
    for k in range(6):
        a = k / 6 * math.tau + 0.3
        for s in range(1, 7):
            y = 1 + s // 2 - (s * s) // 16
            x, z = round(C + math.cos(a) * s), round(C + math.sin(a) * s)
            v[(x, y, z)] = 'g'
            if 1 < s < 6:
                v[(round(x - math.sin(a)), y, round(z + math.cos(a)))] = 'G'
    column(v, 7, 7, 0, 2, 'G')
    return v


def bush(c1, c2):
    v = {}
    ball(v, C - 1.5, 3.6, C, 3.4, lambda x, y, z: c1 if h01(x, y, z, 1) < 0.7 else c2, sy=0.85)
    ball(v, C + 2, 3.0, C + 1, 3.0, lambda x, y, z: c1 if h01(x, y, z, 2) < 0.7 else c2, sy=0.85)
    column(v, 7, 7, 0, 2, 't')
    return v


def blossom():
    v = {}
    for i, (x, z, h) in enumerate([(5, 6, 6), (9, 8, 8), (7, 10, 5), (10, 5, 7)]):
        column(v, x, z, 0, h, 's')
        ball(v, x + 0.5, h + 0.5, z + 0.5, 1.4, 'p' if i % 2 else 'P')
        v[(x, h, z)] = 'y'
    return v


def lily():
    v = {}
    disc(v, C, C, 0, 4.2, 'g')
    for x in range(8, 13):
        v.pop((x, 0, 8), None)
    ball(v, C, 1.5, C, 1.4, 'p')
    v[(7, 2, 7)] = 'y'
    return v


# --- the goals ----------------------------------------------------------------------------------


def crystals():
    v = {}
    disc(v, C, C, 0, 5, 'd')
    for i, (x, z, h, lean) in enumerate([(7, 7, 14, (0, 0)), (4, 8, 9, (-2, 0)), (10, 6, 10, (2, -1)), (8, 11, 8, (0, 2)), (6, 4, 7, (-1, -2))]):
        for y in range(1, h):
            t = y / h
            r = 1.4 * (1 - t) + 0.4
            disc(v, x + lean[0] * t, z + lean[1] * t, y, r, 'a' if (y + i) % 3 else 'b')
    return v


def cairn():
    v = {}
    for y, r in enumerate([5, 5, 4.4, 4.4, 3.8, 3.4, 3.0]):
        disc(v, C, C, y, r, 'a' if (y // 2) % 2 == 0 else 'd')
    # the lantern on top: a frame round a glowing heart
    for y in range(7, 13):
        for x, z in [(5, 5), (10, 5), (5, 10), (10, 10)]:
            v[(x, y, z)] = 'w'
    ball(v, C, 9.5, C, 2.2, 'l')
    disc(v, C, C, 13, 3.6, 'r')
    disc(v, C, C, 14, 2.2, 'r')
    return v


def basin():
    v = {}
    disc(v, C, C, 0, 3, 'd')
    column(v, 7, 7, 1, 4, 'd')
    column(v, 8, 8, 1, 4, 'd')
    column(v, 7, 8, 1, 4, 'd')
    column(v, 8, 7, 1, 4, 'd')
    for y in (4, 5, 6):
        disc(v, C, C, y, 4.8 if y > 4 else 4, 'a')
    disc(v, C, C, 6, 3.8, 'q')
    return v


# --- the puzzles' things ------------------------------------------------------------------------


def starfish():
    v = {}
    for k in range(5):
        a = k / 5 * math.tau
        for s in range(0, 6):
            disc(v, C + math.cos(a) * s, C + math.sin(a) * s, 0, 1.4 - s * 0.16, 'a')
    ball(v, C, 1, C, 1.6, 'b', sy=0.5)
    return v


def net():
    v = {}
    for x in range(2, 14):
        for z in range(3, 13):
            d = math.hypot(x - C, z - C)
            if d < 6 and (x + z) % 3 and (x - z) % 3:
                v[(x, int(2.5 - d * 0.35) if d < 5 else 0, z)] = 'n'
    for (x, z) in [(4, 5), (11, 10), (9, 4)]:
        v[(x, 0, z)] = 'f'
        v[(x, 1, z)] = 'f'
    return v


def mushroom():
    v = {}
    for i, (x, z, h, r) in enumerate([(7, 7, 6, 3.0), (4, 9, 4, 2.0), (10, 9, 3, 1.6)]):
        column(v, x, z, 0, h, 's')
        for y in (h, h + 1):
            disc(v, x + 0.5, z + 0.5, y, r if y == h else r * 0.6, 'c')
    return v


def nest(staked=False):
    v = {}
    for y, r in [(0, 3.4), (1, 3.6)]:
        disc(v, C, C, y, r, 'n')
    disc(v, C, C, 1, 2.2, '.')
    v = {k: c for k, c in v.items() if c != '.'}
    for i, (x, z) in enumerate([(7, 7), (8, 8), (7, 8)]):
        ball(v, x + 0.5, 1.6, z + 0.5, 0.9, 'e')
    if staked:
        column(v, 12, 4, 0, 10, 'w')
        for y in (8, 9):
            for x in (13, 14):
                v[(x, y, 4)] = 'r'
    return v


def chime():
    v = {}
    column(v, 3, 7, 0, 14, 'w')
    for x in range(3, 11):
        v[(x, 13, 7)] = 'w'
    for i, x in enumerate((6, 8, 10)):
        h = 4 + i * 2
        for y in range(13 - h, 13):
            v[(x, y, 7)] = 'm' if y < 13 - 1 else 'w'
    ball(v, 8.5, 7.5, 7.5, 1.2, 'b')
    return v


def debris():
    v = {}
    for x in range(2, 12):
        v[(x, 0, 6)] = 'w'
        v[(x, 0, 7)] = 'w'
        v[(x, 1, 6 + (x % 2))] = 'W'
    ball(v, 11.5, 1.5, 11, 1.4, 'b', sy=1.0, sz=0.8)
    v[(13, 1, 11)] = 'b'
    for x in range(3, 9):
        v[(x, 0, 11 + (x % 3 == 0))] = 'r'
    return v


def clog():
    v = {}
    ball(v, C, 1.8, C, 3.6, lambda x, y, z: 'l' if h01(x, y, z, 4) < 0.55 else ('L' if h01(x, y, z, 5) < 0.6 else 't'), sy=0.55)
    return v


def bud():
    v = {}
    column(v, 7, 7, 0, 7, 's')
    blade(v, 6, 7, 4, (-2, 0), 'g')
    blade(v, 8, 8, 3, (2, 1), 'g')
    ball(v, C, 8.2, C, 1.8, 'c', sy=1.3)
    return v


def stone_spot():
    v = {}
    disc(v, C, C, 0, 3, 'd')
    return v


def frog_stone():
    v = {}
    for y, r in [(0, 4.2), (1, 4)]:
        disc(v, C, C, y, r, 'a')
    ball(v, C, 3.2, C, 1.8, 'f', sy=0.8)
    for dx in (-1, 1):
        ball(v, C + dx * 1.1, 4.4, C + 1, 0.7, 'f')
        v[(int(C + dx * 1.1), 5, 9)] = 'e'
    return v


def note():
    v = {}
    # a bottle lying on its side with a rolled page inside
    for x in range(3, 11):
        for z in range(6, 10):
            for y in range(0, 4):
                if (y - 1.5) ** 2 + (z - 7.5) ** 2 <= 4.2:
                    v[(x, y, z)] = 'g' if (y, z) != (2, 7) else 'p'
    for x in range(11, 13):
        v[(x, 1, 7)] = 'g'
        v[(x, 2, 7)] = 'g'
        v[(x, 1, 8)] = 'g'
        v[(x, 2, 8)] = 'g'
    v[(13, 1, 7)] = 'c'
    v[(13, 2, 8)] = 'c'
    for x in range(5, 9):
        v[(x, 2, 8)] = 'p'
    return v


STONE = {'a': '#b8b4aa', 'd': '#8f8a82', 'm': '#7aa86a', 's': '#f4f8ff'}
models += [
    model('expeditions:kelp', kelp(), {'k': '#4a8a5a', 'K': '#6aae6a'}),
    model('expeditions:shells', shells(), {'a': '#f4e4d4', 'b': '#f0b8a8', 'c': '#ffffff'}),
    model('expeditions:boulder', boulder(), STONE),
    model('expeditions:icicles', icicles(), {**STONE, 'm': '#a8b4bc'}),
    model('expeditions:anemone', anemone(), {'a': '#d86a7a', 'b': '#f4a0b4'}),
    model('expeditions:grass', grass(), {'g': '#9cbc72', 'G': '#c4cc8a'}),
    model('expeditions:snowy_tuft', grass(snow=True), {'g': '#9aa48a', 'G': '#b4b49a', 's': '#f8fbff'}),
    model('expeditions:heather', heather(), {'f': '#b88ad0', 'F': '#d4a8e4', 'g': '#6a8a5a'}),
    model('expeditions:heather_dry', heather(), {'f': '#b08a6a', 'F': '#c8a07a', 'g': '#7a7a5a'}),
    model('expeditions:fern', fern(), {'g': '#6ab85a', 'G': '#4a9446'}),
    model('expeditions:bush', bush('b', 'B'), {'b': '#5aa85a', 'B': '#7ac46a', 't': '#7a5a3a'}),
    model('expeditions:bush_red', bush('b', 'B'), {'b': '#d8743a', 'B': '#e8a04a', 't': '#7a5a3a'}),
    model('expeditions:blossom', blossom(), {'s': '#5a9a4a', 'p': '#fbd4e4', 'P': '#ffffff', 'y': '#f8d84a'}),
    model('expeditions:lily', lily(), {'g': '#5aa85a', 'p': '#f8c4dc', 'y': '#f8e06a'}),
    model('expeditions:crystals', crystals(), {'a': '#8ae0f0', 'b': '#c4f4ff', 'd': '#6a7480'}),
    model('expeditions:cairn', cairn(), {'a': '#a8a49c', 'd': '#8a867e', 'w': '#5a4a3a', 'l': '#ffe08a', 'r': '#7a5a4a'}),
    model('expeditions:basin', basin(), {'a': '#c4beb4', 'd': '#9a948a', 'q': '#8ad0f0'}),
    model('expeditions:starfish', starfish(), {'a': '#f48a5a', 'b': '#f8b07a'}),
    model('expeditions:net', net(), {'n': '#8a9a7a', 'f': '#e8d8b8'}),
    model('expeditions:mushroom', mushroom(), {'s': '#f0e8dc', 'c': '#ffffff'}),
    model('expeditions:nest', nest(), {'n': '#b0905a', 'e': '#e8e4d4'}),
    model('expeditions:nest_staked', nest(True), {'n': '#b0905a', 'e': '#e8e4d4', 'w': '#c8a070', 'r': '#e85a4a'}),
    model('expeditions:chime', chime(), {'w': '#a87a4a', 'm': '#d8dce4', 'b': '#f4d07a'}),
    model('expeditions:debris', debris(), {'w': '#a88a6a', 'W': '#8a6e52', 'b': '#7ac8b0', 'r': '#e0c890'}),
    model('expeditions:clog', clog(), {'l': '#c87a3a', 'L': '#a8682e', 't': '#7a5a3a'}),
    model('expeditions:bud', bud(), {'s': '#5a9a4a', 'g': '#7ab85a', 'c': '#ffffff'}),
    model('expeditions:stone_spot', stone_spot(), {'d': '#8a7e6a'}),
    model('expeditions:frog_stone', frog_stone(), {'a': '#b8b4aa', 'f': '#7ac45a', 'e': '#2a2a22'}),
    model('expeditions:note', note(), {'g': '#9ad8c8', 'p': '#f4ecd8', 'c': '#a87a4a'}),
]


def dump(ms):
    out = ['// Generated by tools/models/expeditions.py — edit the generator, not this file.', '[']
    for m in ms:
        out.append('  {')
        out.append(f"    id: '{m['id']}',")
        out.append(f"    scale: {m['scale']},")
        out.append(f"    palette: {json.dumps(m['palette'])},")
        out.append(f"    surface: {json.dumps(m['surface'])},")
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
    print(f"  {m['id']:32} {len(L[0][0])}×{len(L)}×{len(L[0])}")
