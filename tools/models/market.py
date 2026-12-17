#!/usr/bin/env python3
"""
What dresses Тоша's shop: crates of produce, bread, jars, cheeses, cabinets, flowers… Smooth little meshes with
the colours in their vertices, made from a few shapes (bevelled boxes, turned profiles, tubes).
Writes content/shop/models/market.glb (a node a thing); shop.py writes their entries in content/shop/models.json5.
Blocks: x across, y up from what it stands on, z out of the wall (or to the front). Run by shop.py.
"""
import json
import math
import os
import random
import struct

M = {}  # name → Mesh
BRIGHT = 4  # the brightest a colour can be (linear); models.json5 says so to the game


def lin(hexa):
    out = []
    for i in (1, 3, 5):
        c = int(hexa[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


def mix(a, b, t):
    return [p + (q - p) * t for p, q in zip(a, b)]


class Mesh:
    def __init__(self, name):
        self.p, self.n, self.c, self.i = [], [], [], []
        self.r = random.Random(name)
        self.gain = 1.0  # things kept in the shade under a counter are painted lighter
        self.stack = [(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0)]
        M[name] = self

    # --- where the next shapes go: within `with m.at(...)`
    def at(self, x=0, y=0, z=0, rx=0, ry=0, rz=0, s=1):
        return At(self, x, y, z, rx, ry, rz, s)

    def vert(self, p, n, c):
        m = self.stack[-1]
        x, y, z = p
        a, b, d = n
        q = (m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11])
        w = (m[0] * a + m[1] * b + m[2] * d, m[4] * a + m[5] * b + m[6] * d, m[8] * a + m[9] * b + m[10] * d)
        k = math.sqrt(sum(v * v for v in w)) or 1
        w = tuple(v / k for v in w)
        dark = 0.8 + 0.2 * (w[1] * 0.5 + 0.5)  # what looks down is in its own shade
        self.p.append(q)
        self.n.append(w)
        self.c.append(tuple(v * dark for v in c))
        return len(self.p) - 1

    def tone(self, c, by=0.1):
        """The colour (hex or linear), a little lighter or darker by chance."""
        c = lin(c) if isinstance(c, str) else c
        k = (1 + self.r.uniform(-by, by)) * self.gain
        return [v * k for v in c]

    def quad(self, a, b, c, d, n, col):
        i = [self.vert(v, n, col) for v in (a, b, c, d)]
        self.i += [i[0], i[1], i[2], i[0], i[2], i[3]]

    def box(self, x0, x1, y0, y1, z0, z1, col, bevel=0.0, by=0.08, faces='xXyYzZ'):
        """A box; `bevel`: its edges are cut off so much (and catch the light). `faces`: those drawn (no bevel)."""
        c = self.tone(col, by)
        e = [(x0, x1), (y0, y1), (z0, z1)]
        if not bevel:
            for k, name in enumerate('xyz'):
                for side in (0, 1):
                    if (name if side == 0 else name.upper()) not in faces:
                        continue
                    u, v = (k + 1) % 3, (k + 2) % 3
                    pts = []
                    for a, b in ((0, 0), (1, 0), (1, 1), (0, 1)):
                        q = [0, 0, 0]
                        q[k], q[u], q[v] = e[k][side], e[u][a], e[v][b]
                        pts.append(tuple(q))
                    n = [0, 0, 0]
                    n[k] = 1 if side else -1
                    self.quad(*(pts if side else pts[::-1]), tuple(n), c)
            return
        b = min(bevel, (x1 - x0) / 2.01, (y1 - y0) / 2.01, (z1 - z0) / 2.01)
        light = [v * 1.18 for v in c]
        for k in range(3):
            u, v = (k + 1) % 3, (k + 2) % 3
            for side in (0, 1):
                pts = []
                for a, d in ((0, 0), (1, 0), (1, 1), (0, 1)):
                    q = [0, 0, 0]
                    q[k] = e[k][side]
                    q[u] = e[u][a] + (b if a == 0 else -b)
                    q[v] = e[v][d] + (b if d == 0 else -b)
                    pts.append(tuple(q))
                n = [0, 0, 0]
                n[k] = 1 if side else -1
                self.quad(*(pts if side else pts[::-1]), tuple(n), c)
            # the four edges along k
            for su in (0, 1):
                for sv in (0, 1):
                    def pt(end, first):
                        q = [0, 0, 0]
                        q[k] = e[k][end] + (b if end == 0 else -b)
                        q[u] = e[u][su] + (0 if first else (b if su == 0 else -b))
                        q[v] = e[v][sv] + ((b if sv == 0 else -b) if first else 0)
                        return tuple(q)
                    n = [0, 0, 0]
                    n[u], n[v] = (1 if su else -1) * 0.707, (1 if sv else -1) * 0.707
                    self.quad(pt(0, True), pt(1, True), pt(1, False), pt(0, False), tuple(n), light)

    def lathe(self, prof, seg=8, col='#ffffff', cap=True, sx=1.0, sz=1.0, by=0.05, smooth=True):
        """Turned round y: prof = [(radius, y[, colour])…] from the bottom up. Two rows at one height make a sharp edge."""
        base = self.tone(col, by)
        rows = []
        for j, q in enumerate(prof):
            r, y = q[0], q[1]
            c = self.tone(q[2], 0.02) if len(q) > 2 else base
            lo, hi = prof[max(0, j - 1)], prof[min(len(prof) - 1, j + 1)]
            dr, dy = hi[0] - lo[0], hi[1] - lo[1]
            ny, nr = (-dr, dy) if (dr or dy) else (0, 1)
            row = []
            for i in range(seg + 1):
                a = i / seg * math.tau
                row.append(self.vert((math.cos(a) * r * sx, y, math.sin(a) * r * sz), (math.cos(a) * nr, ny, math.sin(a) * nr), c))
            rows.append(row)
        for a, b in zip(rows, rows[1:]):
            for i in range(seg):
                self.i += [a[i], b[i], b[i + 1], a[i], b[i + 1], a[i + 1]]
        if cap and prof[-1][0] > 0.001:
            c = self.tone(prof[-1][2], 0) if len(prof[-1]) > 2 else base
            y = prof[-1][1]
            mid = self.vert((0, y, 0), (0, 1, 0), c)
            ring = [self.vert((math.cos(i / seg * math.tau) * prof[-1][0] * sx, y, math.sin(i / seg * math.tau) * prof[-1][0] * sz), (0, 1, 0), c) for i in range(seg + 1)]
            for i in range(seg):
                self.i += [mid, ring[i + 1], ring[i]]

    def ball(self, x, y, z, r, col, sy=1.0, sx=1.0, sz=1.0, seg=7, rings=4, top=None, by=0.1):
        """A ball (or an egg); `top`: the colour it goes over to at the top."""
        a = self.tone(col, by)
        b = self.tone(top, by) if top else [v * 1.12 for v in a]
        with self.at(x, y, z, ry=self.r.uniform(0, 360)):
            prof = []
            for j in range(rings + 1):
                t = j / rings * math.pi
                prof.append((max(0.0005, math.sin(t) * r), -math.cos(t) * r * sy, mix(a, b, j / rings)))
            self.lathe(prof, seg, a, cap=False, sx=sx, sz=sz)

    def tube(self, pts, r, col, seg=5, ends=1.0, by=0.08, r2=None):
        """Along points; `ends`: how thick the two ends are (a share of r); `r2`: another thickness at the last one."""
        c = self.tone(col, by)
        rows = []
        n = len(pts)
        for j, p in enumerate(pts):
            q0, q1 = pts[max(0, j - 1)], pts[min(n - 1, j + 1)]
            d = [b - a for a, b in zip(q0, q1)]
            k = math.sqrt(sum(v * v for v in d)) or 1
            d = [v / k for v in d]
            up = (0, 0, 1) if abs(d[1]) > 0.9 else (0, 1, 0)
            u = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]]
            k = math.sqrt(sum(v * v for v in u)) or 1
            u = [v / k for v in u]
            w = [u[1] * d[2] - u[2] * d[1], u[2] * d[0] - u[0] * d[2], u[0] * d[1] - u[1] * d[0]]
            t = j / max(1, n - 1)
            rad = (r if r2 is None else r + (r2 - r) * t) * (ends if j in (0, n - 1) else 1)
            row = []
            for i in range(seg + 1):
                a = i / seg * math.tau
                nn = [u[m] * math.cos(a) + w[m] * math.sin(a) for m in range(3)]
                row.append(self.vert(tuple(p[m] + nn[m] * rad for m in range(3)), tuple(nn), c))
            rows.append(row)
        for a, b in zip(rows, rows[1:]):
            for i in range(seg):
                self.i += [a[i], b[i + 1], b[i], a[i], a[i + 1], b[i + 1]]

    def leaf(self, x, y, z, long, wide, col, lean=45, yaw=None, by=0.12, droop=0.35):
        """A leaf: two folded faces, rising at `lean` degrees and bending over."""
        yaw = self.r.uniform(0, 360) if yaw is None else yaw
        c = self.tone(col, by)
        d = [v * 0.78 for v in c]
        t = math.radians(lean)
        with self.at(x, y, z, ry=yaw):
            mid = (math.cos(t) * long * 0.5, math.sin(t) * long * 0.5)
            end = (math.cos(t) * long, math.sin(t) * long * (1 - droop))
            n = (-math.sin(t), math.cos(t), 0)
            for s in (-1, 1):
                i = [
                    self.vert((0, 0, 0), n, d),
                    self.vert((mid[0], mid[1] + wide * 0.12, s * wide / 2), (n[0], n[1], s * 0.4), c),
                    self.vert((end[0], end[1], 0), n, c),
                    self.vert((mid[0], mid[1], 0), n, d),
                ]
                self.i += [i[0], i[1], i[3], i[3], i[1], i[2]]


