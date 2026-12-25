#!/usr/bin/env python3
"""
The vegetable patch: earth, sprouts, young plants, ripe ones and what is picked, as recipes of the `plant` builder
(src/engine/models/plantMesh.ts); the seed bag is a made thing (made.py).

Writes content/farm/models.json5. Run: python3 tools/models/crops.py
"""
import math
import os

from made import model, panel, tube, turned
from plants import TAU, Plant, arc, out, write

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SOIL = '#bd8d63'


# --- one plant of each kind, `k`: 1 ripe, less: on its way -------------------------------------------------------

def carrot(p, k):
    for n, (x, z, big) in enumerate([(-2.1, -1.1, 1), (2.1, -.5, .92), (0, 2.1, 1.06)]):
        if k == 1:
            p.fruit('f', (x, -1.2, z), [(0, 0), (1.05 * big, 1.6), (1.35 * big, 2.7), (1.15 * big, 3.5), (.45, 3.8), (0, 3.75)], rows=6, sides=10, shine=.3, rests=True)
        top = (x, 2.2 if k == 1 else 1, z)
        count = 5 if k == 1 else 3
        for i in range(count):
            yaw = i / count * TAU + n * 1.9
            reach, up = (2.1 + .5 * (i % 2)) * k * big, (5.2 - .9 * (i % 2)) * k * big
            path = arc(top, yaw, reach, up, .17, .08)
            p.stalk('s', *path)
            # a frond: pairs of small leaves up the stalk, a tuft at its end
            for t, size in ((.45, 1.35), (.72, 1.2)):
                p.leaves('l', out(top, yaw, reach * t * t * 1.15, up * t), 4, size * k, .5 * k, .55, -.5, turn=yaw + .5, rows=2, cols=1, vary=.25, root=.8)
            p.leaves('l', path[-1][:3], 5, 1.3 * k, .5 * k, .75, -.7, turn=yaw, rows=2, cols=1, vary=.25, root=.85, tip=1.12)


def turnip(p, k):
    for n, (x, z, big) in enumerate([(-1.9, .7, 1), (2.2, -.6, .86)]):
        if k == 1:
            p.fruit('f', (x, -.7, z), [(0, 0), (1.5 * big, .8), (2.15 * big, 2.2), (1.6 * big, 3.6), (.5, 4.15), (0, 4.1)], rows=8, sides=12, shine=.42, rests=True, over={'key': 'F', 'from': .5, 'to': .72})
        top = (x, 3.3 * big if k == 1 else .9, z)
        p.leaves('l', top, 6, 5.6 * k * big, 1.9 * k * big, 1.22, -.85, turn=n * 1.1, cup=.3, rows=6, root=.72, vary=.2)
        p.leaves('s', top, 6, 3.2 * k * big, .34, 1.25, -.4, turn=n * 1.1, cup=0, outline='blade', rows=3, cols=1, vary=.2)
        p.leaves('l', top, 3, 3.6 * k * big, 1.3 * k * big, 1.42, -.4, turn=n + .5, cup=.4, rows=5, root=.8, tip=1.12)


def potato(p, k):
    for n in range(5):
        yaw = n / 5 * TAU + .3
        up, reach = (6.2 - 1.3 * (n % 2)) * k, (2.5 + .5 * (n % 2)) * k
        root = out((0, .8, 0), yaw, .5, 0)
        p.stalk('s', *arc(root, yaw, reach, up, .3, .2))
        for t, size in ((.4, 2.2), (.72, 2.3)):
            p.leaves('l', out(root, yaw, reach * t * t * 1.1, up * t), 3, size * k + .3, 1.35 * k + .2, .3, -.65, turn=yaw + n, cup=.3, rows=3, root=.78, vary=.25)
        p.leaves('l', out(root, yaw, reach, up), 5, 2.4 * k + .3, 1.5 * k + .2, .45, -.7, turn=yaw, cup=.3, rows=3, root=.8, tip=1.1, vary=.2)
        if k == 1 and n % 2 == 0:
            # it blooms: that is when they are dug
            tip = out(root, yaw, reach * 1.02, up + 1.1)
            p.stalk('s', (*out(root, yaw, reach, up), .12), (*tip, .1))
            p.leaves('w', tip, 5, 1.15, 1, .35, -.3, cup=.2, outline='petal', rows=3, shine=0, root=.86)
            p.ball('y', (tip[0], tip[1] + .2, tip[2]), .28, .4)
    if k == 1:
        for x, z, r, turn in ((-3.7, 2.6, 1.25, .4), (3.6, 2.2, 1.1, 2), (1, 4.2, .95, 1.1)):
            p.fruit('f', (x - math.cos(turn) * r * 1.3, .95, z - math.sin(turn) * r * 1.3), [(0, 0), (r * .85, r * .5), (r, r * 1.3), (r * .8, r * 2.1), (0, r * 2.6)], (math.cos(turn), .05, math.sin(turn)), rows=6, sides=9, lumpy=.16, shine=.16, rests=True)


