#!/usr/bin/env python3
"""
The neighbours' stories' things (1/16 of a block per voxel): for each story the big piece of its
place, the small piece beside it and the keepsake. 'p' is the paint of a piece, 'P' its shade
(variants recolor them; the hammock is in cloth.py). Writes content/stories/models.json5.
Run: python3 tools/models/stories.py
"""
import json
import math
import os

from cloth import hammock
from made import put
from surfaces import surfaces

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'content', 'stories', 'models.json5')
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


# --- part II: khlyastik ------------------------------------------------------------

# --- Хлястик: the lost-and-found shelf, the «Found!» bell, the odd mitten -------------------------


def lost_shelf():
    v = {}
    for x in (0, 15):  # uprights
        for z in (5, 10):
            box(v, x, x, 0, 15, z, z, 'd')
    for y in (1, 6, 11):  # three shelves, a shaded lip in front and a rail behind
        box(v, 0, 15, y, y, 5, 10, 'p')
        box(v, 1, 14, y, y, 10, 10, 'P')
        box(v, 1, 14, y + 2, y + 2, 5, 5, 'P')
    box(v, 0, 15, 15, 15, 5, 10, 'p')
    box(v, 0, 15, 15, 15, 10, 10, 'P')
    # bottom: a lonely boot and a crate of umbrellas
    box(v, 2, 5, 2, 2, 7, 8, 'n')
    box(v, 2, 3, 3, 5, 7, 8, 'n')
    box(v, 9, 13, 2, 3, 6, 9, 'd')
    for x, c in ((10, 'b'), (12, 'y')):
        box(v, x, x, 4, 5, 7, 7, c)
    # middle: a lamp nobody came for, three books
    ball(v, 4, 8.5, 7.5, 1.7, 'y')
    box(v, 3, 4, 10, 10, 7, 7, 'n')
    box(v, 8, 12, 7, 7, 6, 9, 'b')
    box(v, 8, 12, 8, 8, 6, 9, 'e')
    box(v, 9, 12, 9, 9, 6, 9, 'r')
    # top: the mitten, number one in the register, and a folded umbrella
    box(v, 3, 5, 12, 13, 7, 8, 'r')
    v[(6, 12, 8)] = 'r'
    box(v, 3, 5, 14, 14, 7, 8, 'e')
    box(v, 9, 13, 12, 12, 8, 8, 'b')
    v[(14, 12, 8)] = v[(14, 13, 8)] = 'd'
    # tags on strings
    for x, y in ((4, 10), (11, 10), (7, 5), (12, 5)):
        v[(x, y, 10)] = 'e'
    return v


def found_bell():
    v = {}
    disc(v, 4, 4, 0, 3.8, 'w')
    for y, r, c in ((1, 3.4, 'P'), (2, 3.2, 'p'), (3, 2.7, 'p'), (4, 1.9, 'p')):
        disc(v, 4, 4, y, r, c)
    disc(v, 4, 4, 5, 1.0, 'P')  # the button
    v[(7, 1, 6)] = 'r'  # a tag on a red string: «Нашлось!»
    box(v, 8, 9, 0, 0, 6, 7, 'e')
    v[(8, 0, 5)] = 'r'
    return v


def odd_mitten():
    v = {}
    box(v, 0, 4, 0, 0, 2, 8, 'r')
    box(v, 1, 3, 0, 0, 9, 9, 'r')
    box(v, 5, 6, 0, 0, 4, 5, 'r')  # the thumb: a left one
    box(v, 1, 3, 1, 1, 3, 8, 'r')
    box(v, 0, 4, 0, 1, 0, 1, 'e')  # the cuff
    v[(2, 2, 5)] = v[(1, 1, 5)] = v[(3, 1, 5)] = v[(2, 1, 4)] = v[(2, 1, 6)] = 'e'  # a snowflake
    return v



# --- part II: gvozdik ------------------------------------------------------------

# --- Гвоздик: the gazebo, the jar of future parts, the first nail --------------------------------


