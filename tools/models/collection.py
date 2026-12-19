#!/usr/bin/env python3
"""
Parametric voxel models for the collection: fish, bugs and fossils.
Writes content/collection/models.json5. Run: python3 tools/models/collection.py

Model format (see docs/05-plugins.md): layers bottom → top, rows back (-z) → front (+z),
chars left → right (x), '.' = empty, palette char → color. Fish and bugs face +x.
"""
import json
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'content', 'collection', 'models.json5')


class Grid:
    def __init__(self):
        self.v = {}

    def set(self, x, y, z, c):
        self.v[(int(x), int(y), int(z))] = c

    def get(self, x, y, z):
        return self.v.get((int(x), int(y), int(z)))

    def has(self, x, y, z):
        return (int(x), int(y), int(z)) in self.v

    def layers(self):
        xs = [k[0] for k in self.v]
        ys = [k[1] for k in self.v]
        zs = [k[2] for k in self.v]
        x0, x1, y0, y1, z0, z1 = min(xs), max(xs), min(ys), max(ys), min(zs), max(zs)
        out = []
        for y in range(y0, y1 + 1):
            rows = []
            for z in range(z0, z1 + 1):
                rows.append(''.join(self.v.get((x, y, z), '.') for x in range(x0, x1 + 1)))
            out.append(rows)
        return out


def h01(x, y, z, s=0):
    """Deterministic hash → [0, 1)."""
    n = (x * 374761393 + y * 668265263 + z * 2147483647 + s * 1442695041) & 0xFFFFFFFF
    n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65536


def ellipsoid(g, cx, cy, cz, rx, ry, rz, color, only_top=False):
    for x in range(int(cx - rx) - 1, int(cx + rx) + 2):
        for y in range(int(cy - ry) - 1, int(cy + ry) + 2):
            if only_top and y + 0.5 < cy:
                continue
            for z in range(int(cz - rz) - 1, int(cz + rz) + 2):
                d = ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 + ((z + 0.5 - cz) / rz) ** 2
                if d <= 1:
                    g.set(x, y, z, color(x, y, z) if callable(color) else color)


# ---------------------------------------------------------------------------------------------
# Fish: an ellipse-profiled body (head at +x), a forked tail, a dorsal fin, eyes on both sides.