def broad(p, at, yaw, long, wide, lift=1.6, key='l', **kw):
    """A broad leaf of a creeping vine on a stalk of its own."""
    tip = out(at, yaw, .9, lift)
    p.stalk('s', (*at, .18), (*out(at, yaw, .25, lift * .7), .16), (*tip, .14))
    p.leaves(key, tip, 1, long, wide, .16, -.5, turn=yaw, cup=.22, outline='heart', rows=5, cols=4, root=.7, vary=.08, **kw)


def vine(p, k, leaves):
    p.stalk('s', (-1.2, .9, -3.2, .3), (-3.6, 1.5, -1.8, .28), (-4.7, 1, 1.2, .24), (-3.4, .9, 3.9, .18), (-.6, .7, 5.2, .12))
    for i, (x, y, z, yaw, size) in enumerate(leaves):
        broad(p, (x, y, z), yaw, size * k, size * 1.12 * k, 1.5 + .5 * (i % 2))
    # a tendril
    p.stalk('s', (-3.4, .9, 3.9, .1), (-4.6, 1.9, 4.6, .08), (-5.2, 2.6, 4, .07), (-4.7, 3.1, 3.5, .06), (-4.3, 2.7, 4, .05), (-4.7, 2.4, 4.3, .04))


VINE = [(-3.6, 1.4, -1.8, 3.5, 3.6), (-4.7, 1, 1.2, 2.7, 3.4), (-1.2, .9, -3.2, 5.1, 3.5), (-1.4, .7, 5, 1.2, 3), (-3.4, .9, 3.9, 2.1, 2.6)]


def pumpkin(p, k):
    vine(p, k, VINE if k == 1 else VINE[:4])
    if k < 1:
        flower(p, (-.4, 1.2, 1), 2.1)
        return
    p.fruit('f', (1, .3, .4), [(0, .55), (2, .05), (4, 1.5), (4.35, 3), (3.5, 4.9), (1.5, 5.45), (0, 4.75)], ribs={'count': 9, 'depth': .17}, rows=10, shine=.42, rests=True)
    p.fruit('s', (1, 4.7, .4), [(0, 0), (1.05, .05), (.55, .7), (.42, 1.5), (.55, 2), (0, 2.1)], (.22, 1, -.12), ribs={'count': 5, 'depth': .2}, rows=6, shine=.1, rests=True)


def flower(p, at, size):
    """The yellow trumpet of a pumpkin or a melon."""
    p.stalk('s', (at[0], .6, at[2], .2), (*at, .24))
    p.leaves('y', at, 5, size, size * .62, 1.05, -.75, cup=.35, outline='petal', rows=5, cols=2, root=.82, shine=0)
    p.ball('Y', (at[0], at[1] + .5, at[2]), .3, .7)


def watermelon(p, k):
    vine(p, k, [(x, y, z, yaw, size * .86) for x, y, z, yaw, size in (VINE if k == 1 else VINE[:4])])
    if k < 1:
        flower(p, (-.4, 1.2, 1), 1.5)
        return
    p.fruit('f', (-3.2, 3.2, .7), [(0, 0), (2, .35), (3.25, 2.1), (3.5, 4.4), (3.25, 6.7), (2, 8.45), (0, 8.8)], (1, 0, -.18), streaks={'key': 'F', 'count': 7}, rows=12, sides=28, tone=(1, 1), shine=.5, rests=True)


def cabbage(p, k):
    low = (0, .7, 0)
    p.leaves('l', low, 7, 5.9 * k, 5.2 * k, .3, .35, cup=.32, outline='petal', rows=6, cols=4, root=.68, tip=1.06, vary=.14)
    p.leaves('l', (0, 1, 0), 5, 5 * k, 4.6 * k, .72, .5, turn=.5, cup=.4, outline='petal', rows=6, cols=4, root=.7, tip=1.1, vary=.1)
    if k == 1:
        p.fruit('f', (0, .9, 0), [(0, 0), (2.2, .5), (2.9, 2.2), (2.3, 4), (0, 4.8)], rows=7, sides=12, tone=(.8, 1.05), shine=.25, rests=True)
        p.leaves('f', (0, 1, 0), 4, 5.6, 4.9, .92, .95, turn=.2, out=.9, cup=.5, outline='petal', rows=6, cols=4, root=.76, tip=1.02, vary=.06)
    else:
        p.leaves('f', (0, 1.1, 0), 3, 3.4 * k, 3 * k, 1.15, .5, turn=.2, cup=.5, outline='petal', rows=5, cols=2, root=.8, tip=1.04)


