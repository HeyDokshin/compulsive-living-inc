"""
Every insect of the collection, by family (HEY-97 / HEY-162). Imported by collection.py, which writes
the models and the wing rigs; the rules are in docs/audits/11-wildlife-vertical-slice.md, «Эталон насекомого».

All of them: a 1/24-block grid, the head at +x, mirrored across the body line (z = 0), three body
segments, eyes and feelers, legs where they show. Thin parts are chains of voxels joined face to face
(the rounding drops diagonal ones). Wings are painted with UPPERCASE palette characters — that is how
collection.py tells the parts that flap.

    ROSTER = [(name, grid, palette, options for add_bug)]
"""
import math

from voxgrid import Grid, ellipsoid, h01

FINE = 1 / 24
ROSTER = []


def add(name, grid, palette, **options):
    ROSTER.append((name, grid, palette, options))


# --- drawing --------------------------------------------------------------------------------------

def mirror(g, x, y, z, c):
    g.set(x, y, z, c)
    g.set(x, y, -z, c)


def line(a, b):
    """Cells from a to b, each sharing a face with the next."""
    x, y, z = a
    cells = [(x, y, z)]
    total = [abs(b[i] - a[i]) for i in range(3)]
    done = [0, 0, 0]
    while (x, y, z) != tuple(b):
        i = max(range(3), key=lambda k: (total[k] - done[k]) / total[k] if total[k] else -1)
        done[i] += 1
        step = 1 if b[i] > a[i] else -1
        x, y, z = (x + step * (i == 0), y + step * (i == 1), z + step * (i == 2))
        cells.append((x, y, z))
    return cells


def limb(g, c, *points, keep=False):
    """A leg, a feeler, a horn: lines through the points, on both sides. keep: do not paint over the body."""
    for a, b in zip(points, points[1:]):
        for (x, y, z) in line(a, b):
            if keep and g.has(x, y, z):
                continue
            mirror(g, x, y, z, c)


def in_poly(poly, px, pz):
    inside = False
    for i in range(len(poly)):
        (x1, z1), (x2, z2) = poly[i], poly[(i + 1) % len(poly)]
        if (z1 > pz) != (z2 > pz) and px < x1 + (pz - z1) / (z2 - z1) * (x2 - x1):
            inside = not inside
    return inside


def blade(g, y, lead, z0, length, width, sweep=0.0, paint=lambda i, w: 'G'):
    """A narrow wing: `length` cells out from z0, its leading edge at x = lead − sweep per cell, `width` cells deep
    (width may be a function of the cell along the wing); paint(cell along, cell across) → palette character."""
    for i in range(length):
        x = round(lead - sweep * i)
        for w in range(width(i) if callable(width) else width):
            if i == length - 1 and w == (width(i) if callable(width) else width) - 1 and w > 0:
                continue  # round the tip
            mirror(g, x - w, y, z0 + i, paint(i, w))


# --- butterflies and moths ---------------------------------------------------------------------------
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
    """What a wing's paint function is told about a cell."""

    def __init__(self, x, z, front, edge, near, lead):
        self.x, self.z = x, z
        self.front = front  # in the forewing
        self.edge = edge  # on the outline
        self.near = near  # within two cells of the outline
        self.lead = lead  # along the leading edge

    def at(self, x, z):
        """Distance to a point (voxels)."""
        return math.hypot(self.x + 0.5 - x, self.z + 0.5 - z)


