#!/usr/bin/env python3
"""
The neighbours' stories' things (1/16 of a block per voxel): for each story the big piece of its
place, the small piece beside it and the keepsake. 'p' is the paint of a piece, 'P' its shade
(variants recolor them). Writes content/stories/models.json5.
Run: python3 tools/models/stories.py
"""
import json
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'content', 'stories', 'models.json5')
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


def ball(v, cx, cy, cz, r, c, sy=1.0):
    for x in range(int(cx - r - 1), int(cx + r + 2)):
        for y in range(max(0, int(cy - r - 1)), int(cy + r + 2)):
            for z in range(int(cz - r - 1), int(cz + r + 2)):
                if (x + 0.5 - cx) ** 2 + ((y + 0.5 - cy) / sy) ** 2 + (z + 0.5 - cz) ** 2 <= r * r:
                    v[(x, y, z)] = c


def legs(v, x0, x1, z0, z1, h, c):
    for x in (x0, x1):
        for z in (z0, z1):
            box(v, x, x, 0, h - 1, z, z, c)


def lantern(v, x, y, z):
    """A little lantern, 3 wide and 5 tall, its middle at (x, z)."""
    box(v, x - 1, x + 1, y, y, z - 1, z + 1, 'm')
    box(v, x - 1, x + 1, y + 1, y + 3, z - 1, z + 1, 'l')
    box(v, x - 1, x + 1, y + 4, y + 4, z - 1, z + 1, 'm')
    v[(x, y + 5, z)] = 'm'


# --- big pieces ---------------------------------------------------------------------------------