def fish(L, H, T, pattern='plain', tail_kind='fork', dorsal=True, flat=False, spikes=False, whiskers=False):
    g = Grid()
    tail = max(2, L // 5)
    Lb = L - tail
    cy = H / 2 + 0.5
    cz = T / 2
    for x in range(Lb):
        u = (x + 0.5) / Lb
        p = math.sqrt(max(0.0, 1 - ((u - 0.55) / 0.56) ** 2))
        p = max(p, 0.22)
        hh = max(0.55, H / 2 * p)
        ht = max(0.55, T / 2 * p)
        for y in range(0, H + 2):
            for z in range(0, T + 1):
                d = ((y + 0.5 - cy) / hh) ** 2 + ((z + 0.5 - cz) / ht) ** 2
                if d > 1:
                    continue
                rel = (y + 0.5 - cy) / hh
                c = 'b'
                if flat:
                    c = 'w' if y + 0.5 < cy else 'b'
                    if pattern == 'spots' and y + 0.5 >= cy and h01(x, y, z, 3) < 0.18:
                        c = 's'
                else:
                    if rel < -0.4:
                        c = 'w'
                    elif rel > 0.5 and pattern in ('back', 'stripes', 'spots'):
                        c = 'd'
                    if pattern == 'stripes' and rel > -0.4 and x % 3 == 1 and 0.2 < u < 0.85:
                        c = 's'
                    if pattern == 'spots' and rel > -0.4 and h01(x, y, z, 7) < 0.16:
                        c = 's'
                    if pattern == 'band' and rel > -0.4 and abs(u - 0.5) < 0.12:
                        c = 's'
                if spikes and d > 0.55 and h01(x, y, z, 11) < 0.12:
                    c = 's'
                g.set(x, y, z, c)
    zc = int(cz)
    ymid = int(cy)
    # tail fin
    for d in range(1, tail + 1):
        x = -d
        spread = (d + 0.5) * (H / 2) / tail * (0.9 if flat else 1.1)
        if flat:
            for z in range(int(cz - spread), int(cz + spread) + 1):
                if tail_kind == 'fork' and d > tail / 2 and abs(z + 0.5 - cz) < spread * 0.45:
                    continue
                g.set(x, ymid, z, 'f')
        else:
            for y in range(int(cy - spread), int(cy + spread) + 1):
                if tail_kind == 'fork' and d > tail / 2 and abs(y + 0.5 - cy) < spread * 0.45:
                    continue
                g.set(x, y, zc, 'f')
    # dorsal fin
    if dorsal and not flat:
        for x in range(int(Lb * 0.3), int(Lb * 0.68)):
            top = max(y for (xx, y, zz) in g.v if xx == x and zz == zc)
            g.set(x, top + 1, zc, 'f')
            if Lb * 0.4 < x < Lb * 0.55 and H >= 5:
                g.set(x, top + 2, zc, 'f')
    # eyes
    ex = Lb - max(2, Lb // 6)
    if flat:
        top = max(y for (xx, y, zz) in g.v if xx == ex)
        g.set(ex, top, zc - 1, 'e')
        g.set(ex, top, zc + 1, 'e')
    else:
        ey = int(cy + H * 0.12)
        zs = [z for (xx, yy, z) in g.v if xx == ex and yy == ey]
        if zs:
            g.set(ex, ey, min(zs), 'e')
            g.set(ex, ey, max(zs), 'e')
    if whiskers:
        g.set(Lb, ymid - 1, zc - 1, 'f')
        g.set(Lb, ymid - 1, zc + 1, 'f')
        g.set(Lb + 1, ymid - 2, zc - 2, 'f')
        g.set(Lb + 1, ymid - 2, zc + 2, 'f')
    return g


def octopus():
    g = Grid()
    ellipsoid(g, 5, 6.5, 5, 3.2, 3.6, 3.2, lambda x, y, z: 's' if h01(x, y, z, 2) < 0.12 else 'b')
    for k in range(8):
        a = k * math.pi / 4 + 0.3
        for s in range(9):
            r = 1.6 + s * 0.55
            y = 3 - s * 0.35 + (0.6 if s > 6 else 0)
            x = 5 + math.cos(a + s * 0.12) * r
            z = 5 + math.sin(a + s * 0.12) * r
            g.set(x, max(0, y), z, 'w' if s % 3 == 2 else 'b')
    g.set(8, 7, 3, 'e')
    g.set(8, 7, 6, 'e')
    return g


# ---------------------------------------------------------------------------------------------
# Bugs

def butterfly(eyespot=False, moth=False):
    g = Grid()
    # body along x
    for x in range(1, 8):
        g.set(x, 1, 0, 'k')
    if moth:
        for x in range(2, 7):
            g.set(x, 2, 0, 'k')
    g.set(8, 2, 0, 'k')
    g.set(9, 3, -1, 'k')
    g.set(9, 3, 1, 'k')
    lobes = [(5.6, 3.6, 2.7, 3.2), (2.4, 3.0, 2.2, 2.6)]  # (cx, cz, rx, rz)
    cells = set()
    for side in (-1, 1):
        for x in range(-1, 10):
            for zz in range(1, 8):
                for (cx, cz, rx, rz) in lobes:
                    if ((x + 0.5 - cx) / rx) ** 2 + ((zz + 0.5 - cz) / rz) ** 2 <= 1:
                        cells.add((x, zz * side))
    for (x, z) in cells:
        edge = any((x + dx, z + dz) not in cells and (z + dz) != 0 for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        c = 'b' if edge else 'a'
        if eyespot:
            d = math.hypot(x + 0.5 - 6.2, abs(z) + 0.5 - 4.0)
            if d < 0.8:
                c = 'e'
            elif d < 1.7:
                c = 'c'
        elif not edge and h01(x, 0, abs(z), 5) < 0.1:
            c = 'c'
        y = 1 + (1 if abs(z) >= 4 else 0)
        g.set(x, y, z, c)
    return g


def bee():
    g = Grid()
    ellipsoid(g, 4, 2.5, 3, 3.6, 2.4, 2.4, lambda x, y, z: 'k' if x in (1, 4) else 'a')
    ellipsoid(g, 8, 2.5, 3, 1.3, 1.3, 1.3, 'k')
    for x in (3, 4, 5):
        g.set(x, 5, 1, 'g')
        g.set(x, 5, 5, 'g')
        g.set(x - 1, 5, 0, 'g')
        g.set(x - 1, 5, 6, 'g')
    return g


def dome(L, T, H, color_fn, legs=True):
    g = Grid()
    ellipsoid(g, L / 2, 0.5, T / 2, L / 2, H, T / 2, color_fn, only_top=True)
    if legs:
        for x in (int(L * 0.3), int(L * 0.55), int(L * 0.75)):
            g.set(x, 0, -1, 'k')
            g.set(x, 0, T, 'k')
    return g


def ladybug():
    def col(x, y, z):
        if x >= 5:
            return 'k'
        if z == 3 and y >= 2:
            return 'k'
        return 'k' if h01(x, y, z, 9) < 0.18 else 'a'
    g = dome(6, 6, 3.2, col)
    g.set(6, 1, 2, 'e')
    g.set(6, 1, 3, 'e')
    return g


def rhino():
    g = dome(9, 6, 3.8, lambda x, y, z: 'c' if (y >= 3 and h01(x, y, z, 1) < 0.25) else 'a')
    ellipsoid(g, 9.5, 1.5, 3, 1.6, 1.5, 1.8, 'b')
    for i, (x, y) in enumerate([(10, 3), (11, 4), (11, 5), (12, 6), (12, 7), (11, 8)]):
        g.set(x, y, 3, 'b')
    return g


def dragonfly():
    g = Grid()
    for x in range(0, 10):
        g.set(x, 1, 0, 'a' if x % 2 else 'b')
    ellipsoid(g, 11, 1.5, 0.5, 1.6, 1.1, 1.1, 'a')
    g.set(13, 2, -1, 'e')
    g.set(13, 2, 1, 'e')
    g.set(13, 1, 0, 'a')
    for wx in (9, 11):
        for z in range(1, 7):
            for s in (-1, 1):
                g.set(wx, 2, z * s, 'g')
                if 2 <= z <= 5:
                    g.set(wx + (1 if wx == 11 else -1), 2, z * s, 'g')
    return g


def firefly():
    g = Grid()
    ellipsoid(g, 3.5, 1.5, 1.5, 3, 1.4, 1.4, lambda x, y, z: 'y' if x <= 1 else ('a' if x >= 5 else 'k'))
    g.set(7, 2, 1, 'a')
    return g


def cicada():
    g = Grid()
    ellipsoid(g, 4, 1.8, 2.5, 4, 1.8, 2.3, lambda x, y, z: 'b' if x >= 6 else 'a')
    g.set(8, 2, 0, 'e')
    g.set(8, 2, 4, 'e')
    for x in range(-2, 7):
        for z in (0, 1, 3, 4):
            if x < 0 and z in (0, 4):
                continue
            g.set(x, 4, z, 'g')
    return g


def hopper():
    g = Grid()
    ellipsoid(g, 5, 2, 1.5, 5, 1.6, 1.4, lambda x, y, z: 'b' if y >= 3 else 'a')
    ellipsoid(g, 10, 2.5, 1.5, 1.4, 1.4, 1.2, 'a')
    g.set(11, 3, 0, 'e')
    g.set(11, 3, 2, 'e')
    for z in (-1, 3):
        for (x, y) in [(4, 1), (3, 2), (2, 3), (1, 4), (0, 3), (-1, 2), (-2, 1), (-3, 0)]:
            g.set(x, y, z, 'b')
        g.set(7, 0, z, 'b')
        g.set(8, 1, z, 'b')
    g.set(12, 4, 0, 'b')
    g.set(13, 5, 0, 'b')
    g.set(12, 4, 2, 'b')
    g.set(13, 5, 2, 'b')
    return g


def pillbug():
    def col(x, y, z):
        return 'b' if x % 2 == 0 else 'a'
    g = dome(7, 5, 2.6, col)
    g.set(7, 0, 2, 'k')
    return g


def strider():
    g = Grid()
    for x in range(2, 7):
        g.set(x, 1, 0, 'a')
    g.set(7, 1, 0, 'b')
    for (x0, dx, n) in [(6, 1, 3), (4, 0, 5), (3, -1, 6)]:
        for s in (-1, 1):
            for i in range(1, n + 1):
                g.set(x0 + dx * i // 2, 0, s * i, 'b')
    return g


def ant():
    g = Grid()
    ellipsoid(g, 2, 1.6, 1.5, 2, 1.6, 1.5, 'a')
    ellipsoid(g, 5, 1.6, 1.5, 1.1, 1.0, 1.0, 'a')
    ellipsoid(g, 7.5, 1.8, 1.5, 1.4, 1.3, 1.3, 'a')
    for x in (4, 5, 6):
        g.set(x, 0, -1, 'b')
        g.set(x, 0, 3, 'b')
    g.set(9, 3, 0, 'b')
    g.set(9, 3, 2, 'b')
    g.set(8, 2, 0, 'e')
    g.set(8, 2, 2, 'e')
    return g


def snail():
    g = Grid()
    for x in range(0, 9):
        g.set(x, 0, 1, 'b')
        g.set(x, 0, 2, 'b')
    g.set(8, 1, 1, 'b')
    g.set(8, 2, 1, 'b')
    g.set(8, 1, 2, 'b')
    g.set(8, 2, 2, 'b')
    g.set(8, 3, 1, 'e')
    g.set(8, 3, 2, 'e')
    for x in range(1, 7):
        for y in range(1, 7):
            for z in range(0, 4):
                dx, dy = x + 0.5 - 3.8, y + 0.5 - 3.6
                r = math.hypot(dx, dy)
                if r <= 3 and 0 < z < 3 or (r <= 2.2 and z in (0, 3)):
                    a = math.atan2(dy, dx)
                    ridge = ((a / (2 * math.pi)) + r / 1.4) % 1 < 0.3
                    g.set(x, y, z, 'c' if ridge else 'a')
    return g


# ---------------------------------------------------------------------------------------------
# Fossils (bone/stone colors)

def ammonite():
    g = Grid()
    for x in range(12):
        for y in range(12):
            dx, dy = x + 0.5 - 6, y + 0.5 - 6
            r = math.hypot(dx, dy)
            if r > 6:
                continue
            a = math.atan2(dy, dx)
            ridge = ((a / (2 * math.pi)) + r / 2.0) % 1 < 0.28
            for z in range(3):
                if z != 1 and r > 5.4:
                    continue
                g.set(x, y, z, 'd' if ridge else 'a')
    return g


def trilobite():
    g = Grid()
    for x in range(10):
        for z in range(8):
            u = (x + 0.5) / 10
            half = 3.9 * math.sqrt(max(0, 1 - ((u - 0.55) / 0.6) ** 2))
            if abs(z + 0.5 - 4) > half:
                continue
            c = 'd' if x % 2 == 0 and x < 7 else 'a'
            g.set(x, 0, z, c)
            if abs(z + 0.5 - 4) < 1.2:
                g.set(x, 1, z, 'a' if x < 7 else 'd')
    g.set(8, 1, 2, 'e')
    g.set(8, 1, 5, 'e')
    return g


def tooth():
    g = Grid()
    for y in range(11):
        half = (10 - y) * 0.48
        for x in range(-6, 7):
            if abs(x) > half:
                continue
            c = 'd' if y < 2 else 'a'
            if abs(abs(x) - half) < 0.6 and y % 2 == 0 and y >= 2:
                c = 'c'
            for z in range(2):
                g.set(x, y, z, c)
    return g


def fern():
    g = Grid()
    for x in range(11):
        for z in range(8):
            g.set(x, 0, z, 'a')
            g.set(x, 1, z, 'a')
    for x in range(1, 10):
        g.set(x, 1, 4, 'f')
        if x % 2 == 1:
            w = max(1, 3 - abs(x - 4) // 2)
            for k in range(1, w + 1):
                g.set(x + k // 2, 1, 4 - k, 'f')
                g.set(x + k // 2, 1, 4 + k, 'f')
    return g


def amber():
    g = Grid()
    ellipsoid(g, 3.5, 3, 3, 3.4, 3, 2.8, lambda x, y, z: 'b' if h01(x, y, z, 4) < 0.15 else 'a')
    g.set(3, 3, 3, 'i')
    g.set(4, 3, 3, 'i')
    g.set(3, 4, 2, 'i')
    g.set(3, 4, 4, 'i')
    return g


def skull():
    g = Grid()
    # head
    ellipsoid(g, 7, 3, 4.5, 4.2, 3, 3.2, lambda x, y, z: 'd' if h01(x, y, z, 6) < 0.12 else 'a')
    # beak
    for x in range(11, 14):
        for y in range(1, 4 - (x - 11)):
            for z in (3, 4, 5):
                g.set(x, y, z, 'a')
    g.set(13, 4, 4, 'a')
    # frill (standing disc at the back)
    for y in range(0, 11):
        for z in range(-2, 11):
            r = math.hypot(y + 0.5 - 4, z + 0.5 - 4.5)
            if r <= 6.2:
                g.set(2, y, z, 'c' if r > 5.4 and (y + z) % 2 else 'a')
                if r < 4:
                    g.set(3, y, z, 'a')
    # horns
    for i in range(5):
        g.set(8 + i, 5 + i // 2, 2, 'c')
        g.set(8 + i, 5 + i // 2, 6, 'c')
    g.set(11, 4, 4, 'c')
    g.set(12, 5, 4, 'c')
    g.set(9, 4, 2, 'e')
    g.set(9, 4, 6, 'e')
    return g


def claw():
    g = Grid()
    for i in range(14):
        a = i / 13 * math.pi * 0.85
        r = 6
        x = 1 + r * (1 - math.cos(a))
        y = r * math.sin(a)
        thick = 2 if i < 9 else 1
        for t in range(thick):
            for z in range(2):
                g.set(x - t * 0.5, y + t, z, 'd' if i < 2 else 'a')
    return g


def egg():
    g = Grid()
    ellipsoid(g, 3, 4, 3, 3, 4, 3, lambda x, y, z: 's' if h01(x, y, z, 8) < 0.14 else 'a')
    return g


# ---------------------------------------------------------------------------------------------

# --- more shapes (stage 16) ---------------------------------------------------------------------

def squid():
    g = Grid()
    # a tube of a body along x, fins at the back, tentacles trailing forward
    ellipsoid(g, 6, 3, 3, 5.5, 2.2, 2.2, lambda x, y, z: 's' if h01(x, y, z, 3) < 0.1 else 'b')
    for z in (0, 1, 5, 6):
        g.set(1, 3, z, 'w')
        g.set(2, 3, z, 'w')
    for k in range(6):
        for i in range(5):
            g.set(12 + i, 2 + (k % 2), 1 + k, 'w' if i % 2 else 'b')
    g.set(10, 4, 1, 'e')
    g.set(10, 4, 5, 'e')
    return g


def stag():
    g = dome(9, 6, 3.4, lambda x, y, z: 'c' if (y >= 3 and h01(x, y, z, 7) < 0.2) else 'a')
    ellipsoid(g, 9.5, 1.5, 3, 1.5, 1.4, 1.9, 'b')
    # antler-like jaws
    for z, side in ((1, -1), (5, 1)):
        for i, (x, dz) in enumerate([(10, 0), (11, 0), (12, side), (13, side), (13, 0)]):
            g.set(x, 2, z + dz, 'b')
    return g


def chafer(spots=False):
    def col(x, y, z):
        if x >= 6:
            return 'b'
        if spots and z in (0, 5) and x % 2 == 0:
            return 'c'
        return 'c' if h01(x, y, z, 11) < 0.12 else 'a'
    g = dome(7, 6, 3.0, col)
    g.set(7, 1, 2, 'k')
    g.set(7, 1, 3, 'k')
    return g


def firebug():
    def col(x, y, z):
        if x >= 6:
            return 'k'
        if (x, z) in ((2, 1), (2, 4), (4, 2), (4, 3)) and y >= 1:
            return 'k'
        return 'a'
    return dome(7, 5, 2.4, col)


def mantis():
    g = Grid()
    for x in range(0, 9):
        g.set(x, 2, 1, 'a' if x < 6 else 'b')
    for y in range(2, 6):
        g.set(9, y, 1, 'a')
    ellipsoid(g, 9.5, 6.3, 1.5, 1.3, 1.0, 1.4, 'a')
    g.set(10, 7, 0, 'e')
    g.set(10, 7, 2, 'e')
    # folded front legs
    for (x, y) in [(10, 4), (11, 4), (11, 3), (10, 3)]:
        g.set(x, y, 0, 'b')
        g.set(x, y, 2, 'b')
    for z in (-1, 3):
        for (x, y) in [(3, 1), (2, 0), (6, 1), (7, 0)]:
            g.set(x, y, z, 'b')
    for x in range(1, 7):
        g.set(x, 3, 0, 'g')
        g.set(x, 3, 2, 'g')
    return g


def caterpillar():
    g = Grid()
    for i in range(6):
        ellipsoid(g, 1.5 + i * 1.8, 1.6, 1.5, 1.2, 1.5, 1.4, 'a' if i % 2 else 'b')
        g.set(1 + int(i * 1.8), 0, 1, 'k')
    g.set(11, 2, 0, 'e')
    g.set(11, 2, 2, 'e')
    return g


def spider():
    g = Grid()
    ellipsoid(g, 3, 2.5, 3.5, 2.8, 2.2, 2.6, lambda x, y, z: 'c' if (x == 3 or z == 3) and y >= 3 else 'a')
    ellipsoid(g, 6.6, 2, 3.5, 1.4, 1.2, 1.4, 'b')
    g.set(8, 2, 3, 'e')
    g.set(8, 2, 4, 'e')
    for i, x in enumerate((5, 6, 7, 8)):
        for side in (-1, 1):
            zc = 3.5 + side * 1.5
            for k in range(1, 4):
                g.set(x - 1 + (k if i >= 2 else -k + 1) // 2, max(0, 2 - k), zc + side * k, 'b')
    return g


def springtail():
    g = Grid()
    ellipsoid(g, 2.5, 1.2, 1, 2.5, 1.2, 1.1, 'a')
    g.set(5, 1, 0, 'b')
    g.set(5, 1, 1, 'b')
    g.set(6, 2, 0, 'b')
    g.set(6, 2, 1, 'b')
    return g


def nautilus():
    g = Grid()
    for x in range(12):
        for y in range(12):
            dx, dy = x + 0.5 - 6, y + 0.5 - 6
            r = math.hypot(dx, dy)
            if r > 6:
                continue
            a = math.atan2(dy, dx)
            stripe = (a / (2 * math.pi) * 9 + r * 0.15) % 1 < 0.35 and r > 2.5
            for z in range(4):
                if z in (0, 3) and r > 5:
                    continue
                g.set(x, y, z, 'd' if stripe else 'a')
    return g


def coral():
    g = Grid()
    for x in range(1, 8):
        for z in range(1, 6):
            g.set(x, 0, z, 'd')
    # branches
    for (bx, bz, h, lean) in [(3, 3, 8, 0.3), (5, 2, 6, -0.4), (2, 4, 5, -0.3), (6, 4, 7, 0.5)]:
        for y in range(1, h):
            x = bx + lean * y / 2
            g.set(x, y, bz, 'a')
            if y == h - 1 or (y > 2 and y % 3 == 0):
                g.set(x + 1, y, bz, 'c')
                g.set(x, y, bz + 1, 'c')
    return g


def log():
    g = Grid()
    for x in range(12):
        for y in range(7):
            for z in range(7):
                r = math.hypot(y + 0.5 - 3.5, z + 0.5 - 3.5)
                if r <= 3.4:
                    ring = x in (0, 11) and int(r * 1.6) % 2 == 0
                    g.set(x, y, z, 'c' if ring else ('d' if r > 2.8 or h01(x, y, z, 12) < 0.15 else 'a'))
    return g


def crinoid():
    g = Grid()
    for x in range(1, 6):
        for z in range(1, 6):
            g.set(x, 0, z, 'd')
    for y in range(1, 9):
        g.set(3, y, 3, 'a' if y % 2 else 'd')
    for k in range(6):
        a = k * math.pi / 3
        for i in range(1, 4):
            g.set(3 + math.cos(a) * i, 9 + i // 2, 3 + math.sin(a) * i, 'a' if i < 3 else 'c')
    return g


def tusk():
    g = Grid()
    for i in range(20):
        a = i / 19 * math.pi * 0.6
        r = 10
        x = r * math.sin(a)
        y = r * (1 - math.cos(a))
        thick = 3 if i < 8 else (2 if i < 15 else 1)
        for t in range(thick):
            for z in range(thick):
                g.set(x, y + t, z, 'd' if i < 2 else ('c' if t == thick - 1 and i > 4 else 'a'))
    return g


def shell():
    def col(x, y, z):
        return 'd' if (x % 3 == 0 or z % 3 == 0) else 'a'
    g = dome(10, 9, 3.6, col, legs=False)
    return g


def wing():
    g = Grid()
    # long finger bone and a thin membrane behind it
    for x in range(16):
        g.set(x, 1, 0, 'a')
        g.set(x, 0, 0, 'a')
    for x in range(14):
        depth = int(6 * math.sin(math.pi * (x + 1) / 15))
        for z in range(1, depth + 1):
            g.set(x, 0, z, 'c' if (x + z) % 4 == 0 else 'd')
    return g


def footprint():
    g = Grid()
    for x in range(12):
        for z in range(10):
            g.set(x, 0, z, 'a')
            g.set(x, 1, z, 'a')
    # three toes and a heel pressed into the stone
    for (cx, cz) in [(3, 5)]:
        for x in range(2, 5):
            for z in range(3, 8):
                g.v.pop((x, 1, z), None)
    for (dz, n) in [(-3, 5), (0, 6), (3, 5)]:
        for i in range(n):
            g.v.pop((5 + i, 1, 5 + dz * i // n), None)
    return g


def imprint():
    g = Grid()
    for x in range(12):
        for z in range(9):
            g.set(x, 0, z, 'a')
            g.set(x, 1, z, 'a')
    for x in range(2, 10):
        g.set(x, 1, 4, 'f')
    for wx in (5, 7):
        for z in range(1, 8):
            if z != 4:
                g.set(wx, 1, z, 'f')
    return g



def model(mid, g, palette, scale=0.0625):
    return {'id': mid, 'scale': scale, 'palette': palette, 'layers': g.layers()}


FISH_EYE = '#2a2230'
models = []

def add_fish(name, args, b, w, f, s='#ffffff', d=None, **kw):
    pal = {'b': b, 'w': w, 'f': f, 'e': FISH_EYE, 's': s, 'd': d or b}
    models.append(model(name if ':' in name else f'collection:{name}', fish(*args, **kw), pal))

add_fish('crucian', (11, 6, 3), '#c9a35a', '#efe0b0', '#b8864a', pattern='back', d='#a8823e')
add_fish('carp', (15, 7, 4), '#d98a4a', '#f4e1c0', '#e06a3a', s='#f7f1e6', pattern='spots', d='#c96a2a', whiskers=True)
add_fish('perch', (11, 6, 3), '#a7b84a', '#f1ecc4', '#ff8a4a', s='#5a6a2a', pattern='stripes')
add_fish('roach', (10, 5, 3), '#b8c4cc', '#f2f4f6', '#ff7a6a', pattern='back', d='#7f96a8')
add_fish('ruffe', (9, 5, 3), '#b59a5a', '#efe2b8', '#8a7040', s='#6a5530', pattern='spots')
add_fish('pike', (19, 5, 3), '#7fa25a', '#eef0c8', '#9a8a4a', s='#d8e08a', pattern='spots', d='#5d7a3d', tail_kind='round')
add_fish('salmon', (16, 6, 4), '#d98a7a', '#f6e4dc', '#b46a5a', s='#4a3a40', pattern='spots', d='#8a7a8a')
add_fish('catfish', (17, 5, 5), '#6a6a74', '#d8d4c8', '#55555f', pattern='back', d='#4a4a52', dorsal=False, tail_kind='round', whiskers=True)
add_fish('goldfish', (8, 6, 3), '#ff9a3a', '#ffd9a0', '#ffb36a', pattern='plain')
add_fish('sea_bass', (14, 6, 4), '#8aa4b8', '#eef2f4', '#6a8498', pattern='back', d='#5a7488')
add_fish('flounder', (12, 2, 9), '#b8a07a', '#f4efe4', '#a08a68', s='#7a6448', pattern='spots', flat=True, tail_kind='round')
add_fish('mackerel', (13, 5, 3), '#5fa0b8', '#f0f4f4', '#4a7a8c', s='#2f5a6a', pattern='stripes', d='#3f7a90')
add_fish('pufferfish', (9, 8, 7), '#e8d48a', '#fbf5dc', '#d8b45a', s='#8a7040', spikes=True, tail_kind='round')
models.append(model('collection:octopus', octopus(), {'b': '#e8786a', 'w': '#f6b4a4', 's': '#c9584a', 'e': FISH_EYE}))

# stage 16: more fish
add_fish('bitterling', (8, 5, 2), '#c8ccd8', '#f6f0f4', '#e88aa0', s='#a8b4ff', pattern='stripes')
add_fish('loach', (16, 3, 2), '#a8885a', '#e8dcc0', '#8a6a44', s='#5a4430', pattern='spots', dorsal=False, tail_kind='round', whiskers=True)
add_fish('tench', (13, 6, 4), '#6a8a4a', '#d8d8a0', '#4a6a34', pattern='plain', tail_kind='round')
add_fish('bream', (14, 8, 2), '#b89a5a', '#efe4c0', '#8a7040', pattern='back', d='#8a7a4a')
add_fish('trout', (13, 5, 3), '#8aa07a', '#f4ece0', '#7a8a6a', s='#d8584a', pattern='spots', d='#5a7a5a')
add_fish('eel', (20, 3, 2), '#4a5a4a', '#c8c8a8', '#3a4a3a', pattern='back', dorsal=False, tail_kind='round', d='#2f3f2f')
add_fish('koi', (14, 6, 4), '#fff8f0', '#fff8f0', '#ffb08a', s='#ff6a3a', pattern='spots', whiskers=True)
add_fish('sturgeon', (21, 5, 4), '#8a96a0', '#e8ecee', '#6a7680', s='#f0f2f4', pattern='spots', whiskers=True, d='#5a6670')
add_fish('herring', (11, 4, 2), '#7aa4c8', '#f2f6f8', '#5a84a8', pattern='back', d='#3a648a')
add_fish('cod', (15, 6, 4), '#a8946a', '#f0e8d8', '#8a7854', s='#6a5a40', pattern='spots', whiskers=True)
add_fish('tuna', (18, 7, 5), '#3a5a8a', '#e8eef4', '#ffd23a', pattern='back', d='#24406a')
add_fish('ray', (13, 2, 11), '#a89a8a', '#f4f0ea', '#8a7c6c', s='#c8b8a0', pattern='spots', flat=True, tail_kind='round', dorsal=False)
add_fish('clownfish', (8, 5, 3), '#ff8a2a', '#ffd0a0', '#ff8a2a', s='#ffffff', pattern='stripes')
models.append(model('collection:squid', squid(), {'b': '#f0c8c0', 'w': '#fbe8e4', 's': '#c87a6a', 'e': FISH_EYE}))

rigs = []
WINGS = {'butterfly': set('abce'), 'glass': set('g')}


def add_bug(name, g, pal, wings=None, glossy=True, scale=0.0625, rounding=None, gloss=None):
    """wings: a set of palette chars that make the wings — then also emit body/wing parts and a rig
    so the bugs plugin can flap them (hinge along the body line z = 0).
    scale / rounding / gloss: a finer grid, its own rounding and shine per palette char (the benchmark bugs)."""
    mid = name if ':' in name else f'collection:{name}'
    extra = {'round': rounding or {'subdiv': 1, 'smooth': 2, 'iso': 0.44}}
    if glossy:
        extra['gloss'] = {k: (0.55 if k in ('g', 'c', 'e', 'y') else 0.36) for k in pal}
        extra['gloss'].update(gloss or {})
    models.append({**model(mid, g, pal, scale), **extra})
    if not wings:
        return
    xs = [k[0] for k in g.v]; ys = [k[1] for k in g.v]; zs = [k[2] for k in g.v]
    x0, y0, z0 = min(xs), min(ys), min(zs)
    sx, sz = max(xs) - x0 + 1, max(zs) - z0 + 1
    origin = (x0 + sx / 2, y0, z0 + sz / 2)  # = the full model's default pivot, in grid coords
    parts = {'body': Grid(), 'wingL': Grid(), 'wingR': Grid()}
    for (x, y, z), c in g.v.items():
        side = z + 0.5 - origin[2]
        part = 'body' if c not in wings or side == 0 else ('wingL' if side < 0 else 'wingR')
        parts[part].set(x, y, z, c)
    wing_y = min(k[1] for p in ('wingL', 'wingR') for k in parts[p].v)
    hinge = (origin[0], wing_y, origin[2])
    rig_parts = []
    for pname, pg in parts.items():
        if not pg.v:
            continue
        part_id = f'{mid}_' + {'wingL': 'wing_l', 'wingR': 'wing_r'}.get(pname, pname)  # ids are lowercase
        pmin = (min(k[0] for k in pg.v), min(k[1] for k in pg.v), min(k[2] for k in pg.v))
        anchor = origin if pname == 'body' else hinge
        pivot = [round(anchor[i] - pmin[i], 3) for i in range(3)]
        at = [round(anchor[i] - origin[i], 3) for i in range(3)]
        models.append({**model(part_id, pg, pal, scale), **extra})
        rig_parts.append({'name': pname, 'model': part_id, 'pivot': pivot, 'at': at})
    rigs.append({'id': mid, 'scale': scale, 'parts': rig_parts})

add_bug('cabbage_white', butterfly(), {'a': '#fffef6', 'b': '#e8f0d8', 'c': '#54687a', 'k': '#5a5058'}, wings=WINGS['butterfly'])
add_bug('peacock_eye', butterfly(eyespot=True), {'a': '#e85242', 'b': '#6e2e36', 'c': '#5ea4f5', 'e': '#ffe88a', 'k': '#48343a'}, wings=WINGS['butterfly'])
add_bug('moth', butterfly(moth=True), {'a': '#e4cfb4', 'b': '#b49272', 'c': '#f2b880', 'k': '#7a6250'}, wings=WINGS['butterfly'])
add_bug('winter_moth', butterfly(moth=True), {'a': '#f4f8ff', 'b': '#c2d8f0', 'c': '#94b8e4', 'k': '#7c8ca4'}, wings=WINGS['butterfly'])
add_bug('bumblebee', bee(), {'a': '#ffda42', 'k': '#463834', 'g': '#f0f8ff'}, wings=WINGS['glass'])
add_bug('red_dragonfly', dragonfly(), {'a': '#f46246', 'b': '#c43e32', 'e': '#5a2e30', 'g': '#fff4ec'}, wings=WINGS['glass'])
add_bug('firefly', firefly(), {'k': '#4c4654', 'a': '#f4845a', 'y': '#f8ff92'})
add_bug('cicada', cicada(), {'a': '#7eb862', 'b': '#547e42', 'e': '#e05846', 'g': '#eaf8f0'})
add_bug('rhino_beetle', rhino(), {'a': '#8a4c38', 'b': '#623428', 'c': '#c88c6c', 'k': '#4e2c22'})
add_bug('grasshopper', hopper(), {'a': '#86dc64', 'b': '#5eb042', 'e': '#2e4624'})
add_bug('cricket', hopper(), {'a': '#946848', 'b': '#6c4832', 'e': '#38261c'})
add_bug('pill_bug', pillbug(), {'a': '#9ea4bc', 'b': '#7c829c', 'k': '#5a6078'})
add_bug('pond_skater', strider(), {'a': '#647694', 'b': '#42526c'})
add_bug('ant', ant(), {'a': '#8c4a38', 'b': '#643226', 'e': '#c47458'})
add_bug('snail', snail(), {'a': '#e8b478', 'c': '#bc8254', 'b': '#dcd4c4', 'e': '#4a3e3c'})

# stage 16: more bugs
add_bug('brimstone', butterfly(), {'a': '#f8f48e', 'b': '#e0dc6c', 'c': '#f4aa4e', 'k': '#6a6a42'}, wings=WINGS['butterfly'])
add_bug('common_blue', butterfly(), {'a': '#7eb8ff', 'b': '#f6f8ff', 'c': '#5286ec', 'k': '#444662'}, wings=WINGS['butterfly'])
add_bug('tortoiseshell', butterfly(eyespot=True), {'a': '#ff9642', 'b': '#382a32', 'c': '#ffe254', 'e': '#5a82f0', 'k': '#443236'}, wings=WINGS['butterfly'])
add_bug('hawk_moth', butterfly(moth=True), {'a': '#cab4c4', 'b': '#886c80', 'c': '#ff9eba', 'k': '#6a5464'}, wings=WINGS['butterfly'])
add_bug('stag_beetle', stag(), {'a': '#7c4234', 'b': '#a85642', 'c': '#c47c62', 'k': '#4e2820'})
add_bug('cockchafer', chafer(spots=True), {'a': '#c47848', 'b': '#583e34', 'c': '#fff8ee', 'k': '#422e26'})
add_bug('rose_chafer', chafer(), {'a': '#44dc7a', 'b': '#2ea458', 'c': '#b8f8ce', 'k': '#225e36'})
add_bug('firebug', firebug(), {'a': '#f44c42', 'k': '#342c30'})
add_bug('locust', hopper(), {'a': '#d8c468', 'b': '#9e8c44', 'e': '#4c3824'})
add_bug('mantis', mantis(), {'a': '#94e468', 'b': '#6ec046', 'e': '#344c22', 'g': '#ecfae0'})
add_bug('wasp', bee(), {'a': '#ffe838', 'k': '#342c2e', 'g': '#f6faff'}, wings=WINGS['glass'])
add_bug('honeybee', bee(), {'a': '#f4b042', 'k': '#5c3c28', 'g': '#f6faff'}, wings=WINGS['glass'])
add_bug('damselfly', dragonfly(), {'a': '#428cf4', 'b': '#2a58b8', 'e': '#223862', 'g': '#dcf0ff'}, wings=WINGS['glass'])
add_bug('caterpillar', caterpillar(), {'a': '#94e468', 'b': '#6ec446', 'k': '#485c34', 'e': '#2a3c1c'})
add_bug('garden_spider', spider(), {'a': '#cc9656', 'b': '#926c40', 'c': '#fff6e4', 'e': '#342c2c'})
add_bug('springtail', springtail(), {'a': '#7a94d8', 'b': '#546eb0'})

BONE = {'a': '#ece2c8', 'd': '#c8b896', 'c': '#fff8e6', 'e': '#8a7a62'}
STONE = {'a': '#b8b2a8', 'd': '#8f8a82', 'c': '#d8d2c8', 'e': '#5a5650'}
models.append(model('collection:ammonite', ammonite(), {**STONE, 'a': '#c8a882', 'd': '#9a7a5a'}))
models.append(model('collection:trilobite', trilobite(), STONE))
models.append(model('collection:megalodon_tooth', tooth(), {'a': '#d8d0bc', 'd': '#8a7a6a', 'c': '#f4eee0'}))
models.append(model('collection:fern_imprint', fern(), {'a': '#c4bcae', 'f': '#7a8a5a'}))
models.append(model('collection:amber', amber(), {'a': '#f0a83a', 'b': '#f8c86a', 'i': '#5a3a1a'}))
models.append(model('collection:triceratops_skull', skull(), BONE))
models.append(model('collection:raptor_claw', claw(), BONE))
models.append(model('collection:dino_egg', egg(), {'a': '#e6dcc4', 's': '#b8a888'}))

# stage 16: more fossils
models.append(model('collection:nautilus', nautilus(), {'a': '#f4ece0', 'd': '#b8865a'}))
models.append(model('collection:coral', coral(), {'a': '#e8d8c8', 'c': '#f8eee4', 'd': '#a89c8c'}))
models.append(model('collection:rex_tooth', tooth(), {'a': '#c8b896', 'd': '#6a5a48', 'c': '#e8dcc0'}))
models.append(model('collection:dragonfly_imprint', imprint(), {'a': '#c4bcae', 'f': '#6a6a5a'}))
models.append(model('collection:petrified_wood', log(), {'a': '#b8906a', 'd': '#8a6a4a', 'c': '#d8b890'}))
models.append(model('collection:sea_lily', crinoid(), {'a': '#d8ccb4', 'd': '#a89c84', 'c': '#efe6d4'}))
models.append(model('collection:mammoth_tusk', tusk(), {'a': '#efe4c8', 'd': '#a8946a', 'c': '#fff8e6'}))
models.append(model('collection:turtle_shell', shell(), {'a': '#a8a080', 'd': '#7a7258'}))
models.append(model('collection:pterosaur_wing', wing(), BONE))
models.append(model('collection:dino_footprint', footprint(), STONE))


# stage 31: the expeditions' own species (ids expeditions:…, data in content/expeditions)
def crab():
    g = Grid()
    ellipsoid(g, 4, 1.4, 3, 3.2, 1.6, 2.4, lambda x, y, z: 'c' if y >= 2 and h01(x, y, z, 5) < 0.2 else 'a', only_top=False)
    for z in (0, 1, 5, 6):
        g.set(2, 0, z - 1 if z < 3 else z + 1, 'b')
        g.set(5, 0, z - 1 if z < 3 else z + 1, 'b')
    for z in (1, 5):
        g.set(7, 1, z, 'b')
        g.set(8, 1, z, 'a')
        g.set(8, 2, z, 'a')
    g.set(6, 3, 2, 'e')
    g.set(6, 3, 4, 'e')
    return g


add_fish('expeditions:tide_goby', (9, 5, 3), '#b8a070', '#efe4c4', '#9c8256', s='#6a5a3a', pattern='spots')
add_fish('expeditions:rock_blenny', (10, 5, 3), '#7a8a5a', '#e4e8c8', '#e0784a', s='#4a5a3a', pattern='band', d='#5f6e44')
add_fish('expeditions:cave_blindfish', (11, 5, 3), '#f2d4d0', '#fff2ee', '#e8b8b4', s='#ffffff', dorsal=False)
add_fish('expeditions:mist_herring', (13, 5, 3), '#a8bccc', '#eef4f8', '#8aa0b4', s='#ffffff', pattern='back', d='#6a849c')
add_fish('expeditions:cape_wrasse', (12, 6, 3), '#4ab0a0', '#e8f4dc', '#f0a03a', s='#2a6a8a', pattern='stripes')
add_fish('expeditions:fog_flounder', (12, 3, 8), '#a89a84', '#f4ece0', '#8a7c66', s='#e8dcc4', pattern='spots', flat=True)
add_fish('expeditions:spring_minnow', (8, 4, 2), '#9cc8a8', '#f0f8ec', '#7aa88a', s='#3a6a4a', pattern='band')
add_fish('expeditions:jade_loach', (14, 4, 3), '#5aa878', '#dcf0d4', '#3e8a5c', s='#2e5a3e', pattern='spots', whiskers=True)
add_fish('expeditions:lantern_carp', (14, 7, 4), '#f4b83a', '#fff0c4', '#f08a2a', s='#ffffff', pattern='spots', d='#e0962a', whiskers=True)
add_bug('expeditions:pool_crab', crab(), {'a': '#e46a4a', 'b': '#b84a34', 'c': '#f4a07a', 'e': '#2a2230'})
add_bug('expeditions:cave_cricket', hopper(), {'a': '#d8c8b0', 'b': '#b0a088', 'e': '#3a3028'})
add_bug('expeditions:glow_snail', snail(), {'a': '#5ad8c8', 'b': '#c8f0e8', 'c': '#2a8a8a', 'e': '#2a3a3a'})
add_bug('expeditions:dune_beetle', rhino(), {'a': '#d8b878', 'b': '#a88a52', 'c': '#f4e0a8', 'k': '#6a5432'})
add_bug('expeditions:heather_pillbug', pillbug(), {'a': '#a87ab8', 'b': '#7a5294', 'k': '#3a2a42'})
add_bug('expeditions:salt_ant', ant(), {'a': '#f0ece4', 'b': '#a8a096', 'e': '#3a3a3a'})
add_bug('expeditions:moss_snail', snail(), {'a': '#8ab85a', 'b': '#e4d8b8', 'c': '#5a8a3a', 'e': '#2a2a22'})
add_bug('expeditions:azure_ladybug', ladybug(), {'a': '#4a8ae8', 'k': '#1e2a3e', 'e': '#ffffff'})
add_bug('expeditions:emerald_chafer', chafer(), {'a': '#3ac87a', 'b': '#228a52', 'c': '#a8f0c8', 'k': '#1e3a2a', 's': '#f0f8e8'})


# ---------------------------------------------------------------------------------------------
# stage 32: 24 fish and 16 insects, each with its own outline (references: docs/24-species-references.md)

def curve(points):
    """Piecewise-linear curve through (u, value) points."""
    def at(u):
        for (u0, v0), (u1, v1) in zip(points, points[1:]):
            if u <= u1:
                return v0 + (v1 - v0) * max(0.0, (u - u0) / (u1 - u0))
        return points[-1][1]
    return at


class Shape:
    """A fish seen from the side: the back and the belly are curves from the tail (0) to the nose (1),
    the middle of the body is y = 0, z = 0. Fins are the palette's 'f' and 't' (a second colour), so shadows leave them out."""

    def __init__(self, length, back, belly, wide, paint=None, shade=0.45):
        self.g, self.L = Grid(), length
        self.back, self.belly = curve(back), curve(belly)
        for x in range(length):
            u = (x + 0.5) / length
            t, b = self.back(u), self.belly(u)
            w = max(0.5, wide * min(1.0, 0.35 + 0.65 * (t + b) / (max(v for _, v in back) + max(v for _, v in belly))))
            for y in range(-math.ceil(b), math.ceil(t) + 1):
                h = t if y >= 0 else b
                for z in range(-math.ceil(w), math.ceil(w) + 1):
                    if (y / (h + 0.35)) ** 2 + (z / (w + 0.35)) ** 2 > 1:
                        continue
                    r = y / max(0.5, h)
                    c = 'd' if r > shade else ('w' if r < -0.4 else 'b')
                    self.g.set(x, y, z, (paint and paint(x, y, z, u, r)) or c)

    def edge(self, x, up):
        ys = [y for (xx, y, z) in self.g.v if xx == x and z == 0]
        return (max(ys) if up else min(ys)) if ys else 0

    def fin(self, x0, heights, up=True, lean=0.0, c='f'):
        """A fin on the back or under the belly: a height per column, leaning back by `lean` per voxel."""
        base = [self.edge(x0 + i, up) for i in range(len(heights))]
        for i, h in enumerate(heights):
            for k in range(1, h + 1):
                y = base[i] + (k if up else -k)
                out = y - min(base) if up else max(base) - y  # leaning by height, not by column: no gaps
                self.g.set(math.floor(x0 + i - lean * out + 0.5), y, 0, c)
        return self

    def tips(self, c, *columns):
        """Colour the lowest voxel of a column (the white edge of a fin)."""
        for x in columns:
            self.g.set(x, self.edge(x, False), 0, c)
        return self

    def side(self, x, y, n, back=1, drop=0, c='f', tall=1):
        """A pair of fins standing out to the sides."""
        w = max(z for (xx, yy, z) in self.g.v if xx == x and yy == y)
        for i in range(1, n + 1):
            for j in range(tall):
                for s in (-1, 1):
                    self.g.set(x - i * back - j, y - i * drop, s * (w + i), c)
        return self

    def tail(self, length, spread, kind='fork', c='f'):
        for d in range(1, length + 1):
            half = spread * (d / length) ** (0.7 if kind == 'round' else 1)
            if kind == 'round' and d == length:
                half *= 0.6
            for y in range(-round(half), round(half) + 1):
                if kind == 'fork' and d > length / 2 and abs(y) < half * 0.5:
                    continue
                if kind == 'moon' and abs(y) < half - 1.2:
                    continue
                self.g.set(-d, y, 0, c)
        return self

    def eye(self, x, y, c='e'):
        zs = [z for (xx, yy, z) in self.g.v if xx == x and yy == y]
        self.g.set(x, y, min(zs), c)
        self.g.set(x, y, max(zs), c)
        return self

    def put(self, c, *cells):
        for (x, y, z) in cells:
            self.g.set(x, y, z, c)
        return self


def add_shape(name, shape, b, w, f, d, s='#ffffff', **more):
    models.append(model(f'collection:{name}', shape.g, {'b': b, 'w': w, 'f': f, 'd': d, 's': s, 'e': FISH_EYE, **more}))


SLIM = [(0, 0.8), (0.5, 1.6), (0.85, 1.3), (1, 0.5)]

# --- batch 1: rivers ----------------------------------------------------------------------------
add_shape('bleak', Shape(11, SLIM, [(0, 0.7), (0.5, 2.0), (0.85, 1.3), (1, 0.4)], 1, lambda x, y, z, u, r: 's' if y == 0 and u < 0.8 else None)
          .fin(3, [1, 2], lean=0.5).fin(2, [1, 1, 1], up=False).tail(3, 2.6).eye(9, 0), '#cfdbe4', '#fbfdfe', '#b4c0c4', '#6f9a94', s='#eef6fa')
add_shape('ide', Shape(13, [(0, 1), (0.5, 3), (0.85, 1.9), (1, 0.8)], [(0, 1), (0.5, 2.8), (0.85, 1.8), (1, 0.8)], 1.5, lambda x, y, z, u, r: 's' if abs(z) >= 1 and (x + 2 * y) % 4 == 0 and u < 0.78 else None)
          .fin(5, [2, 3, 2], lean=0.4, c='t').fin(2, [1, 2, 1], up=False).fin(7, [1, 2], up=False).tail(3, 3.2, c='t').eye(11, 1), '#c9c096', '#f4f0dc', '#d8705a', '#7c7a50', s='#e6dfba', t='#a08a72')
add_shape('chub', Shape(15, [(0, 1.1), (0.45, 2.2), (0.85, 2.1), (1, 1.3)], [(0, 1.1), (0.5, 2.2), (0.85, 1.9), (1, 1.1)], 2, lambda x, y, z, u, r: 'd' if abs(z) >= 1 and (x + y) % 3 == 0 and r > -0.4 and u < 0.78 else None, shade=0.6)
          .fin(6, [2, 2, 1], lean=0.4, c='t').fin(3, [1, 2, 1], up=False).fin(8, [1, 2], up=False).tail(3, 2.8, c='t').eye(13, 1), '#aab08a', '#f2f0de', '#e0644a', '#6a7458', t='#4c5444')
add_shape('grayling', Shape(14, [(0, 0.9), (0.55, 2.1), (0.85, 1.5), (1, 0.6)], [(0, 0.9), (0.5, 2), (0.85, 1.4), (1, 0.5)], 1.4, lambda x, y, z, u, r: 'k' if r > 0 and u > 0.5 and (x * 3 + y * 5) % 7 == 0 else None)
          .fin(5, [3, 4, 5, 4, 4, 3], lean=0.5).fin(2, [1], c='t').fin(3, [1, 1], up=False).fin(7, [2, 1], up=False, lean=0.4).tail(3, 2.8, c='t').eye(12, 0), '#a9b6bc', '#eef2ee', '#b8506a', '#66727e', k='#38404c', t='#8a7c90')
add_shape('zander', Shape(18, [(0, 1), (0.5, 2), (0.8, 1.6), (1, 0.4)], [(0, 1), (0.5, 1.7), (0.8, 1.4), (1, 0.5)], 1.5, lambda x, y, z, u, r: 's' if x % 4 < 2 and y >= 0 and u < 0.75 else None)
          .fin(9, [2, 3, 3, 3, 2]).fin(4, [2, 2, 2, 1]).fin(4, [1, 2], up=False).fin(11, [1, 1], up=False).tail(3, 2.6).eye(15, 1, 'g'), '#b6b890', '#f3f1e2', '#8a8a66', '#7d8058', s='#5c6044', g='#e8ecc8')
add_shape('burbot', Shape(19, [(0, 0.5), (0.4, 1.2), (0.8, 1.7), (1, 0.6)], [(0, 0.5), (0.4, 1.1), (0.75, 1.8), (1, 0.6)], 2, lambda x, y, z, u, r: 's' if r > -0.5 and h01(x // 2, y, z, 21) < 0.36 else None)
          .fin(1, [1] * 9).fin(1, [1] * 8, up=False).fin(12, [1, 1]).side(13, 0, 2).tail(2, 1.6, 'round').eye(17, 1).put('w', (17, -2, 0), (17, -3, 0)), '#b49a5c', '#efe6c2', '#8c7844', '#8a7442', s='#5c4c2c')
add_shape('gudgeon', Shape(11, [(0, 0.7), (0.55, 1.6), (0.85, 1.3), (1, 0.5)], [(0, 0.6), (0.6, 1.1), (1, 0.6)], 1.4, lambda x, y, z, u, r: 's' if y == 0 and x % 3 == 1 and u < 0.8 else None)
          .fin(5, [2, 2, 1], lean=0.4).side(8, -1, 2).fin(3, [1], up=False).tail(2, 1.9).eye(9, 1).put('w', (10, -1, -1), (10, -1, 1), (10, -2, -1), (10, -2, 1)), '#b4aa8a', '#f1ecdc', '#c8bc98', '#847a5e', s='#4c5a6c')
add_shape('arctic_char', Shape(16, [(0, 1), (0.5, 2.3), (0.85, 1.8), (1, 0.7)], [(0, 1), (0.5, 2.1), (0.85, 1.6), (1, 0.7)], 1.6, lambda x, y, z, u, r: 's' if abs(z) >= 1 and y >= 0 and h01(x, y, 0, 23) < 0.22 and u < 0.8 else None)
          .fin(7, [2, 2, 1], lean=0.4, c='t').fin(3, [1], c='t').fin(4, [1, 2], up=False).fin(9, [1, 2], up=False).tips('i', 5, 10).tail(3, 2.8, c='t').eye(14, 1), '#6f8a86', '#f0683e', '#d85a3c', '#466460', s='#f6dcc4', i='#ffffff', t='#5c6e6a')

# --- batch 2: rivers and ponds --------------------------------------------------------------------
add_shape('rudd', Shape(12, [(0, 1), (0.5, 3.1), (0.85, 1.7), (1, 0.7)], [(0, 1), (0.5, 3), (0.85, 1.7), (1, 0.6)], 1.2, lambda x, y, z, u, r: 's' if abs(z) >= 1 and (x + y) % 3 == 0 and r > -0.4 and u < 0.8 else None)
          .fin(3, [2, 3, 2], lean=0.5).fin(2, [2, 2, 1], up=False).fin(7, [2, 1], up=False, lean=0.4).tail(3, 3.2).eye(10, 1, 'g'), '#dcb45a', '#f8ecc4', '#e8452e', '#8a8242', s='#f0d080', g='#e88a2a')
add_shape('stickleback', Shape(10, [(0, 0.4), (0.3, 0.8), (0.65, 1.6), (1, 0.5)], [(0, 0.4), (0.3, 0.8), (0.7, 1.4), (1, 0.4)], 1, lambda x, y, z, u, r: 's' if x % 2 and y >= 0 and u < 0.7 else None)
          .fin(3, [1], c='t').fin(5, [2], c='t').fin(7, [2], c='t').fin(1, [1, 1]).fin(1, [1, 1], up=False).tail(2, 1.6, 'round').eye(8, 1, 'g'), '#8fb0a0', '#ec5a48', '#c4ccb4', '#4e7a78', s='#5a7f74', t='#e6ead6', g='#3ad0e8')
add_shape('pumpkinseed', Shape(11, [(0, 1.1), (0.3, 3.2), (0.6, 3.9), (0.85, 2.4), (1, 0.8)], [(0, 1.1), (0.3, 3), (0.6, 3.6), (0.85, 2.2), (1, 0.7)], 1.3,
          lambda x, y, z, u, r: 'k' if (x, y) in ((7, 1), (6, 1)) else 'r' if (x, y) == (5, 1) else 's' if (x * 2 + y * 3) % 5 == 0 else 'o' if r < -0.3 else None)
          .fin(3, [2, 2, 2, 2, 1]).fin(2, [2, 2, 1], up=False).fin(7, [1, 2], up=False).side(6, -1, 2).tail(3, 2.8, 'round').eye(9, 1), '#7c9a5c', '#f4b44a', '#a8b45c', '#5a7a52', s='#4cb4d8', o='#f2a23c', k='#26303a', r='#e8402e')
add_shape('grass_carp', Shape(18, [(0, 1.2), (0.45, 2.5), (0.85, 2), (1, 1)], [(0, 1.2), (0.45, 2.5), (0.85, 1.8), (1, 0.8)], 2, lambda x, y, z, u, r: 's' if (x + 2 * y) % 4 == 0 and r > -0.5 and u < 0.8 else None)
          .fin(8, [2, 3, 2], lean=0.4).fin(3, [1, 2], up=False).fin(9, [2, 1], up=False, lean=0.4).side(13, -1, 2).tail(3, 3.4).eye(16, 0), '#b2aa74', '#efeacc', '#5c5a44', '#7c7a4e', s='#7a7248')
add_shape('snakehead', Shape(20, [(0, 1), (0.5, 1.7), (0.8, 1.5), (1, 0.5)], [(0, 1), (0.5, 1.7), (0.85, 1.4), (1, 0.6)], 2, lambda x, y, z, u, r: 's' if r > -0.7 and (x // 3 + (1 if y > 0 else 0)) % 2 == 0 and u < 0.85 else None)
          .fin(2, [2] * 12).fin(2, [1] * 8, up=False).side(14, -1, 2).tail(3, 2.2, 'round').eye(18, 1), '#a08c5e', '#e2d6b2', '#6e6040', '#7a6a44', s='#4a3c28')
add_shape('longnose_gar', Shape(15, [(0, 1), (0.5, 1.4), (0.85, 1.2), (1, 0.6)], [(0, 1), (0.5, 1.4), (0.85, 1.1), (1, 0.5)], 1.4, lambda x, y, z, u, r: 's' if y <= 0 and (x * 5 + y * 3 + z) % 9 == 0 else None)
          .fin(1, [2, 2, 1], lean=0.4).fin(1, [2, 2, 1], up=False, lean=0.4).fin(7, [1], up=False).tail(3, 2.2, 'round').eye(13, 0).put('b', *[(15 + i, 0, 0) for i in range(7)]).put('w', *[(15 + i, -1, 0) for i in range(6)]), '#a4a478', '#efe9d0', '#b88a4c', '#6c7250', s='#3c3c2c')
add_shape('river_lamprey', Shape(21, [(0, 0.5), (0.5, 0.9), (1, 0.8)], [(0, 0.5), (0.5, 0.9), (1, 0.8)], 0.8)
          .fin(1, [1, 1, 2, 2, 1, 1]).fin(9, [1, 1, 1]).tail(1, 1, 'round').eye(19, 0).put('k', *[(x, 0, z) for x in (12, 14, 16) for z in (-1, 1)]).put('r', (21, 0, 0), (21, -1, 0), (21, 1, 0)), '#8c8a66', '#e2dcc0', '#b0a67c', '#54583e', k='#34362a', r='#b8685a')
add_shape('paddlefish', Shape(16, [(0, 0.9), (0.5, 1.9), (0.85, 2), (1, 0.9)], [(0, 0.8), (0.5, 1.8), (0.85, 1.6), (1, 0.5)], 2, lambda x, y, z, u, r: 's' if y > 0 and h01(x, y, z, 29) < 0.14 else None)
          .fin(3, [3, 3, 2], lean=0.6).fin(3, [2, 2], up=False, lean=0.4).fin(7, [1, 1], up=False).side(11, -1, 2).tail(4, 3.6).eye(15, 0).put('d', *[(16 + i, 0, z) for i in range(9) for z in (-1, 0, 1) if not (i in (0, 8) and z)]), '#8794a0', '#e8ecec', '#6c7a88', '#5c6a78', s='#48545f')

# --- batch 3: the sea ------------------------------------------------------------------------------
def seahorse():
    g = Grid()
    for (y, x, r) in [(13, 4, 1.4), (12, 4, 1.5), (11, 3, 1.2), (10, 3, 1.4), (9, 4, 1.8), (8, 4, 2.1), (7, 4, 2.1), (6, 4, 1.8), (5, 3, 1.4), (4, 3, 1.0)]:
        for dx in range(-2, 3):
            for z in range(-1, 2):
                if (dx / (r + 0.3)) ** 2 + (z / 1.4) ** 2 <= 1:
                    g.set(x + dx, y, z, 'w' if dx >= 1 and 5 <= y <= 10 else ('d' if y % 2 else 'b'))
    for (x, y) in [(2, 3), (2, 2), (2, 1), (3, 0), (4, 0), (5, 1), (4, 2)]:  # the curled tail
        g.set(x, y, 0, 'd' if (x + y) % 2 else 'b')
    for x in (6, 7, 8):  # snout
        g.set(x, 12, 0, 'b')
    for (x, y) in [(3, 15), (5, 15), (3, 14), (4, 14), (5, 14)]:  # crown
        g.set(x, y, 0, 'd')
    for y in (7, 8, 9):
        g.set(1, y, 0, 'f')
        g.set(0, y, 0, 'f')
    g.set(5, 13, -1, 'e')
    g.set(5, 13, 1, 'e')
    return g


def sunfish():
    g = Grid()
    for x in range(12):
        for y in range(-5, 6):
            r = math.hypot((x - 5.5) / 6.2, y / 5.2)
            if r <= 1:
                for z in range(-1, 2):
                    if z == 0 or r < 0.82:
                        g.set(x, y, z, 'd' if y > 2 else ('s' if h01(x, y, 0, 31) < 0.13 else ('w' if y < -2 else 'b')))
    for i in range(6):  # the two tall fins at the back end
        for k in range(3 if i < 3 else 2 if i < 5 else 1):
            g.set(2 + k - i // 3, 5 + i, 0, 'f')
            g.set(2 + k - i // 3, -5 - i, 0, 'f')
    for y in range(-4, 5):  # the frill that stands in for a tail
        g.set(-1, y, 0, 'f')
        if y % 2 == 0 and abs(y) < 4:
            g.set(-2, y, 0, 'f')
    for s in (-2, 2):
        g.set(7, 0, s, 'f')
        g.set(6, 1, s, 'f')
    g.set(9, 1, -1, 'e')
    g.set(9, 1, 1, 'e')
    return g


models.append(model('collection:seahorse', seahorse(), {'b': '#d8943e', 'w': '#f2cf86', 'd': '#a8662c', 'f': '#f0d8a0', 'e': FISH_EYE}))
models.append(model('collection:ocean_sunfish', sunfish(), {'b': '#9aa8b4', 'w': '#dfe6ea', 'd': '#667684', 's': '#c8d2d8', 'f': '#74848f', 'e': FISH_EYE}))
add_shape('tub_gurnard', Shape(14, [(0, 0.7), (0.5, 1.6), (0.8, 2.3), (1, 0.7)], [(0, 0.7), (0.5, 1.3), (0.85, 1.4), (1, 0.8)], 1.8)
          .fin(8, [2, 3, 2], lean=0.4).fin(2, [1, 1, 1, 1, 1]).fin(2, [1] * 5, up=False).side(10, -1, 5, back=1, c='p', tall=3).side(9, -1, 5, back=1, c='q', tall=1)
          .put('w', (11, -2, -2), (11, -3, -2), (11, -2, 2), (11, -3, 2)).tail(3, 2.4).eye(11, 2), '#e07a4e', '#fbeadc', '#e8604a', '#b84e36', p='#3c78c8', q='#5cc8d0')
add_shape('garfish', Shape(20, [(0, 0.6), (0.5, 1), (0.9, 0.9), (1, 0.4)], [(0, 0.6), (0.5, 1.1), (0.9, 0.9), (1, 0.5)], 0.9)
          .fin(1, [1, 1, 2, 2], lean=0.3).fin(1, [1, 1, 2, 2], up=False, lean=0.3).tail(3, 2.3).eye(18, 0).put('d', *[(20 + i, 0, 0) for i in range(6)]).put('w', *[(20 + i, -1, 0) for i in range(7)]), '#8cc4c4', '#f6fafa', '#6a9c9e', '#2c7a82')
add_shape('john_dory', Shape(11, [(0, 0.9), (0.3, 3.2), (0.6, 4), (0.85, 2.8), (1, 1)], [(0, 0.9), (0.3, 3), (0.6, 3.9), (0.85, 2.6), (1, 0.8)], 1,
          lambda x, y, z, u, r: 'k' if math.hypot(x - 5, y) < 1.3 else 'i' if math.hypot(x - 5, y) < 2.2 else 's' if (y + x // 4) % 3 == 0 else None)
          .fin(4, [5, 6, 5, 4], lean=0.6).fin(1, [1, 1, 1]).fin(1, [1, 1, 2, 2], up=False).fin(7, [3, 2], up=False, lean=0.5).tail(3, 2, 'round').eye(9, 2), '#b4a24e', '#d8cc8c', '#8c8048', '#7e7238', s='#d6c878', k='#2a2a2a', i='#f0e8c0')
add_shape('lionfish', Shape(11, [(0, 0.9), (0.5, 2.2), (0.8, 2), (1, 0.8)], [(0, 0.9), (0.5, 2), (0.8, 1.7), (1, 0.7)], 1.5, lambda x, y, z, u, r: 's' if x % 2 == 0 else 'b')
          .put('f', *[(x - k // 2, 2 + k, 0) for x in (4, 6, 8) for k in range(1, 6)]).put('s', *[(x - 1, 5, 0) for x in (4, 6, 8)])
          .put('f', *[(7 - i - a, a - 1, s * (2 + i)) for i in range(5) for a in (-1, 1, 3) for s in (-1, 1)]).put('s', *[(5 - a, a - 1, s * 4) for a in (-1, 1, 3) for s in (-1, 1)])
          .fin(2, [2, 2], up=False).fin(1, [2, 2]).tail(3, 2.4, 'round').eye(9, 1).put('b', (9, 3, 1), (9, 3, -1)), '#b4402e', '#fbeadc', '#c8583e', '#8c2e24', s='#fff4e6')
add_shape('blue_tang', Shape(12, [(0, 0.9), (0.3, 2.9), (0.6, 3.3), (0.85, 2.2), (1, 0.8)], [(0, 0.9), (0.3, 2.7), (0.6, 3.1), (0.85, 1.9), (1, 0.6)], 1.1,
          lambda x, y, z, u, r: 'f' if x == 0 else 'b' if (0 < y < 2 and 4 <= x <= 6) else 'k' if (y == 2 and x < 9) or (x in (2, 3) and 0 <= y < 3) or (y == 0 and 3 <= x <= 7) else 'b', shade=2)
          .fin(2, [1] * 8, c='t').fin(2, [1] * 7, up=False, c='t').side(8, -1, 2).tail(3, 2.8).eye(10, 1, 'i'), '#2c62e0', '#4c80f0', '#ffd42e', '#2c62e0', k='#1c1e3a', i='#f4f6ff', t='#1e3ea0')
add_shape('swordfish', Shape(19, [(0, 0.7), (0.5, 2), (0.8, 2.3), (1, 0.6)], [(0, 0.6), (0.5, 1.9), (0.8, 1.9), (1, 0.6)], 2)
          .fin(11, [2, 4, 5, 3], lean=0.7).fin(2, [1]).fin(4, [2, 2], up=False, lean=0.5).side(13, -1, 4).tail(4, 4.4, 'moon').eye(17, 0, 'g').put('d', *[(19 + i, 0, 0) for i in range(9)], *[(19 + i, 0, z) for i in range(3) for z in (-1, 1)]), '#6c7f9c', '#e6ebf0', '#3c4c6a', '#37476a', g='#3a78c0')


# --- batch 4: wings --------------------------------------------------------------------------------
def lepid(fore, hind, paint, body=(1, 8), thick=0, stripes=False, clubs=False):
    """Wings from two ellipses a side (cx, cz, rx, rz, lean: how far they sweep back along z);
    paint(x, |z|, edge, is the cell in the forewing) → palette character."""
    g = Grid()
    inside = lambda w, x, z: ((x + 0.5 - w[0] + w[4] * (z + 0.5)) / w[2]) ** 2 + ((z + 0.5 - w[1]) / w[3]) ** 2 <= 1
    cells = {(x, z): inside(fore, x, z) for x in range(-8, 14) for z in range(1, 11) if inside(fore, x, z) or inside(hind, x, z)}
    for (x, z), front in cells.items():
        edge = any((x + dx, z + dz) not in cells and z + dz != 0 for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        for s in (-1, 1):
            g.set(x, 2 if z >= 4 else 1, s * z, paint(x, z, edge, front))
    for x in range(*body):
        c = 'y' if stripes and x % 2 == 0 and x < body[1] - 3 else 'k'
        g.set(x, 1, 0, c)
        for k in range(1, thick + 1):
            g.set(x, 1 + k, 0, c)
    head = body[1]
    g.set(head, 2, 0, 'k')
    for s in (-1, 1):
        g.set(head + 1, 3, s, 'k')
        if clubs:
            g.set(head + 2, 4, s * 2, 'k')
    return g


def put_all(g, c, *cells):
    for cell in cells:
        g.set(*cell, c)
    return g


FORE, HIND = (6.0, 4.0, 2.5, 4.0, 0), (2.4, 3.2, 2.5, 3.0, 0)
LEPID = set('abcorsuw')

add_bug('red_admiral', lepid(FORE, HIND, lambda x, z, edge, front: ('w' if z >= 6 and x >= 6 else 'r' if abs(x - 10 + z) <= 1 and 2 <= z <= 6 else 'a') if front else ('r' if edge and x <= 2 else 'a')),
        {'a': '#342a2e', 'r': '#f4622c', 'w': '#ffffff', 'k': '#4a3c38'}, wings=LEPID)
add_bug('mourning_cloak', lepid(FORE, HIND, lambda x, z, edge, front: 'b' if edge and (z >= 5 or x <= 1) else 'u' if (z in (5, 6) or x == 1) and (x + z) % 2 else 'a'),
        {'a': '#6e2430', 'b': '#f8e8b0', 'u': '#5a8cf0', 'k': '#3e2428'}, wings=LEPID)
add_bug('apollo', lepid((6.2, 4.4, 2.5, 4.4, 0), (2.2, 3.4, 2.6, 3.3, 0), lambda x, z, edge, front: ('s' if (x, z) in ((7, 3), (6, 3), (7, 5), (6, 6)) else 'b' if z >= 7 else 'a') if front else ('r' if (x, z) in ((2, 4), (1, 4), (2, 5), (1, 5)) else 's' if (x, z) in ((3, 4), (0, 4), (3, 2)) else 'a')),
        {'a': '#fbfbf2', 'b': '#c4ccd0', 's': '#2e3036', 'r': '#f0382e', 'k': '#6a6660'}, wings=LEPID)
add_bug('orange_tip', lepid((5.8, 3.6, 2.4, 3.6, 0), (2.5, 2.9, 2.3, 2.7, 0), lambda x, z, edge, front: ('s' if edge and z >= 6 else 'o' if z >= 4 else 'a') if front else ('b' if edge else 'a')),
        {'a': '#ffffff', 'b': '#dfe8cc', 'o': '#ff9420', 's': '#5a4a44', 'k': '#5a5c60'}, wings=LEPID)
add_bug('six_spot_burnet', lepid((5.0, 3.6, 1.9, 3.6, 0.75), (2.4, 2.2, 1.6, 2.1, 0.5), lambda x, z, edge, front: ('r' if z % 2 == 0 and not edge else 'a') if front else 'r', thick=1, clubs=True),
        {'a': '#1f4a48', 'r': '#ee2c34', 'k': '#20282e'}, wings=LEPID)
deaths_head = lepid((6.2, 5.2, 2.2, 5.2, 0.35), (2.4, 3.2, 2.0, 3.0, 0.2), lambda x, z, edge, front: ('b' if h01(x, 0, z, 37) < 0.3 else 'a') if front else ('a' if z == 3 or (edge and z >= 5) else 'o'), body=(-2, 8), thick=2, stripes=True)
add_bug('deaths_head_moth', put_all(deaths_head, 'y', (5, 3, 0), (6, 3, 0), (6, 4, 0)), {'a': '#40302a', 'b': '#8a6a48', 'o': '#f2b434', 'y': '#f4d070', 'k': '#342a28'}, wings=LEPID)


def lacewing(long=9, spots=False, abdomen=8):
    """Slim body, two pairs of long oval wings meeting over the back, long feelers."""
    g = Grid()
    for x in range(-abdomen + 5, 7):
        g.set(x, 1, 0, 'b' if x % 3 == 0 else 'a')
    g.set(5, 2, 0, 'a')
    g.set(7, 1, 0, 'a')
    for s in (-1, 1):
        g.set(7, 2, s, 'e')
        for i in range(1, 4 if spots else 5):
            g.set(7 + i, 2 + i // 3, s * (1 + i // 2), 'b')
        if spots:
            g.set(11, 3, s * 3, 'a')
        for (x0, lean) in ((5, 0.35), (3, 0.7)):
            for z in range(1, long):
                half = 1.1 * math.sin(math.pi * min(1, (z + 1) / long)) + 0.3
                for x in range(-9, 8):
                    if abs(x - x0 + z * lean) <= half:
                        g.set(x, 3 if x0 == 5 else 2, s * z, 's' if spots and (x * 3 + z * 2) % 7 == 0 else 'g')
    return g


def hoverfly():
    """One pair of wings, a flat banded abdomen, big red-brown eyes."""
    g = Grid()
    for x in range(0, 6):
        for z in (-1, 0, 1):
            if x == 0 and z:
                continue
            g.set(x, 1, z, 'k' if x % 2 == 0 else 'a')
            if 1 <= x <= 4 and z == 0:
                g.set(x, 2, z, 'k' if x % 2 == 0 else 'a')
    ellipsoid(g, 7, 2, 0.5, 1.4, 1.3, 1.4, 'b')
    for z in (-1, 0, 1):
        g.set(8, 2, z, 'e' if z else 'a')
        g.set(8, 1, z, 'e' if z else 'a')
    for s in (-1, 1):
        for z in range(1, 6):
            for x in range(6 - z // 2 - (1 if 2 <= z <= 4 else 0), 7 - z // 2):
                g.set(x, 3, s * z, 'g')
    return g


add_bug('lacewing', lacewing(), {'a': '#9ee86a', 'b': '#7cc850', 'e': '#f4c83a', 'g': '#e4fbe0'}, wings=set('g'))
add_bug('hoverfly', hoverfly(), {'a': '#ffb936', 'k': '#3a2e2a', 'b': '#8a7440', 'e': '#8c3226', 'g': '#eef4fa'}, wings=WINGS['glass'])
add_bug('antlion', lacewing(long=10, spots=True, abdomen=10), {'a': '#8a7c6c', 'b': '#5c5048', 'e': '#2c2626', 'g': '#f0ece0', 's': '#8a7460'}, wings=set('gs'))


# --- batch 5: shells, legs and feelers ---------------------------------------------------------------
def beetle(L, T, H, paint, head=2, legs=2, leg='l', feelers=3):
    """A shell (paint(x, y, z from the middle)), a head, six legs reaching `legs` out, feelers."""
    g = Grid()
    ellipsoid(g, L / 2, 1, 0.5, L / 2, H, T / 2, lambda x, y, z: paint(x, y, z), only_top=True)
    top = max(1, int(H * 0.5))
    ellipsoid(g, L + head / 2 - 0.3, 1.5, 0.5, head / 2 + 0.6, 1.1, T / 4 + 0.6, 'b')
    for s in (-1, 1):
        g.set(L + head - 1, 1 + top // 2, s, 'e')
        for (x, lean) in ((int(L * 0.25), -1), (int(L * 0.55), 0), (int(L * 0.85), 1)):
            edge = max([abs(z) for (xx, y, z) in g.v if xx == x and z * s >= 0] or [1])
            for i in range(1, legs + 1):
                g.set(x + lean * (i // 2), 1 if i == 1 else 0, s * (edge + i), leg)
        for i in range(feelers):
            g.set(L + head + i, 2 + i // 2, s * (1 + i // 2), leg)
    return g


def rosalia():
    g = beetle(10, 4, 2.4, lambda x, y, z: 'k' if x in (2, 3, 6, 7) and abs(z) <= 1 or x == 9 else 'a', legs=3, feelers=0)
    for s in (-1, 1):  # feelers longer than the body, banded, swept back
        for i, (x, y, z) in enumerate([(12, 2, 2), (12, 3, 3), (11, 3, 4), (10, 3, 5), (9, 3, 5), (8, 3, 6), (7, 3, 6), (6, 3, 6), (5, 3, 7), (4, 3, 7), (3, 3, 7), (2, 3, 7)]):
            g.set(x, y, s * z, 'k' if i % 3 == 2 else 'a')
    return g


def earwig():
    g = Grid()
    for x in range(0, 11):
        for z in (-1, 0, 1):
            if x in (0, 10) and z:
                continue
            g.set(x, 1, z, 'b' if x < 5 and x % 2 else ('c' if 6 <= x <= 8 else 'a'))
            if 2 <= x <= 8 and z == 0:
                g.set(x, 2, z, 'a')
    for s in (-1, 1):
        for (x, z) in [(-1, 1), (-2, 2), (-3, 2), (-4, 1)]:  # the pincers
            g.set(x, 1, s * z, 'p')
        g.set(10, 2, s, 'e')
        for i in range(1, 5):
            g.set(10 + i, 1 + i // 2, s * (1 + i // 3), 'c')
        for x in (5, 7, 9):
            g.set(x, 1, s * 2, 'c')
            g.set(x, 0, s * 3, 'c')
    return g


def stick():
    g = Grid()
    for x in range(0, 18):
        g.set(x, 2, 0, 'b' if x % 5 == 0 else 'a')
    g.set(18, 3, 0, 'a')
    for s in (-1, 1):
        g.set(18, 3, s, 'e')
        for (x, lean) in ((6, -1), (11, -1), (16, 1)):
            for i in range(1, 6):
                g.set(x + lean * (i // 2), (2, 3, 2, 1, 0)[i - 1], s * i, 'b')
        g.set(19, 4, s, 'b')
        g.set(20, 4, s, 'b')
    return g


def diver():
    g = beetle(10, 7, 3, lambda x, y, z: 'c' if abs(z) >= 3 or y <= 1 and abs(z) >= 2 else 'a', head=2, legs=0, feelers=2)
    for s in (-1, 1):  # the hind legs are oars
        for i in range(1, 6):
            g.set(4 - i // 2, 1, s * (3 + i), 'l')
            if i >= 3:
                g.set(3 - i // 2, 1, s * (3 + i), 'l')
        for (x, z) in ((7, 3), (8, 4), (9, 5)):
            g.set(x, 1, s * z, 'l')
    return g


add_bug('rosalia_longicorn', rosalia(), {'a': '#8cb4d8', 'b': '#6c94bc', 'k': '#20242e', 'e': '#20242e', 'l': '#7aa2c8'})
add_bug('golden_ground_beetle', beetle(10, 5, 3, lambda x, y, z: 'd' if abs(z) == 1 and x < 8 else 'c' if x >= 8 else 'a', legs=3), {'a': '#5cc83e', 'd': '#2e8a34', 'c': '#d89a3a', 'b': '#b8803a', 'e': '#2a2a22', 'l': '#e0683a'})
add_bug('tiger_beetle', put_all(beetle(8, 5, 2.4, lambda x, y, z: 's' if (x, abs(z)) in ((2, 1), (4, 2), (6, 2), (1, 1)) else 'a', head=3, legs=4), 'j', (12, 1, -1), (12, 1, 1), (12, 1, 0)), {'a': '#2eb858', 's': '#fff6d8', 'b': '#2a9a5c', 'e': '#2c2424', 'l': '#c0643c', 'j': '#f4ead0'})
add_bug('dor_beetle', beetle(8, 7, 4, lambda x, y, z: 'c' if h01(x, y, z, 41) < 0.12 else 'd' if z % 2 and x < 6 else 'a', legs=2, feelers=1), {'a': '#2b2e40', 'd': '#1d1f2c', 'c': '#5a64a8', 'b': '#242634', 'e': '#12131c', 'l': '#2e2c44'})
add_bug('earwig', earwig(), {'a': '#8c4a28', 'b': '#6a341e', 'c': '#d8a04e', 'p': '#c4742e', 'e': '#2a1c16'})
add_bug('stick_insect', stick(), {'a': '#9cc468', 'b': '#78a04a', 'e': '#3a4424'})
add_bug('diving_beetle', diver(), {'a': '#3e4a32', 'c': '#e8c04a', 'b': '#36402c', 'e': '#1c2018', 'l': '#b88c3a'})


# --- batch 6: the insect benchmark (HEY-97 pilot): one butterfly, one beetle, one dragonfly --------------
# Rules these three follow (docs/11-wildlife-vertical-slice.md, «Эталон насекомого»): a 1/24-block grid,
# three body segments, eyes and feelers, legs only where they show, wings shaped and painted per species,
# every pattern mirrored across the body line (z = 0).
FINE = 1 / 24
CRISP = {'subdiv': 2, 'smooth': 1, 'iso': 0.38}


def in_poly(poly, px, pz):
    inside = False
    for i in range(len(poly)):
        (x1, z1), (x2, z2) = poly[i], poly[(i + 1) % len(poly)]
        if (z1 > pz) != (z2 > pz) and px < x1 + (pz - z1) / (z2 - z1) * (x2 - x1):
            inside = not inside
    return inside


def mirror(g, x, y, z, c):
    g.set(x, y, z, c)
    g.set(x, y, -z, c)


def swallowtail():
    """Triangular forewings with dark bars, scalloped hindwings with a blue band, a red spot and tails."""
    g = Grid()
    fore = [(11.2, 0), (14.2, 10.4), (13.2, 12.2), (11.0, 12.0), (7.6, 8.2), (7.6, 0)]
    hind = [(8.4, 0), (8.4, 7.2), (6.0, 8.6), (3.2, 7.4), (2.0, 4.6), (3.2, 1.6), (5.0, 0)]
    cells = {}
    for x in range(-2, 16):
        for z in range(1, 13):
            f, h = in_poly(fore, x + 0.5, z + 0.5), in_poly(hind, x + 0.5, z + 0.5)
            if f or h:
                cells[(x, z)] = f
    for tail in ((2, 5), (1, 5), (0, 5), (-1, 5)):
        cells[tail] = False
    out = lambda x, z: z >= 1 and (x, z) not in cells
    for (x, z), front in cells.items():
        edge = any(out(x + dx, z + dz) for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        near = any(out(x + dx, z + dz) for dx in range(-2, 3) for dz in range(-2, 3) if abs(dx) + abs(dz) <= 2)
        if front:
            lead = out(x + 1, z) or out(x + 2, z)  # along the leading edge
            c = 'b' if edge else 'b' if lead and z in (3, 6, 9) else 'c' if near and not lead and (x + z) % 2 else 'b' if near and not lead else 'a'
            if z == 1 and x <= 9:
                c = 'b'  # the dusky wing base
        else:
            rear = x <= 5
            c = 'b' if edge else 'r' if (x, z) in ((4, 1), (4, 2), (5, 1)) else 'u' if near and rear else 'b' if near else 'a'
            if x <= 2 and z >= 5 and (x, z) not in ((2, 6),):
                c = 'b'  # the tails
        mirror(g, x, 2, z, c)
    # the body rides on the wings: ringed abdomen, furry thorax a voxel wider, head with eyes, clubbed feelers
    for x in range(1, 8):
        g.set(x, 2, 0, 'k')
        g.set(x, 3, 0, 'y' if x % 2 == 0 and x < 7 else 'k')
    for x in range(8, 11):
        g.set(x, 2, 0, 'k')
        g.set(x, 3, 0, 'f')
        mirror(g, x, 3, 1, 'y' if x < 10 else 'k')
    g.set(11, 2, 0, 'k')
    g.set(11, 3, 0, 'k')
    mirror(g, 11, 3, 1, 'e')
    for cell in ((12, 3, 1), (13, 3, 1), (14, 3, 2)):
        mirror(g, *cell, 'k')
    return g


def ladybug7():
    """A round red shell with seven mirrored spots, a narrow black shield with two pale marks, a small head, six legs."""
    g = Grid()
    spots = {(7, 0), (8, 0), (6, 2), (6, 3), (7, 2), (3, 1), (4, 1), (3, 2), (4, 2), (1, 2), (1, 3), (0, 2)}  # (x, |z|) columns
    ellipsoid(g, 4.4, 1.5, 0.5, 4.5, 3.7, 4.4, lambda x, y, z: 'k' if (x, abs(z)) in spots else 'd' if z == 0 else 'a', only_top=True)
    for z in range(-2, 3):
        for y in (1, 2, 3):
            if abs(z) == 2 and y == 3:
                continue
            g.set(9, y, z, 'w' if abs(z) == 2 and y == 2 else 'k')
    for z in (-1, 0, 1):
        g.set(10, 1, z, 'k')
        g.set(10, 2, z, 'w' if z else 'k')
    mirror(g, 11, 2, 1, 'l')
    for x, reach in ((1, 5), (4, 5), (7, 4)):  # legs: out from under the rim, then down to the foot
        mirror(g, x, 1, reach, 'l')
        mirror(g, x, 0, reach, 'l')
        mirror(g, x + (1 if x == 7 else -1 if x == 1 else 0), 0, reach + 1, 'l')
    return g


def darter():
    """A long ringed abdomen, a stout thorax, a head that is mostly eyes, two pairs of narrow veined wings."""
    g = Grid()
    for x in range(-2, 12):
        ring = x % 3 == 0
        g.set(x, 2, 0, 'b' if ring else 'a')
        if x >= 7:
            g.set(x, 1, 0, 'b' if ring else 'w')
    for x in range(12, 16):  # thorax: three wide, dark saddle on top
        for z in (-1, 0, 1):
            for y in (1, 2, 3):
                if abs(z) == 1 and y == 3 and x in (12, 15):
                    continue
                g.set(x, y, z, 'b' if y == 3 and z == 0 else 'w' if y == 1 else 'a')
    for y in (1, 2):  # head: a pale face between two big eyes that meet on top
        g.set(16, y, 0, 'a')
        g.set(17, y, 0, 'w')
    for x in (16, 17):
        for y in (2, 3):
            mirror(g, x, y, 1, 'e')
    mirror(g, 16, 2, 2, 'e')
    g.set(16, 3, 0, 'e')
    for x in (13, 14, 15):  # legs held in a basket under the thorax
        mirror(g, x + 1, 0, 1, 'l')
    # wings: the fore pair swept forward, the hind pair broader at the root; a darker leading vein and a mark near each tip
    for z in range(2, 11):
        for x, lead, root in ((14, 15, None), (11, 12, 10)):
            if z < 10:
                mirror(g, x, 3, z, 'g')
            mirror(g, lead, 3, z, 'p' if z == 8 else 'v')
            if root is not None and 3 <= z <= 6:
                mirror(g, root, 3, z, 'g')
    return g


add_bug('swallowtail', swallowtail(), {'a': '#ffe45c', 'b': '#2e2a36', 'c': '#fff3a8', 'u': '#4f8ff2', 'r': '#f2553e', 'k': '#2c2832', 'y': '#f0cc4a', 'f': '#4a4038', 'e': '#7a4030'},
        wings=set('abcur'), scale=FINE, rounding=CRISP)
add_bug('ladybug', ladybug7(), {'a': '#f23c34', 'd': '#c92a2a', 'k': '#2a2228', 'w': '#fff6e8', 'l': '#3a2e30'},
        scale=FINE, rounding=CRISP, gloss={'a': 0.7, 'd': 0.7, 'k': 0.6})
add_bug('dragonfly', darter(), {'a': '#3cc2ea', 'b': '#1f6f9e', 'w': '#b8ecf6', 'e': '#1d8a74', 'l': '#22323e', 'g': '#e2f4fc', 'v': '#b4d8ec', 'p': '#4a6076'},
        wings=set('gvp'), scale=FINE, rounding=CRISP, gloss={'e': 0.8})


def dump(ms):
    lines = ['// Generated by tools/models/collection.py — edit the generator, not this file.', '[']
    for m in ms:
        lines.append('  {')
        lines.append(f"    id: '{m['id']}',")
        lines.append(f"    scale: {m['scale']},")
        lines.append(f"    palette: {json.dumps(m['palette'])},")
        if 'round' in m:
            lines.append(f"    round: {json.dumps(m['round'])},")
        if 'gloss' in m:
            lines.append(f"    gloss: {json.dumps(m['gloss'])},")
        lines.append('    layers: [')
        for layer in m['layers']:
            lines.append('      [' + ', '.join(f"'{r}'" for r in layer) + '],')
        lines.append('    ],')
        lines.append('  },')
    lines.append(']')
    return '\n'.join(lines) + '\n'


os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'w') as f:
    f.write(dump(models))
RIGS = os.path.join(ROOT, 'content', 'collection', 'rigs.json5')
with open(RIGS, 'w') as f:
    f.write('// Generated by tools/models/collection.py — winged bugs: body + wings that flap (hinge on the body line).\n[\n')
    for r in rigs:
        f.write(f"  {{ id: '{r['id']}', scale: {r['scale']}, parts: [\n")
        for p in r['parts']:
            f.write(f"    {{ name: '{p['name']}', model: '{p['model']}', pivot: {json.dumps(p['pivot'])}, at: {json.dumps(p['at'])} }},\n")
        f.write('  ] },\n')
    f.write(']\n')
print(f'{len(models)} models → {os.path.relpath(OUT, ROOT)}, {len(rigs)} rigs → {os.path.relpath(RIGS, ROOT)}')
for m in models:
    L = m['layers']
    print(f"  {m['id']:36} {len(L[0][0])}×{len(L)}×{len(L[0])}")