class At:
    def __init__(self, m, x, y, z, rx, ry, rz, s):
        a, b, c = (math.radians(v) for v in (rx, ry, rz))
        ca, sa, cb, sb, cc, sc = math.cos(a), math.sin(a), math.cos(b), math.sin(b), math.cos(c), math.sin(c)
        # ry · rx · rz
        r = [
            [cb * cc + sb * sa * sc, -cb * sc + sb * sa * cc, sb * ca],
            [ca * sc, ca * cc, -sa],
            [-sb * cc + cb * sa * sc, sb * sc + cb * sa * cc, cb * ca],
        ]
        self.m = m
        self.t = (r[0][0] * s, r[0][1] * s, r[0][2] * s, x, r[1][0] * s, r[1][1] * s, r[1][2] * s, y, r[2][0] * s, r[2][1] * s, r[2][2] * s, z)

    def __enter__(self):
        o, t = self.m.stack[-1], self.t
        out = []
        for i in range(3):
            for j in range(4):
                v = sum(o[i * 4 + k] * t[k * 4 + j] for k in range(3))
                out.append(v + (o[i * 4 + 3] if j == 3 else 0))
        self.m.stack.append(tuple(out))

    def __exit__(self, *_):
        self.m.stack.pop()


# --- colours ---------------------------------------------------------------------------------------------
OAK, OAK2, DARK, PALE = '#be8850', '#a97443', '#7e5634', '#d8aa74'
IRON, BRASS, ZINC = '#3d342e', '#c9973f', '#9fabae'
WICK, WICK2 = '#c08a4c', '#a06f38'
LINEN, KRAFT, PAPER, SLATE, CHALK = '#efe4cc', '#c69a63', '#f2e6cc', '#2c322f', '#e9e6da'
JUTE, JUTE2 = '#c8ab7c', '#ad8e5e'
BREAD, CRUST, FLOUR = '#d08a3e', '#b06a2a', '#eed3a2'
GREEN, GREEN2, MOSS = '#5f8f3c', '#7fae4c', '#8f9f62'
TERRA = '#b8673f'
SOFT = ['#8fa383', '#d6b48a', '#c98a6c', '#e6dcc2']  # the bunting: muted, as washed cloth


# --- parts -----------------------------------------------------------------------------------------------
def crate(m, w, d, h, slats=2, wood=OAK):
    """An open slatted crate, its middle at (0, 0), standing on y = 0."""
    t = 0.022
    m.box(-w / 2, w / 2, 0, t, -d / 2, d / 2, DARK)
    gap = 0.018
    sh = (h - gap * slats) / slats
    for k in range(slats):
        y = gap + k * (sh + gap)
        for s in (-1, 1):
            z = s * (d / 2 - t / 2)
            m.box(-w / 2, w / 2, y, y + sh, z - t / 2, z + t / 2, wood, 0.006, 0.14)
            x = s * (w / 2 - t / 2)
            m.box(x - t / 2, x + t / 2, y, y + sh, -d / 2 + t, d / 2 - t, wood, 0, 0.14)
    for sx in (-1, 1):
        for sz in (-1, 1):
            m.box(sx * (w / 2 - t * 1.9) - t, sx * (w / 2 - t * 1.9) + t, 0, h + 0.004, sz * (d / 2 - t * 1.5) - t / 2, sz * (d / 2 - t * 1.5) + t / 2, DARK)


def heap(m, w, d, y, r, put, rows=2, fill=0.9):
    """Round things in rows over a w × d bed, the second layer in the hollows of the first."""
    for k in range(rows):
        step = r * 2 * fill
        nx, nz = max(1, int((w - k * step * 0.9) / step)), max(1, int((d - k * step * 0.9) / step))
        for i in range(nx):
            for j in range(nz):
                j1 = m.r.uniform(-1, 1) * r * 0.16
                put((i - (nx - 1) / 2) * step + j1, y + k * r * 1.15 + m.r.uniform(0, r * 0.18), (j - (nz - 1) / 2) * step + j1)


def apple(m, x, y, z, r, col='#b8332a', top='#d9703a'):
    m.ball(x, y, z, r, col, 0.92, top=top, seg=7, rings=4)
    m.tube([(x, y + r * 0.8, z), (x + r * 0.15, y + r * 1.25, z)], r * 0.09, DARK, 3)


def carrot(m, x, y, z, long, r, rx, rz=0, col='#d9742a', tops=True):
    with m.at(x, y, z, rx=rx, rz=rz):
        m.lathe([(0.001, 0, '#e08a44'), (r * 0.55, long * 0.35, col), (r, long * 0.85, col), (r * 0.6, long, '#b85c20')], 6)
        if tops:
            for k in range(5):
                m.leaf(0, long * 0.97, 0, long * 0.75, r * 1.5, GREEN if k % 2 else GREEN2, 72, k * 72, droop=0.1)


def jar(m, x, z, r, h, col, lid=None, y=0.0, label=True, cloth=None, seg=8):
    """Glass with something in it: the colour a little lighter at the neck, a paper label, a lid or a tied cloth."""
    glass = '#dfe6df'
    with m.at(x, y, z):
        c = lin(col)
        m.lathe([(r * 0.86, 0, c), (r, h * 0.08, c), (r, h * 0.68, mix(c, lin(glass), 0.12)), (r * 0.94, h * 0.74, mix(c, lin(glass), 0.55)), (r * 0.74, h * 0.84, glass)], seg, cap=False, by=0.1)
        if label:
            a = math.radians(48)
            for k in (-1, 0):
                p, q = math.pi / 2 + k * a, math.pi / 2 + (k + 1) * a
                rr = r * 1.025
                P = [(math.cos(v) * rr, yy, math.sin(v) * rr) for v, yy in ((p, h * 0.2), (p, h * 0.56), (q, h * 0.56), (q, h * 0.2))]
                mid = (p + q) / 2
                m.quad(*P, (math.cos(mid), 0, math.sin(mid)), m.tone(PAPER, 0.04))
        if cloth:
            m.lathe([(r * 1.02, h * 0.76, cloth), (r * 0.8, h * 0.86, '#efe2cc'), (r * 0.84, h * 0.97, cloth), (r * 0.5, h * 1.02, cloth)], seg)
        else:
            t = lid or '#b98b4e'
            m.lathe([(r * 0.82, h * 0.82, t), (r * 0.82, h, t)], seg)


def can(m, x, z, r, h, col, y=0.0):
    with m.at(x, y, z):
        m.lathe([(r * 0.95, 0, ZINC), (r, h * 0.08, col), (r, h * 0.36, col), (r, h * 0.37, PAPER), (r, h * 0.66, PAPER), (r, h * 0.67, col), (r, h * 0.92, col), (r * 0.95, h, ZINC)], 8, by=0.05)


def bottle(m, x, z, r, h, col, y=0.0, cork=PALE):
    with m.at(x, y, z):
        m.lathe([(r * 0.9, 0), (r, h * 0.06), (r, h * 0.55), (r * 0.4, h * 0.74), (r * 0.36, h * 0.9)], 8, col, cap=False)
        m.lathe([(r * 0.42, h * 0.88, cork), (r * 0.38, h, cork)], 6)
        m.quad((-r * 0.6, h * 0.16, r * 0.98), (r * 0.6, h * 0.16, r * 0.98), (r * 0.6, h * 0.42, r * 0.98), (-r * 0.6, h * 0.42, r * 0.98), (0, 0, 1), lin(PAPER))


