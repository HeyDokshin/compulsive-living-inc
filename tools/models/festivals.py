#!/usr/bin/env python3
"""
The festival stories' things (1/16 of a block per voxel). «Зимние огни»: the paper lantern one
makes (it also stands around the island to be lit), the lantern of lights, the garland, the snow
globe, Pip's photo and a snow light. «Весенний цвет»: the tub of tulips (made, and planted around
the island), the arch of flowers, the crate of bulbs, the birdhouse, Myata's photo. «Летний
фестиваль»: the paper boat, the flags, Plyos's guitar, the jar of fireflies, his photo. «Ярмарка
урожая»: the harvest basket, the sheaf, the pumpkin lantern, the scarecrow (also dressed around the
island), Koritsa's photo. Writes content/festivals/models.json5.
Run: python3 tools/models/festivals.py
"""
import json
import os

from surfaces import surfaces
from voxgrid import refine

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'content', 'festivals', 'models.json5')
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


PIP = [  # a penguin in a red hat with ear flaps, waving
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
MYATA = [  # a white goat with little horns, in a green dress
    '.k...k.',
    '..ccc..',
    'cccccccc'[:7],
    '.cncnc.',
    '.ccbcc.',
    '..ccc..',
    '.ggggg.',
    '.ggggg.',
    '..c.c..',
]
PLYOS = [  # an otter in a straw hat and a blue shirt
    '..yyy..',
    'yyyyyyy',
    '.sssss.',
    '.snsns.',
    '.scccs.',
    '..ccc..',
    '.bbbbb.',
    'sbbbbbs',
    '..s.s..',
]
KORITSA = [  # a moose with broad antlers, in a red apron
    'k.....k',
    'kk...kk',
    '.ksssk.',
    '.snsns.',
    '.scccs.',
    '..ccc..',
    '.rrrrr.',
    'srrrrrs',
    '..s.s..',
]


def photo(art):
    """A guest's photo in a frame, 9 × 11 × 3."""
    v = {}
    box(v, 0, 8, 0, 10, 1, 1, 'w')
    box(v, 1, 7, 1, 9, 1, 1, 'e')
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


# --- «Весенний цвет» -----------------------------------------------------------------------------
def flower_tub():
    """A wooden tub of tulips, 8 × 12 × 8: staves and a hoop, soil, three flowers on stems with leaves."""
    v = {}
    for y in range(0, 5):
        disc(v, 4, 4, y, 3.6 if y in (1, 2, 3) else 3.2, 'd' if y == 2 else 'w')
    disc(v, 4, 4, 4, 2.7, 'e')
    for (x, z), c, h in (((2, 3), 'a', 4), ((5, 2), 'b', 5), ((4, 5), 'c', 3)):
        for y in range(5, 5 + h):
            v[(x, y, z)] = 'g'
        v[(x + 1, 6, z)] = 'g'
        top = 5 + h
        box(v, x - 1, x + 1, top, top, z, z, c)
        box(v, x, x, top, top, z - 1, z + 1, c)
        v[(x, top + 1, z)] = c
    return v


def flower_arch():
    """An arch of flowers, 16 × 16 × 3: two posts, a round top of leaves, blossoms of three colours along it."""
    v = {}
    for x in (1, 14):
        box(v, x, x, 0, 9, 1, 1, 'd')
        box(v, x - 1, x + 1, 0, 0, 0, 2, 'd')
    n = 0
    for x in range(1, 15):
        y = 9 + int(round((1 - ((x - 7.5) / 6.5) ** 2) ** 0.5 * 5)) if abs(x - 7.5) <= 6.5 else 9
        for z in (0, 1, 2):
            v[(x, y, z)] = 'g'
        v[(x, y - 1, 1)] = 'g'
        if x % 2 == 0:
            v[(x, y, 2)] = 'abc'[n % 3]
            v[(x, y + 1, 1)] = 'abc'[n % 3]
            n += 1
    for x, y in ((1, 6), (14, 4), (1, 3), (14, 7)):
        v[(x, y, 2)] = 'abc'[y % 3]
        v[(x + (1 if x == 1 else -1), y, 1)] = 'g'
    return v


def bulb_crate():
    """A crate of sprouting bulbs, 10 × 7 × 7: slats, soil, two rows of bulbs with green shoots."""
    v = {}
    box(v, 0, 9, 0, 3, 0, 6, 'w')
    for x in (0, 9):
        box(v, x, x, 0, 4, 0, 6, 'd')
    box(v, 1, 8, 4, 4, 1, 5, 'e')
    box(v, 0, 9, 2, 2, 0, 0, 'd')
    box(v, 0, 9, 2, 2, 6, 6, 'd')
    for i, x in enumerate((2, 4, 6, 8)):
        for z in (2, 4):
            v[(x - 1, 4, z)] = 'o'
            v[(x - 1, 5, z)] = 'g'
            if (i + z) % 2 == 0:
                v[(x - 1, 6, z)] = 'g'
    return v


def birdhouse():
    """A birdhouse on a post, 7 × 16 × 7: a little house with a round door, a perch and a red roof, a flower at the foot."""
    v = {}
    disc(v, 3.5, 3.5, 0, 2.0, 'd')
    box(v, 3, 3, 1, 8, 3, 3, 'd')
    box(v, 1, 5, 9, 13, 1, 5, 'w')
    v[(3, 11, 5)] = 'n'
    v[(3, 12, 5)] = 'n'
    v[(3, 10, 6)] = 'd'
    for i, y in enumerate((14, 15)):
        box(v, i, 6 - i, y, y, 0 + i, 6 - i, 'r')
    v[(3, 16, 3)] = 'r'
    v[(5, 1, 3)] = 'g'
    v[(5, 2, 3)] = 'a'
    return v


# --- «Летний фестиваль» ----------------------------------------------------------------------------
def paper_boat():
    """A paper boat with a candle, 11 × 8 × 5: a folded hull open at the top, a paper peak in the middle, a little flame."""
    v = {}
    box(v, 2, 8, 0, 0, 1, 3, 'p')
    box(v, 1, 9, 1, 1, 1, 3, 'p')
    for x in range(0, 11):
        v[(x, 2, 0)] = 'P'
        v[(x, 2, 4)] = 'P'
    for z in range(1, 4):
        v[(0, 2, z)] = 'P'
        v[(10, 2, z)] = 'P'
    for y, half in ((2, 3), (3, 2), (4, 1), (5, 0)):
        box(v, 5 - half, 5 + half, y, y, 2, 2, 'p')
    v[(5, 6, 2)] = 'l'
    v[(5, 7, 2)] = 'f'
    return v


def bunting():
    """Festival flags between two posts, 16 × 12 × 3: a sagging string with pennants of four colours."""
    v = {}
    for x in (0, 15):
        box(v, x, x, 0, 11, 1, 1, 'd')
        box(v, x, x, 0, 0, 0, 2, 'd')
    sag = [11, 10, 10, 9, 9, 9, 8, 8, 8, 8, 9, 9, 9, 10, 10, 11]
    for x in range(1, 15):
        v[(x, sag[x], 1)] = 'n'
    for i, x in enumerate((2, 5, 8, 11)):
        c = 'albc'[i]
        y = min(sag[x], sag[x + 1], sag[x + 2]) - 1
        box(v, x, x + 2, y, y, 1, 1, c)
        box(v, x, x + 2, y - 1, y - 1, 1, 1, c)
        v[(x + 1, y - 2, 1)] = c
        v[(x + 1, y - 3, 1)] = c
    return v


def guitar():
    """Plyos's guitar on a stand, 8 × 16 × 4: a round body with a sound hole, a neck with a head, two legs."""
    v = {}
    for y in range(1, 8):
        r = (3.6, 3.9, 3.9, 3.2, 2.8, 3.2, 3.0)[y - 1]
        for x in range(8):
            if abs(x + 0.5 - 4) <= r:
                v[(x, y, 1)] = 'w'
                v[(x, y, 2)] = 'W'
    v[(3, 4, 2)] = 'n'
    v[(4, 4, 2)] = 'n'
    box(v, 3, 4, 2, 2, 2, 2, 'd')
    box(v, 3, 4, 8, 13, 1, 1, 'd')
    box(v, 3, 4, 8, 13, 2, 2, 'n')
    box(v, 2, 5, 14, 15, 1, 1, 'd')
    for x in (1, 6):
        v[(x, 0, 0)] = 'n'
        v[(x, 0, 1)] = 'n'
        v[(x, 0, 3)] = 'n'
    box(v, 1, 6, 0, 0, 2, 2, 'n')
    return v


def firefly_jar():
    """A jar of fireflies, 6 × 9 × 6: glass with little lights inside, a cloth lid tied with a string."""
    v = {}
    for y in range(0, 6):
        for x in range(6):
            for z in range(6):
                edge = x in (0, 5) or z in (0, 5)
                if edge and not (x in (0, 5) and z in (0, 5)):
                    v[(x, y, z)] = 's'
    box(v, 1, 4, 0, 0, 1, 4, 's')
    # the lights show through the glass
    for x, y, z in ((2, 2, 5), (4, 4, 5), (5, 3, 2), (5, 1, 4), (0, 3, 3), (1, 4, 0), (3, 1, 0), (3, 3, 5)):
        v[(x, y, z)] = 'l'
    box(v, 1, 4, 6, 6, 1, 4, 'n')
    box(v, 0, 5, 7, 7, 0, 5, 'r')
    box(v, 1, 4, 8, 8, 1, 4, 'r')
    return v


# --- «Ярмарка урожая» ------------------------------------------------------------------------------
def harvest_basket():
    """A basket of the harvest, 9 × 9 × 9: woven sides, apples and a pear heaped inside, a hoop handle."""
    v = {}
    for y in range(0, 4):
        r = 3.2 + y * 0.35
        for x in range(9):
            for z in range(9):
                if (x + 0.5 - 4.5) ** 2 + (z + 0.5 - 4.5) ** 2 <= r * r:
                    v[(x, y, z)] = 'w' if (x + y + z) % 2 else 'd'
    disc(v, 4.5, 4.5, 4, 3.4, 'a')
    for x, z, c in ((3, 3, 'a'), (5, 4, 'y'), (4, 6, 'a'), (6, 6, 'g'), (2, 5, 'y')):
        v[(x, 5, z)] = c
        v[(x, 4, z)] = c
    for x in range(1, 8):
        y = 5 + int(round((1 - ((x - 4) / 3.5) ** 2) ** 0.5 * 3)) if abs(x - 4) <= 3.5 else 5
        v[(x, y, 4)] = 'd'
    v[(0, 4, 4)] = 'd'
    v[(8, 4, 4)] = 'd'
    return v


def sheaf():
    """A sheaf of wheat, 7 × 13 × 7: stalks flaring at the foot and the top, tied in the middle, ears above."""
    v = {}
    for y in range(0, 13):
        r = 2.8 - y * 0.25 if y < 6 else (1.3 if y == 6 else 1.4 + (y - 6) * 0.3)
        for x in range(7):
            for z in range(7):
                if (x + 0.5 - 3.5) ** 2 + (z + 0.5 - 3.5) ** 2 <= r * r:
                    v[(x, y, z)] = 'r' if y == 6 else ('y' if y >= 10 or (x + z + y) % 3 == 0 else 's')
    return v


def pumpkin_lantern():
    """A pumpkin lantern, 9 × 9 × 9: a ribbed pumpkin with a stalk, a smiling face cut in it, the light inside."""
    v = {}
    for y in range(0, 7):
        r = (3.0, 3.9, 4.3, 4.4, 4.3, 3.8, 2.8)[y]
        for x in range(9):
            for z in range(9):
                if (x + 0.5 - 4.5) ** 2 + (z + 0.5 - 4.5) ** 2 <= r * r:
                    v[(x, y, z)] = 'O' if x in (2, 6) or z in (2, 6) else 'o'
    for x, y in ((2, 4), (6, 4), (4, 3), (2, 2), (3, 1), (4, 1), (5, 1), (6, 2)):
        for z in range(8, 3, -1):
            if (x, y, z) in v:
                v[(x, y, z)] = 'l'
                break
    v[(4, 7, 4)] = 'g'
    v[(4, 8, 4)] = 'g'
    v[(5, 8, 4)] = 'g'
    return v


def scarecrow():
    """A friendly scarecrow, 11 × 17 × 3: a post and a crossbar, a sack head with a hat, a coat and a scarf."""
    v = {}
    box(v, 5, 5, 0, 12, 1, 1, 'd')
    box(v, 4, 6, 0, 0, 0, 2, 'd')
    box(v, 0, 10, 9, 9, 1, 1, 'd')
    box(v, 3, 7, 5, 9, 1, 2, 'c')
    box(v, 1, 2, 8, 9, 1, 2, 'c')
    box(v, 8, 9, 8, 9, 1, 2, 'c')
    for x in (0, 10):
        v[(x, 8, 1)] = 's'
        v[(x, 10, 1)] = 's'
    box(v, 3, 7, 10, 10, 1, 2, 'r')
    v[(7, 9, 2)] = 'r'
    v[(7, 8, 2)] = 'r'
    box(v, 4, 6, 11, 13, 0, 2, 's')
    v[(4, 12, 2)] = 'n'
    v[(6, 12, 2)] = 'n'
    box(v, 2, 8, 14, 14, 0, 2, 'h')
    box(v, 4, 6, 15, 16, 0, 2, 'h')
    v[(5, 6, 2)] = 'n'
    v[(5, 8, 2)] = 'n'
    return v


# What their colours are made of: as a rule (wood, earth, flowers and faces of the photos), and each thing's own.
USUAL = 'wd wood, enarbcgsykoOl plain'
SURFACE = {
    'paper_lantern': 'pPl paper',
    'lights_lantern': 'mr metal, l plain',
    'garland': 'n wicker, abcl plain',
    'snow_light': 'cl plain',
    'bulb_crate': 'o plain',
    'birdhouse': 'w painted, r painted',
    'paper_boat': 'pPl paper, f cloth',
    'bunting': 'n wicker, abcl cloth',
    'guitar': 'nW wood',
    'firefly_jar': 'r metal, n plain',
    'harvest_basket': 'wd wicker',
    'sheaf': 'sy wicker, r cloth',
    'scarecrow': 'c cloth, r cloth, h wicker, s wicker',
}


def model(name, v, palette):
    # drawn 16 voxels to a block, written twice as fine in plain voxel faces
    surface = surfaces(palette, SURFACE.get(name, ''), USUAL)
    return {'id': f'festivals:{name}', 'scale': 0.03125, 'style': 'blocks', 'palette': palette, 'surface': surface, 'layers': layers(refine(v))}


models = [
    model('paper_lantern', paper_lantern(), {'d': D, 'p': '#fff0d0', 'P': '#e8645a', 'l': '#ffd27a'}),
    model('lights_lantern', lights_lantern(), {'m': '#4a4a58', 'l': '#ffe08a', 'r': '#d8504a', 'y': '#f2c84e'}),
    model('garland', garland(), {'d': D, 'n': '#4a4a58', 'a': '#e8645a', 'l': '#ffd27a', 'b': '#6aa8e8', 'c': '#7ac87a'}),
    model('snow_globe', snow_globe(), {'w': W, 'd': D, 'c': '#ffffff', 'g': '#4a9a6a', 'y': '#ffd24a', 's': '#bfe4f4'}),
    model('pip_photo', photo(PIP), {'w': W, 'd': D, 'e': '#dff0fa', 'n': '#3a3a48', 'c': '#fffaf0', 'o': '#ffb34a', 'r': '#e8645a'}),
    model('snow_light', snow_light(), {'c': '#e8f6ff', 'l': '#bfe8ff'}),
    # «Весенний цвет»
    model('flower_tub', flower_tub(), {'w': W, 'd': D, 'e': '#6e4a34', 'g': '#5aa85a', 'a': '#ff8fb0', 'b': '#ffd24a', 'c': '#c58af0'}),
    model('flower_arch', flower_arch(), {'d': D, 'g': '#5aa85a', 'a': '#ff8fb0', 'b': '#ffd24a', 'c': '#fffaf0'}),
    model('bulb_crate', bulb_crate(), {'w': W, 'd': D, 'e': '#6e4a34', 'o': '#e8c08a', 'g': '#7cc45a'}),
    model('birdhouse', birdhouse(), {'w': '#f3e3c8', 'd': D, 'n': '#3a2a2a', 'r': '#d8553f', 'g': '#5aa85a', 'a': '#ff8fb0'}),
    model('myata_photo', photo(MYATA), {'w': W, 'd': D, 'e': '#e4f4d8', 'n': '#3a3a48', 'c': '#fffaf0', 'k': '#e6d6b4', 'b': '#ffadbb', 'g': '#8fcf8a'}),
    # «Летний фестиваль»
    model('paper_boat', paper_boat(), {'p': '#fffaf0', 'P': '#bfe0f0', 'l': '#fff0d0', 'f': '#ffb34a'}),
    model('bunting', bunting(), {'d': D, 'n': '#4a4a58', 'a': '#e8645a', 'l': '#ffd27a', 'b': '#6aa8e8', 'c': '#7ac87a'}),
    model('guitar', guitar(), {'w': '#c9853a', 'W': '#e8b060', 'd': D, 'n': '#3a2a2a'}),
    model('firefly_jar', firefly_jar(), {'s': '#bfe4f4', 'l': '#e8ff8a', 'n': '#8f5e3c', 'r': '#e8645a'}),
    model('plyos_photo', photo(PLYOS), {'w': W, 'd': D, 'e': '#d8ecf8', 'n': '#3a2a2a', 'c': '#f3e3c8', 's': '#8a6248', 'y': '#e8c66a', 'b': '#4aa3c8'}),
    # «Ярмарка урожая»
    model('harvest_basket', harvest_basket(), {'w': W, 'd': D, 'a': '#d8553f', 'y': '#e8c84a', 'g': '#7cc45a'}),
    model('sheaf', sheaf(), {'s': '#e0b85a', 'y': '#f2d47a', 'r': '#c8553a'}),
    model('pumpkin_lantern', pumpkin_lantern(), {'o': '#f08a3a', 'O': '#d8702a', 'l': '#ffe08a', 'g': '#5a8a3a'}),
    model('scarecrow', scarecrow(), {'d': D, 'c': '#5a7ab0', 's': '#e8d2a0', 'r': '#d8553f', 'h': '#8a6a3a', 'n': '#3a2a2a'}),
    model('koritsa_photo', photo(KORITSA), {'w': W, 'd': D, 'e': '#f8ecd4', 'n': '#3a2a2a', 'c': '#c9a482', 's': '#8a5a3c', 'k': '#e6d6b4', 'r': '#c8553a'}),
]


def dump(ms):
    out = ['// Generated by tools/models/festivals.py — edit the generator, not this file.', '[']
    for m in ms:
        out.append('  {')
        out.append(f"    id: '{m['id']}',")
        out.append(f"    scale: {m['scale']},")
        out.append(f"    style: '{m['style']}',")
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
    print(f"  {m['id']:26} {len(L[0][0])}×{len(L)}×{len(L[0])}")