def tomato_fruit(p, at, r, key='f', hang=1.2):
    x, y, z = at
    if hang:
        p.stalk('s', (x * .55, y + hang + .3, z * .55, .12), (x * .9, y + hang * .75, z * .9, .1), (x, y + .1, z, .1))
    p.fruit(key, (x, y - r * 1.7, z), [(0, .1), (r * .8, .12 * r), (r * 1.08, r * .85), (r * .75, r * 1.62), (0, r * 1.62)], rows=6, sides=9, tone=(.9, 1.04), shine=.62)
    p.leaves('s', (x, y - r * .1, z), 5, r * 1.05, r * .42, .32, -.95, cup=0, rows=3, cols=1, root=1, vary=.2)


def tomato(p, k):
    tall = 13 if k == 1 else 9
    p.stalk('S', (-.7, .2, -.5, .34), (-.4, 14.2 if k == 1 else 11, -.2, .28), rests=True)
    path = [(.5, .7, .4), (.15, tall * .3, -.35), (-.55, tall * .55, .35), (.1, tall * .8, .2), (0, tall, 0)]
    p.stalk('s', *[(x, y, z, .34 - .045 * i) for i, (x, y, z) in enumerate(path)])
    # twine ties it to the cane
    for y in (tall * .42, tall * .74):
        p.stalk('t', (-1, y, -.5, .08), (-.2, y + .1, .75, .08), (.55, y + .15, -.1, .08), (-.4, y + .1, -.85, .08), (-1, y, -.5, .08), rests=True)
    levels = ((.2, 3.2, .1), (.36, 3.6, 1.2), (.52, 3.5, 2.2), (.68, 3.1, .6), (.84, 2.6, 1.7)) if k == 1 else ((.24, 2.8, .1), (.44, 3, 1.2), (.64, 2.7, 2.2), (.84, 2.1, .6))
    for t, long, turn in levels:
        at = (0, tall * t, 0)
        for i in range(3):
            yaw = turn + i / 3 * TAU
            tip = out(at, yaw, long * .62, .5)
            p.stalk('s', (*at, .15), (*tip, .09))
            p.leaves('l', tip, 1, long * .72, long * .46, .1, -.8, turn=yaw, cup=.2, rows=3, root=.86, vary=.1)
            p.leaves('l', out(at, yaw, long * .42, .4), 2, long * .5, long * .32, .15, -.7, turn=yaw + 1.57, cup=.2, rows=3, root=.78, vary=.1)
    p.leaves('l', (0, tall, 0), 5, 2, 1, .8, -.9, cup=.2, rows=3, root=.85, tip=1.12)
    if k == 1:
        for (x, y, z), r, key in (((2.5, 4.3, 1.7), 1.5, 'f'), ((-2.5, 5.4, 1.9), 1.4, 'f'), ((.7, 7.6, 2.7), 1.45, 'f'), ((2.4, 8.7, -1.5), 1.25, 'u'), ((-2.3, 8.8, -.7), 1.35, 'f'), ((.2, 5, -2.8), 1.45, 'f'), ((1.5, 11.2, 1.5), .95, 'u')):
            tomato_fruit(p, (x, y, z), r, key)
    else:
        for yaw, y in ((.6, 5.6), (3, 7.4), (4.9, 6)):
            at = out((0, y, 0), yaw, 1.9, .3)
            p.leaves('y', at, 5, .95, .4, -.1, -.5, rows=2, cols=1, shine=0)
            p.ball('Y', at, .24, .4)


def pod(p, at, yaw, long, key='f'):
    """A pea pod hanging by its stalk, the peas showing through."""
    way = (math.cos(yaw) * .35, -1, math.sin(yaw) * .35)
    p.fruit(key, at, [(0, 0), (.5, long * .18), (.62, long * .36), (.56, long * .5), (.62, long * .64), (.48, long * .82), (0, long)], way, oval=(1.05, .55), rows=6, sides=6, shine=.38)
    p.leaves('s', at, 4, .7, .4, -.4, -.5, cup=0, rows=2, cols=1)