def basket(m, r, h, sx=1.0, sz=1.0, handle=False, flare=1.18):
    """Wicker: rows of two browns, a thick rim, dark inside."""
    n = 5
    prof = []
    for k in range(n + 1):
        t = k / n
        rr = r * (1 + (flare - 1) * t)
        c = WICK if k % 2 else WICK2
        prof += [(rr * 1.02, h * t, c), (rr, h * (t + 0.5 / n) if k < n else h, WICK2 if k % 2 else WICK)]
    m.lathe(prof, 10, WICK, cap=False, sx=sx, sz=sz)
    R = r * flare
    m.lathe([(R * 0.98, h * 0.94, WICK2), (R * 1.07, h * 0.97, WICK), (R * 1.05, h * 1.05, PALE), (R * 0.92, h * 1.05, WICK), (R * 0.88, h * 0.8, '#6e4a24'), (0.001, h * 0.66, '#6e4a24')], 10, cap=False, sx=sx, sz=sz)
    if handle:
        pts = [(math.cos(a) * R * sx, h + math.sin(a) * R * 1.05, 0) for a in [math.pi * k / 7 for k in range(8)]]
        m.tube(pts, r * 0.07, WICK, 4)


def loaf(m, x, y, z, r, long=1.0, ry=0, cuts=3, col=BREAD):
    """A loaf: round (long 1) or a bâtard; floured cuts across the top."""
    with m.at(x, y, z, ry=ry):
        a, b = lin(CRUST), lin(col)
        rings = 5
        prof = [(max(0.0005, math.cos((j / rings - 0.18) * math.pi / 2 / 0.82) * r), j / rings * r * 0.78, mix(a, b, min(1, j / 3))) for j in range(rings + 1)]
        m.lathe(prof, 9, col, cap=False, sx=long, by=0.12)
        for k in range(cuts):
            t = (k - (cuts - 1) / 2) * (1.1 / max(1, cuts)) * long
            pts = []
            for j in range(5):
                z = (j / 4 - 0.5) * 1.1
                x = t + z * 0.45
                d = 1 - (x / long) ** 2 - z * z
                if d > 0.15:
                    pts.append((x * r, r * 0.765 * d**0.5, z * r))
            if len(pts) > 1:
                m.tube(pts, r * 0.07, FLOUR, 4, ends=0.3)


def sack(m, r, h, fill=None, col=JUTE, label=False, grains=0, beans=None):
    """Jute: open, its mouth rolled over what is in it; or tied (no `fill`)."""
    if fill:
        m.lathe([(r * 0.82, 0, JUTE2), (r * 1.04, h * 0.2), (r * 1.06, h * 0.5), (r * 0.9, h * 0.78), (r * 0.98, h * 0.9, JUTE2), (r * 1.0, h, col), (r * 0.82, h * 1.02, col), (r * 0.78, h * 0.92, JUTE2)], 10, col, cap=False)
        m.lathe([(r * 0.8, h * 0.88, fill), (r * 0.5, h * 1.0, fill), (0.001, h * 1.07, fill)], 9, cap=False, by=0.02)
        for k in range(grains):
            a, q = m.r.uniform(0, 6.28), m.r.uniform(0, 0.62) * r
            m.ball(math.cos(a) * q, h * (1.05 - 0.14 * q / r), math.sin(a) * q, r * 0.1, beans or fill, 0.7, 1.3, seg=4, rings=2, by=0.25)
    else:
        m.lathe([(r * 0.8, 0, JUTE2), (r * 1.02, h * 0.16), (r * 1.02, h * 0.44), (r * 0.6, h * 0.7), (r * 0.24, h * 0.78, JUTE2), (r * 0.3, h * 0.84, '#7d5a34'), (r * 0.5, h * 0.98, col), (r * 0.2, h * 0.94, JUTE2)], 9, col)
    if label:
        z = r * 1.07
        m.quad((-r * 0.5, h * 0.2, z), (r * 0.5, h * 0.2, z), (r * 0.5, h * 0.5, z * 0.99), (-r * 0.5, h * 0.5, z * 0.99), (0, 0.1, 1), lin(PAPER))
        for k in (0.3, 0.4):
            m.quad((-r * 0.34, h * (k - 0.02), z * 1.01), (r * 0.34, h * (k - 0.02), z * 1.01), (r * 0.34, h * (k + 0.02), z * 1.01), (-r * 0.34, h * (k + 0.02), z * 1.01), (0, 0, 1), lin('#6b4a30'))


def chalk(m, w, h, rows, frame=OAK2, t=0.02, tall=False):
    """A slate in a frame, standing on y = 0 with its back at z = 0; rows of chalk on it."""
    b = 0.035 if tall else 0.018
    m.box(-w / 2, w / 2, 0, h, 0, t, frame, 0.006)
    m.box(-w / 2 + b, w / 2 - b, b, h - b, t, t + 0.003, SLATE, faces='Z')
    for k in range(rows):
        y = h - b - (h - 2 * b) * (k + 0.75) / rows
        th = (h - 2 * b) / rows * (0.22 if tall else 0.2)
        long = (w - 2 * b) * (0.62 if k == 0 else m.r.uniform(0.4, 0.62))
        x0 = -long / 2 if k == 0 else -(w / 2 - b) * 0.82
        m.box(x0, x0 + long, y, y + th, t, t + 0.006, CHALK, faces='Z')
        if k and tall:
            m.box((w / 2 - b) * 0.45, (w / 2 - b) * 0.82, y, y + th, t, t + 0.006, '#e8c46a', faces='Z')


def tag(m, x, y, z, rx=-18):
    """A little slate with a price, stuck in a crate on a pin."""
    with m.at(x, y, z, rx=rx):
        m.box(-0.006, 0.006, -0.08, 0.02, -0.004, 0.004, DARK)
        chalk(m, 0.2, 0.12, 2)


def bloom(m, x, y, z, r, col, eye='#e9c04a', petals=6, rx=0, ry=0):
    with m.at(x, y, z, rx=rx, ry=ry):
        c = m.tone(col, 0.1)
        for k in range(petals):
            a = k / petals * math.tau
            b = math.tau / petals * 0.46
            i = [
                m.vert((0, 0, 0), (0, 1, 0), [v * 0.8 for v in c]),
                m.vert((math.cos(a - b) * r * 0.75, r * 0.12, math.sin(a - b) * r * 0.75), (0, 1, 0), c),
                m.vert((math.cos(a) * r, r * 0.08, math.sin(a) * r), (0, 1, 0), c),
                m.vert((math.cos(a + b) * r * 0.75, r * 0.12, math.sin(a + b) * r * 0.75), (0, 1, 0), c),
            ]
            m.i += [i[0], i[2], i[1], i[0], i[3], i[2]]
        m.ball(0, r * 0.05, 0, r * 0.3, eye, 0.6, seg=5, rings=2)


def bouquet(m, r, h, cols, n=9, size=0.07, eye='#e9c04a', petals=6, spread=1.0):
    for k in range(n):
        a = k * 2.4
        q = math.sqrt((k + 0.5) / n) * r * spread
        x, z = math.cos(a) * q, math.sin(a) * q
        y = h * m.r.uniform(0.8, 1.05) - q * 0.25
        m.tube([(x * 0.3, 0, z * 0.3), (x, y, z)], 0.008, GREEN, 3)
        bloom(m, x, y, z, size, cols[k % len(cols)], eye, petals, rx=math.degrees(z / (r + 0.05)) * 0.6, ry=0)
    for k in range(n):
        m.leaf(0, h * 0.12, 0, h * 0.8, h * 0.16, GREEN if k % 2 else GREEN2, m.r.uniform(48, 78))


def pail(m, r=0.15, h=0.28):
    m.lathe([(r * 0.78, 0, ZINC), (r * 0.86, h * 0.3, ZINC), (r * 0.9, h * 0.32, '#b9c3c4'), (r * 0.9, h * 0.38, '#b9c3c4'), (r, h * 0.96, ZINC), (r * 1.06, h, '#c6cfd0'), (r * 0.94, h * 0.98, '#707a7c'), (0.001, h * 0.82, '#4a3626')], 10, ZINC, cap=False)


def pot(m, r=0.09, h=0.13, col=TERRA):
    m.lathe([(r * 0.7, 0), (r * 0.92, h * 0.72), (r * 1.1, h * 0.74), (r * 1.1, h), (r * 0.9, h), (0.001, h * 0.84, '#4a3424')], 9, col, cap=False)


def hook(m, x, y, z=0.0):
    m.tube([(x, y, z), (x, y, z + 0.05), (x, y - 0.04, z + 0.06)], 0.008, IRON, 4)


