"""
The wings of the insects: drawn flat, 24 cells to a block, seen from above, and painted in quarters of a cell, 48 to a
block, a voxel thick, with an edge and veins of their own shades. The game draws each as a sheet with a smooth picture
(src/engine/models/wing.ts). Imported by insects.py.
"""
import math

from voxgrid import Grid, h01

RIM = 0.72  # a wing's edge: this share of its colour's brightness
VEIN = 0.88  # a vein
VEIN_EVERY = 4  # fine voxels between veins, along the body
THORAX = 9  # where along the drawings the wings are rooted


def shade(colour, k):
    n = int(colour.lstrip('#')[:6], 16)
    return '#%02x%02x%02x' % tuple(min(255, round(((n >> s) & 255) * k)) for s in (16, 8, 0))


def in_poly(poly, px, pz):
    inside = False
    for i in range(len(poly)):
        (x1, z1), (x2, z2) = poly[i], poly[(i + 1) % len(poly)]
        if (z1 > pz) != (z2 > pz) and px < x1 + (pz - z1) / (z2 - z1) * (x2 - x1):
            inside = not inside
    return inside


# Wing outlines (x, z) of one side: forewing, hindwing, cells of the tails. The thorax is at x = 8…10.
OUTLINES = {
    'papilio': ([(11.2, 0), (14.2, 10.4), (13.2, 12.2), (11.0, 12.0), (7.6, 8.2), (7.6, 0)],
                [(8.4, 0), (8.4, 7.2), (6.0, 8.6), (3.2, 7.4), (2.0, 4.6), (3.2, 1.6), (5.0, 0)], ((2, 5), (1, 5), (0, 5), (-1, 5))),
    'round': ([(11, 0), (13.6, 8.4), (12.8, 11.0), (10.4, 11.4), (7.6, 8.6), (7.6, 0)],
              [(8.4, 0), (8.4, 7.6), (6.0, 8.6), (3.4, 7.6), (2.2, 4.6), (3.0, 1.6), (5.0, 0)], ()),
    'angle': ([(11.2, 0), (14.2, 9.8), (13.0, 12.2), (11.2, 10.4), (9.8, 10.6), (7.6, 8.2), (7.6, 0)],
              [(8.4, 0), (8.4, 7.6), (6.4, 8.8), (4.8, 7.8), (3.0, 8.2), (2.0, 5.0), (3.0, 1.6), (5.0, 0)], ()),
    'leaf': ([(11, 0), (13.4, 8.6), (14.2, 12.0), (11.6, 10.8), (7.6, 8.2), (7.6, 0)],
             [(8.4, 0), (8.4, 7.4), (5.8, 8.2), (2.0, 8.6), (3.2, 5.4), (2.6, 2.0), (5.0, 0)], ()),
    'delta': ([(11.4, 0), (12.6, 2.4), (9.0, 11.6), (3.6, 11.2), (5.0, 5.0), (7.6, 0)],
              [(8, 0), (6.0, 7.0), (3.0, 7.4), (2.4, 3.0), (3.6, 0)], ()),
    'sphinx': ([(11.4, 0), (12.8, 2.2), (10.4, 12.6), (6.8, 12.8), (6.6, 6.4), (7.6, 0)],
               [(8, 0), (7.0, 6.8), (4.4, 7.0), (3.6, 3.4), (4.6, 0)], ()),
    'burnet': ([(11, 0), (11.8, 2.4), (9.0, 10.8), (6.4, 11.0), (6.6, 7.0), (7.8, 0)],
               [(8, 0), (6.8, 5.8), (4.6, 6.2), (3.8, 3.0), (5.0, 0)], ()),
}


class Cell:
    """What a wing's paint function is told about a quarter of a cell: which cell it is in, and where it is itself."""

    def __init__(self, x, z, front, edge, near, lead):
        self.x, self.z = math.floor(x), math.floor(z)
        self.px, self.pz = x + 0.25, z + 0.25
        self.front = front  # in the forewing
        self.edge = edge  # on the outline
        self.near = near  # within two cells of the outline
        self.lead = lead  # along the leading edge

    def at(self, x, z):
        """Distance to a point (voxels)."""
        return math.hypot(self.px - x, self.pz - z)