def pea(p, k):
    tall = 12.5 if k == 1 else 9
    # three canes tied at the top
    for i in range(3):
        yaw = i / 3 * TAU + .5
        p.stalk('S', (*out((0, .2, 0), yaw, 3.3, 0), .26), (*out((0, 14, 0), yaw, -.45, 0), .2), rests=True)
    p.stalk('t', (.55, 12.4, .1, .13), (-.2, 12.5, .6, .13), (-.5, 12.55, -.3, .13), (.3, 12.6, -.5, .13), (.55, 12.4, .1, .13), rests=True)
    for i in range(3):
        yaw = i / 3 * TAU + .5
        lean = lambda y: 3.3 - 3.75 * y / 14
        points = [(*out((0, y, 0), yaw + .16 * math.sin(y * 1.3 + i), lean(y) + .3, 0), .19 - .008 * y) for y in [.6 + (tall - .6) * j / 5 for j in range(6)]]
        p.stalk('s', *points)
        for j, (x, y, z, _) in enumerate(points[1:], 1):
            side = yaw + (1.3 if (i + j) % 2 else -1.3)
            p.leaves('l', (x, y, z), 2, 1.9 - .1 * j, 1.35 - .06 * j, .25, -.6, turn=side, cup=.25, rows=3, root=.8, vary=.2)
            p.leaves('l', (x, y + .5, z), 1, 1.7, 1.2, .5, -.7, turn=yaw, cup=.25, rows=3, root=.82, tip=1.1)
            hang = out((x, y, z), side + 2.2, .9, -.2)
            if k == 1 and j in (2, 3, 4):
                pod(p, hang, yaw, 3.4 - .2 * j)
            elif j in (3, 5) or k < 1 and j == 4:
                p.leaves('w', hang, 3, .95, 1, .7, -.4, turn=yaw, cup=.4, outline='heart', rows=3, shine=0, root=.9)
        # it holds on by a tendril
        x, y, z, _ = points[-1]
        p.stalk('s', (x, y, z, .08), (*out((x, y, z), yaw + 1, .9, .9), .06), (*out((x, y, z), yaw + 1.6, 1.1, 1.5), .05), (*out((x, y, z), yaw + 2, .6, 1.6), .04))


def berry(p, at, r, along=(0, -1, 0), key='f'):
    p.fruit(key, at, [(0, 0), (r * .85, r * .12), (r, r * .7), (r * .74, r * 1.6), (r * .3, r * 2.15), (0, r * 2.3)], along, rows=6, sides=8, tone=(1.04, .92), shine=.6, seeds={'key': 'y', 'count': 13, 'size': r * .11}, **({'over': {'key': 'F', 'from': .3, 'to': 0}}))
    p.leaves('s', (at[0], at[1] + r * .06, at[2]), 6, r * .85, r * .42, .42, -.55, cup=0, rows=3, cols=1, root=1, vary=.2)


def strawberry(p, k):
    for n in range(7 if k == 1 else 5):
        yaw = n / (7 if k == 1 else 5) * TAU
        reach, up = (3.1 + .6 * (n % 2)) * k, (3.5 - .8 * (n % 2)) * k
        at = (0, .8, 0)
        p.stalk('s', *arc(at, yaw, reach, up, .17, .12))
        tip = out(at, yaw, reach, up)
        for turn, size in ((0, 1), (1.5, .86), (-1.5, .86)):
            p.leaves('l', tip, 1, 2.6 * k * size, 2.2 * k * size, .2, -.55, turn=yaw + turn, cup=.3, outline='petal', rows=4, cols=2, root=.72, tip=1.08, vary=.1)
    p.leaves('l', (0, .9, 0), 3, 2.6 * k, 1.7 * k, 1.25, -.4, cup=.5, rows=4, root=.8, tip=1.15)
    if k == 1:
        for yaw, reach, y, r in ((.45, 4.6, 2.6, 1.15), (1.5, 4.9, 2.4, 1.25), (2.6, 4.5, 2.5, 1.05), (4.1, 4.5, 2.5, 1.15), (5.4, 4.7, 2.5, 1.1)):
            at = out((0, y, 0), yaw, reach, 0)
            p.stalk('s', (0, 1, 0, .12), (*out((0, y + 1.5, 0), yaw, reach * .55, 0), .11), (*at, .1))
            berry(p, at, r, (math.cos(yaw) * .4, -1, math.sin(yaw) * .4))
    for yaw, reach, y in ((1.05, 2.2, 4.7), (3.4, 2.4, 4.4)) if k == 1 else ((.7, 2, 3.8), (2.9, 2.2, 3.4), (5, 1.9, 3.6)):
        at = out((0, y, 0), yaw, reach, 0)
        p.stalk('s', (0, 1, 0, .12), (*at, .1))
        p.leaves('w', at, 5, 1.1, 1.05, .3, -.3, cup=.2, outline='petal', rows=3, shine=0, root=.9)
        p.ball('y', (at[0], at[1] + .12, at[2]), .4, .3)


def cob(p, at, yaw, long, bare=.45, up=.94):
    """A cob in its husk, drawn open at the top; its silk hangs out."""
    way = (math.cos(yaw) * .34, up, math.sin(yaw) * .34)
    r = long * .17
    p.fruit('f', at, [(r * .9, 0), (r * 1.08, long * .25), (r * 1.02, long * .6), (r * .62, long * .9), (0, long)], way, grains={'rows': 8, 'around': 8, 'high': .16}, tone=(.92, 1.05), shine=.45)
    rise = math.atan2(up, .34)
    low = (at[0] - way[0] * .3, at[1] - .3, at[2] - way[2] * .3)
    p.leaves('l', low, 3, long * (1.12 - bare * .5), r * 2.7, rise, -.1, turn=yaw, out=r * .55, cup=.55, rows=5, root=.8, tip=1.12, vary=.08)
    tip = tuple(at[i] + way[i] * long * .96 for i in range(3))
    p.leaves('F', tip, 7, long * .42, .16, 1.1, -2.3, turn=yaw, outline='blade', cup=0, rows=4, cols=1, shine=.1, vary=.35)