def herbs(m, x, y, z, long=0.42, cols=(GREEN, MOSS), tips=None):
    """A bundle hung head down by a string."""
    m.tube([(x, y, z), (x, y - long * 0.22, z)], 0.007, JUTE2, 3)
    m.ball(x, y - long * 0.26, z, long * 0.07, JUTE, seg=5, rings=3)
    for k in range(11):
        a = k * 2.39
        dx, dz = math.cos(a) * long * 0.2, math.sin(a) * long * 0.12
        e = y - long * m.r.uniform(0.82, 1.02)
        m.tube([(x, y - long * 0.22, z), (x + dx, e, z + dz + 0.02)], 0.009, cols[k % len(cols)], 3)
        for j in (0.5, 0.7, 0.9):
            m.ball(x + dx * j, y - long * 0.22 + (e - y + long * 0.22) * j, z + (dz + 0.02) * j, long * 0.07, tips[k % len(tips)] if tips and j > 0.6 else cols[(k + 1) % len(cols)], 1.3, seg=4, rings=2, by=0.2)


def garlic(m, x, y, z, n=5):
    m.tube([(x, y, z), (x, y - 0.1 - n * 0.085, z)], 0.012, JUTE2, 4)
    for k in range(n):
        for s in (-1, 1):
            m.ball(x + s * 0.045, y - 0.1 - k * 0.085, z + 0.03, 0.048, '#efe3d2', 1.05, seg=6, rings=4, top='#d8bfc0')


def sausage(m, x, y, z, long, r, col):
    m.tube([(x, y, z), (x, y - 0.05, z)], 0.005, JUTE, 3)
    m.tube([(x, y - 0.05 - long * t, z + math.sin(t * 3.1) * 0.02) for t in (0, 0.08, 0.5, 0.92, 1)], r, col, 6, ends=0.35)


def cheese(m, x, y, z, r, h, rind, inside='#f0d58a', cut=True):
    """A wheel on its board; `cut`: a slice is out of it."""
    c, w = m.tone(rind, 0.05), m.tone(inside, 0.03)
    with m.at(x, y, z):
        n = 12
        a0, a1 = (0.35, math.tau - 0.45) if cut else (0, math.tau)
        pts = [(math.cos(a0 + (a1 - a0) * k / n) * r, math.sin(a0 + (a1 - a0) * k / n) * r) for k in range(n + 1)]
        for p, q in zip(pts, pts[1:]):
            mid = ((p[0] + q[0]) / r / 2, 0, (p[1] + q[1]) / r / 2)
            i = [m.vert((v[0] * k, yy, v[1] * k), (nn[0], ny, nn[2]), col) for v, nn in ((p, (p[0] / r, 0, p[1] / r)), (q, (q[0] / r, 0, q[1] / r))) for k, yy, ny, col in ((1, 0, 0, c), (1, h * 0.85, 0.2, c), (0.94, h, 1, [u * 1.15 for u in c]))]
            m.i += [i[0], i[1], i[4], i[0], i[4], i[3], i[1], i[2], i[5], i[1], i[5], i[4]]
            o = m.vert((0, h, 0), (0, 1, 0), [u * 1.12 for u in c])
            m.i += [o, i[5], i[2]]
        if cut:
            for v in (pts[0], pts[-1]):
                s = 1 if v is pts[0] else -1
                nn = (v[1] / r * s, 0, -v[0] / r * s)
                m.quad((0, 0, 0), (v[0], 0, v[1]), (v[0], h * 0.9, v[1]), (0, h, 0), nn, w)


def bunting(m, w, sag, n, cols=SOFT, size=0.17, drop=0.2):
    """Cloth flags on a string, from x = −w/2 to w/2; hung from y = 0."""
    f = lambda t: -sag * math.sin(math.pi * t)
    m.tube([((t / 10 - 0.5) * w, f(t / 10), 0.012) for t in range(11)], 0.006, JUTE, 3)
    for k in range(n):
        t = (k + 0.5) / n
        x, y = (t - 0.5) * w, f(t)
        tilt = math.atan(f(t + 0.01) / (0.01 * w) - f(t) / (0.01 * w))
        c = m.tone(cols[k % len(cols)], 0.05)
        with m.at(x, y, 0.016, rz=math.degrees(tilt)):
            i = [m.vert(q, (0, 0.1, 1), s) for q, s in (((-size / 2, 0, 0), c), ((size / 2, 0, 0), c), ((0, -drop, 0.012), [v * 0.9 for v in c]))]
            m.i += [i[0], i[2], i[1]]
            for q in (-0.22, 0.12):  # a stitched row or two
                m.quad((-size * 0.4 * (1 + q), -drop * (0.3 + q), 0.006), (size * 0.4 * (1 + q) * 0.8, -drop * (0.3 + q), 0.006), (size * 0.3 * (1 + q), -drop * (0.36 + q), 0.008), (-size * 0.34 * (1 + q), -drop * (0.36 + q), 0.008), (0, 0, 1), [min(1, v * 1.35) for v in c])


# --- produce: a crate tipped towards the room, on a wedge ----------------------------------------------------
def produce(name, put, w=0.86, d=0.46, h=0.17, tip=24, price=True):
    m = Mesh(name)
    m.box(-w / 2 + 0.05, w / 2 - 0.05, 0, 0.15, 0.02, 0.1, OAK2)
    with m.at(0, 0.035, 0.26, rx=tip):
        crate(m, w, d, h)
        m.box(-w / 2 + 0.03, w / 2 - 0.03, h * 0.4, h * 0.5, -d / 2 + 0.03, d / 2 - 0.03, '#6b4a2a', faces='Y')
        put(m, w - 0.08, d - 0.08, h)
        if price:
            tag(m, w * 0.3 * (1 if len(name) % 2 else -1), h + 0.14, -d / 2 + 0.03, -tip - 8)




# --- bread --------------------------------------------------------------------------------------------------
m = Mesh('loaves_row')  # on a wall shelf
for x, r, long, c in ((-0.36, 0.135, 1.0, 0), (-0.04, 0.14, 1.25, 3), (0.32, 0.13, 1.0, 2)):
    loaf(m, x, 0, 0.17, r, long, m.r.uniform(-15, 15), c, m.r.choice([BREAD, '#c67c34', '#dba05a']))
m = Mesh('loaves_row2')
loaf(m, -0.28, 0, 0.17, 0.12, 1.55, 6, 4, '#c67c34')
loaf(m, 0.16, 0, 0.17, 0.14, 1.0, 0, 2, '#dba05a')
loaf(m, 0.4, 0, 0.18, 0.09, 1.0, 0, 1)

# --- jars, tins, bottles: rows half a block long, for shelves -------------------------------------------------
PRES = ['#9c2f22', '#c9781f', '#5f7a2c', '#7a2440', '#cf9a2c', '#a84a1e', '#6f7f35', '#b5482c']
m = Mesh('jars_big')
for k, c in enumerate(['#c9902c', '#4f6b28', '#8f2430']):
    jar(m, (k - 1) * 0.185, 0.14, 0.08, 0.27, c, label=False)
m = Mesh('jars_mid')
for k, c in enumerate(['#9c2f22', '#5f7a2c', '#c9781f', '#7a2440']):
    jar(m, (k - 1.5) * 0.14, 0.14, 0.062, 0.2, c, cloth=['#c9a27a', None, '#a7b08c', None][k])
m = Mesh('jars_mix')
for k, c in enumerate(['#b5482c', '#cf9a2c', '#6f7f35', '#8a5a2c']):
    jar(m, (k - 1.5) * 0.14, 0.14, 0.06, (0.19, 0.22, 0.17, 0.21)[k], c, lid='#a39a8a' if k % 2 else None)
m = Mesh('spices')
for k in range(5):
    jar(m, (k - 2) * 0.112, 0.15, 0.047, 0.14, ['#7a3a1c', '#b58a2c', '#8c2a1e', '#6a6a34', '#c0a070'][k], lid='#8a6a44')
m = Mesh('tins')
for k, c in enumerate(['#a8382a', '#4f7a4a', '#b0472c', '#3d6280']):
    can(m, (k - 1.5) * 0.142, 0.14, 0.062, 0.17, c)
m = Mesh('tins_stack')
for k, c in enumerate(['#a8382a', '#a8382a', '#a8382a']):
    can(m, (k - 1) * 0.14, 0.14, 0.062, 0.16, c)
for k, c in enumerate(['#4f7a4a', '#4f7a4a']):
    can(m, (k - 0.5) * 0.14, 0.14, 0.062, 0.16, c, 0.16)