def gazebo():
    v = {}
    box(v, 1, 14, 0, 0, 1, 14, 'd')  # the floor
    for x in (1, 14):
        for z in (1, 14):
            box(v, x, x, 1, 9, z, z, 'w')
    # rails on three sides, the front is open to anyone passing by
    box(v, 1, 14, 4, 4, 1, 1, 'w')
    box(v, 1, 1, 4, 4, 1, 14, 'w')
    box(v, 14, 14, 4, 4, 1, 14, 'w')
    for i in range(3, 14, 2):
        box(v, i, i, 1, 3, 1, 1, 'd')
        box(v, 1, 1, 1, 3, i, i, 'd')
        box(v, 14, 14, 1, 3, i, i, 'd')
    box(v, 3, 12, 2, 2, 2, 4, 'w')  # a bench along the back
    box(v, 3, 3, 1, 1, 2, 4, 'd')
    box(v, 12, 12, 1, 1, 2, 4, 'd')
    # the roof, in painted courses
    for y, m, c in ((10, 0, 'P'), (11, 1, 'p'), (12, 3, 'P'), (13, 4, 'p'), (14, 6, 'P')):
        box(v, m, 15 - m, y, y, m, 15 - m, c)
    box(v, 7, 8, 15, 15, 7, 8, 'y')
    lantern(v, 8, 5, 8)  # hangs from the ridge
    box(v, 12, 13, 1, 2, 11, 12, 'y')  # a box of nails, never far away
    return v


def nail_jar():
    v = {}
    for y in range(0, 6):
        disc(v, 4, 4, y, 3.2, 'p')
    disc(v, 4, 4, 6, 3.2, 'P')
    disc(v, 4, 4, 6, 2.3, 'n')
    box(v, 3, 4, 2, 3, 6, 6, 'e')  # the label: «будущие»
    for x, z, h in ((3, 3, 2), (5, 4, 3), (4, 5, 2), (2, 4, 1)):
        box(v, x, x, 7, 6 + h, z, z, 'm')
    v[(6, 9, 4)] = 'm'  # a bent one, the most promising
    return v


def first_nail():
    v = {}
    box(v, 0, 5, 0, 0, 0, 9, 'w')  # an offcut it has always been kept on
    box(v, 1, 1, 0, 0, 0, 9, 'd')
    box(v, 4, 4, 0, 0, 0, 9, 'd')
    box(v, 1, 3, 1, 1, 1, 1, 'm')  # the head
    v[(2, 2, 1)] = 'm'
    box(v, 2, 2, 1, 1, 2, 5, 'm')
    v[(3, 1, 6)] = v[(4, 1, 7)] = v[(4, 1, 8)] = 'm'  # bent, of course
    v[(1, 1, 4)] = v[(3, 1, 4)] = v[(2, 2, 4)] = 'r'  # a thread, so it is not lost
    return v



# --- part II: klever ------------------------------------------------------------

# --- Клевер -------------------------------------------------------------------------------------


def press_desk():
    v = {}
    legs(v, 1, 14, 4, 11, 7, 'd')
    box(v, 0, 15, 7, 7, 3, 12, 'w')
    box(v, 1, 14, 8, 8, 4, 11, 'p')  # the cloth and its edge
    for x in range(1, 15):
        v[(x, 8, 11)] = v[(x, 8, 4)] = 'P'
    for z in range(4, 12):
        v[(1, 8, z)] = v[(14, 8, z)] = 'P'
    box(v, 2, 7, 9, 9, 5, 10, 'w')  # the press: two boards, blotting paper between, four screws
    box(v, 2, 7, 10, 11, 5, 10, 'e')
    box(v, 2, 7, 12, 12, 5, 10, 'w')
    for x in (2, 7):
        for z in (5, 10):
            box(v, x, x, 9, 14, z, z, 'm')
    v[(8, 10, 7)] = v[(8, 10, 8)] = v[(8, 11, 8)] = 'g'  # a leaf that would not fit
    box(v, 9, 13, 9, 9, 6, 10, 'e')  # the last sheet: a blade of grass and an empty label
    for z in (7, 8, 9):
        v[(11, 9, z)] = 'g'
    v[(10, 9, 7)] = v[(12, 9, 8)] = 'g'
    box(v, 12, 13, 9, 11, 4, 5, 'c')  # a jar with a sprig
    box(v, 12, 12, 12, 14, 4, 4, 'g')
    v[(13, 13, 4)] = v[(11, 14, 4)] = v[(12, 15, 5)] = 'g'
    return v