def corn(p, k):
    tall = 16.5 if k == 1 else 9.5
    p.stalk('s', (0, .5, 0, .5), (.12, tall * .5, .06, .38), (0, tall, 0, .18))
    levels = 9 if k == 1 else 6
    for j in range(levels):
        t = (j + .6) / levels
        long = (8.2 - 3.6 * abs(t - .4)) * (1 if k == 1 else .8)
        p.leaves('l', (.05, .8 + (tall - 2.4) * t, 0), 1, long, 2.1 * (1 if k == 1 else .82), 1.15, -1.9, turn=j * 2.75 + .4, out=.2, cup=.42, outline='blade', rows=8, root=.78, tip=1.08, vary=.1)
    if k == 1:
        cob(p, (.6, 5.4, .45), .7, 5.4)
        cob(p, (-.6, 7.4, .1), 3.4, 4.8)
        # the tassel
        p.leaves('F', (0, tall - .2, 0), 7, 3.6, .3, 1.15, -.5, outline='blade', cup=0, rows=4, cols=1, shine=.1, vary=.25)
        p.leaves('F', (0, tall, 0), 3, 3.8, .3, 1.45, -.15, turn=.4, outline='blade', cup=0, rows=3, cols=1, shine=.1, vary=.2)
    else:
        p.leaves('l', (0, tall - .4, 0), 3, 4.4, 1, 1.4, -.5, outline='blade', cup=.5, rows=5, root=.9, tip=1.15)


def ear(p, at, yaw, lean, long=2.6, key='f'):
    way = (math.cos(yaw) * lean, 1, math.sin(yaw) * lean)
    p.fruit(key, at, [(.2, 0), (.5, long * .2), (.52, long * .5), (.4, long * .8), (0, long)], way, rows=5, sides=6, tone=(.8, 1.1), shine=.12)
    for t in (.3, .75):
        spot = tuple(at[i] + way[i] * long * t for i in range(3))
        p.leaves(key, spot, 4, 2.1, .16, 1.22, .1, turn=yaw + t * 3, outline='blade', cup=0, rows=2, cols=1, root=.95, tip=1.12, shine=.1, vary=.2)


def wheat(p, k):
    n = 15 if k == 1 else 11
    for i in range(n):
        yaw = i * 2.4
        r = 4 * math.sqrt((i + .4) / n)
        x, z = math.cos(yaw) * r, math.sin(yaw) * r
        tall = (9.4 + 1.5 * math.sin(i * 1.7)) * k
        lean = .09 + .05 * (i % 3)
        top = out((x, tall, z), yaw, tall * lean, 0)
        if k == 1:
            p.stalk('F', (x, .3, z, .19), (*out((x, tall * .6, z), yaw, tall * lean * .35, 0), .16), (*top, .12))
            ear(p, top, yaw, .25 + lean)
        p.leaves('l', (x, 1.4 + i % 3 if k == 1 else .6, z), 1 if k == 1 else 3, 5.6 if k == 1 else 5.4, .62, 1.2 if k == 1 else 1.4, -1.3 if k == 1 else -.8, turn=yaw + 1, outline='blade', cup=.3, rows=4, cols=1, root=.8, tip=1.1, vary=.3)


# --- what is common -----------------------------------------------------------------------------------------------

def sprout():
    p = Plant().earth()
    for x, z, k, turn in ((0, 0, 1, .4), (2.3, 1.3, .62, 1.7)):
        top = (x + .15, 1 + 2 * k, z + .1)
        p.stalk('s', (x, .4, z, .26 * k + .05), (x + .3 * k, 1 + k, z, .22 * k + .04), (*top, .18 * k + .04))
        p.leaves('l', top, 2, 2.7 * k, 1.75 * k, .42, -.5, turn=turn, cup=.3, rows=5, root=.72, tip=1.08, vary=.12)
        p.leaves('l', top, 2, 1.7 * k, .9 * k, 1.2, -.5, turn=turn + 1.57, cup=.5, rows=4, root=.85, tip=1.18, vary=.1)
    return p


def blades():
    """The sprout of a grass: corn and wheat come up so."""
    p = Plant().earth()
    for x, z, k, turn in ((0, 0, 1, .4), (2.4, 1.1, .7, 1.9), (-1.9, 1.7, .62, 3.4)):
        p.leaves('l', (x, .7, z), 3, 4.4 * k, .95 * k, 1.3, -.8, turn=turn, cup=.5, outline='blade', rows=5, root=.72, tip=1.12, vary=.22)
    return p


