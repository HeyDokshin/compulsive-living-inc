#!/usr/bin/env python3
"""
Outdoor decor pieces (1/16 scale, front = +z). Palette char 'p' is the paintable color (variants
recolor it), 'q' the secondary one. Writes content/decor/models.json5. Run: python3 tools/models/decor.py
"""
import json
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'content', 'decor', 'models.json5')


class G:
    def __init__(self):
        self.v = {}

    def box(self, x0, x1, y0, y1, z0, z1, c):
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                for z in range(z0, z1 + 1):
                    self.v[(x, y, z)] = c(x, y, z) if callable(c) else c
        return self

    def set(self, x, y, z, c):
        self.v[(x, y, z)] = c
        return self

    def min(self):
        return [min(k[a] for k in self.v) for a in range(3)]

    def layers(self):
        xs = [k[0] for k in self.v]; ys = [k[1] for k in self.v]; zs = [k[2] for k in self.v]
        x0, y0, z0 = min(xs), min(ys), min(zs)
        out = []
        for y in range(y0, max(ys) + 1):
            out.append([''.join(self.v.get((x, y, z), '.') for x in range(x0, max(xs) + 1)) for z in range(z0, max(zs) + 1)])
        return out


models = []

def add(mid, g, pal, wall=False, fabric=None):
    """`fabric`: palette char → material drawn over those voxels (metal, ceramic…)."""
    m = {'id': mid, 'scale': 0.0625, 'palette': pal, 'layers': g.layers(), 'min': g.min()}
    if fabric:
        m['fabric'] = fabric
    if wall:
        # hangs on the face of a wall cell: the art sits against the +z edge of the cell
        sx, sz = len(m['layers'][0][0]), len(m['layers'][0])
        m['pivot'] = [sx / 2, 0, sz - 9]  # one voxel proud of the wall face
        m['wall'] = True
    models.append(m)


# bench: seat, backrest, legs
b = G()
for x in (1, 12):
    b.box(x, x + 1, 0, 4, 1, 2, 'q').box(x, x + 1, 0, 4, 6, 7, 'q')
b.box(0, 13, 5, 6, 1, 7, lambda x, y, z: 'p' if z % 2 else 'P')
b.box(0, 13, 7, 11, 0, 1, lambda x, y, z: 'p' if y % 2 else 'P')
add('decor:bench', b, {'p': '#d9a56c', 'P': '#c99560', 'q': '#8a5a3a', 'a': '#8a5a3a'})

# crate
c = G()
c.box(0, 11, 0, 9, 0, 11, lambda x, y, z: 'q' if (x in (0, 11)) + (y in (0, 9)) + (z in (0, 11)) >= 2 else ('p' if y % 3 else 'P'))
add('decor:crate', c, {'p': '#c99560', 'P': '#b58450', 'q': '#8a5a3a'})

# sign
s = G()
s.box(6, 7, 0, 9, 6, 7, 'q')
s.box(1, 12, 9, 15, 7, 8, 'p')
for x in range(3, 11, 2):
    s.set(x, 13, 9, 'k').set(x + 1, 11, 9, 'k')
add('decor:sign', s, {'p': '#e2b27f', 'q': '#8a5a3a', 'k': '#6e4630'})

# fence segment (connects with neighbours: posts at both ends)
f = G()
for x in (0, 15):
    f.box(x, x, 0, 12, 7, 8, 'q')
f.box(1, 14, 4, 5, 7, 8, 'p').box(1, 14, 9, 10, 7, 8, 'p')
for x in (5, 10):
    f.box(x, x, 0, 11, 7, 8, 'p')
add('decor:fence', f, {'p': '#e2b27f', 'q': '#c99560'})

# lamp post with a lantern
l = G()
l.box(5, 10, 0, 1, 5, 10, 'q')
l.box(7, 8, 2, 19, 7, 8, 'p')
l.box(5, 10, 20, 20, 5, 10, 'p')
l.box(5, 10, 21, 25, 5, 10, lambda x, y, z: 'g' if 5 < x < 10 or 5 < z < 10 else 'p')
l.box(4, 11, 26, 26, 4, 11, 'p').box(6, 9, 27, 27, 6, 9, 'p')
add('decor:lamp', l, {'p': '#4a4a52', 'q': '#3a3a40', 'g': '#ffe9a8'}, fabric={'p': 'core:metal', 'q': 'core:metal'})

# bonfire: a ring of stones, crossed logs, flames
fire = G()
for a in range(16):
    t = a / 16 * 2 * math.pi
    fire.set(round(7 + math.cos(t) * 6), 0, round(7 + math.sin(t) * 6), 's')
    fire.set(round(7 + math.cos(t) * 6), 1, round(7 + math.sin(t) * 6), 'S' if a % 2 else 's')
for i in range(3, 12):
    fire.set(i, 1, i, 'w').set(i, 1, 14 - i, 'w').set(i, 2, 7, 'W')