m = Mesh('bottles_row')
for k, c in enumerate(['#7c2f1c', '#b4701e', '#3f5f38', '#8c4a1c']):
    bottle(m, (k - 1.5) * 0.14, 0.14, 0.05, 0.3, c)
m = Mesh('dry')  # paper packs and boxes of dry goods
for x, w, h, c in ((-0.22, 0.13, 0.2, '#b0543a'), (-0.07, 0.12, 0.16, KRAFT), (0.07, 0.13, 0.22, '#6f8a5c'), (0.22, 0.13, 0.17, '#c79a48')):
    m.box(x - w / 2, x + w / 2, 0, h, 0.08, 0.2, c, 0.008)
    m.box(x - w * 0.32, x + w * 0.32, h * 0.25, h * 0.62, 0.2, 0.203, PAPER, faces='Z')
m = Mesh('jams')
for x, z, c, k in ((-0.2, 0.02, '#8c1f34', '#b5523f'), (-0.04, 0.07, '#b3461c', '#c9a27a'), (0.12, 0.0, '#6d1f3c', '#b5523f')):
    jar(m, x, z, 0.068, 0.16, c, cloth=k)
# --- furniture along the walls ----------------------------------------------------------------------------
m = Mesh('counter')  # a cell of it: boards on posts, a shelf below
for k in range(4):
    m.box(-0.5, 0.5, 0.93, 1.0, k * 0.245, (k + 1) * 0.245 - 0.004, OAK, 0.01, 0.1)
m.box(-0.5, 0.5, 0.82, 0.93, 0.87, 0.92, OAK2, 0.008)
m.box(-0.5, 0.5, 0, 0.93, 0.0, 0.2, PALE, faces='Z')
for s in (-1, 1):
    m.box(s * 0.5 - 0.035 * (s > 0) - 0.0, s * 0.5 + 0.035 * (s < 0), 0, 0.93, 0.84, 0.92, OAK2, 0.008)
    m.box(s * 0.485 - 0.015, s * 0.485 + 0.015, 0, 0.93, 0.03, 0.84, DARK, faces='xX')
m.box(-0.5, 0.5, 0.42, 0.46, 0.03, 0.66, OAK2, 0.008)
m.box(-0.5, 0.5, 0, 0.07, 0.03, 0.88, OAK2, 0.008)
m = Mesh('counter_end')  # its side, where it ends
for k in range(4):
    m.box(-0.012, 0.012, 0.0, 0.93, k * 0.22, (k + 1) * 0.22 - 0.006, OAK2, 0.004, 0.12)


def bay(name, put):
    m = Mesh(name)
    m.gain = 1.9
    put(m)


def _sacks(m):
    for x, f, b in ((-0.22, '#5a3820', '#4a2c18'), (0.22, '#e8d9b0', '#d9c48c')):
        with m.at(x, 0.07, 0.68):
            sack(m, 0.165, 0.27, f, grains=12, beans=b)
    with m.at(0.0, 0.45, 0.5):
        sack(m, 0.15, 0.34, label=True)
    with m.at(0.3, 0.45, 0.45):
        sack(m, 0.12, 0.28)


def _jugs(m):
    for x, r, c in ((-0.28, 0.13, '#a98d6c'), (0.02, 0.15, TERRA), (0.31, 0.12, '#8c7a62')):
        with m.at(x, 0.07, 0.68):
            m.lathe([(r * 0.7, 0), (r, 0.08), (r, 0.16), (r * 0.5, 0.25), (r * 0.6, 0.3), (r * 0.45, 0.29)], 9, c)
    with m.at(-0.18, 0.45, 0.5):
        basket(m, 0.16, 0.16, 1.15)
        for k in range(6):
            m.ball(m.r.uniform(-0.1, 0.1), 0.15, m.r.uniform(-0.08, 0.08), 0.05, '#ead2b4', 1.2, seg=6)
    with m.at(0.24, 0.45, 0.5):
        m.box(-0.14, 0.14, 0, 0.1, -0.12, 0.12, '#e2cf9e', 0.01)
        m.box(-0.12, 0.12, 0.1, 0.19, -0.1, 0.1, KRAFT, 0.01)


bay('bay_sacks', _sacks)
bay('bay_jugs', _jugs)

m = Mesh('cabinet')  # two cells of shelves from the counter to the beam
for s in (-1, 1):
    m.box(s * 0.97 - 0.03, s * 0.97 + 0.03, 0, 2.5, 0, 0.34, OAK2, 0.01)
m.box(-0.03, 0.03, 0.0, 2.44, 0.02, 0.33, OAK2, 0.008)
m.box(-1.05, 1.05, 2.44, 2.53, 0, 0.4, OAK, 0.015)
m.box(-1.02, 1.02, 2.36, 2.44, 0.3, 0.35, OAK2, 0.008)
for k in range(8):
    m.box(-1 + k * 0.25, -1 + (k + 1) * 0.25 - 0.006, 0, 2.44, 0, 0.02, DARK, faces='Z', by=0.16)
for y in (0.0, 0.5, 0.97, 1.44, 1.91):
    m.box(-0.97, 0.97, y, y + 0.04, 0.02, 0.33, OAK, 0.008)

m = Mesh('board')  # a wall shelf, two cells
m.box(-1, 1, 0, 0.045, 0, 0.36, OAK, 0.01)
for x in (-0.8, 0.0, 0.8):
    m.box(x - 0.025, x + 0.025, -0.22, 0, 0, 0.05, OAK2, 0.006)
    with m.at(x, -0.2, 0.04, rx=-45):
        m.box(-0.02, 0.02, 0, 0.04, -0.02, 0.28, DARK)

m = Mesh('beam')  # a post with its brace: the wall's frame
m.box(-0.11, 0.11, 0, 4.0, 0, 0.16, OAK2, 0.02)
m = Mesh('brace')
m.box(-0.1, 0.1, 3.72, 3.94, 0, 0.75, OAK2, 0.02)
with m.at(0, 3.2, 0.1, rx=-45):
    m.box(-0.07, 0.07, 0, 0.12, 0, 0.82, OAK2, 0.015)

# --- on the walls ------------------------------------------------------------------------------------------
m = Mesh('rail_pans')
m.box(-0.75, 0.75, 0, 0.08, 0, 0.03, OAK2, 0.008)
for x, r in ((-0.55, 0.13), (-0.2, 0.16)):
    hook(m, x, 0.05, 0.03)
    m.tube([(x, 0.0, 0.07), (x, -0.22, 0.07)], 0.014, BRASS, 5)
    with m.at(x, -0.22 - r, 0.05, rx=90):
        m.lathe([(r * 0.8, 0, '#8a5f22'), (r, 0.05, BRASS), (r * 1.04, 0.055, '#dcb460'), (r * 0.9, 0.05, '#8a5f22'), (0.001, 0.012, '#a8762c')], 12, BRASS, cap=False)
for x, c in ((0.15, '#b7604a'), (0.36, '#e3d8c0'), (0.57, '#5f8096')):
    hook(m, x, 0.05, 0.03)
    with m.at(x, -0.16, 0.1, rz=-14):
        m.lathe([(0.055, 0), (0.065, 0.02), (0.065, 0.12), (0.055, 0.12), (0.05, 0.03, '#5a4636')], 9, c, cap=False)
        m.tube([(0.06, 0.1, 0), (0.11, 0.08, 0), (0.1, 0.03, 0), (0.06, 0.025, 0)], 0.011, c, 4)

m = Mesh('crockery')  # on a wall shelf
for k in range(3):
    with m.at(-0.62, k * 0.05, 0.17):
        m.lathe([(0.06, 0), (0.13, 0.07), (0.135, 0.075), (0.11, 0.06, '#8a4a2c')], 10, TERRA, cap=False)
for x, c in ((-0.32, '#e3d8c0'), (-0.14, '#b7604a'), (0.04, '#e3d8c0')):
    with m.at(x, 0, 0.17):
        m.lathe([(0.055, 0), (0.065, 0.02), (0.065, 0.12), (0.055, 0.12), (0.05, 0.03, '#5a4636')], 9, c, cap=False)
        m.tube([(0.06, 0.1, 0), (0.11, 0.08, 0), (0.1, 0.03, 0), (0.06, 0.025, 0)], 0.011, c, 4)
with m.at(0.48, 0, 0.18):
    basket(m, 0.15, 0.15, 1.15, 0.9, handle=True)
m = Mesh('hamper')
basket(m, 0.18, 0.2, 1.25, 0.75, flare=1.06)
m.lathe([(0.2, 0.2, WICK2), (0.2, 0.24, WICK), (0.17, 0.26, PALE)], 10, sx=1.25, sz=0.75)
m.tube([(math.cos(math.pi * k / 6) * 0.13, 0.25 + math.sin(math.pi * k / 6) * 0.13, 0) for k in range(7)], 0.012, WICK2, 4)