def leaf_frame():
    v = {}
    box(v, 0, 8, 0, 0, 0, 2, 'w')
    box(v, 0, 8, 1, 10, 1, 1, 'w')
    box(v, 1, 7, 2, 9, 1, 1, 'e')
    box(v, 4, 4, 1, 4, 0, 0, 'w')  # the prop behind
    for y, r in ((3, 1), (4, 2), (5, 1), (6, 2), (7, 1), (8, 0)):  # a lobed leaf
        box(v, 4 - r, 4 + r, y, y, 1, 1, 'p')
    box(v, 4, 4, 2, 7, 1, 1, 'P')  # its stalk and midrib
    return v


def blank_label():
    v = {}
    for x in range(0, 6):
        for z in range(2, 11):
            if z == 2 and x in (0, 5):
                continue
            v[(x, 0, z)] = 'e'
    for z in (6, 8):  # ruled, and never written on
        box(v, 1, 4, 0, 0, z, z, 'b')
    v[(2, 0, 3)] = v[(3, 0, 3)] = 'n'  # the eyelet and its string
    v[(3, 0, 1)] = v[(4, 0, 0)] = v[(5, 0, 0)] = v[(2, 0, 2)] = 'r'
    v[(3, 0, 2)] = 'r'
    return v



# --- part II: pugovka ------------------------------------------------------------

# --- Пуговка ------------------------------------------------------------------------------------


def dress_form():
    v = {}
    disc(v, 8, 8, 0, 3.4, 'd')  # the stand
    box(v, 7, 8, 1, 2, 7, 8, 'd')
    for y in range(2, 9):  # the skirt: wide at the hem, gathered at the waist
        disc(v, 8, 8, y, 6.4 - (y - 2) * 0.6, 'P' if y == 2 else 'p')
    for k in range(8):  # folds
        a = k / 8 * math.tau
        for y in range(3, 7):
            r = 6.4 - (y - 2) * 0.6 - 0.4
            v[(int(8 + math.cos(a) * r), y, int(8 + math.sin(a) * r))] = 'P'
    disc(v, 8, 8, 9, 2.6, 's')  # a silver sash
    for y in range(10, 13):
        disc(v, 8, 8, y, 2.6 + (y - 10) * 0.4, 'p')
    box(v, 4, 11, 12, 12, 7, 8, 'p')  # the shoulders
    box(v, 11, 12, 10, 12, 7, 8, 'p')  # one sleeve is sewn in
    box(v, 3, 3, 11, 12, 7, 8, 'e')  # the other is only tacked
    box(v, 7, 8, 13, 14, 7, 8, 'w')  # the neck and its knob
    disc(v, 8, 8, 15, 1.5, 'd')
    v[(7, 11, 10)] = v[(7, 10, 10)] = 's'  # buttons; the top one is still in her pocket
    for x, y, z in ((5, 13, 7), (5, 13, 8), (5, 13, 9), (5, 12, 10), (5, 11, 10), (5, 12, 5), (5, 11, 5)):  # the tape measure over a shoulder
        v[(x, y, z)] = 'y'
    return v


def pin_cushion():
    v = {}
    disc(v, 4, 4, 0, 2.6, 'w')
    ball(v, 4, 3.4, 4, 3.6, 'p', 0.7)
    for i in range(0, 8):  # the stitches that part it like a tomato
        for x, z in ((i, i), (i, 7 - i)):
            ys = [y for (a, y, b) in v if a == x and b == z and y > 0]
            if ys:
                v[(x, max(ys), z)] = 'P'
    for x, z, h, c in ((3, 2, 2, 'r'), (5, 3, 3, 'y'), (2, 4, 3, 'e'), (4, 5, 2, 'r')):  # pins
        top = max(y for (a, y, b) in v if a == x and b == z)
        box(v, x, x, top + 1, top + h, z, z, 'm')
        v[(x, top + h + 1, z)] = c
    return v


def spare_button():
    v = {}
    disc(v, 4, 4, 0, 3.6, 'b')
    disc(v, 4, 4, 1, 3.6, 'b')
    disc(v, 4, 4, 1, 2.6, 'e')
    v[(3, 1, 3)] = v[(4, 1, 4)] = 'n'
    for x, y, z in ((5, 1, 5), (6, 1, 6), (7, 0, 7), (8, 0, 7), (8, 0, 6)):  # the thread it was held by
        v[(x, y, z)] = 't'
    return v



