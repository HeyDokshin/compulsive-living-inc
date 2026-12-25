"""
Small things that many made things share (made.py): flowers, leaves, stones, logs, flames, books. Each gives shapes, no models.
Used by outdoor.py, indoor.py, tabletop.py, kitchen.py.
"""
import math

from made import ball, block, group, leaf, ring, tube, turned

HEART = ((0, -1), (.62, -.42), (1, .1), (.98, .52), (.68, .8), (.32, .78), (0, .5), (-.32, .78), (-.68, .8), (-.98, .52), (-1, .1), (-.62, -.42))


def scaled(outline, k, up=None):
    return [(x * k, y * (up or k)) for x, y in outline]


def flower(x, y, z, high, petal, heart, green, r=1.5, petals=5, lean=(0, 0), turn=0, leaves=2, wide=None, rise=22, stem=.17):
    """An open flower on a stalk `high` tall from (x, y, z), its head leaning (x, z) voxels off."""
    tip = (lean[0], high, lean[1])
    tilt = (math.degrees(math.atan2(lean[1], high)) * 1.3 + 14, 0, -math.degrees(math.atan2(lean[0], high)) * 1.3)
    return group(
        tube(green, ((0, 0, 0), (lean[0] * .3, high * .55, lean[1] * .3), tip), stem, sides=5),
        *[leaf(green, (lean[0] * .12, high * (.12 + .2 * i), lean[1] * .12), r * 1.35, r * .62, yaw=turn + 40 + i * 155, rise=38, curl=-60) for i in range(leaves)],
        group(
            ring(leaf(petal, (r * .16, 0, 0), r, wide or r * .82, rise=rise, curl=-26, cup=.3, outline='petal'), petals),
            ball(heart, (0, .12, 0), r * .27, .7, sides=7, edge=0),
            at=tip, turn=tilt),
        at=(x, y, z), turn=(0, turn, 0))


def tuft(key, x, y, z, long, wide, n=5, rise=60, curl=-70, turn=0, outline='blade'):
    """Leaves out of one root."""
    return group(*[leaf(key, (0, 0, 0), long * (1 - .16 * (i % 3)), wide, yaw=turn + i * 360 / n, rise=rise - 14 * (i % 2), curl=curl, tone=1 - .07 * (i % 3), outline=outline) for i in range(n)], at=(x, y, z))


def stone(key, x, z, r, high=.8, long=1.2, turn=0, y=-.25, **kw):
    """A boulder worn round, half its foot in the ground."""
    return group(turned(key, (0, 0, 0), ((r * .85, 0), (r, r * high * .4), (r * .7, r * high * .9), (0, r * high)), smooth=True, sides=8, oval=(long, 1), edge=0, **kw), at=(x, y, z), turn=(0, turn, 0))


def log(bark, wood, a, b, r, sides=9):
    """A sawn log from a to b: bark round it, rings at its ends."""
    d = [b[i] - a[i] for i in range(3)]
    n = math.dist(a, b)
    back = [-v for v in d]
    return [
        turned(bark, a, ((r * .97, 0), (r, n * .5), (r * .95, n)), along=d, edge=.12, sides=sides),
        turned(wood, [a[i] + d[i] / n * .02 for i in range(3)], ((r * .84, 0), (r * .8, .08)), along=back, sides=sides, edge=0),
        turned(wood, [b[i] - d[i] / n * .02 for i in range(3)], ((r * .82, 0), (r * .78, .08)), along=d, sides=sides, edge=0),
    ]


def flame(key, at, r, high, bend=.6, turn=0, sides=7, **kw):
    """A tongue of fire: full below, licking to one side and back, a point above."""
    path = ((0, 0, 0), (.3 * bend, high * .3, 0), (.5 * bend, high * .68, 0), (1.1 * bend, high, 0))
    return group(tube(key, path, (r * .8, r, r * .46, .06), sides=sides, **kw), at=at, turn=(0, turn, 0))


def book(cover, paper, x, y, z, thick, high, deep, lean=0, band=None):
    """A book on its foot, its back to +z, `lean` degrees to the right; (x, y, z): the middle of the foot of its back."""
    out = [
        block(cover, -thick / 2, 0, -deep, thick / 2, high, -.02, grain='y', edge=min(.22, thick * .2), uneven=.6),
        block(paper, -thick / 2 + .2, .2, -deep - .03, thick / 2 - .2, high + .03, -.6, grain='z', edge=0, uneven=0),
    ]
    if band:
        out += [block(band, -thick / 2 - .03, high * k, -.5, thick / 2 + .03, high * k + .32, .03, edge=0, uneven=0) for k in (.18, .72)]
    return group(*out, at=(x, y, z), turn=(0, 0, -lean)) if lean else group(*out, at=(x, y, z))


def lying(cover, paper, x, y, z, long, thick, deep, turn=0):
    """A book on its side, its back to -x."""
    h = min(.32, thick * .22)
    return group(
        block(cover, -long / 2, 0, -deep / 2, long / 2, h, deep / 2, edge=.1),
        block(cover, -long / 2, thick - h, -deep / 2, long / 2, thick, deep / 2, edge=.1),
        turned(cover, (-long / 2 + .12, thick / 2, -deep / 2), ((thick / 2, 0), (thick / 2, deep)), along=(0, 0, 1), oval=(1, .42), sides=12, edge=.06),
        block(paper, -long / 2 + .1, h - .03, -deep / 2 + .3, long / 2 - .3, thick - h + .03, deep / 2 - .3, edge=0, uneven=0),
        at=(x, y, z), turn=(0, turn, 0))


def nails(key, places, along=(0, 0, 1), r=.2):
    return [turned(key, at, ((r, -.05), (r * .85, r * .4), (0, r * .65)), along=along, edge=0, sides=6) for at in places]