m = Mesh('herbs_hung')
for x, y, long, cols, tips in ((-0.24, 0.0, 0.46, (GREEN, MOSS), None), (0.0, 0.02, 0.52, (MOSS, '#8a8f55'), ['#b04a3a', '#c9703a']), (0.25, -0.02, 0.46, (GREEN, MOSS), ['#8b74a8', '#a58cc0'])):
    hook(m, x, y + 0.02)
    herbs(m, x, y, 0.07, long, cols, tips)
m.box(-0.4, 0.4, 0.0, 0.07, 0, 0.03, OAK2, 0.008)
m = Mesh('garlic')
hook(m, 0, 0.02)
garlic(m, 0, 0, 0.06)
m = Mesh('flowers_hung')
hook(m, 0, 0.02)
herbs(m, 0, 0, 0.09, 0.62, (MOSS, '#8a8f55'), ['#d9a83a', '#8b74a8', '#c9705a', '#e6dcc2'])
m = Mesh('sausages')  # from a rail, along x
m.tube([(-0.62, 0, 0), (0.62, 0, 0)], 0.018, OAK2, 6)
for x, long, r, c in ((-0.5, 0.36, 0.04, '#8c2f22'), (-0.36, 0.42, 0.036, '#a03a28'), (-0.2, 0.3, 0.05, '#d3b59c'), (-0.05, 0.36, 0.045, '#c99a86'), (0.12, 0.4, 0.036, '#8c2f22'), (0.26, 0.34, 0.04, '#7a2a20')):
    sausage(m, x, 0, 0, long, r, c)
garlic(m, 0.44, 0.0, -0.02, 3)
m = Mesh('drying')  # bunches on a rail, along x
m.tube([(-0.62, 0, 0), (0.62, 0, 0)], 0.018, OAK2, 6)
for x, cols, tips in ((-0.46, (GREEN, MOSS), ['#8b74a8', '#a58cc0']), (-0.16, (MOSS, '#8a8f55'), ['#d9a83a', '#e2bd5c']), (0.14, (GREEN, MOSS), None), (0.44, (MOSS, GREEN), ['#c9705a', '#d99a86'])):
    herbs(m, x, 0, 0, 0.44, cols, tips)

m = Mesh('menu')
m.tube([(-0.22, 0.78, 0.02), (0, 0.95, 0.02), (0.22, 0.78, 0.02)], 0.008, JUTE2, 3)
chalk(m, 0.62, 0.82, 7, DARK, 0.04, tall=True)
m = Mesh('specials')  # a sign that stands on a table
for s in (1, -1):
    with m.at(0, 0, 0, ry=0 if s > 0 else 180):
        with m.at(0, 0, 0.09, rx=-14):
            chalk(m, 0.26, 0.34, 5, OAK2, 0.014, tall=False)
m = Mesh('poster')
m.box(-0.3, 0.3, 0, 0.42, 0, 0.03, DARK, 0.01)
m.box(-0.26, 0.26, 0.04, 0.38, 0.03, 0.033, PAPER, faces='Z')
m.box(-0.2, -0.02, 0.1, 0.24, 0.03, 0.036, '#a7b08c', faces='Z')
m.box(0.02, 0.2, 0.1, 0.18, 0.03, 0.036, '#c98a6c', faces='Z')
for y in (0.3, 0.26):
    m.box(-0.18, 0.18, y, y + 0.015, 0.03, 0.036, '#7a5a3c', faces='Z')
m = Mesh('bunting')
bunting(m, 2.0, 0.16, 8)
m = Mesh('bunting_low')  # on the front of a counter, two cells
bunting(m, 1.9, 0.1, 9, size=0.13, drop=0.15)

# --- cheese, on the counters -------------------------------------------------------------------------------
# --- the till ----------------------------------------------------------------------------------------------
m = Mesh('register')  # brass, turned to the keeper
m.box(-0.27, 0.27, 0, 0.12, -0.2, 0.22, DARK, 0.015)
m.box(-0.2, 0.2, 0.035, 0.085, 0.22, 0.235, OAK, 0.006)
m.ball(0, 0.06, 0.245, 0.016, BRASS, seg=6)
for k in range(5):
    t = k / 5
    m.box(-0.24, 0.24, 0.12 + t * 0.2, 0.12 + (t + 0.2) * 0.2, -0.17, 0.2 - t * 0.2, BRASS, 0.012, 0.04)
    if k < 4:
        for i in range(6):
            m.ball((i - 2.5) * 0.068, 0.12 + (t + 0.2) * 0.2 + 0.012, 0.18 - t * 0.2, 0.019, '#f2e8d0', 0.6, seg=6, rings=2)
m.box(-0.22, 0.22, 0.32, 0.47, -0.16, -0.02, '#b58430', 0.02)
m.box(-0.16, 0.16, 0.36, 0.43, -0.02, -0.015, '#f4ead0', faces='Z')
for x, w in ((-0.1, 0.03), (-0.04, 0.02), (0.03, 0.03), (0.09, 0.03)):
    m.box(x, x + w, 0.375, 0.415, -0.015, -0.01, '#3a2c20', faces='Z')
m.box(-0.24, 0.24, 0.47, 0.5, -0.18, 0.0, '#dcb460', 0.01)
m.tube([(0.27, 0.16, 0), (0.33, 0.18, 0), (0.33, 0.3, 0.04)], 0.012, IRON, 5)
m.ball(0.33, 0.32, 0.045, 0.028, '#8c2f22', seg=6)
m = Mesh('balance')
m.box(-0.24, 0.24, 0, 0.05, -0.12, 0.12, DARK, 0.012)
m.lathe([(0.09, 0.05), (0.04, 0.1), (0.03, 0.34), (0.05, 0.36)], 10, BRASS)
with m.at(0, 0.36, 0, rx=90):
    m.lathe([(0.11, -0.03, BRASS), (0.12, 0.0, '#dcb460'), (0.11, 0.03, BRASS)], 14)
    m.lathe([(0.09, 0.031, '#f4ead0'), (0.09, 0.034, '#f4ead0')], 14)
m.box(-0.006, 0.006, 0.36, 0.43, 0.034, 0.04, '#8c2f22')
m.tube([(-0.24, 0.2, 0), (0.24, 0.2, 0)], 0.014, BRASS, 5)
for s in (-1, 1):
    with m.at(s * 0.25, 0.2, 0):
        m.lathe([(0.03, 0), (0.1, 0.02), (0.13, 0.045), (0.12, 0.045), (0.02, 0.012, '#8a5f22')], 12, BRASS, cap=False)
heap(m, 0.1, 0.1, 0.25, 0.035, lambda x, y, z: m.ball(x - 0.25, y, z, 0.035, '#5a3820', 0.7, seg=5, rings=3), rows=1)
m = Mesh('paper_bags')
for x, z, ry, h in ((-0.12, -0.03, 12, 0.32), (0.11, 0.03, -14, 0.26)):
    with m.at(x, 0, z, ry=ry):
        m.box(-0.1, 0.1, 0, h, -0.055, 0.055, KRAFT, 0.008)
        m.box(-0.085, 0.085, h, h + 0.002, -0.04, 0.04, '#7d5c34', faces='Y')
        m.tube([(-0.04, h - 0.01, 0.055), (-0.04, h + 0.06, 0.05), (0.04, h + 0.06, 0.05), (0.04, h - 0.01, 0.055)], 0.006, '#a87e4a', 3)
m = Mesh('ledger')
for s in (-1, 1):
    with m.at(0, 0.012, 0, rz=s * 5):
        m.box(0 if s > 0 else -0.19, 0.19 if s > 0 else 0, 0, 0.022, -0.13, 0.13, '#f2e8d0', 0.004)
        for k in range(6):
            m.box((0.03 if s > 0 else -0.16), (0.16 if s > 0 else -0.03), 0.022, 0.024, -0.09 + k * 0.033, -0.085 + k * 0.033, '#8a7a62', faces='Y')
m.box(-0.2, 0.2, 0, 0.012, -0.14, 0.14, '#7a3324')

# --- flowers and plants ------------------------------------------------------------------------------------
for name, cols, size, n, petals, eye in (
    ('pail_tulips', ['#c9607a', '#dfa0a8', '#e8d2c0'], 0.075, 12, 5, '#e6c070'),
    ('pail_lavender', ['#8b74b0', '#a58cc6', '#bfaad8'], 0.05, 18, 5, '#d9cfe6'),
    ('pail_sunflowers', ['#dfa01e', '#e8b434'], 0.11, 7, 10, '#5a3418'),
):
    m = Mesh(name)
    pail(m)
    with m.at(0, 0.2, 0):
        bouquet(m, 0.2, 0.42, cols, n, size, eye, petals)