for (x, z, h) in [(7, 7, 7), (6, 7, 5), (8, 7, 5), (7, 6, 5), (7, 8, 5), (6, 6, 3), (8, 8, 3), (6, 8, 3), (8, 6, 3)]:
    for y in range(2, 2 + h):
        fire.set(x, y, z, 'y' if y < 2 + h // 2 and (x, z) == (7, 7) else ('f' if y < 2 + h - 1 else 'r'))
add('decor:bonfire', fire, {'s': '#b9bcc6', 'S': '#a9adb8', 'w': '#8a5a3a', 'W': '#6e4630', 'f': '#ff9a4a', 'y': '#ffe08a', 'r': '#ff6a4a'})

# birdhouse on a post
bh = G()
bh.box(7, 8, 0, 11, 7, 8, 'q')
bh.box(4, 11, 12, 18, 4, 11, 'w')
bh.set(7, 15, 12, 'k').set(8, 15, 12, 'k').set(7, 16, 12, 'k').set(8, 16, 12, 'k').set(7, 13, 12, 'q').set(8, 13, 12, 'q')
for k in range(5):
    bh.box(3 + k, 12 - k, 19 + k, 19 + k, 3, 12, 'p')
add('decor:birdhouse', bh, {'p': '#e8645a', 'q': '#8a5a3a', 'w': '#f2dcb8', 'k': '#3a2a2a'})

# flower pot
fp = G()
for y in range(0, 6):
    r = 3 + y * 0.35
    for x in range(12):
        for z in range(12):
            d = math.hypot(x + 0.5 - 6, z + 0.5 - 6)
            if d <= r:
                fp.set(x, y, z, 'e' if y == 5 and d < r - 1 else 'p')
for y in range(6, 11):
    for x in range(12):
        for z in range(12):
            d = math.hypot(x + 0.5 - 6, z + 0.5 - 6)
            if d <= 3.6 - abs(y - 8) * 0.6 and (x + y + z) % 4:
                fp.set(x, y, z, 'l')
for (x, z) in [(5, 5), (7, 6), (5, 7), (6, 4)]:
    fp.set(x, 11, z, 'r').set(x, 10, z, 'r')
fp.set(6, 11, 6, 'y')
add('decor:flower_pot', fp, {'p': '#e08a5a', 'e': '#7a5232', 'l': '#7cc45e', 'r': '#ff8fa8', 'y': '#ffe08a'}, fabric={'p': 'core:ceramic', 'e': 'core:dirt', 'l': 'core:leaves'})

# workbench with a saw and a hammer
wb = G()
for (x, z) in [(1, 1), (12, 1), (1, 8), (12, 8)]:
    wb.box(x, x + 1, 0, 7, z, z + 1, 'q')
wb.box(0, 14, 2, 2, 1, 9, 's')
wb.box(0, 14, 8, 9, 0, 10, lambda x, y, z: 'p' if x % 3 else 'P')
wb.box(2, 7, 10, 10, 2, 3, 'm').box(2, 2, 10, 11, 2, 3, 'h')
wb.box(9, 12, 10, 10, 6, 6, 'h').box(12, 13, 10, 11, 5, 7, 'm')
add('decor:workbench', wb, {'p': '#d9a56c', 'P': '#c99560', 'q': '#8a5a3a', 'm': '#b9bcc6', 'h': '#6e4630', 's': '#8a5a3a'})


# ===== indoor furniture =====================================================================


# chair (back at -z)
chr_ = G()
for (x, z) in [(3, 3), (11, 3), (3, 11), (11, 11)]:
    chr_.box(x, x + 1, 0, 5, z, z + 1, 'q')
chr_.box(3, 12, 6, 6, 3, 12, 'p')
chr_.box(3, 12, 7, 14, 3, 3, lambda x, y, z: 'p' if y % 3 else 'q')
add('decor:chair', chr_, {'p': '#d9a56c', 'q': '#b07a50'})

# armchair: soft, with arms
ac = G()
ac.box(1, 14, 0, 1, 1, 14, 'q')
ac.box(1, 14, 2, 6, 1, 14, 'p')
ac.box(1, 14, 7, 13, 1, 3, 'p')
ac.box(1, 2, 7, 9, 4, 14, 'P').box(13, 14, 7, 9, 4, 14, 'P')
ac.box(3, 12, 7, 7, 4, 13, 'w')
add('decor:armchair', ac, {'p': '#f6bccb', 'P': '#e8a8b8', 'q': '#8a5a3a', 'w': '#fffaf0'})

# bookshelf (open towards +z)
bs = G()
bs.box(0, 15, 0, 25, 2, 3, 'q')
bs.box(0, 0, 0, 25, 2, 13, 'p').box(15, 15, 0, 25, 2, 13, 'p')
for y in (0, 8, 16, 25):
    bs.box(0, 15, y, y, 2, 13, 'p')
import random
rnd = random.Random(3)
shelved = []  # the books as they stand: x0, x1, y0, y1, colour
for shelf in (1, 9, 17):
    x = 1
    while x < 15:
        w = rnd.choice((1, 1, 2))
        h = rnd.randint(4, 6)
        col = rnd.choice('rgbyk')
        bs.box(x, min(14, x + w - 1), shelf, shelf + h - 1, 4, 12, col)
        shelved.append((x, min(14, x + w - 1), shelf, shelf + h - 1, col))
        x += w
add('decor:bookshelf', bs, {'p': '#c99560', 'q': '#a87a50', 'r': '#e8645a', 'g': '#7cc45e', 'b': '#6aa0d8', 'y': '#f2c14e', 'k': '#b58ad8'})


# rugs: one voxel thick
rr = G()
for x in range(16):
    for z in range(16):
        d = math.hypot(x + 0.5 - 8, z + 0.5 - 8)
        if d <= 7.8:
            rr.set(x, 0, z, 'P' if 4.5 < d < 6 else ('w' if d < 2 else 'p'))
add('decor:rug_round', rr, {'p': '#f6bccb', 'P': '#e8879e', 'w': '#fffaf0'})
rs = G()
for x in range(16):
    for z in range(16):
        edge = x in (0, 15) or z in (0, 15)
        rs.set(x, 0, z, 'q' if edge else ('P' if (x // 3 + z // 3) % 2 else 'p'))
add('decor:rug_square', rs, {'p': '#a6cbea', 'P': '#90b8da', 'q': '#fffaf0'})

# tabletop things
va = G()
for y in range(0, 7):
    r = 2.2 - abs(y - 3) * 0.3
    for x in range(8):
        for z in range(8):
            if math.hypot(x + 0.5 - 4, z + 0.5 - 4) <= r:
                va.set(x, y, z, 'p')
for (x, z, c) in [(3, 3, 'r'), (4, 4, 'y'), (4, 3, 'r'), (3, 4, 'w')]:
    va.set(x, 7, z, 'l').set(x, 8, z, c)
add('decor:vase', va, {'p': '#6aa0d8', 'l': '#7cc45e', 'r': '#ff8fa8', 'y': '#ffe08a', 'w': '#fffaf0'}, fabric={'p': 'core:ceramic', 'w': 'core:ceramic', 'l': 'core:leaves'})
bk = G()
for i, (c, w) in enumerate([('r', 9), ('b', 8), ('g', 9)]):
    bk.box(0, w - 1, i * 2, i * 2 + 1, i % 2, 5 + i % 2, c)
    bk.box(1, w - 1, i * 2, i * 2 + 1, 1 + i % 2, 4 + i % 2, 'w')
add('decor:books', bk, {'r': '#e8645a', 'b': '#6aa0d8', 'g': '#7cc45e', 'w': '#fffaf0'})
tp = G()
for y in range(0, 5):
    r = 2.6 - abs(y - 2) * 0.45
    for x in range(10):
        for z in range(8):
            if math.hypot(x + 0.5 - 4, z + 0.5 - 4) <= r:
                tp.set(x, y, z, 'p')
tp.set(4, 5, 4, 'p').set(4, 6, 4, 'k')
tp.set(7, 2, 4, 'p').set(8, 3, 4, 'p').set(9, 4, 4, 'p')
tp.set(0, 3, 4, 'p').set(0, 2, 4, 'p').set(1, 4, 4, 'p').set(1, 1, 4, 'p')
add('decor:teapot', tp, {'p': '#fffaf0', 'k': '#6aa0d8'}, fabric={'p': 'core:ceramic', 'k': 'core:ceramic'})

# wall pieces: 16 deep, the art on the +z face (they hang on the side facing you)
pa = G()
for x in range(2, 14):
    for y in range(0, 10):
        edge = x in (2, 13) or y in (0, 9)
        c = 'f' if edge else ('s' if y > 5 else ('h' if y > 3 and (x - y) % 5 < 3 else 'g'))
        if not edge and y in (6, 7) and 8 <= x <= 10:
            c = 'u'
        pa.set(x, y, 15, c)
add('decor:painting', pa, {'f': '#c99560', 's': '#a6d8f0', 'g': '#9bd67a', 'h': '#7cc45e', 'u': '#fff2b8'}, wall=True)
ck = G()
for x in range(3, 13):
    for y in range(0, 10):
        d = math.hypot(x + 0.5 - 8, y + 0.5 - 5)
        if d <= 4.9:
            ck.set(x, y, 15, 'f' if d > 3.9 else 'w')
for (x, y) in [(8, 5), (8, 6), (8, 7), (9, 5), (10, 5)]:
    ck.set(x, y, 15, 'k')
add('decor:wall_clock', ck, {'f': '#b07a50', 'w': '#fffaf0', 'k': '#3a2a2a'}, wall=True)
sh = G()
sh.box(1, 14, 0, 0, 12, 15, 'p')
sh.box(2, 2, 1, 2, 15, 15, 'q').box(13, 13, 1, 2, 15, 15, 'q')
sh.box(4, 5, 1, 4, 13, 14, 'l').box(4, 5, 5, 5, 13, 14, 'L')
sh.box(9, 11, 1, 3, 13, 14, 'c')
add('decor:wall_shelf', sh, {'p': '#d9a56c', 'q': '#b07a50', 'l': '#e08a5a', 'L': '#7cc45e', 'c': '#a6cbea'}, wall=True)

# --- more pieces (stage 16) -----------------------------------------------------------------------

# barrel with hoops
br = G()
for y in range(0, 16):
    r = 6.2 - abs(y - 7.5) * 0.12
    for x in range(16):
        for z in range(16):
            if math.hypot(x + 0.5 - 8, z + 0.5 - 8) <= r:
                br.set(x, y, z, 'k' if y in (2, 3, 12, 13) else ('p' if (x + z) % 3 else 'P'))
add('decor:barrel', br, {'p': '#b8844a', 'P': '#a8743c', 'k': '#5a5a64'}, fabric={'k': 'core:metal'})

# planter box with flowers
pl = G()
pl.box(1, 14, 0, 4, 4, 11, 'p').box(2, 13, 5, 5, 5, 10, 'e')
for (x, z, c) in [(3, 6, 'r'), (6, 8, 'y'), (9, 6, 'w'), (12, 8, 'r')]:
    pl.set(x, 6, z, 'l').set(x, 7, z, 'l')
    # a little flower head: a center and four petals
    pl.set(x, 8, z, 'y' if c != 'y' else 'r')
    for (dx, dz) in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        pl.set(x + dx, 8, z + dz, c)
add('decor:planter', pl, {'p': '#c97a5a', 'e': '#7a5232', 'l': '#7cc45e', 'r': '#ff8fa8', 'y': '#ffe08a', 'w': '#fffaf0'})

# candle on a dish (on tables)
cd = G()
for x in range(7):
    for z in range(7):
        if math.hypot(x + 0.5 - 3.5, z + 0.5 - 3.5) <= 3.4:
            cd.set(x, 0, z, 'q')
cd.box(2, 4, 1, 5, 2, 4, 'p').set(3, 6, 3, 'k').set(3, 7, 3, 'f')
add('decor:candle', cd, {'p': '#fff4e0', 'q': '#c9a46a', 'k': '#3a2a2a', 'f': '#ffb84a'})

# stone lantern
sl = G()
sl.box(4, 11, 0, 1, 4, 11, 's').box(6, 9, 2, 8, 6, 9, 's')
sl.box(4, 11, 9, 9, 4, 11, 's').box(5, 10, 10, 13, 5, 10, lambda x, y, z: 'g' if 6 < x < 9 or 6 < z < 9 else 's')
sl.box(3, 12, 14, 14, 3, 12, 'S').box(5, 10, 15, 15, 5, 10, 'S').box(7, 8, 16, 16, 7, 8, 'S')
add('decor:stone_lantern', sl, {'s': '#b8b4ac', 'S': '#a8a49c', 'g': '#ffe9a8'}, fabric={'s': 'core:stone', 'S': 'core:stone'})

# wind chime on a post
wc = G()
wc.box(7, 8, 0, 18, 7, 8, 'q').box(4, 11, 19, 19, 7, 8, 'q')
for x in (4, 6, 9, 11):
    wc.box(x, x, 12 + (x % 3), 18, 7, 7, 'm')
wc.box(3, 12, 19, 20, 6, 9, 'p')
add('decor:wind_chime', wc, {'q': '#a87a50', 'm': '#c8d4dc', 'p': '#7fcfb0'}, fabric={'m': 'core:metal'})

# shell lamp (on tables)
sh2 = G()
for x in range(8):
    for z in range(8):
        if math.hypot(x + 0.5 - 4, z + 0.5 - 4) <= 3.6:
            sh2.set(x, 0, z, 'q')
sh2.box(3, 4, 1, 4, 3, 4, 'q')
for y in range(5, 10):
    r = 3.6 - (y - 5) * 0.5
    for x in range(8):
        for z in range(8):
            d = math.hypot(x + 0.5 - 4, z + 0.5 - 4)
            if d <= r:
                sh2.set(x, y, z, 'p' if (int(math.degrees(math.atan2(z - 3.5, x - 3.5))) // 30) % 2 else 'P')
add('decor:shell_lamp', sh2, {'p': '#ffe2d6', 'P': '#f6c8b8', 'q': '#e8d4b8'}, fabric={'p': 'core:ceramic', 'P': 'core:ceramic'})

# a fish on a board (wall)
ft = G()
for x in range(1, 15):
    for y in range(0, 8):
        ft.set(x, y, 15, 'b')
for x in range(3, 13):
    h = 3 - abs(x - 7.5) * 0.35
    for y in range(int(4 - h), int(4 + h) + 1):
        ft.set(x, y, 14, 'f')
ft.box(12, 13, 2, 6, 14, 14, 'f').set(4, 4, 13, 'e')
add('decor:fish_trophy', ft, {'b': '#a87a50', 'f': '#6aa0c8', 'e': '#2a2230'}, wall=True)

# a butterfly in a frame (wall)
bf = G()
for x in range(3, 13):
    for y in range(0, 10):
        edge = x in (3, 12) or y in (0, 9)
        bf.set(x, y, 15, 'f' if edge else 'w')
for (x, y) in [(6, 3), (6, 4), (6, 5), (6, 6), (5, 5), (5, 6), (5, 3), (9, 3), (9, 4), (9, 5), (9, 6), (10, 5), (10, 6), (10, 3)]:
    bf.set(x, y, 14, 'a')
bf.box(7, 8, 3, 6, 14, 14, 'k')
add('decor:butterfly_frame', bf, {'f': '#5a3a2a', 'w': '#f4efe4', 'a': '#ffb84a', 'k': '#3a2a2a'}, wall=True)

# a fossil on a little stand (on tables)
fs = G()
fs.box(1, 8, 0, 1, 1, 6, 'q').box(4, 5, 2, 3, 3, 4, 'q')
for x in range(1, 9):
    for y in range(4, 10):
        dx, dy = x + 0.5 - 5, y + 0.5 - 7
        r = math.hypot(dx, dy)
        if r <= 3:
            a = math.atan2(dy, dx)
            fs.set(x, y, 3, 'd' if ((a / (2 * math.pi)) + r / 1.5) % 1 < 0.3 else 'a')
            fs.set(x, y, 4, 'a')
add('decor:fossil_stand', fs, {'q': '#5a3a2a', 'a': '#c8a882', 'd': '#9a7a5a'})

# a winter wreath (wall)
wr = G()
for x in range(3, 13):
    for y in range(0, 10):
        d = math.hypot(x + 0.5 - 8, y + 0.5 - 5)
        if 2.6 <= d <= 4.9:
            wr.set(x, y, 15, 'r' if (x * 7 + y * 3) % 11 == 0 else ('g' if (x + y) % 2 else 'G'))
wr.box(7, 8, 0, 1, 14, 14, 'b')
add('decor:wreath', wr, {'g': '#4a8a5a', 'G': '#3a7a4a', 'r': '#e8423a', 'b': '#e8645a'}, wall=True)

# a gift box (on tables)
gb = G()
gb.box(0, 7, 0, 5, 0, 7, lambda x, y, z: 'r' if x in (3, 4) or z in (3, 4) else 'p')
gb.box(0, 7, 6, 6, 0, 7, lambda x, y, z: 'r' if x in (3, 4) or z in (3, 4) else 'p')
gb.set(2, 7, 3, 'r').set(2, 7, 4, 'r').set(5, 7, 3, 'r').set(5, 7, 4, 'r').set(3, 8, 3, 'r').set(4, 8, 4, 'r')
add('decor:gift_box', gb, {'p': '#7fcfb0', 'r': '#fff4e0'})

# Lines written as they are after a model's palette (JSON5): what lights up at dusk (`glow`), materials
# by palette character (`fabric`), shutters beside the windows (`shutters`).
# ===== finer voxels ===========================================================================
# The pieces above are blocked out 16 voxels to a block. What stands on the floor is then drawn FINE times
# finer from a form of rounded primitives (the same ones sdfBody.ts knows: ellipsoid, capsule, box), set
# in the coordinates of the voxels above (a voxel x fills x…x+1) — so a piece keeps its size, its colours
# and its place, and gains planks, rims, bands and handles. Flat things (rugs) and what hangs on a wall
# stay as drawn; so does the fence, which joins its neighbours voxel to voxel.
FINE = 2
KEEP = {'decor:fence'}


def E(key, at, r, **k):
    return {'kind': 'ellipsoid', 'key': key, 'at': at, 'r': r, **k}


def P(key, a, b, r, **k):
    return {'kind': 'capsule', 'key': key, 'a': a, 'b': b, 'r': r, **k}


def B(key, at, r, **k):
    return {'kind': 'box', 'key': key, 'at': at, 'r': r, **k}


def bx(key, x0, x1, y0, y1, z0, z1, inset=0.0, **k):
    """A box over the voxels x0…x1, y0…y1, z0…z1 (inclusive, as G.box takes them)."""
    return B(key, [(x0 + x1 + 1) / 2, (y0 + y1 + 1) / 2, (z0 + z1 + 1) / 2],
             [(x1 - x0 + 1) / 2 - inset, (y1 - y0 + 1) / 2 - inset, (z1 - z0 + 1) / 2 - inset], **k)


def ring(n, cx, cz, r, start=0.0):
    return [(cx + math.cos(start + i / n * 2 * math.pi) * r, cz + math.sin(start + i / n * 2 * math.pi) * r, i) for i in range(n)]


def frame(key, x0, x1, y0, y1, z, r):
    """Four bars around a picture."""
    return [P(key, [x0, y0, z], [x1, y0, z], r), P(key, [x0, y1, z], [x1, y1, z], r, k=0.05),
            P(key, [x0, y0, z], [x0, y1, z], r, k=0.05), P(key, [x1, y0, z], [x1, y1, z], r, k=0.05)]


SHAPES = {}  # id → (samples per voxel, shapes)

SHAPES['decor:bench'] = (1.7, [P('q', [x + 1, 0.7, z], [x + 1, 5.2, z], 0.9) for x in (1, 12) for z in (2, 7)]
    + [bx('p' if z % 2 else 'P', 0, 13, 5, 6, z, z, round=0.4, k=0.05) for z in range(1, 8)]
    + [bx('p' if y % 2 else 'P', 0, 13, y, y, 0, 1, round=0.4, k=0.05) for y in range(7, 12)]
    + [P('a', [x, 8.2, 1.2], [x, 8.2, 6.8], 0.55, k=0.1) for x in (0.6, 13.4)]
    + [P('q', [x, 6.8, 6.8], [x, 8.2, 6.8], 0.5, k=0.1) for x in (0.6, 13.4)])

lo, hi, top = 0.6, 11.4, 9.4
SHAPES['decor:crate'] = (1.6, [bx('P' if i % 2 else 'p', 0, 11, y0, y1, 0, 11, inset=0.35, round=0.3, k=0.05) for i, (y0, y1) in enumerate(((0, 2), (3, 5), (6, 9)))]
    + [P('q', [x, lo, z], [x, top, z], 0.6, k=0.05) for x in (lo, hi) for z in (lo, hi)]
    + [P('q', [lo, y, z], [hi, y, z], 0.6, k=0.05) for y in (lo, top) for z in (lo, hi)]
    + [P('q', [x, y, lo], [x, y, hi], 0.6, k=0.05) for y in (lo, top) for x in (lo, hi)]
    + [P('q', [lo, lo, 11.55], [hi, top, 11.55], 0.4, k=0.05), P('q', [lo, lo, 0.45], [hi, top, 0.45], 0.4, k=0.05)])

SHAPES['decor:sign'] = (1.8, [P('q', [7, 0.6, 7], [7, 9.5, 7], 0.9), bx('p', 1, 12, 9, 15, 7, 8, round=0.7, k=0.1),
    P('q', [1.6, 9.6, 8], [12.4, 9.6, 8], 0.5, k=0.05), P('q', [1.6, 15.4, 8], [12.4, 15.4, 8], 0.5, k=0.05),
    P('k', [3.2, 13.5, 9.1], [5.6, 13.5, 9.1], 0.34), P('k', [6.8, 13.5, 9.1], [10.8, 13.5, 9.1], 0.34),
    P('k', [3.2, 11.5, 9.1], [8.0, 11.5, 9.1], 0.34), P('k', [9.2, 11.5, 9.1], [10.8, 11.5, 9.1], 0.34)])

SHAPES['decor:fence'] = (1.7, [P('q', [x, 0.6, 8], [x, 12.2, 8], 0.62) for x in (0.62, 15.38)]
    + [E('q', [x, 12.75, 8], [0.85, 0.5, 0.95], k=0.1) for x in (0.62, 15.38)]
    + [P('p', [1, y, 8], [15, y, 8], 0.72, k=0.1) for y in (5, 10)]
    + [P('p', [x, 0.6, 8.25], [x, 11.2, 8.25], 0.66, r2=0.4, k=0.1) for x in (3.0, 5.5, 8.0, 10.5, 13.0)])

c = 8
SHAPES['decor:lamp'] = (1.6, [E('q', [c, 0.9, c], [3.2, 1.1, 3.2]), E('q', [c, 2.0, c], [1.7, 0.9, 1.7], k=0.5),
    P('p', [c, 2.0, c], [c, 20, c], 0.85, r2=0.6, k=0.3), E('p', [c, 7, c], [1.15, 0.5, 1.15], k=0.1),
    E('p', [c, 20.5, c], [3.1, 0.6, 3.1], k=0.1), B('g', [c, 23.5, c], [2.55, 2.6, 2.55], round=0.9)]
    + [P('p', [c + dx, 21, c + dz], [c + dx, 26, c + dz], 0.42, k=0.05) for dx in (-2.4, 2.4) for dz in (-2.4, 2.4)]
    + [E('p', [c, 26.6, c], [4.0, 0.75, 4.0], k=0.1), E('p', [c, 27.4, c], [2.1, 0.7, 2.1], k=0.3), E('p', [c, 28.15, c], [0.5, 0.5, 0.5], k=0.1)])

c = 7.5
SHAPES['decor:bonfire'] = (1.6, [E('S' if i % 2 else 's', [x, 0.9, z], [1.35, 1.05, 1.35], k=0.05) for x, z, i in ring(12, c, c, 5.5)]
    + [P('w', [3.6, 1.7, 3.6], [11.4, 1.7, 11.4], 0.75, k=0.05), P('w', [3.6, 1.7, 11.4], [11.4, 1.7, 3.6], 0.75, k=0.05),
       P('W', [3.4, 2.5, c], [11.6, 2.5, c], 0.75, k=0.05), E('y', [c, 3.1, c], [2.0, 1.2, 2.0], k=0.3),
       P('f', [c, 3.2, c], [c, 7.6, c], 1.6, r2=0.4, k=0.3), P('r', [c, 6.6, c], [c, 8.3, c], 0.72, r2=0.22, k=0.15)]
    + [P('f', [c + dx * 1.3, 2.9, c + dz * 1.3], [c + dx * 1.7, 5.4, c + dz * 1.7], 1.0, r2=0.3, k=0.3) for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1))]
    + [P('r', [c + dx * 1.65, 4.9, c + dz * 1.65], [c + dx * 1.8, 6.1, c + dz * 1.8], 0.5, r2=0.18, k=0.15) for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1))])

SHAPES['decor:birdhouse'] = (1.6, [P('q', [8, 0.7, 8], [8, 12, 8], 0.9), bx('w', 4, 11, 12, 18, 4, 11, round=0.9, k=0.1)]
    + [bx('p', 3 + k, 12 - k, 19 + k, 19 + k, 3, 12, round=0.45, k=0.5 if k else 0.1) for k in range(5)]
    + [E('k', [8, 16, 11.95], [1.1, 1.1, 0.4]), P('q', [8, 13.6, 11.8], [8, 13.6, 13.2], 0.32)])

c = 6
SHAPES['decor:flower_pot'] = (1.7, [E('p', [c, 1.7, c], [3.4, 2.1, 3.4]), E('p', [c, 3.7, c], [4.3, 2.0, 4.3], k=0.6),
    E('p', [c, 5.25, c], [4.75, 0.7, 4.75], k=0.1), E('e', [c, 5.75, c], [3.8, 0.55, 3.8]),
    E('l', [c, 8.1, c], [3.3, 2.4, 3.3], k=0.2)]
    + [E('l', [x, 7.4 + (i % 2) * 0.9, z], [1.7, 1.1, 1.7], k=0.3) for x, z, i in ring(6, c, c, 2.3)]
    + [E('r', [x + 0.5, 10.9, z + 0.5], [0.95, 0.85, 0.95], k=0.1) for x, z in ((5, 5), (7, 6), (5, 7), (6, 4))]
    + [E('y', [6.5, 11.4, 6.5], [0.7, 0.6, 0.7], k=0.05)])

SHAPES['decor:workbench'] = (1.6, [P('q', [x + 1, 0.8, z + 1], [x + 1, 7.6, z + 1], 0.95) for x, z in ((1, 1), (12, 1), (1, 8), (12, 8))]
    + [bx('s', 0, 14, 2, 2, 1, 9, round=0.3, k=0.05)]
    + [bx('P' if i % 2 else 'p', 3 * i, 3 * i + 2, 8, 9, 0, 10, round=0.4, k=0.05) for i in range(5)]
    + [B('m', [5, 10.3, 3], [3, 0.32, 1], round=0.15), E('h', [2.3, 10.75, 3], [0.9, 0.8, 1.1], k=0.1),
       P('h', [9.3, 10.45, 6.5], [12.6, 10.45, 6.5], 0.42), P('m', [13, 10.8, 5.5], [13, 10.8, 7.5], 0.62, k=0.05)])

SHAPES['decor:chair'] = (1.7, [P('q', [x + 1, 0.75, z + 1], [x + 1, 6, z + 1], 0.85) for x, z in ((3, 11), (11, 11))]
    + [P('q', [x + 1, 0.75, 4], [x + 1, 14.3, 3.7], 0.8) for x in (3, 11)]
    + [B('p', [8, 6.6, 8], [5, 0.8, 5], round=0.6, k=0.1), E('p', [8, 7.2, 8.2], [4.2, 0.6, 4.0], k=0.3),
       bx('p', 4, 11, 8, 14, 3, 3, round=0.4, k=0.05), P('q', [4, 14.25, 3.6], [12, 14.25, 3.6], 0.7, k=0.05),
       P('q', [4.4, 9.5, 3.5], [11.6, 9.5, 3.5], 0.58), P('q', [4.4, 12.0, 3.5], [11.6, 12.0, 3.5], 0.58)])

SHAPES['decor:armchair'] = (1.6, [E('q', [x, 0.75, z], [1.3, 0.95, 1.3]) for x in (2.6, 13.4) for z in (2.6, 13.4)]
    + [bx('p', 1, 14, 1, 6, 1, 14, round=1.7, k=0.1), B('p', [8, 9.4, 2.7], [6.9, 4.6, 1.7], round=1.5, k=0.5),
       P('P', [2.2, 8.0, 4.6], [2.2, 8.0, 12.8], 1.6, k=0.3), P('P', [13.8, 8.0, 4.6], [13.8, 8.0, 12.8], 1.6, k=0.3),
       B('w', [8, 7.3, 9.0], [4.7, 0.95, 4.4], round=0.85, k=0.2),
       E('P', [5.8, 10.6, 4.35], [0.45, 0.45, 0.3]), E('P', [10.2, 10.6, 4.35], [0.45, 0.45, 0.3])])

SHAPES['decor:bookshelf'] = (1.5, [bx('q', 0, 15, 0, 25, 2, 3, round=0.3), B('p', [0.7, 13, 8], [0.7, 13, 6], round=0.3, k=0.05), B('p', [15.3, 13, 8], [0.7, 13, 6], round=0.3, k=0.05)]
    + [B('p', [8, y + 0.5, 8], [8, 0.6, 6], round=0.25, k=0.05) for y in (0, 8, 16, 25)]
    + [bx(col, x0, x1, y0, y1, 4, 12, inset=0.1, round=0.3) for x0, x1, y0, y1, col in shelved])

SHAPES['decor:rug_round'] = (2.0, [E('p', [8, 0.5, 8], [7.8, 0.5, 7.8]), E('P', [8, 0.5, 8], [6.0, 0.58, 6.0], k=0.02),
    E('p', [8, 0.5, 8], [4.5, 0.66, 4.5], k=0.02), E('w', [8, 0.5, 8], [2.0, 0.74, 2.0], k=0.02)]
    + [E('w', [x, 0.5, z], [0.55, 0.42, 0.55], k=0.05) for x, z, i in ring(20, 8, 8, 7.75)])

tiles = ((1, 2), (3, 5), (6, 8), (9, 11), (12, 14))
SHAPES['decor:rug_square'] = (2.0, [B('q', [8, 0.45, 8], [8, 0.45, 8], round=0.3)]
    + [B('P' if (a[0] // 3 + b[0] // 3) % 2 else 'p', [(a[0] + a[1] + 1) / 2, 0.55, (b[0] + b[1] + 1) / 2],
         [(a[1] - a[0] + 1) / 2 - 0.06, 0.55, (b[1] - b[0] + 1) / 2 - 0.06], round=0.35, k=0.08) for a in tiles for b in tiles])

SHAPES['decor:books'] = (2.4, [s for i, (col, w) in enumerate((('r', 9), ('b', 8), ('g', 9))) for zc in (3 + i % 2,) for s in (
    B(col, [w / 2, 2 * i + 0.3, zc], [w / 2, 0.3, 3], round=0.15), B(col, [w / 2, 2 * i + 1.7, zc], [w / 2, 0.3, 3], round=0.15),
    B(col, [0.45, 2 * i + 1, zc], [0.45, 1.0, 3], round=0.3, k=0.05), B('w', [w / 2 + 0.15, 2 * i + 1, zc], [w / 2 - 0.4, 0.62, 2.7], round=0.1))])

# on walls the picture faces −z (the board is the last row, the relief stands before it)
SHAPES['decor:painting'] = (2.2, frame('f', 2.55, 13.45, 0.55, 9.45, 15.5, 0.55)
    + [B('s', [8, 5, 15.6], [5.3, 4.3, 0.3]), B('g', [8, 2.5, 15.5], [5.3, 1.9, 0.3], round=0.1),
       E('h', [5.4, 3.9, 15.45], [2.7, 1.7, 0.36]), E('h', [10.6, 3.5, 15.45], [2.5, 1.4, 0.36]),
       E('u', [9.5, 7.0, 15.4], [1.05, 1.05, 0.3]), E('f', [4.6, 7.4, 15.42], [1.3, 0.5, 0.26]), E('f', [5.5, 7.7, 15.42], [0.8, 0.45, 0.26])])

SHAPES['decor:wall_clock'] = (2.2, [E('f', [8, 5, 15.5], [4.9, 4.9, 0.55]), E('w', [8, 5, 15.36], [4.0, 4.0, 0.55]),
    P('k', [8, 5, 14.82], [8, 7.5, 14.82], 0.28), P('k', [8, 5, 14.82], [10.3, 5, 14.82], 0.28), E('f', [8, 5, 14.75], [0.5, 0.5, 0.3])]
    + [E('k', [8 + dx * 3.3, 5 + dy * 3.3, 14.86], [0.32, 0.32, 0.16]) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))])

SHAPES['decor:wall_shelf'] = (2.0, [bx('p', 1, 14, 0, 0, 12, 15, round=0.3), E('q', [2.5, 1.7, 15.5], [0.5, 1.1, 0.5], k=0.1), E('q', [13.5, 1.7, 15.5], [0.5, 1.1, 0.5], k=0.1),
    E('l', [5, 2.2, 14], [1.0, 1.5, 1.0]), E('l', [5, 3.3, 14], [1.25, 1.0, 1.25], k=0.4), E('l', [5, 4.3, 14], [1.4, 0.35, 1.4], k=0.05),
    E('L', [5, 5.3, 14], [1.3, 1.1, 1.2], k=0.1), E('L', [4.2, 5.0, 13.4], [0.8, 0.6, 0.7], k=0.2), E('L', [5.8, 5.6, 14.5], [0.8, 0.6, 0.7], k=0.2),
    E('c', [10.5, 2.3, 14], [1.55, 1.5, 1.45]), E('c', [10.5, 3.4, 14], [1.6, 0.35, 1.5], k=0.05), B('c', [10.5, 4.6, 14], [2.2, 0.8, 2.2], op='sub'),
    P('c', [11.9, 3.0, 14], [12.45, 2.4, 14], 0.3, k=0.1), P('c', [12.45, 2.4, 14], [11.9, 1.7, 14], 0.3, k=0.1)])

c = 8
SHAPES['decor:barrel'] = (1.5, [E('p', [c, 8, c], [6.0, 10.5, 6.0])]
    + [E('P' if i % 2 else 'p', [x, 8, z], [1.5, 9.8, 1.5], k=0.15) for x, z, i in ring(14, c, c, 4.9)]
    + [E('k', [c, y, c], [6.5, 0.8, 6.5], k=0.05) for y in (2.9, 13.1)]
    + [B('p', [c, -3, c], [9, 3, 9], op='sub'), B('p', [c, 19, c], [9, 3, 9], op='sub'),
       E('P', [c, 16.3, c], [4.8, 0.9, 4.8], op='sub', k=0.2)])

SHAPES['decor:planter'] = (1.8, [bx('p', 1, 14, 0, 4, 4, 11, round=0.7), B('p', [8, 4.55, 8], [7.0, 0.5, 4.0], round=0.4, k=0.1),
    B('e', [8, 5.2, 8], [6.0, 0.6, 3.0], round=0.4, k=0.05)]
    + [P('p', [x, 0.6, 12.0], [x, 4.4, 12.0], 0.4, k=0.1) for x in (3.5, 6.5, 9.5, 12.5)]
    + [s for x, z, col in ((3, 6, 'r'), (6, 8, 'y'), (9, 6, 'w'), (12, 8, 'r')) for s in (
        [P('l', [x + 0.5, 5.4, z + 0.5], [x + 0.5, 8.2, z + 0.5], 0.36), E('l', [x + 1.2, 6.6, z + 0.5], [0.85, 0.36, 0.5], k=0.1), E('l', [x - 0.2, 7.1, z + 0.5], [0.85, 0.36, 0.5], k=0.1)]
        + [E(col, [px, 8.5, pz], [0.68, 0.42, 0.68], k=0.1) for px, pz, i in ring(5, x + 0.5, z + 0.5, 0.85)]
        + [E('y' if col != 'y' else 'r', [x + 0.5, 8.75, z + 0.5], [0.55, 0.45, 0.55], k=0.05)])])

SHAPES['decor:stone_lantern'] = (1.6, [bx('s', 4, 11, 0, 1, 4, 11, round=0.7), P('s', [8, 2.2, 8], [8, 8.4, 8], 1.9, r2=1.55, k=0.4),
    E('s', [8, 9.5, 8], [4.2, 0.85, 4.2], k=0.2), B('g', [8, 12, 8], [2.6, 2.1, 2.6], round=0.6)]
    + [P('s', [8 + dx, 10.2, 8 + dz], [8 + dx, 13.8, 8 + dz], 0.62, k=0.05) for dx in (-2.4, 2.4) for dz in (-2.4, 2.4)]
    + [E('S', [8, 14.6, 8], [5.0, 1.0, 5.0], k=0.1), E('S', [8, 15.6, 8], [3.2, 0.9, 3.2], k=0.5), E('S', [8, 16.6, 8], [1.0, 0.8, 1.0], k=0.3)])

SHAPES['decor:wind_chime'] = (1.7, [P('q', [8, 0.7, 8], [8, 19, 8], 0.8), E('q', [8, 0.8, 8], [1.6, 0.8, 1.6], k=0.4),
    E('p', [8, 20, 8], [5.0, 1.1, 2.0], k=0.1), P('q', [4.4, 19.2, 8], [11.6, 19.2, 8], 0.5, k=0.1)]
    + [P('m', [x + 0.5, 12.6 + x % 3, 8], [x + 0.5, 18.6, 8], 0.45) for x in (4, 6, 9, 11)]
    + [E('p', [x + 0.5, 12.3 + x % 3, 8], [0.55, 0.3, 0.55], k=0.05) for x in (4, 6, 9, 11)])

SHAPES['decor:fish_trophy'] = (2.0, [E('b', [8, 4, 15.5], [7.0, 4.0, 0.55]), E('f', [7.6, 4, 14.55], [5.0, 2.6, 0.9]),
    E('f', [12.8, 5.2, 14.6], [1.25, 1.35, 0.45], k=0.3), E('f', [12.8, 2.8, 14.6], [1.25, 1.35, 0.45], k=0.3),
    E('f', [7.6, 6.5, 14.65], [1.7, 0.9, 0.4], k=0.3), E('f', [8.2, 1.6, 14.65], [1.0, 0.7, 0.4], k=0.3),
    E('e', [4.4, 4.6, 13.85], [0.48, 0.48, 0.32]), P('e', [3.0, 3.5, 14.1], [3.9, 3.3, 13.95], 0.2)])

SHAPES['decor:butterfly_frame'] = (2.2, [B('w', [8, 5, 15.55], [4.6, 4.6, 0.4], round=0.2)] + frame('f', 3.6, 12.4, 0.6, 9.4, 15.4, 0.6)
    + [E('a', [5.9, 5.7, 14.8], [1.65, 1.4, 0.3]), E('a', [10.1, 5.7, 14.8], [1.65, 1.4, 0.3]),
       E('a', [6.2, 3.6, 14.8], [1.15, 1.0, 0.3], k=0.1), E('a', [9.8, 3.6, 14.8], [1.15, 1.0, 0.3], k=0.1),
       E('k', [5.7, 5.8, 14.6], [0.5, 0.45, 0.2]), E('k', [10.3, 5.8, 14.6], [0.5, 0.45, 0.2]),
       P('k', [8, 3.2, 14.7], [8, 6.6, 14.7], 0.42)])

spiral = [(2.55 - t * 0.17, t * 0.62) for t in range(14)]
SHAPES['decor:fossil_stand'] = (2.0, [bx('q', 1, 8, 0, 1, 1, 6, round=0.5), P('q', [5, 1.6, 4], [5, 4.2, 4], 0.8, k=0.3), E('a', [5, 7, 4], [3.0, 3.0, 1.0])]
    + [E('d', [5 + math.cos(a) * r, 7 + math.sin(a) * r, z], [0.5, 0.5, 0.3], k=0.1) for r, a in spiral for z in (3.2, 4.8)])

SHAPES['decor:wreath'] = (2.0, [E('G' if i % 2 else 'g', [x, y, 15.4], [1.3, 1.3, 0.6], k=0.2) for x, y, i in ring(14, 8, 5, 3.7)]
    + [E('r', [x, y, 14.85], [0.42, 0.42, 0.32]) for x, y, i in ring(7, 8, 5, 3.7, start=0.6)]
    + [E('b', [7.0, 0.95, 14.7], [0.95, 0.62, 0.34]), E('b', [9.0, 0.95, 14.7], [0.95, 0.62, 0.34]), E('b', [8, 0.95, 14.6], [0.42, 0.42, 0.34]),
       P('b', [7.8, 0.8, 14.7], [7.2, -0.1, 14.7], 0.26, k=0.1), P('b', [8.2, 0.8, 14.7], [8.8, -0.1, 14.7], 0.26, k=0.1)])

SHAPES['decor:gift_box'] = (2.0, [B('p', [4, 2.9, 4], [3.8, 2.9, 3.8], round=0.5), B('p', [4, 6.4, 4], [4.0, 0.75, 4.0], round=0.35, k=0.05),
    B('r', [4, 3.62, 4], [1.0, 3.62, 4.08], round=0.3), B('r', [4, 3.62, 4], [4.08, 3.62, 1.0], round=0.3),
    E('r', [2.8, 7.85, 4], [1.3, 0.75, 0.9], k=0.1), E('r', [5.2, 7.85, 4], [1.3, 0.75, 0.9], k=0.1), E('r', [4, 7.9, 4], [0.62, 0.62, 0.62], k=0.05)])

# Four pieces had forms of their own before the rest: already in the layers' own coordinates.
OWN = {
    'decor:vase': (1.5, [E('p', [2.0, 2.5, 2.0], [1.85, 2.35, 1.85]), P('p', [2.0, 4.1, 2.0], [2.0, 5.9, 2.0], 0.92, r2=0.78, k=0.55),
        E('p', [2.0, 6.2, 2.0], [1.18, 0.42, 1.18], k=0.3), E('l', [2.0, 7.1, 2.0], [1.25, 0.85, 1.25], k=0.25),
        E('r', [1.3, 8.1, 2.2], [0.85, 0.75, 0.85], k=0.2), E('y', [2.7, 8.0, 2.3], [0.78, 0.72, 0.78], k=0.2), E('w', [2.0, 8.5, 1.35], [0.76, 0.72, 0.76], k=0.2)]),
    'decor:teapot': (1.5, [E('p', [4.5, 2.3, 3.0], [2.45, 2.15, 2.35]), E('p', [4.5, 4.4, 3.0], [1.55, 0.72, 1.55], k=0.35),
        E('k', [4.5, 5.45, 3.0], [0.62, 0.55, 0.62], k=0.2), P('p', [6.4, 2.1, 3.0], [8.5, 4.3, 3.0], 0.68, r2=0.42, k=0.5),
        P('p', [2.4, 3.7, 3.0], [1.15, 2.7, 3.0], 0.48, r2=0.46, k=0.35), P('p', [1.15, 2.7, 3.0], [2.3, 1.35, 3.0], 0.46, r2=0.48, k=0.35)]),
    'decor:candle': (1.5, [E('q', [3.5, 0.55, 3.5], [2.9, 0.55, 2.9]), P('p', [3.5, 1.0, 3.5], [3.5, 5.2, 3.5], 1.25, r2=1.18, k=0.2),
        P('k', [3.5, 5.4, 3.5], [3.5, 6.2, 3.5], 0.24, r2=0.18, k=0.1), E('f', [3.5, 7.05, 3.5], [0.58, 0.95, 0.58], k=0.1)]),
    'decor:shell_lamp': (1.4, [E('q', [4.0, 0.7, 4.0], [3.2, 0.65, 3.2]), P('q', [4.0, 1.0, 4.0], [4.0, 5.1, 4.0], 0.82, r2=0.68, k=0.45),
        E('p', [4.0, 6.9, 4.0], [2.7, 2.2, 2.4]), E('P', [2.4, 6.4, 4.2], [1.45, 1.55, 1.45], k=0.55),
        E('P', [5.6, 6.4, 4.2], [1.45, 1.55, 1.45], k=0.55), E('P', [4.0, 7.6, 4.5], [1.55, 1.7, 1.45], k=0.55)]),
}



def _sd(p, x, y, z):
    """Signed distance to one primitive (as primSd in sdfBody.ts)."""
    if p['kind'] == 'capsule':
        a, b = p['a'], p['b']
        pa = (x - a[0], y - a[1], z - a[2])
        ba = (b[0] - a[0], b[1] - a[1], b[2] - a[2])
        ba2 = ba[0] ** 2 + ba[1] ** 2 + ba[2] ** 2
        h = max(0.0, min(1.0, (pa[0] * ba[0] + pa[1] * ba[1] + pa[2] * ba[2]) / ba2)) if ba2 > 1e-8 else 0.0
        r = p['r'] + (p['r2'] - p['r']) * h if 'r2' in p else p['r']
        return math.hypot(pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h) - r
    lx, ly, lz = x - p['at'][0], y - p['at'][1], z - p['at'][2]
    rx, ry, rz = p['r']
    if p['kind'] == 'ellipsoid':
        k0 = math.hypot(lx / rx, ly / ry, lz / rz)
        if k0 < 1e-6:
            return -min(rx, ry, rz)
        return k0 * (k0 - 1) / math.hypot(lx / (rx * rx), ly / (ry * ry), lz / (rz * rz))
    rd = p.get('round', 0)
    qx, qy, qz = abs(lx) - max(0, rx - rd), abs(ly) - max(0, ry - rd), abs(lz) - max(0, rz - rd)
    return math.hypot(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0) - rd


def _smin(a, b, k):
    if k <= 1e-5:
        return min(a, b)
    h = max(k - abs(a - b), 0) / k
    return min(a, b) - h * h * k * 0.25


def fine_layers(shapes, off, size):
    """The form as layers FINE times finer than the voxels it was set in; each voxel takes the colour of the
    primitive it lies nearest to (later, crisp ones win on their own surface, as in sdfBody.ts)."""
    sx, sy, sz = (n * FINE for n in size)
    prims = []
    for i, p in enumerate(shapes):
        q = dict(p)
        for k in ('at', 'a', 'b'):
            if k in q:
                q[k] = [v - o for v, o in zip(q[k], off)]
        prims.append((q, max(0.0, q.get('k', 0.5)), q.get('op') == 'sub', i))
    out = []
    for y in range(sy):
        rows = []
        for z in range(sz):
            row = []
            for x in range(sx):
                px, py, pz = (x + 0.5) / FINE, (y + 0.5) / FINE, (z + 0.5) / FINE
                d, best, score = None, None, 1e9
                for q, k, sub, i in prims:
                    pd = _sd(q, px, py, pz)
                    d = pd if d is None else (-_smin(-d, pd, k) if sub else _smin(d, pd, k))
                    if not sub:
                        s = pd + (-0.14 - i * 0.004 if pd < 0.2 and k <= 0.35 else -i * 0.002)
                        if s <= score + 1e-4:
                            score, best = s, q['key']
                row.append(best if d <= 0.15 else '.')
            rows.append(''.join(row))
        out.append(rows)
    while len(out) > 1 and not any(c != '.' for r in out[-1] for c in r):
        out.pop()
    return out


for m in models:
    flat = len(m['layers']) == 1 or len(m['layers'][0]) == 1
    form = OWN.get(m['id']) or SHAPES.get(m['id'])
    if not form or flat or m.get('wall') or m['id'] in KEEP:
        continue
    size = (len(m['layers'][0][0]), len(m['layers']), len(m['layers'][0]))
    m['layers'] = fine_layers(form[1], [0, 0, 0] if m['id'] in OWN else m['min'], size)
    m['scale'] = m['scale'] / FINE
    # plain voxel faces: rounded off, fine voxels look like soap
    m['style'] = 'blocks'
    if 'pivot' in m:
        m['pivot'] = [v * FINE for v in m['pivot']]


# How things shine (see sheen.ts: cloth to about 0.05, glaze and glass from 0.8) and glow.
EXTRA = {
    'decor:bench': ["surface: { p: 'wood-x', P: 'wood-x', q: 'wood-y', a: 'wood-z' }"],
    'decor:crate': ["surface: { p: 'wood-x', P: 'wood-x', q: 'wood-y' }"],
    'decor:lamp': ["glow: { g: 1 }", "gloss: { p: 0.6, q: 0.6, g: 0.9 }", "opticalFinish: { kind: 'metal', axis: 'y' }"],
    'decor:stone_lantern': ["glow: { g: 1 }", "surface: { s: 'stone', S: 'stone' }"],
    'decor:vase': ["gloss: { p: 0.42, w: 0.25 }"],
    'decor:teapot': ["gloss: { p: 0.45, k: 0.5 }", "opticalFinish: { kind: 'glaze' }"],
    'decor:candle': ["glow: { f: 1 }", "gloss: { q: 0.55, p: 0.18 }"],
    'decor:shell_lamp': ["glow: { p: 0.65 }", "gloss: { p: 0.4, P: 0.35, q: 0.2 }"],
    'decor:flower_pot': ["gloss: { p: 0.45 }"],
    'decor:barrel': ["gloss: { k: 0.55 }", "surface: { p: 'wood-y', P: 'wood-y' }"],
    'decor:wind_chime': ["gloss: { m: 0.7 }"],
    'decor:armchair': ["gloss: { p: 0.02, P: 0.02, w: 0.0 }"],
    'decor:rug_round': ["pivot: [8, 0.72, 8]", "gloss: { p: 0.0, P: 0.0, w: 0.0 }"],
    'decor:rug_square': ["pivot: [8, 0.72, 8]", "gloss: { p: 0.0, P: 0.0, q: 0.0 }"],
    'decor:wall_clock': ["gloss: { w: 0.5 }"],
    'decor:wall_shelf': ["gloss: { l: 0.45, c: 0.85 }"],
    'decor:workbench': ["gloss: { m: 0.7 }", "surface: { p: 'wood-z', P: 'wood-z', q: 'wood-y', h: 'wood-x', s: 'wood-x' }"],
    'decor:gift_box': ["gloss: { r: 0.3 }"],
}

# What the colour of a piece would not tell of its surface (the rest is guessed from it).
SURFACE = {
    'decor:armchair': " p: 'cloth', P: 'cloth', w: 'cloth' ",
    'decor:gift_box': " p: 'plain', w: 'plain' ",
    'decor:birdhouse': " p: 'wood' ",
}

# Things from tools/models/furniture.py, written as they are.
SET = """\
  // painted by zones: a frame, planks, top · b quilt, shade, legs, fittings · c linen ('own': as in the picture)
  { id: 'decor:chest', scale: 0.0625, palette: { a: 'own', b: '#d9b45a', c: '#ffffff' }, mesh: { file: 'decor:furniture', node: 'chest', lod: 'chest_lod', size: 14, paint: { pattern: 'a' } } },
  { id: 'decor:casket', scale: 0.0625, palette: { a: 'own', b: '#d9b45a', c: '#ffffff' }, mesh: { file: 'decor:furniture', node: 'chest', lod: 'chest_lod', size: 7, paint: { pattern: 'a' } } },
  { id: 'decor:bed', scale: 0.0625, palette: { a: 'own', b: '#9fd8c4', c: '#fff6ea' }, mesh: { file: 'decor:furniture', node: 'bed', lod: 'bed_lod', size: 30, longer: { from: 0.4, to: 0.85, by: 2.4 }, paint: { pattern: 'b' } } },
  { id: 'decor:table', scale: 0.0625, palette: { a: 'own', b: 'own', c: '#ffffff' }, mesh: { file: 'decor:furniture', node: 'table', lod: 'table_lod', size: 16, paint: { pattern: 'a' } } },
  { id: 'decor:coffee_table', scale: 0.0625, palette: { a: 'own', b: 'own', c: '#ffffff' }, mesh: { file: 'decor:furniture', node: 'coffee_table', lod: 'coffee_table_lod', size: 16, paint: { pattern: 'a' } } },
  { id: 'decor:stool', scale: 0.0625, palette: { a: 'own', b: 'own', c: '#ffffff' }, mesh: { file: 'decor:furniture', node: 'stool', lod: 'stool_lod', size: 10, paint: { pattern: 'a' } } },
  { id: 'decor:bar_stool', scale: 0.0625, palette: { a: 'own', b: 'own', c: '#ffffff' }, mesh: { file: 'decor:furniture', node: 'bar_stool', lod: 'bar_stool_lod', size: 14, paint: { pattern: 'a' } } },
  { id: 'decor:table_lamp', scale: 0.0625, palette: { a: 'own', b: '#fff1c8', c: '#ffffff' }, mesh: { file: 'decor:furniture', node: 'table_lamp', lod: 'table_lamp_lod', size: 10, paint: { pattern: 'b', glow: 'b' } } },
  { id: 'decor:floor_lamp', scale: 0.0625, palette: { a: 'own', b: '#fff1c8', c: '#ffffff' }, mesh: { file: 'decor:furniture', node: 'floor_lamp', lod: 'floor_lamp_lod', size: 24, paint: { pattern: 'b', glow: 'b' } } },
  // the second pack (tools/models/furniture.py, furniture_more.glb)
  { id: 'decor:rocking_chair', scale: 0.0625, palette: { a: 'own', b: 'own', c: 'own' }, mesh: { file: 'decor:furniture_more', node: 'rocking_chair', lod: 'rocking_chair_lod', size: 19, paint: { pattern: 'b' } } },
  { id: 'decor:hearth_chair', scale: 0.0625, palette: { a: 'own', b: 'own', c: 'own' }, mesh: { file: 'decor:furniture_more', node: 'hearth_chair', lod: 'hearth_chair_lod', size: 17, paint: { pattern: 'b' } } },
  { id: 'decor:cloud_chair', scale: 0.0625, palette: { a: 'own', b: 'own', c: 'own' }, mesh: { file: 'decor:furniture_more', node: 'cloud_chair', lod: 'cloud_chair_lod', size: 15, paint: { pattern: 'b' } } },
  { id: 'decor:wide_bed', scale: 0.0625, palette: { a: 'own', b: 'own', c: 'own' }, mesh: { file: 'decor:furniture_more', node: 'wide_bed', lod: 'wide_bed_lod', size: 31, paint: { pattern: 'b' } } },
  { id: 'decor:pouf', scale: 0.0625, palette: { a: 'own', b: 'own', c: 'own' }, mesh: { file: 'decor:furniture_more', node: 'pouf', lod: 'pouf_lod', size: 10, paint: { pattern: 'b' } } },
  { id: 'decor:mushroom_lamp', scale: 0.0625, palette: { a: 'own', b: '#fff1c8', c: 'own' }, mesh: { file: 'decor:furniture_more', node: 'mushroom_lamp', lod: 'mushroom_lamp_lod', size: 9, paint: { pattern: 'b', glow: 'b' } } },
  { id: 'decor:sideboard', scale: 0.0625, palette: { a: 'own', b: 'own', c: 'own' }, mesh: { file: 'decor:furniture_more', node: 'sideboard', lod: 'sideboard_lod', size: 16, paint: { pattern: 'a' } } },
  { id: 'decor:low_bench', scale: 0.0625, palette: { a: 'own', b: 'own', c: 'own' }, mesh: { file: 'decor:furniture_more', node: 'low_bench', lod: 'low_bench_lod', size: 16, paint: { pattern: 'a' } } },
  { id: 'decor:rack', scale: 0.0625, palette: { a: 'own', b: 'own', c: 'own' }, mesh: { file: 'decor:furniture_more', node: 'rack', lod: 'rack_lod', size: 20, paint: { pattern: 'a' } } },
"""

with open(OUT, 'w') as fo:
    fo.write('// Generated by tools/models/decor.py\n[\n')
    for m in models:
        pivot = f"    pivot: {json.dumps(m['pivot'])},\n" if 'pivot' in m else ''
        keys = ', '.join(f"{k}: '{v}'" for k, v in m.get('fabric', {}).items())
        fabric = f"    fabric: {{ keys: {{ {keys} }}, tile: 6, strength: 0.6, always: true }},\n" if keys else ''
        extra = ''.join(f'    {line},\n' for line in EXTRA.get(m['id'], []))
        if 'surface:' not in extra and m.get('style') == 'blocks':
            extra += f"    surface: {{{SURFACE.get(m['id'], '')}}},\n"
        if 'style' in m:
            extra = f"    style: '{m['style']}',\n" + extra
        fo.write(f"  {{\n    id: '{m['id']}',\n    scale: {m['scale']},\n{pivot}    palette: {json.dumps(m['palette'])},\n{extra}{fabric}    layers: [\n")
        for layer in m['layers']:
            fo.write('      [' + ', '.join(f"'{r}'" for r in layer) + '],\n')
        fo.write('    ],\n  },\n')
    fo.write(SET + ']\n')
print(f'{len(models)} models → {os.path.relpath(OUT, ROOT)}')