# --- part II: ryabinka ------------------------------------------------------------

# Stage 37 · Рябинка: fragment for tools/models/stories.py (helpers box, disc, ball, legs, lantern, math).


def trail_camp():
    v = {}
    # four poles: the front ones (z = 13) are taller, so the cloth runs down to the back
    for x in (1, 14):
        box(v, x, x, 0, 7, 2, 2, 'd')
        box(v, x, x, 0, 11, 13, 13, 'd')
    for z in range(1, 15):
        y = 8 + round((z - 1) * 4 / 13)
        for x in range(0, 16):
            v[(x, y, z)] = 'p' if (x // 2) % 2 else 'P'
    for x in range(0, 16):  # a scalloped front edge
        if (x // 2) % 2:
            v[(x, 11, 14)] = 'p'
    # the flag that is seen from below
    box(v, 14, 14, 12, 15, 13, 13, 'd')
    box(v, 10, 13, 13, 15, 13, 13, 'r')
    v[(10, 14, 13)] = 'e'
    # a log to sit on, with the old map unfolded on it
    box(v, 2, 8, 0, 2, 5, 7, 'w')
    box(v, 2, 2, 0, 2, 5, 7, 'd')
    box(v, 8, 8, 0, 2, 5, 7, 'd')
    box(v, 3, 7, 3, 3, 5, 7, 'e')
    for x, z in ((3, 7), (4, 6), (6, 6), (7, 5)):
        v[(x, 3, z)] = 'r'
    # the backpack, always packed
    box(v, 11, 13, 0, 4, 5, 7, 'g')
    box(v, 11, 13, 5, 5, 5, 6, 'g')
    box(v, 11, 13, 2, 3, 8, 8, 'g')
    v[(12, 4, 8)] = 'e'
    # the kettle on three stones
    for x, z in ((4, 10), (7, 10), (5, 12)):
        v[(x, 0, z)] = 'n'
    box(v, 5, 6, 1, 2, 10, 11, 'n')
    v[(7, 2, 11)] = v[(5, 3, 10)] = v[(6, 3, 11)] = 'n'
    return v


def trail_marker():
    v = {}
    disc(v, 4.5, 2.5, 0, 2.4, 's')
    box(v, 4, 5, 0, 10, 2, 3, 'w')
    box(v, 4, 5, 10, 10, 2, 3, 'P')
    box(v, 1, 7, 6, 8, 3, 3, 'p')  # the arrow board
    v[(8, 7, 3)] = v[(9, 7, 3)] = v[(8, 6, 3)] = v[(8, 8, 3)] = 'p'
    box(v, 0, 0, 6, 8, 3, 3, 'P')
    v[(1, 7, 3)] = 'P'
    return v


def map_corner():
    v = {}
    for x in range(0, 8):  # torn off along the diagonal
        for z in range(0, 8):
            if x + z <= 8 + (x % 2):
                v[(x, 0, z)] = 'e'
    for i in range(0, 8):  # the frame of the map, on its two whole sides
        v[(i, 0, 0)] = v[(0, 0, i)] = 'n'
    v[(2, 0, 6)] = v[(3, 0, 5)] = 'r'  # where the dotted line stops
    v[(1, 1, 1)] = 'e'  # a dog-ear
    return v



# --- part II: zefirka ------------------------------------------------------------

# Stage 37 · Зефирка: fragment for tools/models/stories.py (helpers box, disc, ball, legs, lantern, math).


def party_table():
    v = {}
    legs(v, 1, 14, 5, 12, 7, 'd')
    box(v, 0, 15, 7, 7, 4, 13, 'w')
    box(v, 0, 15, 8, 8, 4, 13, 'p')
    for x in range(0, 16):  # the cloth hangs in scallops at the front
        v[(x, 7, 14)] = 'P' if (x // 2) % 2 else 'p'
        if (x // 2) % 2:
            v[(x, 6, 14)] = 'P'
    # the cake: two tiers, pink icing, berries, one candle
    disc(v, 8, 9, 9, 3.6, 'c')
    disc(v, 8, 9, 10, 3.6, 'c')
    disc(v, 8, 9, 11, 3.6, 'k')
    disc(v, 8, 9, 12, 2.4, 'c')
    disc(v, 8, 9, 13, 2.4, 'k')
    for x, z in ((5, 9), (10, 8), (8, 6), (7, 11)):
        v[(x, 12, z)] = 'r'
    v[(7, 14, 8)] = 'k'
    v[(7, 15, 8)] = 'y'
    # two cups; the place at the head of the table is free
    box(v, 2, 3, 9, 10, 10, 11, 'c')
    box(v, 12, 13, 9, 10, 10, 11, 'c')
    # bunting between two poles at the back
    for x in (0, 15):
        box(v, x, x, 0, 15, 2, 2, 'd')
    for x in range(1, 15):
        y = 15 - round(3 * (1 - ((x - 7.5) / 7.5) ** 2))
        v[(x, y, 2)] = 'd'
        if x % 2:
            v[(x, y - 1, 2)] = v[(x, y - 2, 2)] = ('p', 'k', 'y')[(x // 2) % 3]
    return v


def date_calendar():
    v = {}
    box(v, 0, 7, 0, 0, 0, 4, 'P')
    box(v, 0, 7, 1, 9, 1, 1, 'P')
    box(v, 0, 7, 1, 7, 2, 2, 'e')
    box(v, 0, 7, 8, 9, 2, 2, 'p')
    v[(2, 10, 1)] = v[(5, 10, 1)] = 'm'
    for x, y in ((1, 6), (3, 6), (6, 5), (2, 4), (4, 2), (6, 2)):  # ordinary days
        v[(x, y, 2)] = 'n'
    v[(4, 4, 2)] = v[(5, 4, 2)] = v[(4, 5, 2)] = v[(5, 5, 2)] = 'p'  # a circled one
    v[(1, 2, 2)] = 'r'
    return v


def birthday_candle():
    v = {}
    for x in range(0, 7):  # lies on its side, twisted pink and white
        for y in range(0, 2):
            for z in range(0, 2):
                v[(x, y, z)] = 'k' if (x + y + z) % 2 else 'c'
    box(v, 7, 7, 0, 1, 0, 1, 'y')
    v[(8, 1, 1)] = 'n'
    return v



# --- part II: klyaksa ------------------------------------------------------------

# Клякса: the wall over the sea, her paint jars, the rag with the very first blot.
# Fragment for tools/models/stories.py (uses its helpers box, disc and math).


def mural_wall():
    v = {}
    box(v, 0, 15, 0, 1, 5, 9, 'S')  # a plinth of darker stones
    for x in range(16):  # the wall itself, its top worn uneven
        h = 11 + (1 if x % 5 in (1, 2) else 0) + (1 if 7 <= x <= 9 else 0)
        box(v, x, x, 2, h, 6, 8, 's')
        if x % 5 == 1 or x == 8:
            box(v, x, x, h, h, 6, 7, 'g')  # moss
    for x in range(16):  # the line, from edge to edge
        y = 6 + round(1.5 * math.sin(x / 15 * math.tau))
        v[(x, y, 8)] = v[(x, y + 1, 8)] = 'p'
    # what the whole island adds: a sun, a fish, a paw, a bird
    for x, y in ((12, 8), (11, 9), (12, 9), (13, 9), (12, 10)):
        v[(x, y, 8)] = 'P'
    for x, y in ((1, 3), (2, 3), (3, 3), (4, 3), (2, 4), (3, 4), (2, 2), (3, 2), (5, 2), (5, 4)):
        v[(x, y, 8)] = 'P'
    box(v, 7, 8, 10, 11, 8, 8, 'P')
    for x, y in ((12, 3), (13, 2), (14, 3)):
        v[(x, y, 8)] = 'P'
    # a bucket and a brush at its foot
    box(v, 11, 13, 0, 2, 10, 12, 'm')
    box(v, 11, 13, 2, 2, 11, 11, 'y')
    v[(12, 2, 10)] = v[(12, 2, 12)] = 'y'
    box(v, 5, 8, 0, 0, 11, 11, 'w')
    v[(4, 0, 11)] = 'y'
    return v


def paint_jars():
    v = {}
    box(v, 0, 8, 0, 0, 0, 4, 'w')
    box(v, 0, 2, 1, 3, 1, 3, 'p')  # a short jar, open
    box(v, 0, 2, 4, 4, 1, 3, 'c')
    v[(1, 4, 2)] = 'p'
    box(v, 3, 5, 1, 4, 1, 3, 'P')  # a tall one
    box(v, 3, 5, 5, 5, 1, 3, 'c')
    v[(4, 5, 2)] = 'P'
    box(v, 6, 8, 1, 2, 1, 3, 'e')  # white, with the brush in it
    box(v, 6, 8, 3, 3, 1, 3, 'c')
    box(v, 7, 7, 3, 6, 2, 2, 'w')
    v[(7, 7, 2)] = 'n'
    v[(4, 0, 4)] = v[(5, 0, 4)] = 'P'  # and a blot, of course
    v[(1, 0, 0)] = 'p'
    return v


def first_blot():
    v = {}
    for x in range(0, 8):
        for z in range(0, 7):
            if (x, z) in ((0, 0), (7, 6)):
                continue
            v[(x, 0, z)] = 'r' if z == 1 else 'e'
    disc(v, 3.5, 3.5, 1, 2.1, 'b')
    v[(3, 1, 3)] = v[(4, 1, 3)] = 'n'
    v[(6, 1, 1)] = v[(1, 1, 5)] = v[(6, 1, 4)] = 'b'
    return v



# --- part II: tuchka ------------------------------------------------------------

# Тучка: the bench under the lighthouse umbrella, her rain gauge, the last match from the lighthouse.
# Fragment for tools/models/stories.py (uses its helpers box, disc, legs and math).


def umbrella_bench():
    v = {}
    legs(v, 2, 13, 8, 11, 4, 'd')
    box(v, 2, 13, 4, 4, 8, 11, 'w')
    for y in (6, 8):  # the back
        box(v, 2, 13, y, y, 8, 8, 'w')
    for x in (2, 13):
        box(v, x, x, 5, 8, 8, 8, 'd')
    box(v, 10, 12, 5, 5, 9, 11, 'p')  # a folded blanket for whoever sits at the edge
    box(v, 8, 8, 0, 14, 6, 6, 'm')
    rings = ((11, 6.6), (12, 5.4), (13, 4.0), (14, 2.4), (15, 1.0))
    for i, (y, r) in enumerate(rings):  # the umbrella, gore by gore
        inner = rings[i + 1][1] - 1 if i + 1 < len(rings) else 0
        for x in range(1, 15):
            for z in range(0, 14):
                q = (x + 0.5 - 8) ** 2 + (z + 0.5 - 6.5) ** 2
                if inner * inner <= q <= r * r:
                    k = int((math.atan2(z + 0.5 - 6.5, x + 0.5 - 8) + math.pi) / math.tau * 8) % 8
                    v[(x, y, z)] = 'p' if k % 2 else 'P'
    # the garden, three pots of it so far
    for x, z, h in ((0, 9, 2), (14, 9, 3), (14, 12, 1)):
        box(v, x, x + 1, 0, 1, z, z + 1, 't')
        box(v, x, x + 1, 2, 1 + h, z, z + 1, 'g')
        v[(x, 2 + h, z + 1)] = 'f'
    return v


def rain_gauge():
    v = {}
    disc(v, 3, 3, 0, 2.6, 'w')
    box(v, 2, 3, 1, 3, 2, 3, 'b')  # what the sky gave today
    box(v, 2, 3, 4, 8, 2, 3, 'p')
    disc(v, 3, 3, 9, 1.8, 'p')
    disc(v, 3, 3, 10, 2.6, 'p')
    box(v, 4, 4, 1, 8, 2, 3, 'e')  # the scale
    for y in (2, 4, 6):
        v[(4, y, 3)] = 'n'
    box(v, 3, 3, 1, 8, 1, 1, 'w')
    return v


def lighthouse_match():
    v = {}
    box(v, 0, 5, 0, 1, 0, 8, 'b')  # the box it came from
    for x in (0, 5):
        box(v, x, x, 0, 1, 0, 8, 'n')
    box(v, 2, 3, 1, 1, 3, 6, 'e')  # a little lighthouse on the label
    box(v, 2, 3, 1, 1, 2, 2, 'r')
    for i, (x, z) in enumerate(((4, 0), (4, 1), (3, 2), (3, 3), (2, 4), (2, 5), (1, 6), (1, 7))):
        v[(x, 2, z)] = 'r' if i == 0 else 'w'
    return v


# What their colours are made of: as a rule, and each thing's own.
USUAL = 'wdW wood, pPrbf cloth, e paper, m metal, y metal, n plain'
SURFACE = {
    'post_table': 'pP cloth, m plain, r plain',
    'tea_table': 'crt plain',
    'tasting_table': 'cbk plain',
    'start_arch': 'pPen painted, r cloth, y cloth',
    'cloud_bridge': 'pW wood, c plain',
    'work_bench': 'pP painted, c painted, r painted',
    'reading_nook': 'nbrc cloth',
    'night_lantern': 'p paper',
    'letter_tray': 'pP wood, b paper, r plain',
    'poem_jar': 'p plain',
    'spice_rack': 'pP wood, rygbco plain',
    'medal_stand': 'pP wood',
    'cloud_jar': 'spP plain',
    'tool_box': 'pP metal, r painted',
    'ink_lamp': 'p cloth, l paper',
    'copper_button': 'abn metal',
    'lost_stamp': 'bgy paper',
    'first_poem': 'n plain',
    'grandma_spoon': 'r painted',
    'cloud_compass': 'scr plain',
    'pocket_clock': 'r plain',
    'lost_shelf': 'pP wood, bre leather, y cloth, n plain',
    'found_bell': 'pP metal, e plain',
    'odd_mitten': 'e cloth',
    'gazebo': 'pP wood, l paper',
    'nail_jar': 'pP metal',
    'first_nail': 'r cloth',
    'press_desk': 'pP wood, g plain, c plain',
    'leaf_frame': 'pP plain',
    'dress_form': 'spPe cloth, w wood, y cloth',
    'pin_cushion': 'rey plain',
    'spare_button': 'bent plain',
    'trail_camp': 'pP cloth, g cloth',
    'trail_marker': 'pP painted, s stone',
    'map_corner': 'n paper, r plain',
    'party_table': 'cky plain, r plain',
    'date_calendar': 'pP paper, n paper, r paper',
    'birthday_candle': 'kcy plain',
    'mural_wall': 'sSpP stone, g plain, y painted',
    'paint_jars': 'cpPe plain',
    'first_blot': 'rb plain',
    'umbrella_bench': 'g plain, t clay, f plain',
    'rain_gauge': 'pbe plain',
    'lighthouse_match': 'bn paper, r plain',
}


def model(mid, v, palette):
    return {'id': f'stories:{mid}', 'scale': 0.0625, 'palette': palette, 'surface': surfaces(palette, SURFACE.get(mid, ''), USUAL), 'layers': layers(v)}


models = [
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

# part II (stage 37): (id, function, palette)
PART_TWO = [
    ("lost_shelf", lost_shelf, {'d': '#8f5e3c', 'p': '#c4ae88', 'P': '#a48e68', 'n': '#4a4450', 'y': '#e8b84a', 'b': '#5a8ad0', 'e': '#fffaf0', 'r': '#d8483e'}),
    ("found_bell", found_bell, {'w': '#c99560', 'p': '#e2b24c', 'P': '#b8862e', 'e': '#fffaf0', 'r': '#d8483e'}),
    ("odd_mitten", odd_mitten, {'r': '#d8483e', 'e': '#fff6e4'}),
    ("gazebo", gazebo, {'d': '#8f5e3c', 'w': '#c99560', 'p': '#cdb892', 'P': '#ad9872', 'y': '#e8b84a', 'm': '#8a6a3a', 'l': '#ffd27a'}),
    ("nail_jar", nail_jar, {'p': '#aeb8c4', 'P': '#8a94a2', 'n': '#3a3a44', 'e': '#fffaf0', 'm': '#c8ccd4'}),
    ("first_nail", first_nail, {'w': '#c99560', 'd': '#a87848', 'm': '#aab0ba', 'r': '#d8483e'}),
    ('press_desk', press_desk, {'d': '#8f5e3c', 'w': '#c99560', 'p': '#c8b890', 'P': '#a89870', 'e': '#fff6e0', 'm': '#a8843a', 'g': '#6a9a4a', 'c': '#cfe6ea'}),
    ('leaf_frame', leaf_frame, {'w': '#c99560', 'e': '#fff6e0', 'p': '#c98a3a', 'P': '#9a6424'}),
    ('blank_label', blank_label, {'e': '#fff6e0', 'b': '#b8cce0', 'n': '#a8843a', 'r': '#c8743a'}),
    ('dress_form', dress_form, {'d': '#8f5e3c', 'w': '#e8d8bc', 'p': '#c4ccd8', 'P': '#a8b2c2', 's': '#e4e8f0', 'e': '#fffaf0', 'y': '#f2c84e'}),
    ('pin_cushion', pin_cushion, {'w': '#c99560', 'p': '#e88aa0', 'P': '#c86a84', 'm': '#c8ccd4', 'r': '#c8504a', 'y': '#f2c84e', 'e': '#fffaf0'}),
    ('spare_button', spare_button, {'b': '#7ab0ec', 'e': '#f4f8ff', 'n': '#5a6a8a', 't': '#e4e8f0'}),
    ("trail_camp", trail_camp, {'d': '#8f5e3c', 'w': '#c99560', 'p': '#c8b88c', 'P': '#a8986c', 'r': '#d8503a', 'e': '#fff6e0', 'g': '#6a8a5a', 'n': '#4a4a54'}),
    ("trail_marker", trail_marker, {'w': '#c99560', 's': '#a8a8a0', 'p': '#d8503a', 'P': '#b03c2a'}),
    ("map_corner", map_corner, {'e': '#fff2d8', 'n': '#8a7a5a', 'r': '#d8503a'}),
    ("party_table", party_table, {'d': '#8f5e3c', 'w': '#c99560', 'p': '#f4ecdc', 'P': '#d8ccb4', 'c': '#fffaf0', 'k': '#f4a0b8', 'y': '#f2c14e', 'r': '#c8403a'}),
    ("date_calendar", date_calendar, {'p': '#8ed0b4', 'P': '#6eb496', 'e': '#fffaf0', 'n': '#c8c0b0', 'r': '#e8645a', 'm': '#a8b0bc'}),
    ("birthday_candle", birthday_candle, {'k': '#f4a0b8', 'c': '#fffaf0', 'y': '#f2c14e', 'n': '#5a4a3a'}),
    ('mural_wall', mural_wall, {'s': '#a6acb4', 'S': '#868c96', 'g': '#7a9a5a', 'p': '#b6bcc4', 'P': '#a6acb4', 'm': '#8a929e', 'y': '#f2c14e', 'w': '#c99560'}),
    ('paint_jars', paint_jars, {'w': '#c99560', 'c': '#e8f4f4', 'p': '#f08a4a', 'P': '#e85a7a', 'e': '#fff6e4', 'n': '#4a3a32'}),
    ('first_blot', first_blot, {'e': '#f4ecd8', 'r': '#d87a6a', 'b': '#3a6ac0', 'n': '#2a4a9a'}),
    ('umbrella_bench', umbrella_bench, {'w': '#c99560', 'd': '#8f5e3c', 'm': '#8a8f9c', 'p': '#d4d8e0', 'P': '#aab0be', 't': '#c8744a', 'g': '#6aa86a', 'f': '#f2a0b8'}),
    ('rain_gauge', rain_gauge, {'w': '#c99560', 'p': '#cfe8ee', 'b': '#6aa8e0', 'e': '#fff6e4', 'n': '#4a4a5a'}),
    ('lighthouse_match', lighthouse_match, {'b': '#3a5a8a', 'n': '#5a4636', 'e': '#fff6e4', 'r': '#c8403a', 'w': '#e8cf9a'}),
]
models += [model(mid, f(), palette) for mid, f, palette in PART_TWO]


def dump(ms):
    out = ['// Generated by tools/models/stories.py — edit the generator, not this file.', '[']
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
put(OUT, hammock())
print(f'{len(models)} models → {os.path.relpath(OUT, ROOT)}')
for m in models:
    L = m['layers']
    print(f"  {m['id']:26} {len(L[0][0])}×{len(L)}×{len(L[0])}")