m = Mesh('sill_pots')  # on a window's sill, along it
for x, name in ((-0.32, 'h'), (0.0, 'f'), (0.32, 's')):
    with m.at(x, 0, 0):
        pot(m, 0.08, 0.11, '#d8ccb4' if name == 's' else TERRA)
        with m.at(0, 0.09, 0):
            if name == 'h':
                for k in range(16):
                    m.leaf(0, 0, 0, m.r.uniform(0.1, 0.17), 0.06, GREEN2 if k % 2 else GREEN, 30 + (k % 5) * 12)
            elif name == 'f':
                bouquet(m, 0.08, 0.17, ['#8b74b0', '#bfaad8'], 8, 0.035)
            else:
                for k in range(16):
                    m.leaf(0, 0, 0, 0.1 - (k // 6) * 0.02, 0.05, '#8fae8a', 18 + (k // 6) * 26, k * 60, droop=-0.1)
m = Mesh('nursery')  # a crate of seedlings on the floor, stood on another
crate(m, 0.86, 0.6, 0.3, 3)
with m.at(0, 0.3, 0):
    crate(m, 0.86, 0.6, 0.2)
    for i in range(4):
        for j in range(2):
            with m.at((i - 1.5) * 0.2, 0.08, (j - 0.5) * 0.25):
                pot(m, 0.075, 0.12)
                for k in range(9):
                    m.leaf(0, 0.1, 0, m.r.uniform(0.12, 0.22), 0.06, [GREEN, GREEN2, '#8fae8a', MOSS][(i + j) % 4], 35 + (k % 4) * 14)
m = Mesh('can_water')
m.lathe([(0.14, 0), (0.14, 0.24), (0.12, 0.25), (0.11, 0.23, '#596466')], 12, ZINC)
m.tube([(0.12, 0.05, 0), (0.24, 0.14, 0), (0.33, 0.3, 0)], 0.028, ZINC, 6, r2=0.018)
with m.at(0.34, 0.31, 0, rz=-38):
    m.lathe([(0.02, 0), (0.06, 0.05), (0.055, 0.055, '#596466')], 8, ZINC)
m.tube([(-0.13, 0.2, 0), (-0.24, 0.2, 0), (-0.23, 0.06, 0), (-0.13, 0.04, 0)], 0.016, ZINC, 5)
m.tube([(math.cos(math.pi * k / 6) * 0.11, 0.24 + math.sin(math.pi * k / 6) * 0.14, 0) for k in range(7)], 0.014, ZINC, 5)

# --- barrels, sacks, baskets on the floor ------------------------------------------------------------------
def barrel(m, r=0.34, h=0.78):
    n = 14
    for k in range(n):
        a0, a1 = k / n * math.tau, (k + 1) / n * math.tau
        c = m.tone(OAK, 0.16)
        rows = []
        for t in (0, 0.25, 0.5, 0.75, 1):
            rr = r * (0.84 + 0.16 * math.sin(math.pi * t) ** 0.8) if 0 < t < 1 else r * 0.84
            rows.append([m.vert((math.cos(a) * rr, h * t, math.sin(a) * rr), (math.cos(a), 0, math.sin(a)), [v * (0.75 if a == a0 else 1) for v in c]) for a in (a0, a1)])
        for p, q in zip(rows, rows[1:]):
            m.i += [p[0], q[0], q[1], p[0], q[1], p[1]]
    for t in (0.1, 0.3, 0.7, 0.9):
        rr = r * (0.84 + 0.16 * math.sin(math.pi * t) ** 0.8) * 1.02
        m.lathe([(rr, h * (t - 0.03), IRON), (rr * 1.01, h * (t - 0.02), '#5a4e46'), (rr * 1.01, h * (t + 0.02), '#5a4e46'), (rr, h * (t + 0.03), IRON)], 14, cap=False)


m = Mesh('barrel_grain')
barrel(m)
m.lathe([(0.285, 0.78, OAK2), (0.26, 0.78, OAK), (0.25, 0.72, '#c9a050'), (0.001, 0.79, '#dcb76a')], 14, cap=False)
for k in range(40):
    a, q = k * 2.4, 0.24 * math.sqrt(k / 40)
    m.ball(math.cos(a) * q, 0.785 - q * 0.22, math.sin(a) * q, 0.014, '#e2c07a', 0.7, 1.5, seg=4, rings=2, by=0.2)
m = Mesh('barrel_tap')
with m.at(0, 0, 0):
    barrel(m)
for k in range(5):
    x0 = -0.27 + k * 0.108
    half = math.sqrt(max(0.002, 0.275 ** 2 - (x0 + 0.054) ** 2))
    m.box(x0, x0 + 0.102, 0.74, 0.77, -half, half, OAK, 0.004, 0.14)
m.tube([(0, 0.2, 0.3), (0, 0.2, 0.42)], 0.02, BRASS, 6)
m.tube([(0, 0.2, 0.4), (0, 0.15, 0.4)], 0.016, BRASS, 5)
m.box(-0.035, 0.035, 0.215, 0.23, 0.35, 0.37, BRASS)
m = Mesh('floor_sacks')
with m.at(-0.16, 0, 0.0):
    sack(m, 0.21, 0.42, '#4a2c18', grains=20, beans='#6b4426')
with m.at(0.24, 0, 0.12, ry=-10):
    sack(m, 0.17, 0.46, label=True)
m = Mesh('floor_basket')
basket(m, 0.22, 0.26, handle=True)
for k in range(5):
    apple(m, m.r.uniform(-0.12, 0.12), 0.27, m.r.uniform(-0.12, 0.12), 0.065)
carrot(m, -0.1, 0.22, 0.05, 0.28, 0.035, 20, 25)
carrot(m, 0.0, 0.22, 0.1, 0.28, 0.035, 25, 5)
for k in range(8):
    m.leaf(0.12, 0.25, -0.05, 0.2, 0.08, GREEN2, 55)
m = Mesh('stool')
m.lathe([(0.2, 0.42), (0.22, 0.44), (0.22, 0.48), (0.2, 0.5)], 14, OAK)
for k in range(4):
    a = math.radians(45 + k * 90)
    m.tube([(math.cos(a) * 0.12, 0.43, math.sin(a) * 0.12), (math.cos(a) * 0.19, 0, math.sin(a) * 0.19)], 0.026, OAK2, 6)
    b = math.radians(135 + k * 90)
    m.tube([(math.cos(a) * 0.16, 0.16, math.sin(a) * 0.16), (math.cos(b) * 0.16, 0.16, math.sin(b) * 0.16)], 0.014, OAK2, 4)

# --- light -------------------------------------------------------------------------------------------------
HOT, WARM = [3.2, 1.9, 0.75], [2.2, 1.25, 0.5]  # (linear, brighter than white: what shines)
m = Mesh('wall_lantern')  # an oil lantern on an iron bracket
m.box(-0.05, 0.05, 0.02, 0.2, 0, 0.02, IRON, 0.005)
m.tube([(0, 0.14, 0.02), (0, 0.2, 0.12), (0, 0.18, 0.2), (0, 0.12, 0.2)], 0.012, IRON, 5)
with m.at(0, -0.3, 0.2):
    m.lathe([(0.085, 0), (0.095, 0.02), (0.095, 0.06), (0.06, 0.09)], 10, IRON)
    m.lathe([(0.05, 0.09, HOT), (0.075, 0.14, HOT), (0.075, 0.2, HOT), (0.045, 0.27, WARM)], 9, cap=False, by=0)
    m.lathe([(0.07, 0.27), (0.085, 0.29), (0.05, 0.33), (0.045, 0.37), (0.02, 0.38)], 10, IRON)
    for s in (-1, 1):
        m.tube([(s * 0.095, 0.05, 0), (s * 0.105, 0.17, 0), (s * 0.085, 0.29, 0)], 0.007, IRON, 4)
    m.tube([(-0.06, 0.34, 0), (0, 0.42, 0), (0.06, 0.34, 0)], 0.006, IRON, 4)
m = Mesh('bulbs')  # a string of them, two cells
f = lambda t: -0.2 * math.sin(math.pi * t)
m.tube([((t / 12 - 0.5) * 2, f(t / 12), 0.02) for t in range(13)], 0.008, IRON, 4)
for k in range(4):
    t = (k + 0.5) / 4
    with m.at((t - 0.5) * 2, f(t), 0.02):
        m.lathe([(0.02, -0.06, IRON), (0.02, 0.0, IRON)], 6)
        m.lathe([(0.001, -0.17, HOT), (0.034, -0.145, HOT), (0.038, -0.115, HOT), (0.018, -0.06, WARM)], 7, cap=False, by=0)

# --- on the floor ------------------------------------------------------------------------------------------
m = Mesh('rug')  # striped, woven, fringed: 3 × 1
STR = [JUTE, '#b98a62', JUTE, '#8f9c82', LINEN, '#b9755a', JUTE, '#c9a878', '#8f9c82', LINEN]
n = 46
for k in range(n):
    x = -1.42 + k * 2.84 / n
    m.box(x, x + 2.84 / n, 0, 0.022, -0.5, 0.5, STR[(k // 2 + (k // 7)) % len(STR)], 0, 0.1, faces='YzZ')
for s in (-1, 1):
    for k in range(22):
        z = -0.48 + k * 0.0457
        m.tube([(s * 1.42, 0.012, z), (s * (1.5 + m.r.uniform(0, 0.03)), 0.006, z + m.r.uniform(-0.01, 0.01))], 0.01, LINEN, 3)

# --- how goods are shown (src/plugins/shop/display.ts) -----------------------------------------------------
m = Mesh('show_tray')
m.box(-0.27, 0.27, 0, 0.03, -0.22, 0.22, OAK2, 0.01)
for s in (-1, 1):
    m.box(-0.28, 0.28, 0, 0.055, s * 0.22 - 0.012, s * 0.22 + 0.012, OAK, 0.005)
    m.box(s * 0.27 - 0.012, s * 0.27 + 0.012, 0, 0.055, -0.21, 0.21, OAK, 0.005)
m = Mesh('show_cloth')
m.box(-0.27, 0.27, 0, 0.012, -0.22, 0.22, LINEN, 0.004, 0.02)
for k in range(5):
    m.box(-0.27, 0.27, 0.012, 0.0135, -0.2 + k * 0.09, -0.175 + k * 0.09, '#b5523f', faces='Y', by=0.03)
    m.box(-0.25 + k * 0.11, -0.225 + k * 0.11, 0.012, 0.0138, -0.22, 0.22, '#c98a6c', faces='Y', by=0.03)
m = Mesh('show_easel')  # for a card or a board: leans it back
for s in (-1, 1):
    with m.at(s * 0.12, 0, 0.06, rx=-16):
        m.box(-0.014, 0.014, 0, 0.34, -0.012, 0.012, OAK2)
m.box(-0.18, 0.18, 0.045, 0.065, 0.02, 0.11, OAK, 0.005)
m.tube([(0, 0.3, -0.03), (0, 0, -0.16)], 0.012, OAK2, 4)
m = Mesh('show_box')  # seeds: a box the packets stand in
m.box(-0.27, 0.27, 0, 0.015, -0.14, 0.14, DARK)
for s in (-1, 1):
    m.box(-0.28, 0.28, 0, 0.09 if s > 0 else 0.2, s * 0.14 - 0.01, s * 0.14 + 0.01, OAK, 0.005)
    m.box(s * 0.27 - 0.01, s * 0.27 + 0.01, 0, 0.13, -0.13, 0.13, OAK2, 0.005)
m = Mesh('show_stump')  # for what stands on its own: a slice of a trunk
m.lathe([(0.2, 0, '#6b4526'), (0.215, 0.03, '#7a5030'), (0.205, 0.07, '#6b4526'), (0.19, 0.072, PALE), (0.1, 0.073, '#c08a52'), (0.09, 0.073, PALE), (0.001, 0.074, PALE)], 12, cap=False)


m = Mesh('step')  # the island's higher half: four cells
for k in range(4):
    m.box(-2.0, 2.0, 0.15, 0.2, -0.5 + k * 0.25, -0.5 + (k + 1) * 0.25 - 0.004, '#c08a52', 0.008, 0.06)
m.box(-1.97, 1.97, 0, 0.15, -0.47, 0.47, '#e6dcc6', faces='xXzZ')
m = Mesh('post')  # of the rail over the island
m.box(-0.045, 0.045, 0, 1.5, -0.045, 0.045, OAK2, 0.012)
m.box(-0.07, 0.07, 0, 0.06, -0.07, 0.07, DARK, 0.01)
m = Mesh('show_packets')  # two packets of seeds in their box, behind the one with the picture
for x, z, c in ((-0.13, -0.07, '#dfe3c4'), (0.13, -0.07, '#ecd9bc')):
    with m.at(x, 0.02, z, rx=-10):
        m.box(-0.11, 0.11, 0, 0.35, -0.007, 0.007, c, 0, 0.03)
        m.box(-0.11, 0.11, 0.285, 0.35, 0.007, 0.009, GREEN if x < 0 else '#b5523f', faces='Z')


def write(path):
    """The .glb: a node a thing. Returns the entries for models.json5: exact sizes, the origin where it was drawn."""
    blob = b''
    views, accs, meshes, nodes, defs = [], [], [], [], []

    def put(data, count, kind, comp, target, normalized=False, stride=0, lo=None, hi=None):
        nonlocal blob
        while len(blob) % 4:
            blob += b'\0'
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data), 'target': target, **({'byteStride': stride} if stride else {})})
        blob += data
        a = {'bufferView': len(views) - 1, 'componentType': comp, 'count': count, 'type': kind}
        if normalized:
            a['normalized'] = True
        if lo:
            a['min'], a['max'] = lo, hi
        accs.append(a)
        return len(accs) - 1

    tris = {}
    for name, m in M.items():
        lo = [min(p[k] for p in m.p) for k in range(3)]
        hi = [max(p[k] for p in m.p) for k in range(3)]
        # small integers: places across the thing's own span, colours up to BRIGHT (what shines is over 1)
        span = max(h - l for l, h in zip(lo, hi))
        at = [[round((v - l) / span * 65535) for v, l in zip(q, lo)] for q in m.p]
        top = [max(q[k] for q in at) for k in range(3)]
        few = len(m.p) < 65536
        prim = {
            'attributes': {
                'POSITION': put(b''.join(struct.pack('<4H', *q, 0) for q in at), len(at), 'VEC3', 5123, 34962, True, 8, [0, 0, 0], top),
                'NORMAL': put(b''.join(struct.pack('<4b', *(round(v * 127) for v in q), 0) for q in m.n), len(at), 'VEC3', 5120, 34962, True, 4),
                'COLOR_0': put(b''.join(struct.pack('<4H', *(min(65535, round(v / BRIGHT * 65535)) for v in q), 0) for q in m.c), len(at), 'VEC3', 5123, 34962, True, 8),
            },
            'indices': put(struct.pack(f"<{len(m.i)}{'H' if few else 'I'}", *m.i), len(m.i), 'SCALAR', 5123 if few else 5125, 34963),
            'material': 0,
        }
        meshes.append({'name': name, 'primitives': [prim]})
        nodes.append({'name': name, 'mesh': len(meshes) - 1, 'translation': lo, 'scale': [span] * 3})
        size = span * 16
        pivot = ', '.join(f'{-l * 16:.4g}' for l in lo)
        defs.append(f"  {{ id: 'shop:{name}', scale: 0.0625, pivot: [{pivot}], mesh: {{ file: 'shop:market', node: '{name}', size: {size:.5g}, bright: {BRIGHT} }} }},")
        tris[name] = len(m.i) // 3
    doc = {
        'asset': {'version': '2.0', 'generator': 'tools/models/market.py'},
        'extensionsUsed': ['KHR_mesh_quantization'],
        'extensionsRequired': ['KHR_mesh_quantization'],
        'scene': 0,
        'scenes': [{'nodes': list(range(len(nodes)))}],
        'nodes': nodes,
        'meshes': meshes,
        'materials': [{'name': 'market', 'doubleSided': True, 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 0.8}}],
        'accessors': accs,
        'bufferViews': views,
        'buffers': [{'byteLength': len(blob)}],
    }
    j = json.dumps(doc, separators=(',', ':')).encode()
    j += b' ' * (-len(j) % 4)
    blob += b'\0' * (-len(blob) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(blob), 0x004E4942) + blob)
    return defs, tris


def build(root):
    """Writes the pack; the entries for content/shop/models.json5 come back."""
    folder = os.path.join(root, 'content', 'shop', 'models')
    os.makedirs(folder, exist_ok=True)
    defs, tris = write(os.path.join(folder, 'market.glb'))
    print(f'market: {len(tris)} things, {sum(tris.values())} triangles')
    return '\n'.join(defs) + '\n'