def leaf_wing(outline, paint, k=1.0):
    """A butterfly's two wings of a side, in one: an outline scaled by k about the thorax, painted in quarters of a cell."""
    fore, hind, tails = OUTLINES[outline]
    scale = lambda poly: [((x - THORAX) * k + THORAX, z * k) for (x, z) in poly]
    fore, hind = scale(fore), scale(hind)
    cells = {}
    for x in range(-8, 36):
        for z in range(2, 32):
            at = (x / 2 + 0.25, z / 2 + 0.25)
            f, h = in_poly(fore, *at), in_poly(hind, *at)
            if f or h:
                cells[(x, z)] = f
    for x, z in tails:
        for i in (0, 1):
            for j in (0, 1):
                cells[(2 * x + i, 2 * z + j)] = False
    out = lambda x, z: z >= 2 and (x, z) not in cells
    ways = [(dx, dz) for dx in range(-4, 5) for dz in range(-4, 5)]
    rim, band = [d for d in ways if math.hypot(*d) <= 1.6], [d for d in ways if math.hypot(*d) <= 3.7]
    g = {}
    for (x, z), front in cells.items():
        edge = any(out(x + dx, z + dz) for dx, dz in rim)
        near = any(out(x + dx, z + dz) for dx, dz in band)
        lead = any(out(x + dx, z) for dx in (1, 2, 3))
        g[(x, z)] = paint(Cell(x / 2, z / 2, front, edge, near, lead))
    return g