def lepid(outline, paint, k=1.0, fat=False, feelers='club', rings='y', abdomen=7):
    """Two wings a side from an outline scaled by k about the thorax; the body rides on top of them.
    fat: a moth's thick furry body; feelers: club | feather | long; rings: colour of every other abdomen ring."""
    g = Grid()
    fore, hind, tails = OUTLINES[outline]
    scale = lambda poly: [((x - 9) * k + 9, z * k) for (x, z) in poly]
    fore, hind = scale(fore), scale(hind)
    cells = {}
    for x in range(-4, 18):
        for z in range(1, 16):
            f, h = in_poly(fore, x + 0.5, z + 0.5), in_poly(hind, x + 0.5, z + 0.5)
            if f or h:
                cells[(x, z)] = f
    for tail in tails:
        cells[tail] = False
    out = lambda x, z: z >= 1 and (x, z) not in cells
    for (x, z), front in cells.items():
        edge = any(out(x + dx, z + dz) for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        near = any(out(x + dx, z + dz) for dx in range(-2, 3) for dz in range(-2, 3) if abs(dx) + abs(dz) <= 2)
        lead = out(x + 1, z) or out(x + 2, z)
        mirror(g, x, 2, z, paint(Cell(x, z, front, edge, near, lead)))
    tail = 8 - abdomen
    for x in range(tail, 8):
        g.set(x, 2, 0, 'k')
        g.set(x, 3, 0, rings if (x - tail) % 2 == 1 and x < 7 else 'k')
        if fat and x > tail:
            mirror(g, x, 3, 1, rings if (x - tail) % 2 == 1 and x < 7 else 'k')
    for x in range(8, 11):
        g.set(x, 2, 0, 'k')
        g.set(x, 3, 0, 'f')
        mirror(g, x, 3, 1, 'f' if fat or x == 10 else rings)
        if fat:
            g.set(x, 4, 0, 'f')
    g.set(11, 2, 0, 'k')
    g.set(11, 3, 0, 'k')
    mirror(g, 11, 3, 1, 'e')
    if feelers == 'feather':
        limb(g, 'k', (12, 3, 1), (12, 3, 3), (13, 3, 3))
    elif feelers == 'long':
        limb(g, 'k', (12, 3, 1), (14, 3, 1), (14, 3, 2), (15, 3, 2))
    else:
        limb(g, 'k', (12, 3, 1), (13, 3, 1))
        mirror(g, 14, 3, 2, 'k')
    return g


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


BODY = {'k': '#2c2832', 'f': '#4a4038', 'e': '#7a4030'}
add('swallowtail', lepid('papilio', swallowtail), {'A': '#ffe45c', 'B': '#2e2a36', 'C': '#fff3a8', 'U': '#4f8ff2', 'R': '#f2553e', **BODY, 'y': '#f0cc4a'})
add('cabbage_white', lepid('round', cabbage_white, rings='y'), {'A': '#fffef4', 'B': '#4a4e5a', 'S': '#3a3c46', 'C': '#eef0d8', 'k': '#4e4a52', 'f': '#8a8a90', 'e': '#3a4a3a', 'y': '#c8c8cc'})
add('peacock_eye', lepid('angle', peacock_eye, rings='y'), {'A': '#c8402e', 'B': '#3a2228', 'U': '#5ea4f5', 'E': '#ffe07a', 'k': '#33262a', 'f': '#5a3a30', 'e': '#201a1e', 'y': '#4a3232'})
add('moth', lepid('delta', night_moth, fat=True, feelers='feather', rings='y'), {'A': '#d8c2a2', 'B': '#96785a', 'C': '#f6e6c4', 'D': '#eedcc0', 'k': '#6e5846', 'f': '#b09a7e', 'e': '#2a2420', 'y': '#8e745c'})
add('winter_moth', lepid('delta', night_moth, k=0.9, feelers='feather', rings='y', abdomen=6), {'A': '#e6ecf6', 'B': '#9cb4d2', 'C': '#ffffff', 'D': '#f6f9ff', 'k': '#6c7c94', 'f': '#aebcd0', 'e': '#2a3040', 'y': '#93a4bc'})
add('brimstone', lepid('leaf', brimstone, rings='y'), {'A': '#f4f07a', 'B': '#cfd45c', 'C': '#f29a3c', 'k': '#5c5c3a', 'f': '#a8aa62', 'e': '#3a3a26', 'y': '#8a8a52'})
add('common_blue', lepid('round', common_blue, k=0.82, rings='y', abdomen=6), {'A': '#6aa8ff', 'B': '#3a5cc0', 'C': '#a8ccff', 'W': '#f8faff', 'k': '#3a3c58', 'f': '#8a9cc8', 'e': '#20222e', 'y': '#5a6490'})
add('tortoiseshell', lepid('angle', tortoiseshell, rings='y'), {'A': '#f88a32', 'B': '#30242a', 'C': '#ffdc5a', 'U': '#5a82f0', 'W': '#fff8ee', 'k': '#3a2a2c', 'f': '#7a5234', 'e': '#201a1c', 'y': '#5a3e34'})
add('hawk_moth', lepid('sphinx', hawk_moth, k=0.92, fat=True, feelers='long', rings='w', abdomen=7), {'A': '#b8a2a8', 'B': '#7c6470', 'C': '#ff8cae', 'k': '#5a4654', 'f': '#a08c94', 'e': '#2a2028', 'w': '#f4ecee'})
add('red_admiral', lepid('angle', red_admiral, rings='y'), {'A': '#2c2428', 'R': '#f4582a', 'W': '#ffffff', 'k': '#2a2226', 'f': '#4a3c38', 'e': '#6a4634', 'y': '#3c3034'})
add('mourning_cloak', lepid('angle', mourning_cloak, rings='y'), {'A': '#6a2230', 'B': '#f8e8b0', 'U': '#5a8cf0', 'D': '#30181e', 'k': '#33202a', 'f': '#5a3038', 'e': '#1c1418', 'y': '#48262e'})
add('apollo', lepid('round', apollo, k=1.08, rings='y'), {'A': '#fbfbf2', 'G': '#c9d0d4', 'S': '#2c2e34', 'R': '#f0382e', 'k': '#4c4a4e', 'f': '#9a9690', 'e': '#26262a', 'y': '#77747a'})
add('orange_tip', lepid('round', orange_tip, k=0.9, rings='y', abdomen=6), {'A': '#ffffff', 'B': '#a8c080', 'O': '#ff9020', 'S': '#4c4440', 'k': '#50545a', 'f': '#9aa0a4', 'e': '#2a2c30', 'y': '#787c84'})
add('six_spot_burnet', lepid('burnet', burnet, fat=True, feelers='long', rings='k', abdomen=6), {'A': '#1c4442', 'R': '#ee2c34', 'k': '#1c242a', 'f': '#24383c', 'e': '#101418'})
add('deaths_head_moth', lepid('sphinx', deaths_head, k=1.12, fat=True, feelers='feather', rings='y', abdomen=8),
    {'A': '#3c2e28', 'B': '#7c6044', 'C': '#b89a6c', 'D': '#2a201c', 'O': '#f2b434', 'k': '#2e2624', 'f': '#e4c878', 'e': '#181414', 'y': '#f0c040'})


# --- bees, wasps, flies -----------------------------------------------------------------------------

def bee(abdomen, bands, thorax, collar=None, waist=False, eyes=1, feelers=2, wings=(7, 2, 0.55), sting=False, face='k'):
    """abdomen: (length, height, width) radii·2 of the banded abdomen; bands(x from the tail tip) → colour;
    thorax: (length, height, width); collar: colour of the fur behind the head; waist: a wasp's thin waist;
    eyes: half-width of the eyes (2 = a fly's huge ones); wings: (length, width, sweep back per cell)."""
    g = Grid()
    al, ah, aw = abdomen
    tl, th, tw = thorax
    cy = 3.0
    ellipsoid(g, al / 2, cy, 0.5, al / 2, ah / 2, aw / 2, lambda x, y, z: bands(x))
    if sting:
        g.set(-1, 2, 0, 'k')
    x0 = al + (1 if waist else 0)
    if waist:
        g.set(al, 2, 0, 'k')
    tc = x0 + tl / 2 - 0.3
    ellipsoid(g, tc, cy + 0.2, 0.5, tl / 2, th / 2, tw / 2, lambda x, y, z: collar if collar and x >= tc + tl / 2 - 1.2 else 'f')
    hx = int(x0 + tl - 0.4)
    for y in (2, 3):
        for z in (-1, 0, 1):
            g.set(hx, y, z, face if z == 0 or y == 2 else 'e')
        g.set(hx + 1, y, 0, face)
    for z in range(1, eyes + 1):
        mirror(g, hx, 3, z, 'e')
        if eyes > 1:
            mirror(g, hx, 2, z, 'e')
            mirror(g, hx + 1, 3, 1, 'e')
    limb(g, 'l', (hx + 1, 4, 1), (hx + feelers, 4, 1), (hx + feelers, 4, 2))
    top = max(y for (x, y, z) in g.v if int(tc) == x)
    length, width, sweep = wings
    half = int(tw / 2)
    blade(g, top, int(tc) + 1, half, length, lambda i: width if 0 < i < length - 1 else max(1, width - 2), sweep, lambda i, w: 'V' if w == 0 else 'G')
    for i, x in enumerate((int(tc) - 1, int(tc), int(tc) + 1)):
        limb(g, 'l', (x, 1, half), (x + i - 1, 1, half + 1), (x + i - 1, 0, half + 1), keep=True)
    return g


add('bumblebee', bee((7.4, 5.4, 6.0), lambda x: 'w' if x <= 1 else 'k' if x <= 3 else 'a' if x <= 5 else 'k', (4.6, 5.0, 5.6), collar='a', wings=(7, 4, 0.6)),
    {'a': '#ffd23a', 'k': '#322a2c', 'w': '#fbf6ea', 'f': '#3c3234', 'e': '#1a1618', 'l': '#2a2224', 'G': '#eef6fc', 'V': '#c4d6e4'}, glassy=0.4)
add('honeybee', bee((7.6, 4.0, 4.2), lambda x: 'k' if x % 2 == 0 else 'a', (4.0, 4.0, 4.4), wings=(8, 4, 0.6)),
    {'a': '#f0a83a', 'k': '#5a3a26', 'f': '#b08a52', 'e': '#2a1e18', 'l': '#4a3222', 'G': '#f2f8fc', 'V': '#cfdce6'}, glassy=0.4)
add('wasp', bee((8.0, 3.6, 3.6), lambda x: 'k' if x in (0, 3, 6) else 'a', (4.0, 3.8, 3.8), collar='a', waist=True, feelers=3, wings=(9, 4, 0.75), sting=True, face='a'),
    {'a': '#ffe22e', 'k': '#2a2426', 'f': '#2a2426', 'e': '#1a1618', 'l': '#f0c02a', 'G': '#f4f6ee', 'V': '#d2c8a8'}, glassy=0.4)
add('hoverfly', bee((6.0, 2.6, 4.2), lambda x: 'k' if x in (1, 3, 5) else 'a', (3.4, 3.2, 3.8), eyes=2, feelers=1, wings=(7, 4, 0.35)),
    {'a': '#ffb936', 'k': '#3a2e2a', 'f': '#8a7440', 'e': '#8c3226', 'l': '#5a4632', 'G': '#eef8fc', 'V': '#c2d8e2'}, glassy=0.4)


# --- dragonflies, damselflies, lacewings ---------------------------------------------------------------

def netwing(abdomen=14, stout=True, eyes='joined', wings=((15, 2, 9, 0.0), (12, 2, 9, 0.0)), root=True, mark=7, feelers=0, spots=False):
    """A long ringed abdomen, a thorax, a head that is mostly eyes, two pairs of narrow wings.
    stout: a dragonfly's thick thorax and a second row under the abdomen; eyes: joined (dragonfly) | apart (damselfly) | small;
    wings: (leading edge x, width, length, sweep back per cell) per pair; root: the hind pair is broader at the root;
    mark: the cell along the wing with the dark mark (None: none); spots: dark spots along the wings."""
    g = Grid()
    for x in range(12 - abdomen, 12):
        ring = x % 3 == 0
        g.set(x, 2, 0, 'b' if ring else 'a')
        if stout and x >= 7:
            g.set(x, 1, 0, 'b' if ring else 'w')
    for x in range(12, 16):
        for z in (-1, 0, 1) if stout else (0,):
            for y in (1, 2, 3):
                if abs(z) == 1 and y == 3 and x in (12, 15):
                    continue
                g.set(x, y, z, 'b' if y == 3 and z == 0 else 'w' if y == 1 else 'a')
        if not stout and x in (13, 14):
            mirror(g, x, 2, 1, 'a')
    for y in (1, 2):
        g.set(16, y, 0, 'a')
        g.set(17, y, 0, 'w')
    if eyes == 'joined':
        for x in (16, 17):
            for y in (2, 3):
                mirror(g, x, y, 1, 'e')
        mirror(g, 16, 2, 2, 'e')
        g.set(16, 3, 0, 'e')
    elif eyes == 'apart':
        limb(g, 'e', (16, 2, 1), (16, 2, 2))
        mirror(g, 17, 2, 2, 'e')
    else:
        mirror(g, 17, 2, 1, 'e')
    if feelers:
        limb(g, 'l', (18, 2, 1), (17 + feelers, 2, 1), (17 + feelers, 2, 2))
    for x in (14, 15, 16):  # legs held in a basket under the chest
        mirror(g, x, 0, 1 if stout else 0, 'l')
    side = 2 if stout else 1
    for n, (lead, width, length, sweep) in enumerate(wings):
        paint = lambda i, w: 'P' if (i == mark and w == 0) or (spots and i % 3 == 1 and w == 1) else 'V' if w == 0 else 'G'
        blade(g, 3, lead, side, length, width, sweep, paint)
        if root and n == 1:
            for z in range(side + 1, side + 5):
                mirror(g, lead - width, 3, z, 'G')
    return g


DARTER = {'w': '#b8ecf6', 'l': '#22323e', 'G': '#e2f4fc', 'V': '#b4d8ec', 'P': '#4a6076'}
add('dragonfly', netwing(), {'a': '#3cc2ea', 'b': '#1f6f9e', 'e': '#1d8a74', **DARTER}, gloss={'e': 0.8}, glassy=0.42)
add('red_dragonfly', netwing(abdomen=11, wings=((15, 2, 8, 0.0), (12, 2, 8, 0.0))),
    {'a': '#f2583c', 'b': '#b0342c', 'w': '#f8b89a', 'e': '#8a2a26', 'l': '#3a2222', 'G': '#fff2e6', 'V': '#f0c8a8', 'P': '#b8482e'}, gloss={'e': 0.8}, glassy=0.42)
add('damselfly', netwing(abdomen=13, stout=False, eyes='apart', wings=((15, 2, 9, 0.75), (13, 2, 9, 0.85)), root=False, mark=None, spots=False),
    {'a': '#2f7cf0', 'b': '#1c3f9a', 'w': '#9cc4ff', 'e': '#10204a', 'l': '#1a2440', 'G': '#3f66d8', 'V': '#2a48a8', 'P': '#1c2f7a'}, gloss={'e': 0.8, 'G': 0.6}, glassy=0.72)
add('lacewing', netwing(abdomen=8, stout=False, eyes='small', wings=((15, 4, 9, 0.75), (11, 2, 5, 0.75)), root=False, mark=None, feelers=4),
    {'a': '#9ee86a', 'b': '#7cc850', 'w': '#c8f4a0', 'e': '#f4c83a', 'l': '#5c9a3c', 'G': '#e2fbd8', 'V': '#a8e088', 'P': '#7cc850'}, gloss={'e': 0.85}, glassy=0.42)
add('antlion', netwing(abdomen=12, stout=False, eyes='small', wings=((15, 2, 11, 0.35), (12, 2, 10, 0.45)), root=False, mark=9, feelers=2, spots=True),
    {'a': '#8a7c6c', 'b': '#5c5048', 'w': '#b8ac9a', 'e': '#2c2620', 'l': '#4a4038', 'G': '#eae4d8', 'V': '#c2b8a4', 'P': '#5c5048'}, glassy=0.42)


# --- beetles and bugs ----------------------------------------------------------------------------------

def beetle(shell, paint, shield, head=(2, 3, 2), legs=(1, 'l'), feelers=(), extra=None, lift=1):
    """shell: (length, width, height) of the wing cases; paint(x, y, |z|) → colour;
    shield: (length, width, height, colour or a function like paint) of the pronotum; head: (length, width, height);
    legs: (reach past the rim, colour); feelers: points of one feeler from the head's front corner (dx, dy, dz);
    extra(g, x of the head's front): horns, jaws, oars; lift: how high the belly is carried."""
    g = Grid()
    L, W, H = shell
    half = W // 2
    ellipsoid(g, L / 2, lift + 0.5, 0.5, L / 2 + 0.2, H, W / 2, lambda x, y, z: paint(x, y, abs(z)), only_top=True)
    pl, pw, ph, pc = shield
    px = L + pl / 2 - 0.4
    front = Grid()
    ellipsoid(front, px, lift + 0.5, 0.5, pl / 2 + 0.5, ph, pw / 2, lambda x, y, z: pc(x, y, abs(z)) if callable(pc) else pc, only_top=True)
    for (x, y, z), c in front.v.items():
        if x >= L:  # the shield starts where the wing cases end
            g.set(x, y, z, c)
    hl, hw, hh = head
    hx = int(L + pl)
    for x in range(hx, hx + hl):
        for z in range(-(hw // 2), hw // 2 + 1):
            for y in range(lift, lift + hh):
                if x == hx + hl - 1 and abs(z) == hw // 2 and hw > 1 and hl > 1:
                    continue
                g.set(x, y, z, 'k')
    mirror(g, hx, lift + hh - 1, hw // 2, 'e')
    front = hx + hl - 1
    if feelers:
        pts = [(front + dx, lift + hh - 1 + dy, max(1, hw // 2) + dz) for (dx, dy, dz) in feelers]
        limb(g, 'l', (front, lift + hh - 1, max(1, hw // 2)), *pts, keep=True)
    reach, lc = legs
    for i, x in enumerate((int(L * 0.2), int(L * 0.62), hx - 1)):
        rim = max(abs(z) for (xx, y, z) in g.v if xx == x and y == lift)
        slant = (-1, 0, 1)[i]
        limb(g, lc, (x, lift, rim + 1), (x, lift, rim + reach), (x + slant, lift, rim + reach), (x + slant, 0, rim + reach), keep=True)
    if extra:
        extra(g, front, lift)
    return g


def rhino_horn(g, x, y):
    for cell in line((x + 1, y, 0), (x + 2, y, 0)) + line((x + 2, y + 1, 0), (x + 3, y + 1, 0)) + line((x + 3, y + 2, 0), (x + 3, y + 4, 0)) + [(x + 2, y + 4, 0)]:
        g.set(*cell, 'h')
    g.set(x - 3, y + 4, 0, 'h')  # the small horn on the shield
    g.set(x - 2, y + 4, 0, 'h')


def stag_jaws(g, x, y):
    limb(g, 'h', (x + 1, y, 2), (x + 4, y, 2), (x + 4, y, 3), (x + 6, y, 3), (x + 6, y, 2))
    mirror(g, x + 3, y, 1, 'h')  # the inner tooth


def chafer_extra(g, x, y):
    for cell in ((-1, y, 0), (-2, y, 0)):  # the pointed tail
        g.set(*cell, 'k')
    limb(g, 'h', (x + 2, y + 1, 2), (x + 2, y + 1, 3))  # the fans at the feelers' tips


def tiger_jaws(g, x, y):
    limb(g, 'h', (x + 1, y, 1), (x + 2, y, 1))
    for z in (2, 3):
        mirror(g, x - 1, y + 1, z, 'e')


def diver_oars(g, x, y):
    limb(g, 'l', (3, y, 5), (3, y, 6), (1, y, 6), (1, y, 8), (-1, y, 8))
    limb(g, 'l', (0, y, 7), (-1, y, 7))


def lantern(g, x, y):
    for xx in (0, 1):
        for z in (-1, 0, 1):
            if g.has(xx, y, z):
                g.set(xx, y, z, 'y')
    g.set(-1, y, 0, 'y')


def longhorns(g, x, y):
    cells = line((x, y + 1, 1), (x + 1, y + 1, 1)) + line((x + 1, y + 1, 2), (x + 1, y + 1, 4)) + line((x, y + 1, 4), (x - 4, y + 1, 6)) + line((x - 5, y + 1, 6), (x - 15, y + 1, 8))
    for i, (cx, cy, cz) in enumerate(cells):
        mirror(g, cx, cy, cz, 'k' if (i // 2) % 2 else 'a')


def ladybug(x, y, z):
    spots = {(7, 0), (8, 0), (6, 2), (6, 3), (7, 2), (3, 1), (4, 1), (3, 2), (4, 2), (1, 2), (1, 3), (0, 2)}
    return 'k' if (x, z) in spots else 'd' if z == 0 else 'a'


def firebug(x, y, z):
    return 'k' if x <= 0 or (x >= 7 and z <= 1 and x - 7 >= z) or (x in (3, 4) and z in (1, 2)) else 'a'


def rosalia(x, y, z):
    return 'k' if (x in (9, 10) and z >= 1) or x in (5, 6) or (x == 2 and z == 1) else 'b' if z == 0 else 'a'


SHELL = 0.7
add('ladybug', beetle((9, 9, 3.7), ladybug, (1.2, 5, 2.6, lambda x, y, z: 'w' if z == 2 and y == 2 else 'k'), head=(1, 3, 2), feelers=((1, 0, 0),)),
    {'a': '#f23c34', 'd': '#c92a2a', 'k': '#2a2228', 'w': '#fff6e8', 'e': '#fff6e8', 'l': '#3a2e30'}, gloss={'a': SHELL, 'd': SHELL, 'k': 0.6})
add('rhino_beetle', beetle((10, 9, 4.4), lambda x, y, z: 'd' if z == 0 else 'c' if y >= 4 and z == 2 else 'a', (4, 8, 3.6, 'b'), head=(2, 3, 2), legs=(2, 'l'), extra=rhino_horn),
    {'a': '#8a4c38', 'b': '#6a382a', 'c': '#b47458', 'd': '#5c3024', 'k': '#4e2c22', 'h': '#3c2018', 'e': '#1c100c', 'l': '#4a281e'}, gloss={'a': SHELL, 'b': SHELL, 'c': SHELL, 'h': SHELL})
add('stag_beetle', beetle((10, 7, 2.8), lambda x, y, z: 'd' if z == 0 else 'a', (3, 8, 2.6, 'k'), head=(3, 7, 2), legs=(2, 'l'), feelers=((1, 0, 1), (1, 0, 2)), extra=stag_jaws),
    {'a': '#7c3a2c', 'd': '#5a261e', 'k': '#2e1c1a', 'h': '#9a4a34', 'e': '#120c0c', 'l': '#2e1c1a'}, gloss={'a': SHELL, 'k': 0.6, 'h': SHELL})
add('cockchafer', beetle((10, 7, 3.6), lambda x, y, z: 'w' if y == 1 and z == 3 and x % 2 == 0 else 'd' if z in (0, 2) and y >= 2 else 'a', (3, 6, 3.0, 'k'), head=(2, 3, 2), feelers=((1, 0, 0), (1, 0, 1)), extra=chafer_extra),
    {'a': '#c47848', 'd': '#a25e36', 'w': '#fff8ee', 'k': '#3c2a26', 'h': '#e09a4a', 'e': '#140e0c', 'l': '#6a4028'}, gloss={'a': 0.6})
add('rose_chafer', beetle((9, 8, 3.2), lambda x, y, z: 'w' if (x, z) in ((2, 2), (5, 3), (6, 1)) else 'd' if z == 0 or (x >= 7 and z <= 1) else 'a', (3, 6, 2.6, 'b'), head=(2, 3, 2), feelers=((1, 0, 1),)),
    {'a': '#3ed672', 'b': '#2eb45c', 'd': '#22904a', 'w': '#f2fff2', 'k': '#1e5a34', 'e': '#0c2014', 'l': '#226a3c'}, gloss={'a': 0.9, 'b': 0.9, 'd': 0.9})
add('firebug', beetle((9, 6, 1.9), firebug, (2, 5, 1.7, lambda x, y, z: 'k' if z <= 1 else 'a'), head=(2, 3, 1), feelers=((2, 0, 0), (2, 0, 2), (3, 0, 2))),
    {'a': '#f2443a', 'k': '#2c2428', 'e': '#f2443a', 'l': '#2c2428'})
add('rosalia_longicorn', beetle((12, 5, 2.4), rosalia, (2, 4, 2.0, lambda x, y, z: 'k' if z == 0 else 'a'), head=(2, 3, 2), legs=(2, 'k'), extra=longhorns),
    {'a': '#8cb4d8', 'b': '#7aa2c8', 'k': '#20242e', 'e': '#101218', 'l': '#20242e'})
add('golden_ground_beetle', beetle((11, 6, 2.6), lambda x, y, z: 'c' if z in (1, 3) else 'a', (3, 5, 2.2, 'c'), head=(2, 3, 2), legs=(2, 'l'), feelers=((2, 0, 0), (2, 0, 2), (3, 0, 2))),
    {'a': '#5cc46a', 'c': '#d89a3c', 'k': '#3a2e22', 'e': '#14100c', 'l': '#b4522c'}, gloss={'a': 0.9, 'c': 0.9})
add('tiger_beetle', beetle((9, 5, 2.2), lambda x, y, z: 's' if (x, z) in ((1, 1), (4, 2), (5, 2), (7, 1)) else 'a', (2, 3, 1.8, 'c'), head=(2, 5, 2), legs=(3, 'l'), feelers=((2, 0, 0), (2, 0, 2)), extra=tiger_jaws),
    {'a': '#2eb86a', 'c': '#b47a3c', 's': '#fff2c4', 'k': '#1e6a48', 'h': '#f4e8c0', 'e': '#181c18', 'l': '#8a5a34'}, gloss={'a': 0.85, 'c': 0.85, 'e': 0.8})
add('dor_beetle', beetle((8, 8, 4.0), lambda x, y, z: 'd' if z % 2 else 'a', (4, 8, 3.4, 'c'), head=(2, 5, 2), legs=(2, 'l'), feelers=((1, 0, 1),)),
    {'a': '#23233a', 'c': '#2c2c4c', 'd': '#3c4c9a', 'k': '#1a1a2a', 'e': '#0a0a12', 'l': '#1c1c2e'}, gloss={'a': 0.85, 'c': 0.85, 'd': 0.85})
add('diving_beetle', beetle((11, 8, 2.2), lambda x, y, z: 'c' if y == 1 and z >= 3 else 'a', (3, 7, 2.0, lambda x, y, z: 'c' if z >= 3 or x >= 13 else 'a'), head=(2, 5, 1), legs=(1, 'l'), extra=diver_oars, lift=0),
    {'a': '#35402a', 'c': '#e8c04a', 'k': '#2a3222', 'e': '#12160e', 'l': '#b88c3a'}, gloss={'a': 0.85})
add('firefly', beetle((9, 5, 2.3), lambda x, y, z: 'b' if z == 2 else 'k', (2, 5, 1.8, lambda x, y, z: 'k' if z == 0 else 'a'), head=(1, 3, 1), feelers=((2, 0, 0),), extra=lantern),
    {'k': '#4c4654', 'b': '#8a7c6a', 'a': '#f4845a', 'y': '#f8ff92', 'e': '#16141a', 'l': '#3a3640'}, gloss={'y': 0.8})


# --- grasshoppers, crickets, cicadas -----------------------------------------------------------------------

def hopper(length=8, height=3, feelers=((1, 1, 0), (2, 1, 0)), cerci=False, paint=lambda x, y, z: 'a', wings=0):
    """A body pressed flat from the sides, a saddle behind a tall head, hind legs folded into a peak.
    length: of the abdomen and folded wings; wings: how far they reach past the tail; cerci: two tail threads."""
    g = Grid()
    for x in range(-wings, length):
        top = 2 + max(1, round(height * (0.45 + 0.55 * (x + wings) / (length + wings))))
        for y in range(2, top + 1):
            for z in (-1, 0, 1):
                if abs(z) == 1 and (y == top or x < 1):
                    continue
                g.set(x, y, z, 'b' if y == top else paint(x, y, abs(z)))
    for x in range(length, length + 3):  # the saddle
        for y in range(2, 3 + height):
            for z in (-1, 0, 1):
                if abs(z) == 1 and y == 2 + height:
                    continue
                g.set(x, y, z, 'c' if y == 2 + height else paint(x, y, abs(z)))
    hx = length + 3
    for x in (hx, hx + 1):
        for y in range(2, 2 + height):
            for z in (-1, 0, 1):
                if x == hx + 1 and (abs(z) == 1 or y == 1 + height):
                    continue
                g.set(x, y, z, 'a')
    mirror(g, hx, 1 + height, 1, 'e')
    limb(g, 'l', (hx + 1, height, 1), *[(hx + 1 + dx, height + dy, 1 + dz) for (dx, dy, dz) in feelers], keep=True)
    knee = (length - 5, 4 + height, 2)
    limb(g, 'a', (length - 1, 3, 2), knee)  # thigh
    limb(g, 'a', (length - 2, 3, 2), (length - 4, 3 + height, 2))
    limb(g, 'l', knee, (length - 6, 0, 2), (length - 4, 0, 2))  # shin and foot
    limb(g, 'l', (length + 1, 2, 2), (length + 1, 0, 2), (length + 1, 0, 3))
    limb(g, 'l', (hx - 1, 2, 2), (hx, 2, 2), (hx, 0, 2), (hx, 0, 3))
    if cerci:
        limb(g, 'l', (-wings - 1, 2, 1), (-wings - 3, 2, 1))
    return g


def speckle(x, y, z):
    return 's' if h01(x, y, z, 23) < 0.22 else 'a'


add('grasshopper', hopper(), {'a': '#7ed65c', 'b': '#4f9e3a', 'c': '#a8e88a', 'e': '#2e3a1e', 'l': '#4c8a36'})
add('locust', hopper(length=10, height=3, paint=speckle, wings=2), {'a': '#d2bc62', 'b': '#8e7c3e', 'c': '#e8d88a', 's': '#7a5c30', 'e': '#3c2c1c', 'l': '#a08640'})
add('cricket', hopper(length=7, height=2, feelers=((1, 1, 0), (1, 2, 0), (-6, 2, 1), (-9, 1, 2)), cerci=True), {'a': '#6a4630', 'b': '#3e2a20', 'c': '#8a6040', 'e': '#1a100c', 'l': '#4c3224'})


def cicada():
    """A stout wedge of a body, a broad blunt head with the eyes at its corners, glassy wings pitched like a roof."""
    g = Grid()
    ellipsoid(g, 5, 2.6, 0.5, 5.2, 2.2, 2.6, lambda x, y, z: 'b' if x % 2 == 0 and x <= 5 else 'a')
    ellipsoid(g, 9.6, 2.8, 0.5, 2.4, 2.3, 3.2, lambda x, y, z: 'b' if abs(z) == 1 and y >= 4 else 'a')
    for z in range(-2, 3):
        for y in (2, 3):
            g.set(12, y, z, 'k' if y == 2 else 'a')
    mirror(g, 12, 3, 3, 'e')
    mirror(g, 12, 2, 3, 'e')
    limb(g, 'l', (13, 3, 1), (13, 3, 2))
    for x in range(-3, 10):
        for (y, z) in ((4, 2), (3, 2), (3, 3), (2, 3), (2, 4)):  # the back shows between the two panes
            if (x <= -2 and z == 4) or (x >= 8 and z >= 3) or g.has(x, y, z):
                continue
            mirror(g, x, y, z, 'V' if x in (0, 4) or z == 2 else 'G')
    for x in (4, 7, 10):
        limb(g, 'l', (x, 1, 2), (x, 0, 2), (x, 0, 3), keep=True)
    return g


def springtail():
    """A plump little body of shrinking segments, short feelers, a forked spring under the tail."""
    g = Grid()
    for i, (cx, r) in enumerate(((1.5, 1.5), (3.6, 1.9), (5.8, 1.7), (7.6, 1.3))):
        ellipsoid(g, cx, 1.8, 0.5, r, r * 0.9, r, 'a' if i % 2 else 'b')
    mirror(g, 8, 2, 1, 'e')
    limb(g, 'l', (9, 2, 1), (10, 2, 1))
    limb(g, 'l', (0, 1, 1), (-1, 1, 1), (-1, 0, 1), (-2, 0, 1))
    for x in (3, 5, 7):
        limb(g, 'l', (x, 1, 2), (x, 0, 2), keep=True)
    return g


add('cicada', cicada(), {'a': '#74b25a', 'b': '#2f3a2a', 'k': '#2f3a2a', 'e': '#e0483a', 'l': '#4a6a3a', 'G': '#e8f6ee', 'V': '#9cc4a8'}, gloss={'e': 0.8}, wings=None)
add('springtail', springtail(), {'a': '#7a94d8', 'b': '#546eb0', 'e': '#1c2440', 'l': '#44589a'})


# --- the ones of their own kind ---------------------------------------------------------------------------

def mantis():
    """A long abdomen under leaf wings, a thin raised chest, a triangle head, forelegs folded as in prayer."""
    g = Grid()
    for x in range(0, 9):
        for z in (-1, 0, 1):
            if abs(z) == 1 and x in (0, 8):
                continue
            g.set(x, 2, z, 'b')
            g.set(x, 3, z, 'w' if z == 0 and x < 8 else 'a')
    for i, x in enumerate(range(9, 14)):  # the chest rises towards the head
        g.set(x, 3 + i // 2, 0, 'a')
        g.set(x, 4 + i // 2, 0, 'a')
    for z in (-1, 0, 1):
        g.set(14, 6, z, 'a')
    g.set(14, 5, 0, 'a')
    mirror(g, 14, 7, 1, 'e')
    mirror(g, 14, 6, 2, 'e')
    limb(g, 'l', (14, 7, 0), (15, 7, 1), (15, 8, 1))
    limb(g, 'a', (12, 4, 1), (15, 4, 1), (15, 5, 1), (13, 5, 1))  # forelegs: out, up and folded back
    limb(g, 's', (15, 3, 1), (15, 2, 1))
    for x, slant in ((3, -2), (7, 1)):
        limb(g, 'l', (x, 2, 2), (x, 2, 3), (x + slant, 2, 3), (x + slant, 0, 3), (x + slant, 0, 4))
    return g


def stick_insect():
    """A twig: a very long thin body with knots, six long thin legs spread wide, feelers held straight ahead."""
    g = Grid()
    for x in range(0, 22):
        g.set(x, 3, 0, 'b' if x in (5, 11, 16) else 'a')
    g.set(22, 3, 0, 'a')
    mirror(g, 22, 3, 1, 'e')
    limb(g, 'l', (23, 3, 1), (26, 3, 1))
    for x, slant in ((6, -3), (12, -1), (17, 3)):
        limb(g, 'a', (x, 3, 1), (x, 4, 1), (x, 4, 3), (x + slant, 4, 3), (x + slant, 0, 5), (x + slant, 0, 6))
    return g


def earwig():
    """A flat brown body in rings, short wing cases, a pair of pincers at the tail, feelers ahead."""
    g = Grid()
    for x in range(0, 13):
        for z in (-1, 0, 1):
            if abs(z) == 1 and x in (0, 12):
                continue
            g.set(x, 1, z, 'b')
            g.set(x, 2, z, 'c' if 7 <= x <= 9 else 'k' if x >= 11 else 'b' if x % 2 else 'a')
    mirror(g, 12, 2, 1, 'e')
    limb(g, 'l', (13, 2, 1), (15, 2, 1), (15, 2, 2), (16, 2, 2))
    limb(g, 'p', (-1, 1, 1), (-3, 1, 1), (-3, 1, 2), (-5, 1, 2), (-5, 1, 1))  # the pincers curve in at the tips
    for x, slant in ((3, -1), (7, 0), (10, 1)):
        limb(g, 'l', (x, 1, 2), (x, 1, 3), (x + slant, 1, 3), (x + slant, 0, 3))
    return g


def ant():
    """Three beads — head, chest, a big gaster — on a thread of a waist, elbowed feelers, six long legs."""
    g = Grid()
    ellipsoid(g, 2.6, 2.6, 0.5, 2.7, 1.9, 2.0, lambda x, y, z: 'b' if x in (1, 3) else 'a')
    g.set(5, 2, 0, 'b')
    ellipsoid(g, 7.4, 2.5, 0.5, 1.9, 1.3, 1.3, 'a')
    g.set(9, 2, 0, 'b')
    ellipsoid(g, 11, 2.7, 0.5, 1.6, 1.6, 1.8, 'a')
    mirror(g, 11, 3, 2, 'e')
    limb(g, 'l', (12, 3, 1), (13, 3, 1), (13, 4, 1), (13, 4, 2), (14, 4, 2))
    for x, slant in ((6, -2), (7, 0), (8, 2)):
        limb(g, 'l', (x, 2, 2), (x, 3, 2), (x, 3, 3), (x + slant, 3, 3), (x + slant, 0, 4), keep=True)
    return g


def caterpillar():
    """A row of soft humps arched in the middle, dots along the sides, a dark head, stubby feet."""
    g = Grid()
    for i in range(7):
        x, up = 1 + i * 2, (0, 1, 2, 2, 1, 0, 0)[i]
        ellipsoid(g, x + 0.5, 1.8 + up, 0.5, 1.5, 1.6, 1.6, lambda xx, y, z, i=i: 's' if abs(z) == 1 and y == 2 + up and xx % 2 else 'b' if i % 2 else 'a')
        if up < 2:
            limb(g, 'l', (x, 0 + up, 1), (x, 0, 1), keep=True)
    ellipsoid(g, 15.4, 1.9, 0.5, 1.3, 1.5, 1.5, 'k')
    mirror(g, 16, 2, 1, 'e')
    g.set(0, 3, 0, 'k')  # the tail spike
    return g


def spider():
    """A round abdomen with a pale cross, a small front part with eight eyes' worth of shine, eight bent legs."""
    g = Grid()
    cross = lambda x, y, z: 'c' if (z == 0 and 1 <= x <= 5) or (x == 4 and abs(z) <= 2) else 'b' if (x + abs(z)) % 3 == 0 else 'a'
    ellipsoid(g, 3.4, 3.0, 0.5, 3.5, 2.6, 3.4, cross)
    ellipsoid(g, 8.2, 2.6, 0.5, 1.9, 1.3, 1.9, 'b')
    mirror(g, 9, 3, 1, 'e')
    limb(g, 'l', (10, 2, 1), (10, 1, 1))
    for i, (x, slant) in enumerate(((7, -5), (8, -2), (8, 2), (9, 4))):
        limb(g, 'l' if i % 2 else 'b', (x, 2, 2), (x, 4, 2), (x, 4, 4), (x + slant, 4, 5), (x + slant, 0, 6), keep=True)
    return g


def pill_bug():
    """An arched armour of overlapping plates, a fringe of tiny feet, two short feelers."""
    g = Grid()
    ellipsoid(g, 5, 0.5, 0.5, 5.2, 3.6, 3.6, lambda x, y, z: 'k' if x % 2 == 0 and y >= 1 else 'b' if y == 0 else 'a', only_top=True)
    mirror(g, 9, 1, 2, 'e')
    limb(g, 'l', (10, 1, 1), (11, 1, 1), (11, 1, 2))
    for x in (1, 3, 5, 7):
        mirror(g, x, 0, 4, 'l')
    return g


def snail():
    """A shell coiled in bands on a soft foot, two eye stalks."""
    g = Grid()
    for x in range(0, 13):  # the foot
        for z in (-1, 0, 1):
            if abs(z) == 1 and x in (0, 12):
                continue
            g.set(x, 0, z, 'b')
        if x >= 9:
            g.set(x, 1, 0, 'b')
    def coil(x, y, z):
        turn = math.hypot(x + 0.5 - 4.6, y + 0.5 - 4.2)
        return 'c' if int(turn * 1.1) % 2 else 'a'
    ellipsoid(g, 4.6, 4.2, 0.5, 4.2, 3.7, 2.4, coil)
    g.set(4, 4, 2, 'c')
    g.set(4, 4, -2, 'c')
    limb(g, 'b', (12, 1, 1), (12, 3, 1))
    mirror(g, 12, 4, 1, 'e')
    return g


def pond_skater():
    """A thin body held above the water on four long legs spread like oars, short forelegs ahead."""
    g = Grid()
    for x in range(0, 11):
        g.set(x, 3, 0, 'b' if x in (3, 7) else 'a')
        if 3 <= x <= 9:
            g.set(x, 2, 0, 'b')
    mirror(g, 10, 3, 1, 'e')
    limb(g, 'l', (11, 3, 1), (12, 3, 1))
    limb(g, 'l', (7, 2, 1), (7, 2, 4), (11, 2, 7), (11, 0, 7), (12, 0, 7))  # the middle pair: the oars
    limb(g, 'l', (4, 2, 1), (4, 2, 4), (-1, 2, 7), (-1, 0, 7), (-2, 0, 7))  # the hind pair: the rudders
    limb(g, 'l', (9, 2, 1), (9, 2, 2), (11, 2, 2), (11, 0, 2), (12, 0, 2))
    for foot in ((12, 0, 8), (-2, 0, 8)):  # dimples in the water under the feet
        mirror(g, *foot, 'w')
    return g


add('mantis', mantis(), {'a': '#8ede62', 'b': '#62b440', 'w': '#d8f6b8', 's': '#4e8a34', 'e': '#f0e06a', 'l': '#5aa03c'}, gloss={'e': 0.8})
add('stick_insect', stick_insect(), {'a': '#a8b06a', 'b': '#7a7c46', 'e': '#2e2c1c', 'l': '#8a8c52'})
add('earwig', earwig(), {'a': '#8c4a28', 'b': '#6a341e', 'c': '#d8a04e', 'k': '#4a2414', 'p': '#c4742e', 'e': '#1c100a', 'l': '#b07a44'})
add('ant', ant(), {'a': '#8c4a38', 'b': '#5c2c22', 'e': '#140c0a', 'l': '#6a382a'}, gloss={'a': 0.6})
add('caterpillar', caterpillar(), {'a': '#94e468', 'b': '#6ec446', 's': '#f4e25a', 'k': '#3e5230', 'e': '#141c0e', 'l': '#5aa03c'})
add('garden_spider', spider(), {'a': '#cc9656', 'b': '#8e683c', 'c': '#fff6e4', 'e': '#141010', 'l': '#b8854c'})
add('pill_bug', pill_bug(), {'a': '#9ea4bc', 'b': '#7c829c', 'k': '#5a6078', 'e': '#1c1e2a', 'l': '#6a7088'})
add('snail', snail(), {'a': '#e8b478', 'c': '#b47a4c', 'b': '#dcd4c4', 'e': '#3a302e'}, gloss={'a': 0.6, 'c': 0.6})
add('pond_skater', pond_skater(), {'a': '#647694', 'b': '#3c4a62', 'e': '#141a26', 'l': '#4a5a76', 'w': '#cfe6f4'})


# --- the fine grid --------------------------------------------------------------------------------

# Everything above is blocked out 24 voxels to a block. `fine` redraws it 48 to a block, where the small
# things an insect is made of fit: legs and feelers one voxel thin with knees, wings one voxel thick with
# an edge and veins, a glint in the eye, the corners of the body taken off.
EYES = {'e'}
RIM = 0.72     # a wing's edge: this share of its colour's brightness
VEIN = 0.88    # a vein
VEIN_EVERY = 4  # fine voxels between veins, along the body
GLINT = '#ffffff'
# The ways to a neighbour across an edge or a corner.
ASLANT = [(a, b, e) for a in (-1, 0, 1) for b in (-1, 0, 1) for e in (-1, 0, 1) if abs(a) + abs(b) + abs(e) >= 2]


def shade(hex_colour, k):
    n = int(hex_colour.lstrip('#')[:6], 16)
    return '#%02x%02x%02x' % tuple(round(((n >> s) & 255) * k) for s in (16, 8, 0))


def fine(g, palette, wings):
    """(grid, palette, wing chars) on the grid twice as fine. The body line z = 0 becomes the two middle rows."""
    v = g.v
    out = Grid()
    pal = dict(palette)
    made = {}

    def tone(c, k, upper):
        """The palette char of colour `c` darkened by `k`: a new char, upper or lower case as asked."""
        if (c, k) not in made:
            pool = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' if upper else 'abcdefghijklmnopqrstuvwxyz'
            made[(c, k)] = next(ch for ch in pool if ch not in pal)
            pal[made[(c, k)]] = shade(palette[c], k) if k else GLINT
        return made[(c, k)]

    def put(x, y, z, i, j, k, c):
        out.set(2 * x + i, 2 * y + j, 2 * z + k, c)

    def across(x, y, z, dx, dy, dz):
        """There is a voxel that way (across an edge or a corner) and no voxel between that joins the two by faces."""
        if (x + dx, y + dy, z + dz) not in v:
            return False
        steps = [(a, b, e) for a in {0, dx} for b in {0, dy} for e in {0, dz} if (a, b, e) not in ((0, 0, 0), (dx, dy, dz))]
        return not any((x + a, y + b, z + e) in v for a, b, e in steps)

    def within(ball, x, y, z):
        (cx, cy, cz), (rx, ry, rz), only_top = ball
        # (the coarse cells were those whose middle is inside: a touch wider, or their halves would shrink it)
        return ((x - cx) / (rx + 0.15)) ** 2 + ((y - cy) / (ry + 0.15)) ** 2 + ((z - cz) / (rz + 0.15)) ** 2 <= 1 and (not only_top or y >= int(cy))

    # which ball each voxel is of: the last one drawn over it
    round_of = {}
    for ball in g.balls:
        for x, y, z in v:
            if within(ball, x + 0.5, y + 0.5, z + 0.5):
                round_of[(x, y, z)] = ball

    for (x, y, z), c in v.items():
        near = [((dx, dy, dz), (x + dx, y + dy, z + dz) in v) for dx, dy, dz in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))]
        inner = (0,) if z > 0 else (1,) if z < 0 else (0, 1)  # the fine row(s) nearer the body line
        if c in wings:
            # one voxel thick, lying low
            for i in (0, 1):
                for k in (0, 1):
                    put(x, y, z, i, 0, k, c)
        elif z != 0 and c not in EYES and sum(1 for _, there in near if there) <= 2:
            # a leg, a feeler, a horn: a thread through the voxel's near corner to each neighbour,
            # so a bend (two neighbours across a corner) comes out as a knee
            for k in inner:
                put(x, y, z, 0, 0, k, c)
                for (dx, dy, dz), there in near:
                    if there:
                        put(x, y, z, 1 if dx > 0 else 0, 1 if dy > 0 else 0, (1 if dz > 0 else 0) if dz else k, c)
                # and to what it touches only across an edge or a corner (the tip of a feeler set aslant)
                for dx, dy, dz in ASLANT:
                    if across(x, y, z, dx, dy, dz):
                        put(x, y, z, 1 if dx > 0 else 0, 1 if dy > 0 else 0, (1 if dz > 0 else 0) if dz else k, c)
        else:
            for i in (0, 1):
                for j in (0, 1):
                    for k in (0, 1):
                        d = (2 * i - 1, 2 * j - 1, 2 * k - 1)
                        bare = [
                            (x + d[0], y, z) not in v and (x - d[0], y, z) in v,
                            (x, y + d[1], z) not in v and (x, y - d[1], z) in v,
                            (x, y, z + d[2]) not in v and (x, y, z - d[2]) in v,
                        ]
                        # a ball is drawn anew on the fine grid, not in steps of two
                        ball = round_of.get((x, y, z))
                        if ball and not within(ball, x + 0.25 + 0.5 * i, y + 0.25 + 0.5 * j, z + 0.25 + 0.5 * k) and any(bare):
                            continue
                        # (a corner something hangs on aslant stays)
                        if not ball and sum(bare) >= 2 and not any(across(x, y, z, d[0] * a, d[1] * b, d[2] * e) for a, b, e in ((1, 1, 0), (1, 0, 1), (0, 1, 1), (1, 1, 1))):
                            continue
                        put(x, y, z, i, j, k, c)
            if c in EYES and z != 0 and (x, y + 1, z) not in v:
                put(x, y, z, 1, 1, 0 if z < 0 else 1, tone(c, 0, False))  # the glint: up, ahead, outward

    # what of a ball the coarse grid left out: half steps beyond its cells, in the colour of the cell they lean on
    for (x, y, z), ball in round_of.items():
        c = v[(x, y, z)]
        if c in wings or c in EYES:
            continue
        for dx, dy, dz in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)):
            if (x + dx, y + dy, z + dz) in v:
                continue
            for i in (0, 1):
                for j in (0, 1):
                    for k in (0, 1):
                        near_side = (dx <= 0 or i == 0) and (dx >= 0 or i == 1) and (dy <= 0 or j == 0) and (dy >= 0 or j == 1) and (dz <= 0 or k == 0) and (dz >= 0 or k == 1)
                        at = (x + dx, y + dy, z + dz, i, j, k)
                        if near_side and within(ball, at[0] + 0.25 + 0.5 * i, at[1] + 0.25 + 0.5 * j, at[2] + 0.25 + 0.5 * k):
                            if not out.has(2 * at[0] + i, 2 * at[1] + j, 2 * at[2] + k):
                                put(*at, c)

    # Nothing may come loose: a thread that missed what it hangs on (a wing lying low under it, a corner
    # taken off the body) gets its voxel back whole, and then so do the voxels around it.
    ALL = [(a, b, e) for a in (-1, 0, 1) for b in (-1, 0, 1) for e in (-1, 0, 1) if (a, b, e) != (0, 0, 0)]

    def loose():
        left = set(out.v)
        parts = []
        while left:
            todo = [left.pop()]
            part = set(todo)
            while todo:
                x, y, z = todo.pop()
                for dx, dy, dz in ALL:
                    n = (x + dx, y + dy, z + dz)
                    if n in left:
                        left.discard(n)
                        part.add(n)
                        todo.append(n)
            parts.append(part)
        parts.sort(key=len)
        return {(x // 2, y // 2, z // 2) for part in parts[:-1] for x, y, z in part}

    def whole(cells):
        for x, y, z in cells:
            if (x, y, z) in v:
                for i in (0, 1):
                    for j in (0, 1):
                        for k in (0, 1):
                            put(x, y, z, i, j, k, v[(x, y, z)])

    for widen in (False, True, True):
        apart = loose()
        if not apart:
            break
        whole(apart | ({(x + dx, y + dy, z + dz) for x, y, z in apart for dx, dy, dz in ALL} if widen else set()))

    # the wings' edges and veins
    flat = {k: c for k, c in out.v.items() if c in wings}
    for (x, y, z), c in flat.items():
        if any((x + dx, y, z + dz) not in flat for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1))):
            out.v[(x, y, z)] = tone(c, RIM, True)
        elif x % VEIN_EVERY == 1:
            out.v[(x, y, z)] = tone(c, VEIN, True)
    return out, pal, set(wings) | {ch for (c, _), ch in made.items() if c in wings}