def hammock():
    v = {}
    for x in (0, 15):
        box(v, x, x, 0, 13, 7, 8, 'd')
        box(v, x, x, 0, 0, 5, 10, 'd')
    for x in range(1, 15):
        y = 4 + round(((x - 7.5) / 7.0) ** 2 * 6)
        box(v, x, x, y, y, 4, 11, 'p' if (x // 2) % 2 else 'P')
        if 3 <= x <= 12:
            v[(x, y + 1, 4)] = v[(x, y + 1, 11)] = 'P'
    box(v, 3, 5, 6, 7, 6, 9, 'c')
    # a canopy over the head, and the lantern it all began with
    box(v, 0, 5, 14, 14, 4, 11, 'p')
    lantern(v, 14, 14, 7)
    return v


def post_table():
    v = {}
    legs(v, 1, 14, 4, 11, 7, 'd')
    box(v, 0, 15, 7, 7, 3, 12, 'w')
    box(v, 2, 13, 8, 8, 4, 11, 'p')
    box(v, 1, 14, 8, 12, 3, 4, 'w')  # pigeonholes at the back
    for x in (3, 6, 9, 12):
        box(v, x, x + 1, 9, 11, 4, 4, 'e' if x % 2 else 'P')
    box(v, 3, 7, 9, 9, 7, 9, 'e')  # a letter and its seal
    v[(5, 10, 8)] = 'r'
    box(v, 11, 12, 9, 10, 8, 9, 'm')  # ink and a quill
    for i in range(4):
        v[(12 + i // 2, 11 + i, 9)] = 'e'
    return v


def tea_table():
    v = {}
    disc(v, 8, 8, 0, 3.4, 'd')
    box(v, 7, 8, 1, 6, 7, 8, 'd')
    disc(v, 8, 8, 7, 7.4, 'w')
    disc(v, 8, 8, 8, 7.0, 'p')
    for k in range(12):  # a scalloped cloth
        a = k / 12 * math.tau
        x, z = round(7.5 + math.cos(a) * 7), round(7.5 + math.sin(a) * 7)
        v[(x, 7, z)] = v[(x, 6, z)] = 'P'
    for x, z in ((4, 10), (11, 10)):  # two cups
        disc(v, x + 0.5, z + 0.5, 9, 1.6, 'c')
        v[(x, 10, z)] = 't'
        v[(x + 1, 10, z)] = v[(x - 1, 10, z)] = v[(x, 10, z + 1)] = v[(x, 10, z - 1)] = 'c'
    ball(v, 8, 11, 5, 2.4, 'r')
    v[(8, 14, 5)] = 'c'
    box(v, 11, 11, 11, 11, 5, 5, 'r')
    return v


def tasting_table():
    v = {}
    legs(v, 1, 14, 4, 12, 7, 'd')
    box(v, 0, 15, 7, 7, 3, 13, 'w')
    for x in range(0, 16):
        for z in range(5, 12):
            v[(x, 8, z)] = 'p' if (x // 2 + z // 2) % 2 else 'P'
    for x in range(0, 16, 1):
        v[(x, 7, 13)] = 'P' if (x // 2) % 2 else 'p'
    disc(v, 4, 8, 9, 2.6, 'c')
    disc(v, 4, 8, 10, 1.8, 'b')
    disc(v, 11, 9, 9, 2.6, 'c')
    disc(v, 11, 9, 10, 1.8, 'k')
    ball(v, 8, 11, 6, 2.2, 'm')
    box(v, 8, 8, 13, 15, 6, 6, 'w')
    return v


def start_arch():
    v = {}
    for x in (0, 1, 14, 15):
        box(v, x, x, 0, 17, 7, 8, 'w')
    box(v, 0, 1, 0, 0, 5, 10, 'd')
    box(v, 14, 15, 0, 0, 5, 10, 'd')
    box(v, 0, 15, 15, 19, 7, 8, 'p')
    for x in range(2, 14):  # checkers
        for y in (16, 17, 18):
            v[(x, y, 9)] = 'e' if (x + y) % 2 else 'n'
    for i, x in enumerate(range(2, 14, 2)):  # little flags
        box(v, x, x + 1, 13, 14, 8, 8, ('r', 'P', 'y')[i % 3])
        v[(x, 12, 8)] = ('r', 'P', 'y')[i % 3]
    for x in range(0, 16):
        v[(x, 0, 12)] = 'e'
    return v


def cloud_bridge():
    v = {}
    for z in range(0, 16):
        y = 2 + round(math.sin(z / 15 * math.pi) * 3)
        box(v, 2, 13, y, y, z, z, 'w' if z % 2 else 'W')
        if z in (0, 5, 10, 15):
            for x in (2, 13):
                box(v, x, x, 0, y + 5, z, z, 'd')
        for x in (2, 13):
            v[(x, y + 5, z)] = 'p'
    for x, z in ((2, 5), (13, 10)):  # a paper cloud on the rail
        ball(v, x + 0.5, 12.5, z + 0.5, 1.8, 'c')
        ball(v, x + 0.5, 12, z + 2.5, 1.4, 'c')
        ball(v, x + 0.5, 12, z - 1.5, 1.4, 'c')
    return v


def work_bench():
    v = {}
    legs(v, 1, 14, 5, 11, 6, 'd')
    box(v, 0, 15, 6, 7, 4, 12, 'w')
    box(v, 2, 13, 1, 4, 6, 10, 'p')  # the box under the seat
    box(v, 7, 8, 3, 3, 11, 11, 'y')
    box(v, 0, 15, 8, 14, 3, 3, 'P')  # a board of tools
    box(v, 0, 15, 15, 15, 3, 3, 'd')
    box(v, 2, 2, 9, 13, 4, 4, 'm')
    box(v, 5, 5, 9, 11, 4, 4, 'w')
    box(v, 4, 6, 12, 13, 4, 4, 'm')
    disc_at = [(9, 12), (10, 13), (11, 12), (10, 11)]
    for x, y in disc_at:
        v[(x, y, 4)] = 'y'
    box(v, 13, 13, 9, 13, 4, 4, 'r')
    box(v, 10, 13, 8, 8, 7, 10, 'c')  # something being mended
    v[(11, 9, 8)] = v[(12, 9, 9)] = 'y'
    return v


def reading_nook():
    v = {}
    box(v, 2, 13, 1, 5, 4, 13, 'P')  # an armchair
    box(v, 2, 13, 6, 14, 3, 5, 'p')
    box(v, 1, 3, 1, 9, 4, 13, 'p')
    box(v, 12, 14, 1, 9, 4, 13, 'p')
    box(v, 4, 11, 6, 7, 6, 13, 'P')
    for x in (2, 13):
        for z in (4, 13):
            v[(x, 0, z)] = 'd'
    box(v, 5, 10, 8, 8, 9, 12, 'e')  # an open book
    box(v, 7, 8, 8, 8, 9, 12, 'n')
    box(v, 12, 14, 10, 10, 8, 11, 'b')  # more of them on the arm
    box(v, 12, 14, 11, 11, 8, 11, 'r')
    box(v, 4, 6, 8, 12, 6, 6, 'c')
    return v


# --- small pieces -------------------------------------------------------------------------------


def night_lantern():
    v = {}
    disc(v, 4, 4, 0, 3.4, 'm')
    for y in range(1, 7):
        disc(v, 4, 4, y, 2.7, 'p')
    disc(v, 4, 4, 7, 3.4, 'm')
    disc(v, 4, 4, 8, 2.0, 'm')
    for x in range(2, 6):
        v[(x, 11, 3)] = 'm'
    v[(1, 9, 3)] = v[(1, 10, 3)] = v[(6, 9, 3)] = v[(6, 10, 3)] = 'm'
    return v


def letter_tray():
    v = {}
    for y in (0, 4, 8):
        box(v, 0, 9, y, y, 0, 6, 'p')
        box(v, 0, 9, y, y + 1, 0, 0, 'P')
    for x in (0, 9):
        box(v, x, x, 0, 9, 0, 1, 'P')
        box(v, x, x, 0, 8, 5, 5, 'P')
    box(v, 2, 7, 1, 1, 2, 6, 'e')
    box(v, 2, 7, 5, 6, 2, 5, 'e')
    v[(4, 7, 4)] = 'r'
    box(v, 3, 8, 9, 9, 2, 6, 'b')
    return v


def poem_jar():
    v = {}
    for y in range(0, 9):
        r = 3.6 if 1 <= y <= 6 else 3.0
        disc(v, 4, 4, y, r, 'p')
    for x, y, z in ((2, 2, 7), (5, 3, 7), (3, 5, 7), (6, 5, 6), (4, 1, 7), (1, 4, 6), (7, 2, 5), (7, 5, 4), (0, 3, 4)):
        v[(x, y, z)] = 'e'
        v[(x, y + 1, z)] = 'e'
    disc(v, 4, 4, 9, 2.6, 'w')
    disc(v, 4, 4, 10, 2.6, 'w')
    for x in range(1, 7):
        v[(x, 8, 7 if 2 <= x <= 5 else 6)] = 'r'
    return v


def spice_rack():
    v = {}
    box(v, 0, 0, 0, 11, 0, 4, 'p')
    box(v, 11, 11, 0, 11, 0, 4, 'p')
    box(v, 0, 11, 0, 11, 0, 0, 'P')
    for y in (0, 6):
        box(v, 0, 11, y, y, 0, 4, 'p')
    for i, x in enumerate((1, 4, 7)):
        for j, y in enumerate((1, 7)):
            c = ('r', 'y', 'g', 'b', 'c', 'o')[i + j * 3]
            box(v, x + 1, x + 2, y, y + 2, 2, 3, c)
            box(v, x + 1, x + 2, y + 3, y + 3, 2, 3, 'w')
    return v


def medal_stand():
    v = {}
    box(v, 1, 10, 0, 0, 1, 5, 'P')
    box(v, 5, 6, 1, 11, 3, 3, 'p')
    box(v, 0, 11, 11, 11, 3, 3, 'p')
    for i, x in enumerate((1, 8)):
        box(v, x, x + 2, 7, 10, 4, 4, ('r', 'b')[i])
        box(v, x, x + 2, 3, 6, 4, 4, 'y')
        v[(x + 1, 5, 5)] = v[(x + 1, 4, 5)] = 'e'
    return v


def cloud_jar():
    v = {}
    for y in range(0, 9):
        disc(v, 4, 4, y, 3.7 if 1 <= y <= 7 else 3.1, 's')
    ball(v, 4, 4.5, 5.4, 2.9, 'p')
    ball(v, 2.2, 3.6, 6, 1.7, 'p')
    ball(v, 6, 5.2, 6, 1.7, 'P')
    disc(v, 4, 4, 9, 2.8, 'w')
    disc(v, 4, 4, 10, 1.8, 'w')
    return v


def tool_box():
    v = {}
    box(v, 0, 11, 0, 4, 1, 6, 'p')
    box(v, 0, 11, 2, 2, 7, 7, 'P')
    box(v, 0, 0, 5, 7, 3, 4, 'P')
    box(v, 11, 11, 5, 7, 3, 4, 'P')
    box(v, 0, 11, 8, 8, 3, 4, 'w')
    box(v, 2, 2, 5, 9, 5, 5, 'r')
    box(v, 5, 5, 5, 7, 2, 2, 'w')
    box(v, 4, 6, 8, 9, 2, 2, 'm')
    box(v, 9, 9, 5, 10, 5, 5, 'm')
    return v


def ink_lamp():
    v = {}
    disc(v, 4, 4, 0, 3.6, 'm')
    disc(v, 4, 4, 1, 2.4, 'n')  # the inkwell in its foot
    box(v, 3, 4, 2, 6, 3, 4, 'm')
    for y, r in ((7, 4.4), (8, 4.0), (9, 3.4), (10, 2.6)):
        disc(v, 4, 4, y, r, 'p')
    disc(v, 4, 4, 6, 2.6, 'l')
    for i in range(5):
        v[(7 + i // 3, 1 + i, 5)] = 'e'
    return v


# --- keepsakes ----------------------------------------------------------------------------------


def copper_button():
    v = {}
    for y, r in ((0, 3.6), (1, 4.0)):
        disc(v, 4, 4, y, r, 'a')
    for k in range(16):
        a = k / 16 * math.tau
        v[(round(3.5 + math.cos(a) * 3.4), 2, round(3.5 + math.sin(a) * 3.4))] = 'b'
    for x, z in ((2, 2), (5, 2), (2, 5), (5, 5)):
        v[(x, 1, z)] = 'n'
    return v


def lost_stamp():
    v = {}
    for x in range(0, 9):
        for z in range(0, 11):
            if (x in (0, 8) and z % 2) or (z in (0, 10) and x % 2):
                continue
            v[(x, 0, z)] = 'e'
    box(v, 1, 7, 1, 1, 1, 9, 'b')
    box(v, 2, 6, 1, 1, 5, 7, 'g')
    box(v, 3, 4, 1, 1, 3, 4, 'g')
    v[(6, 1, 2)] = 'y'
    return v


def first_poem():
    v = {}
    for x in range(0, 8):
        for z in range(0, 10):
            v[(x, 1 if (x in (0, 7) and z > 7) else 0, z)] = 'e'
    for z, n in ((2, 6), (4, 5), (6, 6), (8, 3)):
        box(v, 1, n, 1, 1, z, z, 'n')
    v[(6, 1, 8)] = v[(5, 1, 8)] = 'r'
    return v


def grandma_spoon():
    v = {}
    disc(v, 3, 3, 0, 2.6, 'w')
    disc(v, 3, 3, 1, 3.0, 'w')
    disc(v, 3, 3, 1, 1.7, 'd')
    v.pop((5, 1, 1), None)  # the bitten edge
    v.pop((4, 1, 0), None)
    for z in range(5, 15):
        box(v, 2, 3, 1, 1, z, z, 'w')
    box(v, 2, 3, 1, 2, 14, 15, 'r')
    return v


def wooden_medal():
    v = {}
    disc(v, 4, 8, 0, 3.6, 'w')
    disc(v, 4, 8, 1, 3.0, 'w')
    disc(v, 4, 8, 2, 1.6, 'd')
    for z in range(0, 6):
        box(v, 1 + z // 3, 2 + z // 3, 0, 0, z, z, 'r')
        box(v, 5 - z // 3, 6 - z // 3, 0, 0, z, z, 'b')
    return v


def cloud_compass():
    v = {}
    disc(v, 4, 4, 0, 4.2, 'y')
    disc(v, 4, 4, 1, 4.2, 'y')
    disc(v, 4, 4, 1, 3.0, 's')
    ball(v, 2.6, 2, 5, 1.0, 'c')
    ball(v, 4, 2, 5.6, 1.0, 'c')
    for i in range(4):
        v[(3 + i // 2, 2, 4 - i)] = 'r'
    v[(4, 1, -1)] = v[(3, 1, -1)] = 'y'
    return v


def pocket_clock():
    v = {}
    disc(v, 4, 4, 0, 4.2, 'm')
    disc(v, 4, 4, 1, 4.2, 'm')
    disc(v, 4, 4, 1, 3.1, 'e')
    box(v, 3, 3, 2, 2, 1, 4, 'n')
    box(v, 4, 5, 2, 2, 4, 4, 'r')
    box(v, 3, 4, 0, 1, -2, -1, 'm')
    for i in range(4):
        v[(5 + i, 0, -2 - (i % 2))] = 'm'
    return v


def last_page():
    v = {}
    box(v, 0, 8, 0, 0, 0, 11, 'e')
    box(v, 0, 1, 1, 1, 0, 1, 'e')
    box(v, 2, 6, 1, 1, 4, 4, 'n')
    ball(v, 5, 0.5, 8, 1.6, 'n', 0.5)
    v[(7, 1, 9)] = v[(3, 1, 8)] = 'n'
    return v


def model(mid, v, palette):
    return {'id': f'stories:{mid}', 'scale': 0.0625, 'palette': palette, 'round': ROUND, 'layers': layers(v)}


models = [
    model('hammock', hammock(), {'d': D, 'p': '#d8c8a8', 'P': '#bfae8c', 'c': '#fff6e4', 'm': '#8a6a3a', 'l': '#ffd27a'}),
    model('post_table', post_table(), {'d': D, 'w': W, 'p': '#b8a888', 'P': '#9c8c6c', 'e': '#fffaf0', 'r': '#c8403a', 'm': '#2b3654'}),
    model('tea_table', tea_table(), {'d': D, 'w': W, 'p': '#f0e8d8', 'P': '#dccfb8', 'c': '#ffffff', 't': '#b8743a', 'r': '#7aa88a'}),
    model('tasting_table', tasting_table(), {'d': D, 'w': W, 'p': '#f4ecdc', 'P': '#d8ccb4', 'c': '#ffffff', 'b': '#d89a4a', 'k': '#b8763a', 'm': '#a8b0bc'}),
    model('start_arch', start_arch(), {'w': W, 'd': D, 'p': '#e8dcc4', 'P': '#c8bca4', 'e': '#ffffff', 'n': '#3a3a44', 'r': '#e8645a', 'y': '#f2c14e'}),
    model('cloud_bridge', cloud_bridge(), {'w': '#d8a870', 'W': '#c89860', 'd': D, 'p': '#b8a080', 'c': '#ffffff'}),
    model('work_bench', work_bench(), {'d': D, 'w': W, 'p': '#8a8a94', 'P': '#a89880', 'm': '#c8ccd4', 'y': '#e8b84a', 'r': '#c8504a', 'c': '#7aa8b8'}),
    model('reading_nook', reading_nook(), {'d': D, 'p': '#a8927a', 'P': '#8f7a64', 'e': '#fffaf0', 'n': '#c8bca4', 'b': '#4a6a9a', 'r': '#b8504a', 'c': '#f2d08a'}),
    model('night_lantern', night_lantern(), {'m': '#8a6a3a', 'p': '#ffcf6a'}),
    model('letter_tray', letter_tray(), {'p': '#c99560', 'P': '#a87848', 'e': '#fffaf0', 'r': '#c8403a', 'b': '#a8c8e8'}),
    model('poem_jar', poem_jar(), {'p': '#d4ecec', 'e': '#fff6dc', 'w': '#c99560', 'r': '#e88a9a'}),
    model('spice_rack', spice_rack(), {'p': '#d9a56c', 'P': '#b98850', 'r': '#c8503a', 'y': '#e8b43a', 'g': '#7a9a4a', 'b': '#8a5a3a', 'c': '#f0e8dc', 'o': '#e88a3a', 'w': '#8f6a44'}),
    model('medal_stand', medal_stand(), {'p': '#d9a56c', 'P': '#b98850', 'r': '#e8645a', 'b': '#5a8ad0', 'y': '#f2c84e', 'e': '#fff6dc'}),
    model('cloud_jar', cloud_jar(), {'s': '#bfe4f4', 'p': '#ffffff', 'P': '#eef4fa', 'w': '#c99560'}),
    model('tool_box', tool_box(), {'p': '#8a929e', 'P': '#6e7682', 'w': W, 'r': '#c8504a', 'm': '#d4d8e0'}),
    model('ink_lamp', ink_lamp(), {'m': '#a8843a', 'n': '#2a2a4a', 'p': '#8a6ac0', 'l': '#ffe08a', 'e': '#fffaf0'}),
    model('copper_button', copper_button(), {'a': '#c8743a', 'b': '#e89a5a', 'n': '#5a3420'}),
    model('lost_stamp', lost_stamp(), {'e': '#fffaf0', 'b': '#7ac0e0', 'g': '#6aae6a', 'y': '#ffd24a'}),
    model('first_poem', first_poem(), {'e': '#fff2d8', 'n': '#5a4a6a', 'r': '#e88a9a'}),
    model('grandma_spoon', grandma_spoon(), {'w': '#d9a56c', 'd': '#a87848', 'r': '#c8503a'}),
    model('wooden_medal', wooden_medal(), {'w': '#d9a56c', 'd': '#8f5e3c', 'r': '#e8645a', 'b': '#5a8ad0'}),
    model('cloud_compass', cloud_compass(), {'y': '#e8b84a', 's': '#9ad0f0', 'c': '#ffffff', 'r': '#e8504a'}),
    model('pocket_clock', pocket_clock(), {'m': '#c8ccd4', 'e': '#fffaf0', 'n': '#2a2a32', 'r': '#c8504a'}),
    model('last_page', last_page(), {'e': '#fff6e0', 'n': '#2a2a4a'}),
]


def dump(ms):
    out = ['// Generated by tools/models/stories.py — edit the generator, not this file.', '[']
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