def blades(*wings):
    """Narrow glassy wings, one behind the other. Each: (lead, width, length, sweep, paint): its leading edge at
    x = lead − sweep per cell, `width` cells deep at a cell along it, paint(cell along, cell across) → palette character."""
    g = {}
    for lead, width, length, sweep, paint in wings:
        for i in range(length):
            x = round(lead - sweep * i)
            n = width(i) if callable(width) else width
            for w in range(n):
                if i == length - 1 and w == n - 1 and w > 0:
                    continue  # round the tip
                for q in range(4):
                    g[(2 * (x - w) + q % 2, 2 * (1 + i) + q // 2)] = paint(i, w)
    return g


def fine(cells, palette):
    """(grid of the right wing, its palette, its glassy colours), its edge and veins darker. The hinge is z = 0."""
    out, pal, made = Grid(), {c: palette[c] for c in sorted(set(cells.values()))}, {}

    def tone(c, k):
        if (c, k) not in made:
            made[(c, k)] = next(ch for ch in 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' if ch not in pal)
            pal[made[(c, k)]] = shade(palette[c], k)
        return made[(c, k)]

    for (x, z), c in cells.items():
        if any((x + dx, z + dz) not in cells for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1))):
            c = tone(c, RIM)
        elif x % VEIN_EVERY == 1:
            c = tone(c, VEIN)
        out.set(x, 0, z, c)
    glassy = {ch for (c, _), ch in made.items() if c in 'GV'} | (set(pal) & {'G', 'V'})
    return out, pal, glassy


def swallowtail(c):
    if c.front:
        if c.z == 1 and c.x <= 9:
            return 'B'  # the dusky wing base
        return 'B' if c.edge else 'B' if c.lead and c.z in (3, 6, 9) else 'C' if c.near and not c.lead and (c.x + c.z) % 2 else 'B' if c.near and not c.lead else 'A'
    if c.x <= 2 and c.z >= 5 and (c.x, c.z) != (2, 6):
        return 'B'  # the tails
    return 'B' if c.edge else 'R' if (c.x, c.z) in ((4, 1), (4, 2), (5, 1)) else 'U' if c.near and c.x <= 5 else 'B' if c.near else 'A'


def cabbage_white(c):
    if c.front:
        return 'B' if c.at(13, 11) < 2.6 else 'S' if c.at(10.5, 6) < 1.1 else 'A'
    return 'C' if c.edge else 'A'


def peacock_eye(c):
    eye = c.at(12, 9) if c.front else c.at(5, 5)
    if c.front:
        return 'U' if eye < 1 else 'E' if eye < 2.1 else 'B' if eye < 2.9 or c.edge or (c.lead and c.z in (3, 5)) else 'A'
    return 'U' if eye < 1 else 'B' if eye < 2 else 'E' if eye < 2.8 else 'B' if c.edge else 'A'


def night_moth(c):
    if c.front:
        return 'C' if c.at(8.6, 6.4) < 1.1 else 'B' if c.edge or (c.z + c.x // 2) % 4 == 0 else 'A'
    return 'B' if c.edge else 'D'


def brimstone(c):
    spot = c.at(10.5, 6) if c.front else c.at(5.6, 5)
    return 'C' if spot < 1.0 else 'B' if c.edge else 'A'


def common_blue(c):
    return 'W' if c.edge else 'B' if c.near else 'C' if c.z <= 2 else 'A'


def tortoiseshell(c):
    if c.edge:
        return 'U' if (c.x + c.z) % 2 and not c.lead else 'B'
    if c.front:
        if c.lead:
            return 'W' if c.z >= 10 else 'B' if (c.z // 2) % 2 == 0 else 'C'
        return 'B' if c.near or c.at(9.4, 4.6) < 0.9 or c.at(9.6, 7.4) < 0.9 else 'A'
    return 'B' if c.near or c.z <= 2 or c.x >= 7 else 'A'


def hawk_moth(c):
    if c.front:
        return 'B' if c.edge or (c.z + c.x) % 5 == 0 else 'A'
    return 'B' if c.edge else 'C'


def red_admiral(c):
    if c.front:
        if c.at(12.4, 10) < 1.3 or c.at(11.2, 8.2) < 0.8:
            return 'W'
        return 'R' if abs((c.x - 13.2) + c.z * 0.62) <= 1.0 and 2 <= c.z <= 8 else 'A'
    return 'A' if c.edge and (c.x + c.z) % 2 else 'R' if c.near and c.x <= 6 else 'A'


def mourning_cloak(c):
    outer = not c.lead and (c.z >= 5 or c.x <= 4)
    if c.edge and outer:
        return 'B'
    if c.near and outer:
        return 'U' if (c.x + c.z) % 2 else 'D'
    return 'B' if c.front and c.lead and c.z in (6, 9) else 'A'


def apollo(c):
    if c.front:
        spots = ((11, 3.6), (10.4, 6.4), (11.8, 8.2), (9, 8))
        return 'S' if any(c.at(x, z) < 0.9 for (x, z) in spots) else 'G' if c.near and c.z >= 8 else 'A'
    eye = min(c.at(6, 3.6), c.at(4.6, 6))
    return 'R' if eye < 0.9 else 'S' if eye < 1.7 else 'A'


def orange_tip(c):
    if c.front:
        return 'S' if c.edge and c.z >= 9 else 'O' if c.z >= 7 else 'S' if c.at(10.5, 5.5) < 0.8 else 'A'
    return 'B' if h01(c.x, 0, c.z, 3) < 0.42 else 'A'


def burnet(c):
    if c.front:
        along = ((9.6, 3.2), (8.6, 6.2), (8.2, 9.2))
        return 'R' if any(c.at(x, z) < 1.15 for (x, z) in along) and not c.edge else 'A'
    return 'A' if c.edge else 'R'


def deaths_head(c):
    if c.front:
        return 'D' if c.edge else 'C' if c.z in (5, 9) and not c.lead else 'B' if h01(c.x, 0, c.z, 37) < 0.34 else 'A'
    return 'A' if c.edge or c.z in (3, 5) else 'O'
