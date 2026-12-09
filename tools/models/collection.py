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


def add_bug(name, g, pal, wings=None, glossy=True):
    """wings: a set of palette chars that make the wings — then also emit body/wing parts and a rig
    so the bugs plugin can flap them (hinge along the body line z = 0)."""
    mid = name if ':' in name else f'collection:{name}'
    extra = {'round': {'subdiv': 1, 'smooth': 2, 'iso': 0.44}}
    if glossy:
        extra['gloss'] = {k: (0.55 if k in ('g', 'c', 'e', 'y') else 0.36) for k in pal}
    models.append({**model(mid, g, pal), **extra})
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
        models.append({**model(part_id, pg, pal), **extra})
        rig_parts.append({'name': pname, 'model': part_id, 'pivot': pivot, 'at': at})
    rigs.append({'id': mid, 'scale': 0.0625, 'parts': rig_parts})

add_bug('cabbage_white', butterfly(), {'a': '#fffef6', 'b': '#e8f0d8', 'c': '#54687a', 'k': '#5a5058'}, wings=WINGS['butterfly'])
add_bug('peacock_eye', butterfly(eyespot=True), {'a': '#e85242', 'b': '#6e2e36', 'c': '#5ea4f5', 'e': '#ffe88a', 'k': '#48343a'}, wings=WINGS['butterfly'])
add_bug('moth', butterfly(moth=True), {'a': '#e4cfb4', 'b': '#b49272', 'c': '#f2b880', 'k': '#7a6250'}, wings=WINGS['butterfly'])
add_bug('winter_moth', butterfly(moth=True), {'a': '#f4f8ff', 'b': '#c2d8f0', 'c': '#94b8e4', 'k': '#7c8ca4'}, wings=WINGS['butterfly'])
add_bug('bumblebee', bee(), {'a': '#ffda42', 'k': '#463834', 'g': '#f0f8ff'}, wings=WINGS['glass'])
add_bug('ladybug', ladybug(), {'a': '#f54842', 'k': '#382c32', 'e': '#ffffff'})
add_bug('dragonfly', dragonfly(), {'a': '#42c4e8', 'b': '#2e88b8', 'e': '#2a4a6a', 'g': '#e8f8ff'}, wings=WINGS['glass'])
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
add_bug('swallowtail', butterfly(eyespot=True), {'a': '#ffe86e', 'b': '#383440', 'c': '#64a8f8', 'e': '#f46c54', 'k': '#3c343e'}, wings=WINGS['butterfly'])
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