def young():
    p = Plant().earth()
    p.stalk('s', (0, .4, 0, .32), (.2, 2.8, .1, .26), (0, 5, 0, .2))
    p.leaves('l', (.1, 1.8, .05), 4, 3.3, 1.8, .35, -.6, cup=.3, rows=5, root=.72, vary=.16)
    p.leaves('l', (.15, 3.4, .08), 4, 2.9, 1.5, .55, -.7, turn=.8, cup=.3, rows=5, root=.76, tip=1.05, vary=.16)
    p.leaves('l', (0, 4.9, 0), 4, 2, 1, .95, -.7, turn=.3, cup=.4, rows=4, root=.85, tip=1.15, vary=.12)
    return p


CROPS = {
    # leaf, stem, and what else it has
    'carrot': (carrot, {'l': '#6fae42', 's': '#84b552', 'f': '#f08a35'}),
    'pea': (pea, {'l': '#7dba58', 's': '#74a84d', 'f': '#8fcb55', 'S': '#c29a68', 't': '#e0cfa2', 'w': '#fbf3f0'}),
    'strawberry': (strawberry, {'l': '#4f9a44', 's': '#79b152', 'f': '#e23a40', 'F': '#f6dcae', 'y': '#f5cf62', 'w': '#fffaf0'}),
    'potato': (potato, {'l': '#5b9444', 's': '#7da552', 'f': '#d0a56c', 'w': '#f3ecfa', 'y': '#f2b93c'}),
    'tomato': (tomato, {'l': '#5a9641', 's': '#7ca64c', 'f': '#e2412f', 'u': '#e9a13f', 'S': '#bd9462', 't': '#e0cfa2', 'y': '#f6d451', 'Y': '#d9a232'}),
    'corn': (corn, {'l': '#6da544', 's': '#86b355', 'f': '#f5cb43', 'F': '#d8a65b'}),
    'wheat': (wheat, {'l': '#a3b552', 'f': '#e9c163', 'F': '#d3ad58'}),
    'watermelon': (watermelon, {'l': '#6c9f55', 's': '#7fa857', 'f': '#7db552', 'F': '#2f6b38', 'y': '#f4cf4c', 'Y': '#d99c2b'}),
    'pumpkin': (pumpkin, {'l': '#5c9340', 's': '#77964a', 'f': '#ee8a2f', 'y': '#f6b73a', 'Y': '#e08a24'}),
    'cabbage': (cabbage, {'l': '#86b873', 'f': '#cbe29a'}),
    'turnip': (turnip, {'l': '#72b04a', 's': '#c9dc9c', 'f': '#f3ebe6', 'F': '#b067a8'}),
}
YOUNG = {'carrot': .62, 'pea': .9, 'strawberry': .74, 'potato': .62, 'tomato': .9, 'corn': .9, 'wheat': .62, 'watermelon': .74, 'pumpkin': .76, 'cabbage': .66, 'turnip': .62}


# --- what is picked -----------------------------------------------------------------------------------------------

def picked_carrot(p):
    tip, way = (-4.2, .75, .3), (1, .14, -.06)
    p.fruit('f', tip, [(0, 0), (.5, 1), (1.15, 3.6), (1.6, 6), (1.35, 7), (.5, 7.35), (0, 7.3)], way, rows=10, sides=12, lumpy=.06, tone=(.92, 1.03), shine=.35)
    top = (3, 1.75, -.15)
    for i, (yaw, long) in enumerate(((-.7, 3), (0, 3.6), (.7, 3.1), (1.6, 2), (-1.6, 2.1))):
        path = arc(top, yaw, long, 1.4 + .5 * (i % 2), .18, .09)
        p.stalk('s', *path)
        p.leaves('l', path[1][:3], 3, 1.2, .5, .5, -.4, turn=yaw, rows=2, cols=1, vary=.25)
        p.leaves('l', path[-1][:3], 5, 1.5, .6, .5, -.8, turn=yaw, rows=2, cols=1, vary=.25, tip=1.12)


def picked_turnip(p):
    p.fruit('f', (0, 0, 0), [(0, 0), (1.9, .5), (2.75, 2.2), (2.1, 4), (.6, 4.7), (0, 4.6)], rows=10, sides=16, shine=.45, over={'key': 'F', 'from': .5, 'to': .72})
    top = (0, 4.5, 0)
    p.leaves('l', top, 5, 4.2, 1.7, 1.2, -.7, cup=.3, rows=6, root=.72, vary=.2)
    p.leaves('s', top, 5, 2.4, .34, 1.24, -.35, cup=0, outline='blade', rows=3, cols=1, vary=.2)


def picked_potato(p):
    p.fruit('f', (-2.9, 1.75, 0), [(0, 0), (1.5, .6), (2.05, 2.4), (1.85, 4.2), (1.3, 5.3), (0, 5.9)], (1, .06, .12), oval=(.88, 1.05), rows=10, sides=14, lumpy=.16, shine=.18, tone=(.94, 1.02), seeds={'key': 'F', 'count': 7, 'size': .17})


def picked_watermelon(p):
    p.fruit('f', (-4.2, 3.05, 0), [(0, 0), (1.9, .3), (3, 1.9), (3.25, 4.2), (3, 6.4), (1.9, 8), (0, 8.35)], (1, 0, .12), streaks={'key': 'F', 'count': 7}, rows=14, sides=28, tone=(1, 1), shine=.55)
    p.stalk('s', (-4.1, 3.05, 0, .22), (-4.8, 3.5, .1, .2), (-5, 4.1, .5, .24))


def picked_pumpkin(p):
    p.fruit('f', (0, 0, 0), [(0, .5), (1.6, 0), (3.2, 1.2), (3.5, 2.5), (2.8, 4.1), (1.2, 4.5), (0, 3.9)], ribs={'count': 9, 'depth': .17}, rows=10, shine=.45)
    p.fruit('s', (0, 3.8, 0), [(0, 0), (.9, .05), (.46, .6), (.36, 1.4), (.5, 1.8), (0, 1.9)], (.24, 1, .1), ribs={'count': 5, 'depth': .2}, rows=6, shine=.1)
    p.leaves('l', (.1, 4.3, .2), 1, 2.6, 2.6, .2, -.6, turn=.9, cup=.2, outline='heart', rows=5, cols=4, root=.75)


def picked_cabbage(p):
    p.fruit('f', (0, .3, 0), [(0, 0), (1.9, .3), (2.8, 1.9), (2.4, 3.9), (0, 4.9)], rows=8, sides=14, tone=(.82, 1.05), shine=.28)
    p.leaves('f', (0, .3, 0), 4, 5.9, 4.8, .55, 1.25, turn=.3, out=1.2, cup=.45, outline='petal', rows=7, cols=4, root=.78, tip=1.04, vary=.05)
    p.leaves('l', (0, .2, 0), 5, 4.5, 4.4, .5, .6, out=.8, cup=.4, outline='petal', rows=6, cols=4, root=.72, tip=1.08, vary=.12)


def picked_corn(p):
    way, at = (.3, 1, 0), (-1, .7, 0)
    p.fruit('f', at, [(1.2, 0), (1.42, 1.8), (1.35, 4.4), (.86, 6.6), (0, 7.4)], way, grains={'rows': 12, 'around': 10, 'high': .18}, tone=(.92, 1.05), shine=.5)
    for yaw, curl, long in ((0, -1.5, 4.8), (2.1, -.8, 5.4), (4.2, -1.1, 5)):
        p.leaves('l', (-1.05, .5, 0), 1, long, 3, 1.3, curl, turn=yaw, out=.55, cup=.5, rows=6, root=.8, tip=1.12)
    p.fruit('s', (-1.35, -.1, 0), [(0, 0), (.55, .05), (.6, .6), (.9, .95), (0, 1)], way, rows=4, sides=8, shine=.1)


def picked_wheat(p):
    for i in range(9):
        yaw = i * 2.4
        r = 1.1 * math.sqrt((i + .3) / 9)
        x, z = math.cos(yaw) * r, math.sin(yaw) * r
        top = (x * 2.6, 5 + .7 * math.sin(i * 1.9), z * 2.6)
        p.stalk('F', (x * 1.7, 0, z * 1.7, .2), (x * .8, 2.6, z * .8, .18), (*top, .14))
        ear(p, top, yaw, .34, 2.5)
    # tied with a straw
    p.fruit('t', (0, 2.2, 0), [(1.05, 0), (1.2, .1), (1.24, .4), (1.2, .7), (1.05, .8)], rows=5, sides=12, shine=.1)
    p.leaves('t', (1.1, 2.6, .3), 2, 1.7, .5, .2, -1, turn=.6, cup=0, outline='blade', rows=4, cols=1)


def picked_pea(p):
    for x, z, turn, open in ((0, 1, .1, True), (.3, -1.1, -.28, False)):
        c, s = math.cos(turn), math.sin(turn)
        at = (x - 3.7 * c, .78, z - 3.7 * s)
        p.fruit('l', at, [(0, 0), (.55, 1), (.82, 2.4), (.84, 5), (.6, 6.5), (0, 7.5)], (c, .03, s), oval=(.95, 1), rows=9, sides=10, shine=.4)
        if open:
            for i in range(5):
                t = 1.6 + i * 1.1
                p.fruit('f', (at[0] + t * c, .8, at[2] + t * s), [(0, 0), (.52, .15), (.62, .6), (.45, 1.05), (0, 1.2)], rows=5, sides=8, shine=.55)
        p.leaves('s', at, 4, .9, .5, .2, -.6, turn=turn + 3.1, cup=0, rows=2, cols=1)
        p.stalk('s', (*at, .15), (at[0] - .9 * c, 1.2, at[2] - .9 * s, .12))


def picked_strawberry(p):
    berry(p, (0, 4.9, 0), 2.2)
    p.parts['fruits'][-1].update(rows=10, sides=16)
    p.parts['fruits'][-1]['seeds']['count'] = 34
    p.stalk('s', (0, 4.8, 0, .18), (.3, 5.9, .1, .16))


def picked_tomato(p):
    tomato_fruit(p, (0, 4.5, 0), 2.6, hang=0)
    p.parts['fruits'][-1].update(rows=10, sides=18)
    p.stalk('s', (0, 4.1, 0, .22), (.25, 5.4, .1, .18))


PICKED = {
    'carrot': (picked_carrot, 'lsf'), 'pea': (picked_pea, None), 'strawberry': (picked_strawberry, 'sfFy'), 'potato': (picked_potato, None),
    'tomato': (picked_tomato, 'sf'), 'corn': (picked_corn, 'lsf'), 'wheat': (picked_wheat, None), 'pumpkin': (picked_pumpkin, 'lsf'),
    'cabbage': (picked_cabbage, 'lf'), 'watermelon': (picked_watermelon, 'fFs'), 'turnip': (picked_turnip, 'lsfF'),
}
PICKED_COLOURS = {
    'pea': {'l': '#7cc04c', 'f': '#a9dc6c', 's': '#5f9640'},
    'potato': {'f': '#d0a56c', 'F': '#8f6a40'},
    'wheat': {'f': '#e9c163', 'F': '#d3ad58', 't': '#b98a45'},
}


def seed_bag():
    """A paper bag rolled down and tied, a drawing of a sprout on it: what is in it is on its icon's label."""
    side = [(1.9, 0), (2.2, .4), (2.3, 2.6), (2, 4.6), (1.3, 5.5), (1.05, 5.9), (1.35, 6.5), (1.8, 7.3), (1.6, 7.3), (1, 6.6), (0, 6.5)]
    return model(
        'farm:seeds', {'p': '#e8d3a6', 'k': '#c98f56', 'l': '#6fae42', 'w': '#fbf3dc'}, {'p': 'paper', 'k': 'wicker', 'l': 'plain', 'w': 'paper'},
        [
            turned('p', (0, 0, 0), side, smooth=True, oval=(1.08, .8), edge=.2, ribs=(9, .09)),
            tube('k', [(math.cos(i / 9 * TAU) * 1.2, 5.85, math.sin(i / 9 * TAU) * .92) for i in range(9)], .2, closed=True, sides=6),
            tube('k', [(.3, 5.9, .95), (1.1, 6.5, 1.5), (1.4, 5.7, 1.6), (.4, 5.7, 1.1), (-.7, 6.4, 1.5), (-1.1, 5.7, 1.6), (.1, 5.8, 1)], .13, sides=5),
            panel('w', (0, 1.1, 1.83), size=(2.7, 2.9), round=.25, thick=.2, turn=(-3, 0, 0), edge=.03, face='farm:seed_label'),
        ],
        note='A made thing: boards, turned pieces and cloth (docs/06-modding.md).')


def main():
    models = [write('farm:mound', {'m': SOIL}, Plant().earth()), write('farm:sprout', {'m': SOIL, 'l': '#86c05a', 's': '#8fbf6a'}, sprout()),
              write('farm:sprout_blade', {'m': SOIL, 'l': '#86c05a'}, blades()), write('farm:young', {'m': SOIL, 'l': '#78b552', 's': '#7fae58'}, young())]
    for stage in ('young', 'plant'):
        for name, (grow, colours) in CROPS.items():
            p = Plant().earth()
            grow(p, YOUNG[name] if stage == 'young' else 1)
            used = {'m'} | {k for part in p.parts.values() for x in part for k in (x['key'], x.get('over', x.get('streaks', x.get('seeds', x)))['key'], x.get('seeds', x)['key'])}
            models.append(write(f'farm:{stage}_{name}', {k: v for k, v in {'m': SOIL, **colours}.items() if k in used}, p))
    for name, (pick, keys) in PICKED.items():
        p = Plant(still=True)
        pick(p)
        colours = PICKED_COLOURS.get(name) or {k: CROPS[name][1][k] for k in keys}
        models.append(write(f'farm:{name}', colours, p))
    models.append(seed_bag())
    path = os.path.join(ROOT, 'content/farm/models.json5')
    with open(path, 'w') as f:
        f.write('// Generated by tools/models/crops.py: earth, what grows in it, what is picked and the seed bag\n[\n' + '\n'.join(models) + '\n]\n')
    print(f'{len(models)} models, {os.path.getsize(path) / 1024:.1f} KB')


if __name__ == '__main__':
    main()
