"""
Every insect of the collection, by family (HEY-97 / HEY-162). Imported by collection.py, which writes the models and
the rigs; the rules are in docs/audits/11-wildlife-vertical-slice.md, «Эталон насекомого».

A body is drawn from smooth hulls (tools/models/insect_kit.py): head, chest and abdomen apart, three links to a leg, a
glint in each eye; wings are painted flat (tools/models/insect_wings.py). Coordinates: 24 to a block, the head at +x,
the ground at y = 0.

    ROSTER = [(id, Insect)]
"""
import insect_wings as w
from insect_kit import Insect
from voxgrid import h01

ROSTER = []
EYE, WHITE = 0.92, '#ffffff'
SHELL = 0.76  # wing cases
HORN = 0.55  # legs, jaws, horns
SKIN = 0.2  # soft green things
FUR = 0.03


def add(name, bug):
    ROSTER.append((name if ':' in name else f'collection:{name}', bug))


def new(palette, gloss=None, eye='#1c1518'):
    return Insect({'e': eye, 'i': WHITE, **palette}, {'e': EYE, 'i': 0.3, 'l': HORN, **(gloss or {})})


def walkers(g, hips, out, height, reach, r=(0.34, 0.26, 0.2, 0.1), keys='l', slant=(1.9, 0.2, -2.4), y=1.3, **more):
    """Three pairs of legs from under the chest. hips: where along the body; out: how far to the side a hip is; height: of
    the knees; reach: from the hip to the toe; slant: how far ahead of its hip each foot stands."""
    for i, x in enumerate(hips):
        s = slant[i]
        g.leg(keys, [(x, y, out), (x + s * 0.35, height, out + reach * 0.42), (x + s * 0.85, 0.42, out + reach * 0.82), (x + s * 1.1, 0.1, out + reach)], r, **more)


# --- butterflies and moths ---------------------------------------------------------------------------

def lepid(outline, paint, colours, k=1.0, fat=False, feelers='club', abdomen=7, down=None):
    """The wings from an outline scaled by k; a slim body — or a moth's stout furry one — under them.
    colours: of the wings, and k: the body, f: its fur, y: the abdomen's rings, e: the eyes; down: a second colour of fur."""
    body = {c: v for c, v in colours.items() if c.islower()}
    furs = {'j': w.shade(body['f'], 1.12), 'o': w.shade(body['f'], 0.84)}
    g = new({**body, **furs, 'l': w.shade(body['k'], 1.15)}, {'k': 0.12, 'y': 0.1, 'f': FUR, 'j': FUR, 'o': FUR}, eye=body['e'])
    y = 2.5
    t = 1.45 if fat else 1.0
    rings = [(i / (abdomen + 0.4), 0.16) for i in range(1, abdomen)]
    bands = [('y', i / (abdomen + 0.4), (i + 0.42) / (abdomen + 0.4)) for i in range(1, abdomen)]
    g.hull('k', (-abdomen, y - 0.55, 0), (0.6, y + 0.05, 0), 0.95 * t, 0.95 * t, fat=0.68, full=2.2, rings=rings, bands=bands, bend=0.25,
           fuzz=[('fjo', 70 if fat else 26, 0.75, 0.62, 0.98, 120, 0.6)])
    g.hull('f', (-1.6, y + 0.1, 0), (2.5, y + 0.15, 0), 1.2 * t, 1.25 * t, 1.15 * t, full=2.4,
           fuzz=[('fjo', 230 if fat else 130, 0.95 if fat else 0.8, 0.04, 0.96, 180, 0.5)])
    g.bone('head', (2.1, y + 0.1, 0))
    g.ball('k', (2.9, y + 0.1, 0), (0.95, 0.85, 0.9), part='head', fuzz=[('fj', 34, 0.5, 0.05, 0.75, 95, 0.4)])
    g.eye((3.15, y + 0.2, 0.72), (0.62, 0.66, 0.5), part='head')
    if down:
        # a face on its back
        g.ball('d', (0.7, y + 1.65, 0), (0.95, 0.4, 0.85), spots=[('k', 0.68, 32, 0.24, 1, True)])
    if feelers == 'feather':
        g.feeler('k', [(3.5, y + 0.7, 0.4), (4.5, y + 1.3, 1.3), (5.4, y + 1.5, 2.5), (5.7, y + 1.3, 3.7)], [0.15, 0.06], comb=(15, 0.85))
    elif feelers == 'long':
        g.feeler('k', [(3.5, y + 0.7, 0.4), (4.9, y + 1.5, 1.2), (6.2, y + 1.7, 2.2), (7.0, y + 1.5, 3.1)], [0.12, 0.2, 0.24, 0.08])
    else:
        g.feeler('k', [(3.5, y + 0.7, 0.35), (5.0, y + 1.9, 1.1), (6.4, y + 2.7, 1.9), (7.3, y + 2.9, 2.4)], [0.1, 0.09, 0.1, 0.27])
        # the tongue, rolled up under the head
        g.tube('k', [(3.7, y - 0.35, 0), (4.35, y - 0.7, 0), (4.3, y - 1.35, 0), (3.75, y - 1.4, 0), (3.7, y - 0.95, 0), (4.0, y - 0.9, 0)], [0.11, 0.06], part='head', sides=5)
    walkers(g, (1.5, 0.6, -0.4), 0.55, 3.0, 3.0, r=(0.2, 0.15, 0.12, 0.07), slant=(1.8, 0.1, -1.9), y=y - 0.7)
    grid, pal, _ = w.fine(w.leaf_wing(outline, paint, k), colours)
    for name in ('wingL', 'wingR'):
        g.wing(name, grid, pal, None, (0.5, y + 0.75), root=w.THORAX, turn=(-0.3, 0))
    return g


BODY = {'k': '#2c2832', 'f': '#4a4038', 'e': '#3a1e18'}
add('swallowtail', lepid('papilio', w.swallowtail, {'A': '#ffe45c', 'B': '#2e2a36', 'C': '#fff3a8', 'U': '#4f8ff2', 'R': '#f2553e', **BODY, 'f': '#c9a83c', 'y': '#f0cc4a'}))
add('cabbage_white', lepid('round', w.cabbage_white, {'A': '#fffef4', 'B': '#4a4e5a', 'S': '#3a3c46', 'C': '#eef0d8', 'k': '#4e4a52', 'f': '#a9a9ae', 'e': '#33452f', 'y': '#c8c8cc'}))
add('peacock_eye', lepid('angle', w.peacock_eye, {'A': '#c8402e', 'B': '#3a2228', 'U': '#5ea4f5', 'E': '#ffe07a', 'k': '#33262a', 'f': '#6e4636', 'e': '#201a1e', 'y': '#5a3c38'}))
add('moth', lepid('delta', w.night_moth, {'A': '#d8c2a2', 'B': '#96785a', 'C': '#f6e6c4', 'D': '#eedcc0', 'k': '#8a705a', 'f': '#cdb596', 'e': '#1e1814', 'y': '#a98d72'}, fat=True, feelers='feather'))
add('winter_moth', lepid('delta', w.night_moth, {'A': '#e6ecf6', 'B': '#9cb4d2', 'C': '#ffffff', 'D': '#f6f9ff', 'k': '#8496b0', 'f': '#cdd9ea', 'e': '#2a3040', 'y': '#a9bad0'}, k=0.9, feelers='feather', abdomen=6))
add('brimstone', lepid('leaf', w.brimstone, {'A': '#f4f07a', 'B': '#cfd45c', 'C': '#f29a3c', 'k': '#5c5c3a', 'f': '#c9cb84', 'e': '#3a3a26', 'y': '#9a9a5c'}))
add('common_blue', lepid('round', w.common_blue, {'A': '#6aa8ff', 'B': '#3a5cc0', 'C': '#a8ccff', 'W': '#f8faff', 'k': '#3a3c58', 'f': '#a4b8e2', 'e': '#20222e', 'y': '#5a6490'}, k=0.82, abdomen=6))
add('tortoiseshell', lepid('angle', w.tortoiseshell, {'A': '#f88a32', 'B': '#30242a', 'C': '#ffdc5a', 'U': '#5a82f0', 'W': '#fff8ee', 'k': '#3a2a2c', 'f': '#94643e', 'e': '#201a1c', 'y': '#6a4a3c'}))
add('hawk_moth', lepid('sphinx', w.hawk_moth, {'A': '#b8a2a8', 'B': '#7c6470', 'C': '#ff8cae', 'k': '#6a5464', 'f': '#b8a4ac', 'e': '#1e161c', 'y': '#f4ecee'}, k=0.92, fat=True, feelers='long'))
add('red_admiral', lepid('angle', w.red_admiral, {'A': '#2c2428', 'R': '#f4582a', 'W': '#ffffff', 'k': '#2a2226', 'f': '#5c4a42', 'e': '#6a4634', 'y': '#4a3a3c'}))
add('mourning_cloak', lepid('angle', w.mourning_cloak, {'A': '#6a2230', 'B': '#f8e8b0', 'U': '#5a8cf0', 'D': '#30181e', 'k': '#33202a', 'f': '#6a3a42', 'e': '#1c1418', 'y': '#50303a'}))
add('apollo', lepid('round', w.apollo, {'A': '#fbfbf2', 'G': '#c9d0d4', 'S': '#2c2e34', 'R': '#f0382e', 'k': '#4c4a4e', 'f': '#b6b2aa', 'e': '#26262a', 'y': '#8a878c'}, k=1.08))
add('orange_tip', lepid('round', w.orange_tip, {'A': '#ffffff', 'B': '#a8c080', 'O': '#ff9020', 'S': '#4c4440', 'k': '#50545a', 'f': '#b4babe', 'e': '#2a2c30', 'y': '#878b92'}, k=0.9, abdomen=6))
add('six_spot_burnet', lepid('burnet', w.burnet, {'A': '#1c4442', 'R': '#ee2c34', 'k': '#1c242a', 'f': '#2c4448', 'e': '#101418', 'y': '#26343a'}, fat=True, feelers='long', abdomen=6))
add('deaths_head_moth', lepid('sphinx', w.deaths_head, {'A': '#3c2e28', 'B': '#7c6044', 'C': '#b89a6c', 'D': '#2a201c', 'O': '#f2b434', 'k': '#2e2624', 'f': '#5a4636', 'd': '#f0d890', 'e': '#181414', 'y': '#f0b838'}, k=1.12, fat=True, feelers='feather', abdomen=8, down=True))


# --- bees, wasps, flies -----------------------------------------------------------------------------

def bee(colours, abdomen, bands, thorax, fur=0, collar=None, waist=False, fly=False, wings=(7, 4, 0.6), sting=False, baskets=False, face='f'):
    """abdomen: (length, height, width) of the banded abdomen; bands: colours from the tail; thorax: the same three;
    fur: how many hairs on the chest; collar: a colour of the fur at its front; waist: a wasp's; fly: huge eyes, stub feelers."""
    g = new(colours, {'a': 0.42, 'k': 0.42, 'w': 0.1, 'f': FUR if fur else 0.4, 'p': FUR, 'G': 0.6, 'V': 0.4}, eye=colours['e'])
    al, ah, aw = abdomen
    tl, th, tw = thorax
    y = 2.9
    n = len(bands)
    # the abdomen is widest near the front and curls down to its tip
    g.bone('abdomen', (-0.6, y, 0))
    x0, x1 = -0.4 - al - (0.9 if waist else 0), -0.4 + (0 if waist else 0.8)
    g.hull(bands[0], (x0, y - 0.7, 0), (x1, y - 0.1, 0), aw / 2, ah / 2, fat=0.62, full=2.3, bend=0.45, part='abdomen',
           rings=[(i / n, 0.1) for i in range(1, n)], bands=[(c, i / n, (i + 1) / n) for i, c in enumerate(bands)],
           fuzz=[(c * 1, 26, 0.55, i / n + 0.03, (i + 1) / n - 0.01, 130, 0.75) for i, c in enumerate(bands) if fur > 150] + ([('p', 60, 0.6, 0.78, 0.98, 120, 0.6)] if fur and fur <= 150 else []))
    if sting:
        g.tube('k', [(x0 + 0.3, y - 0.75, 0), (x0 - 0.9, y - 1.1, 0)], [0.16, 0.05], part='abdomen', sides=5)
    if waist:
        g.tube('k', [(x1 - 0.4, y - 0.1, 0), (-0.5, y + 0.05, 0), (0.4, y + 0.05, 0)], [0.42, 0.26, 0.4])
    front = 0.2 + tl
    g.hull('f', (-0.2, y + 0.1, 0), (front, y + 0.15, 0), tw / 2, th / 2, full=2.4,
           fuzz=([('fp' if not collar else 'f', fur, 0.85, 0.05, 0.72 if collar else 0.95, 180, 0.4)] if fur else []) + ([(collar, fur // 2, 0.9, 0.66, 0.98, 180, 0.3)] if collar and fur else []),
           bands=[(collar, 0.72, 0.88)] if collar and not fur else [])
    hx = front + 0.55
    g.bone('head', (front - 0.1, y - 0.1, 0))
    g.hull(face, (hx - 0.95, y - 0.05, 0), (hx + 0.95, y - 0.25, 0), 1.35 if not fly else 1.5, 1.2, 1.3, full=2.6, part='head', fuzz=[('p' if 'p' in colours else 'f', 40, 0.4, 0.2, 0.8, 70, 0.2)] if fur else [])
    if fly:
        g.eye((hx + 0.1, y + 0.05, 0.85), (0.95, 1.1, 0.85), part='head', out=40)
        g.feeler('l', [(hx + 0.8, y + 0.4, 0.2), (hx + 1.15, y + 0.6, 0.35), (hx + 1.5, y + 0.3, 0.5)], [0.14, 0.18])
    else:
        g.eye((hx + 0.12, y + 0.1, 1.02), (0.62, 0.92, 0.5), part='head', out=40)
        g.feeler('l', [(hx + 0.7, y + 0.55, 0.35), (hx + 1.3, y + 1.35, 0.8), (hx + 2.3, y + 1.1, 1.3), (hx + 3.0, y + 0.6, 1.6)], [0.13, 0.15, 0.17])
    walkers(g, (front - 0.7, front - 1.6, front - 2.6), tw * 0.28, 2.6, 2.9, r=(0.26, 0.22, 0.26, 0.1), slant=(1.7, 0.1, -2.0), y=y - th * 0.36)
    if baskets:
        g.ball('q', (front - 4.0, 1.35, tw * 0.28 + 1.75), (0.75, 0.6, 0.45), mirror=True, part='shinR2')
    length, width, sweep = wings
    cells = w.blades((1.4, lambda i: 2 if i in (0, length - 1) else width, length, sweep, lambda i, k: 'V' if k == 0 else 'G'),
                     (-width + 1.2, lambda i: 1 if i in (0, length - 3) else max(2, width - 1), length - 2, sweep, lambda i, k: 'V' if k == 0 else 'G'))
    grid, pal, glassy = w.fine(cells, colours)
    for name in ('wingL', 'wingR'):
        g.wing(name, grid, pal, {c: 0.4 for c in glassy}, (front * 0.55, y + th * 0.42), turn=(-0.12, -1.02))
    return g


add('bumblebee', bee({'a': '#ffcf33', 'k': '#2c2628', 'w': '#fbf6ea', 'f': '#2e2729', 'p': '#ffd23a', 'e': '#1a1618', 'l': '#2a2224', 'G': '#eef6fc', 'V': '#a9bccb'},
                    (6.6, 5.2, 5.6), 'wkkak', (4.4, 4.9, 5.3), fur=260, collar='p', wings=(7, 4, 0.6)))
add('honeybee', bee({'a': '#eda233', 'k': '#4a2e20', 'f': '#a37a42', 'p': '#d8b070', 'q': '#ffc62e', 'e': '#2a1e18', 'l': '#4a3222', 'G': '#f2f8fc', 'V': '#b4c6d4'},
                   (7.0, 3.6, 3.8), 'kakakaka', (3.8, 3.9, 4.0), fur=150, wings=(8, 4, 0.6), baskets=True))
add('wasp', bee({'a': '#ffdc28', 'k': '#241e20', 'f': '#2a2426', 'e': '#241a16', 'l': '#eab52a', 'G': '#f4f6ee', 'V': '#b8a878'},
               (7.6, 3.4, 3.4), 'akakakak', (3.9, 3.6, 3.5), collar='a', waist=True, wings=(9, 3, 0.75), sting=True, face='a'))
add('hoverfly', bee({'a': '#ffb32e', 'k': '#33282a', 'f': '#7e6a3c', 'e': '#8c3226', 'l': '#5a4632', 'G': '#eef8fc', 'V': '#a6c2d0'},
                   (6.0, 2.3, 3.8), 'kakakak', (3.3, 3.1, 3.4), fly=True, wings=(7, 3, 0.35)))


# --- dragonflies, damselflies, lacewings ---------------------------------------------------------------

FORE = lambda i: 2 if i in (0, 8) else 3
HIND = lambda i: 3 if i > 5 else 4 if i > 2 or i == 0 else 5


def netwing(colours, abdomen=14, stout=True, eyes='joined', wings=((3.4, FORE, 9, 0.0), (0.4, HIND, 9, 0.0)), mark=7, feelers=0, spots=False, clear=0.42, gloss=0.6):
    """A long ringed abdomen that bends, a chest, a head that is mostly eyes, two pairs of narrow wings.
    stout: a dragonfly's thick chest; eyes: joined (dragonfly) | apart (damselfly) | small; wings: (leading edge x, width,
    length, sweep back per cell) per pair; mark: the cell along the wing with the dark mark; spots: dark spots along them."""
    g = new({**colours, 'n': w.shade(colours['e'], 1.55)}, {'a': gloss, 'b': gloss, 'w': 0.3, 'n': EYE, 'G': 0.6, 'V': 0.4, 'P': 0.3}, eye=colours['e'])
    y = 3.0
    r = 0.72 if stout else 0.42
    n = max(6, abdomen - 5)
    for i, x in enumerate((-0.6, -0.6 - abdomen / 2, -0.6 - abdomen)):
        g.bone(f'tail{i}', (x, y, 0))
    # a waist at the third ring, a club at the end
    g.hull('a', (-0.4 - abdomen, y - 0.1, 0), (0.6, y, 0), r * (1.25 if stout else 1), r * 1.1, full=5, fat=0.6, part=['tail2', 'tail1', 'tail0'],
           rings=[(i / n, 0.16) for i in range(1, n)], bands=[('b', i / n - 0.03, i / n + 0.025) for i in range(1, n)], under=('w', 118))
    if stout:
        g.tube('b', [(-0.3 - abdomen, y, 0.25), (-1.4 - abdomen, y + 0.1, 0.4)], [0.17, 0.08], mirror=True, part='tail2', sides=5)
    c = 1 if stout else 0.62
    g.hull('a', (-0.6, y + 0.1, 0), (3.6, y + 0.1, 0), 1.75 * c, 1.7 * c, 1.8 * c, full=2.8, under=('w', 125), stripes=[('b', 62, 74), ('b', 98, 108)], rings=[(0.72, 0.14)],
           fuzz=[('b', 40, 0.4, 0.55, 0.95, 60, 0.3)] if stout else [])
    g.bone('head', (3.5, y + 0.1, 0))
    if eyes == 'joined':
        g.ball('w', (4.5, y - 0.2, 0), (0.95, 0.95, 1.0), part='head')
        g.eye((4.35, y + 0.42, 0.78), (1.05, 1.1, 0.95), part='head', out=35, under=('n', 105))
    elif eyes == 'apart':
        g.ball('a', (4.05, y + 0.1, 0), (0.5, 0.5, 1.35), part='head')
        g.eye((4.15, y + 0.2, 1.35), (0.68, 0.72, 0.62), part='head', under=('n', 110))
    else:
        g.ball('a', (4.1, y + 0.05, 0), (0.7, 0.62, 0.75), part='head')
        g.eye((4.3, y + 0.15, 0.68), (0.55, 0.55, 0.45), part='head')
    if feelers:
        g.feeler('l', [(4.7, y + 0.4, 0.3), (4.7 + feelers * 0.5, y + 1.0, 0.8), (4.7 + feelers, y + 1.2, 1.7)], [0.1, 0.07] if feelers > 3 else [0.1, 0.1, 0.28])
    walkers(g, (3.1, 2.4, 1.6), 0.5, 2.9, 2.7, r=(0.22, 0.17, 0.14, 0.07), slant=(1.9, 1.0, -0.6), y=y - 1.2 * c, spines=5 if stout else 0)
    paint = lambda i, k: 'P' if (i == mark and k == 0) or (spots and i % 3 == 1 and k == 1) else 'V' if k == 0 else 'G'
    grid, pal, glassy = w.fine(w.blades(*[(*wing, paint) for wing in wings]), colours)
    for name in ('wingL', 'wingR'):
        g.wing(name, grid, pal, {k: clear if k in glassy else 0.9 for k in pal}, (0, y + 1.6 * c))
    return g


DARTER = {'w': '#b8ecf6', 'l': '#22323e', 'G': '#e2f4fc', 'V': '#7fa9c0', 'P': '#33465a'}
add('dragonfly', netwing({'a': '#35bfe8', 'b': '#1a5f8c', 'e': '#157a66', **DARTER}))
add('red_dragonfly', netwing({'a': '#ee4b30', 'b': '#a32a24', 'w': '#f8b89a', 'e': '#8a2a26', 'l': '#3a2222', 'G': '#fff2e6', 'V': '#cf9a76', 'P': '#a83e28'}, abdomen=11, wings=((3.4, FORE, 8, 0.0), (0.4, HIND, 8, 0.0))))
add('damselfly', netwing({'a': '#2f7cf0', 'b': '#1c3f9a', 'w': '#9cc4ff', 'e': '#10204a', 'l': '#1a2440', 'G': '#3f66d8', 'V': '#2a48a8', 'P': '#1c2f7a'}, abdomen=13, stout=False, eyes='apart',
                         wings=((3, 3, 9, 0.75), (0.5, 3, 9, 0.85)), mark=None, clear=0.72))
add('lacewing', netwing({'a': '#9ee86a', 'b': '#7cc850', 'w': '#c8f4a0', 'e': '#e0a820', 'l': '#5c9a3c', 'G': '#e2fbd8', 'V': '#7fbf5e', 'P': '#7cc850'}, abdomen=7, stout=False, eyes='small',
                        wings=((3, 4, 9, 0.75), (0, 3, 8, 0.75)), mark=None, feelers=5, gloss=SKIN))
add('antlion', netwing({'a': '#8a7c6c', 'b': '#5c5048', 'w': '#b8ac9a', 'e': '#2c2620', 'l': '#4a4038', 'G': '#eae4d8', 'V': '#9a8c78', 'P': '#5c5048'}, abdomen=12, stout=False, eyes='small',
                       wings=((3, 3, 11, 0.35), (0, 3, 10, 0.45)), mark=9, feelers=2, spots=True, gloss=0.25))


# --- beetles and bugs ----------------------------------------------------------------------------------

def hindwings(g, length, hinge, tint='#d8c8a0'):
    """What is folded under the wing cases: a pair of glassy wings, shown when they open."""
    cells = w.blades((1.6, lambda i: 2 if i == 0 else 3 if i in (1, length - 1) else 5, length, 0.35, lambda i, k: 'V' if k == 0 or i == 3 else 'G'))
    grid, pal, glassy = w.fine(cells, {'G': '#f2ead6', 'V': tint})
    for name in ('wingL', 'wingR'):
        g.wing(name, grid, pal, {c: 0.45 for c in glassy}, hinge, hidden=True)


def beetle(colours, shell, shield, head, gloss=None, lift=1.0, leg=2.6, thick=1.0, feelers=((0.8, 0.5, 0.6), (1.5, 0.4, 1.2)), club=1.0, fly=True, spines=3,
           shell_more=None, shield_more=None, head_more=None, seam='d', eye=0.42, blunt=2.3, foremost=1.9):
    """shell: (length, width, height) of the wing cases; shield: the same of the neck shield; head: the same.
    colours: a the cases, b the shield, k the head and the belly, l the legs, u under the cases; leg: how far the feet
    reach past the rim; thick: of the legs; feelers: points (ahead, up, aside) from the head's corner, clubbed by `club`."""
    g = new({'u': '#3a2c28', **colours}, {'a': SHELL, 'b': SHELL, 'k': 0.6, 'u': 0.2, **(gloss or {})}, eye=colours.get('e', '#1c1518'))
    L, W, H = shell
    pl, pw, ph = shield
    hl, hw, hh = head
    y = lift + 0.5
    # the cases and the shield meet at x = 0
    g.hull('k', (-L + 0.5, y, 0), (pl * 0.6, y, 0), W / 2 - 0.55, 0.7, 0.85, full=2.8, rings=[(k / 7, 0.12) for k in range(1, 5)])
    g.bone('caseR', (-0.1, y + H * 0.62, W * 0.14), mirror=True)
    g.hull('a', (-L, y - 0.1, 0), (0.55, y - 0.1, 0), W / 2, H, 0.8, full=blunt, fat=0.53, part='caseR', mirror=True, shell=(0.8, 100, 0.34, 'u'), **(shell_more or {}))
    g.hull('b', (-0.45, y - 0.05, 0), (pl, y - 0.15, 0), pw / 2, ph, 0.8, **{'full': 3.2, 'fat': 0.45, **(shield_more or {})})
    hx = pl + hl / 2 - 0.35
    g.bone('head', (pl - 0.2, y - 0.1, 0))
    g.hull('k', (pl - 0.6, y - 0.1, 0), (pl + hl - 0.25, y - 0.35, 0), hw / 2, hh * 0.55, hh * 0.45, part='head', **{'full': 2.8, **(head_more or {})})
    g.eye((hx + 0.05, y + hh * 0.12, hw / 2 - eye * 0.25), eye, part='head')
    fx, fy, fz = pl + hl * 0.62, y + hh * 0.05, hw * 0.3
    pts = [(fx, fy, fz)] + [(fx + a, fy + b, fz + c) for a, b, c in feelers]
    g.feeler('l', pts, [0.14, 0.12, 0.14 * club + 0.02] if club <= 1.05 else [0.14, 0.12, 0.13, 0.17 * club], elbow=1)
    # little feelers by the mouth
    g.tube('l', [(pl + hl - 0.5, y - 0.4, 0.25), (pl + hl + 0.2, y - 0.6, 0.45)], [0.1, 0.07], mirror=True, part='head', sides=5)
    r = tuple(v * thick for v in (0.36, 0.3, 0.22, 0.11))
    walkers(g, (pl * 0.5, -L * 0.14, -L * 0.36), W * 0.24, y + 0.7, W * 0.26 + leg, r=r, slant=(foremost, 0.1, -2.3), y=y - 0.3, spines=spines)
    if fly:
        hindwings(g, round(L * 0.95), (-1.2, y + H * 0.45))
    return g


def in_dots(*dots, key='k', edge=False):
    return {'spots': [(key, *d) for d in dots]}


LADY_DOTS = in_dots((0.9, 6, 1.0), (0.64, 42, 1.05), (0.42, 20, 0.95), (0.5, 76, 0.85), (0.2, 44, 0.8))
LADY_FACE = {'spots': [('w', 0.42, 62, 0.72, 1.2, True)]}
add('ladybug', beetle({'a': '#ee3129', 'b': '#241d22', 'k': '#241d22', 'w': '#fff6e8', 'l': '#332a2c'}, (8.4, 8.6, 3.9), (2.3, 5.2, 2.2), (1.5, 2.9, 1.7), leg=1.9, thick=0.85,
                      feelers=((0.7, 0.35, 0.7), (1.2, 0.2, 1.3)), club=2.0, shell_more=LADY_DOTS, shield_more=LADY_FACE, head_more={'spots': [('w', 0.6, 40, 0.24, 1, True)]}, spines=0))
rhino = beetle({'a': '#7e4030', 'b': '#64301f', 'k': '#4a2718', 'h': '#3a1d14', 'l': '#46241a'}, (9.2, 8.2, 4.2), (4.2, 7.4, 3.7), (2.2, 3.0, 2.2), gloss={'h': SHELL}, leg=3.0, thick=1.35,
               feelers=((0.7, 0.2, 0.6), (1.0, 0.0, 1.2)), club=2.0)
rhino.tube('h', [(5.6, 1.8, 0), (7.1, 2.4, 0), (8.3, 4.2, 0), (8.5, 6.4, 0), (7.7, 7.6, 0)], [0.75, 0.62, 0.5, 0.42, 0.26], part='head', sides=10)
rhino.tube('h', [(8.4, 5.7, 0.1), (8.7, 7.0, 0.5), (8.6, 7.8, 1.0)], [0.34, 0.26, 0.12], mirror=True, part='head')
rhino.tube('h', [(3.2, 4.5, 0), (4.3, 5.5, 0), (4.9, 6.6, 0)], [0.62, 0.42, 0.16], sides=9)
add('rhino_beetle', rhino)
stag = beetle({'a': '#7a3626', 'b': '#2b1a17', 'k': '#2b1a17', 'h': '#8f3e2a', 'l': '#2b1a17'}, (9.4, 6.8, 2.8), (3.0, 7.0, 2.3), (2.9, 6.0, 1.9), gloss={'h': SHELL}, leg=3.0, thick=1.15,
              feelers=((0.6, 0.3, 1.4), (1.9, 0.2, 2.3)), club=2.0, head_more={'full': 4, 'square': 2.6}, foremost=2.4)
stag.tube('h', [(5.3, 1.5, 1.6), (7.2, 1.7, 2.6), (9.3, 1.9, 2.9), (11.2, 2.0, 2.2), (12.1, 2.0, 1.2)], [0.62, 0.52, 0.42, 0.34, 0.1], mirror=True, part='head', sides=9)
stag.tube('h', [(8.2, 1.8, 2.7), (8.9, 1.8, 1.6)], [0.36, 0.1], mirror=True, part='head')
stag.tube('h', [(11.0, 2.0, 2.3), (12.0, 2.1, 2.7)], [0.26, 0.08], mirror=True, part='head')
add('stag_beetle', stag)
chafer = beetle({'a': '#b9693a', 'b': '#33221f', 'k': '#33221f', 'w': '#fff4e2', 'h': '#e09a4a', 'l': '#7a4527', 'p': '#a48a70'}, (9.2, 6.6, 3.5), (2.6, 5.7, 2.8), (2.0, 3.2, 1.9),
                gloss={'a': 0.45, 'b': 0.3, 'w': 0.1, 'p': FUR, 'h': 0.3}, leg=2.8, feelers=((0.9, 0.7, 0.9), (1.4, 0.9, 1.5)),
                shell_more={'stripes': [('p', 30, 32), ('p', 56, 58)], 'spots': [('w', 0.2 + 0.14 * i, 87, 0.42, 1.2) for i in range(5)]},
                shield_more={'fuzz': [('p', 90, 0.55, 0.05, 0.6, 150, 0.7)]})
chafer.hull('k', (-10.8, 0.9, 0), (-7.6, 1.6, 0), 0.8, 0.6, fat=0.75)  # the pointed tail
for k in range(4):  # the fans at its feelers' tips
    chafer.tube('h', [(5.0 + k * 0.17, 2.4, 2.35), (5.7 + k * 0.42, 2.95 - k * 0.1, 3.4 - k * 0.12)], [0.09, 0.15], mirror=True, part='tipR0', sides=5)
add('cockchafer', chafer)
add('rose_chafer', beetle({'a': '#2fc864', 'b': '#25a652', 'k': '#1a5230', 'w': '#f2fff2', 'l': '#1f6338', 'd': '#1c8443'}, (8.4, 7.2, 3.1), (2.8, 5.8, 2.5), (1.9, 2.7, 1.6), gloss={'a': 0.95, 'b': 0.95, 'l': 0.7, 'w': 0.2},
                          leg=2.5, club=1.8, blunt=3.0, shell_more={'spots': [('w', 0.25, 40, 0.3, 0.5), ('w', 0.5, 66, 0.34, 0.45), ('w', 0.36, 24, 0.24, 0.5), ('w', 0.7, 50, 0.24, 0.5), ('d', 0.97, 2, 1.1)]}))
add('firebug', beetle({'a': '#ec3a2e', 'b': '#ec3a2e', 'k': '#262024', 'e': '#7a1510', 'l': '#262024'}, (8.6, 5.4, 1.8), (2.0, 4.6, 1.5), (2.2, 2.4, 1.4), gloss={'a': 0.3, 'b': 0.3, 'k': 0.35}, leg=2.6, thick=0.8, fly=False, spines=0,
                      feelers=((1.3, 0.8, 1.0), (2.8, 0.7, 1.9), (3.9, 0.2, 2.5)), club=1.2, blunt=2.6,
                      shell_more={'bands': [('k', 0.0, 0.17)], 'spots': [('k', 0.5, 42, 1.0), ('k', 0.79, 28, 0.42), ('k', 0.95, 8, 1.2, 1.3)]}, shield_more={'bands': [('k', 0.36, 0.72)]}))
longhorn = beetle({'a': '#86b2da', 'b': '#86b2da', 'k': '#5f8cb8', 's': '#171b26', 'l': '#22283a'}, (10.6, 4.7, 2.3), (2.4, 3.7, 1.9), (2.0, 2.5, 1.9), gloss={'a': 0.12, 'b': 0.12, 'k': 0.12, 's': 0.12}, leg=3.4, spines=0,
                  feelers=((0.8, 1.0, 1.0),), blunt=3.4,
                  shell_more={'bands': [('s', 0.42, 0.56)], 'spots': [('s', 0.8, 50, 0.95, 0.8), ('s', 0.2, 46, 0.62)]}, shield_more={'spots': [('s', 0.62, 0, 0.6)]})
longhorn.feelers = []
longhorn.feeler('asasasas', [(3.6, 2.7, 0.7), (5.2, 4.2, 2.0), (4.6, 5.0, 4.0), (1.6, 5.2, 5.6), (-2.2, 4.8, 6.6), (-6.2, 4.0, 7.2), (-10.0, 3.0, 7.4), (-13.0, 2.1, 7.2)],
                [0.24, 0.2, 0.19, 0.18, 0.17, 0.15, 0.13, 0.08])
add('rosalia_longicorn', longhorn)
add('golden_ground_beetle', beetle({'a': '#4fae58', 'b': '#cf8a2e', 'c': '#d0923a', 'k': '#3a2a1c', 'l': '#a8441f'}, (9.8, 5.6, 2.5), (3.0, 4.0, 1.9), (2.6, 2.5, 1.6), gloss={'a': 0.95, 'b': 0.95, 'c': 0.95}, leg=3.2, fly=False,
                                   feelers=((1.3, 0.8, 1.1), (2.6, 0.8, 2.3), (3.8, 0.4, 3.3)),
                                   shell_more={'stripes': [('c', 14, 19), ('c', 36, 41), ('c', 59, 64), ('c', 82, 100)]}))
tiger = beetle({'a': '#22ab5e', 'b': '#b0703a', 'k': '#1c7a4e', 's': '#fff0bc', 'h': '#f4e8c0', 'l': '#9a5c30'}, (8.6, 4.8, 2.1), (1.8, 2.9, 1.8), (2.4, 3.7, 1.9), gloss={'a': 0.92, 'b': 0.9, 'k': 0.85}, leg=4.3, thick=0.75, eye=0.8,
               feelers=((1.2, 0.9, 1.0), (2.6, 0.8, 1.9), (3.6, 0.3, 2.6)), lift=1.6,
               shell_more={'spots': [('s', 0.82, 56, 0.42), ('s', 0.52, 44, 0.5, 0.6), ('s', 0.5, 70, 0.4, 0.8), ('s', 0.24, 48, 0.46), ('s', 0.1, 40, 0.34)]}, foremost=2.6)
tiger.tube('h', [(3.7, 1.6, 0.7), (4.7, 1.5, 1.0), (5.5, 1.4, 0.45)], [0.3, 0.22, 0.07], mirror=True, part='head')
add('tiger_beetle', tiger)
add('dor_beetle', beetle({'a': '#20254a', 'b': '#1b1c33', 'k': '#17172a', 'c': '#3f55c4', 'l': '#191b30'}, (7.8, 7.8, 4.0), (3.4, 7.2, 3.2), (2.1, 3.8, 1.8), gloss={'a': 0.95, 'b': 0.95, 'c': 0.95}, leg=2.7, thick=1.35, spines=5,
                         feelers=((0.7, 0.4, 0.6), (1.2, 0.3, 1.2)), club=2.4, blunt=2.6,
                         shell_more={'stripes': [('c', a, a + 3) for a in (15, 30, 45, 60, 75)]}, shield_more={'stripes': [('c', 82, 100)]}))
diver = beetle({'a': '#3a4a2a', 'b': '#33422a', 'c': '#e3b93e', 'k': '#2a3522', 'l': '#a87c30'}, (10.4, 7.4, 2.2), (2.6, 6.6, 1.9), (2.0, 3.6, 1.5), gloss={'a': 0.95, 'b': 0.95, 'c': 0.9}, lift=0.2, leg=1.8,
               feelers=((1.2, 0.5, 1.0), (2.3, 0.4, 1.9)), shell_more={'stripes': [('c', 80, 101)]}, shield_more={'stripes': [('c', 66, 180)], 'bands': [('c', 0.86, 1)]}, fly=False, blunt=2.6)
diver.legs[2] = {'keys': 'l', 'points': [(-3.6, 0.5, 2.0), (-4.6, 0.7, 5.0), (-7.0, 0.5, 7.2), (-9.6, 0.3, 8.0)], 'r': [0.5, 0.42, 0.42, 0.2], 'use': 'oar', 'spines': 9}
add('diving_beetle', diver)
firefly = beetle({'a': '#3e3846', 'b': '#ee7a50', 'k': '#2e2a34', 'c': '#8a7c6a', 'y': '#f4ff8a', 'l': '#33303a'}, (8.4, 4.7, 2.1), (2.0, 4.4, 1.6), (1.4, 2.2, 1.3), gloss={'a': 0.25, 'b': 0.25, 'y': 0.7}, leg=2.1, thick=0.8, spines=0,
                 feelers=((1.0, 0.6, 0.8), (2.0, 0.6, 1.5), (2.8, 0.3, 2.0)), shell_more={'stripes': [('c', 84, 100)]}, shield_more={'spots': [('k', 0.5, 0, 0.8)]}, blunt=3)
firefly.hull('y', (-9.4, 1.3, 0), (-5.2, 1.3, 0), 1.6, 0.75, 0.95, full=2.6, rings=[(0.35, 0.12), (0.68, 0.12)])
add('firefly', firefly)


# --- grasshoppers, crickets, cicadas -----------------------------------------------------------------------

def hopper(colours, length=8.0, tall=1.0, feelers=((1.8, 1.6, 0.7), (3.6, 1.9, 1.6)), wings=1.6, cerci=False, saddle=0, speckle=None, gloss=SKIN, bright='c'):
    """A narrow body under folded wings, a saddle behind a tall head, hind legs folded into a peak.
    length: of the abdomen; wings: how far they reach past the tail; saddle: how high its crest; cerci: two tail threads."""
    g = new({**colours, 'n': w.shade(colours['a'], 1.12)}, {'a': gloss, 'b': gloss, 'c': gloss, 'n': gloss, 'l': 0.3, 's': gloss}, eye=colours['e'])
    y = 3.3 * tall
    n = 7
    g.hull('n', (-length, y + 0.3, 0), (1.4, y - 0.1, 0), 1.35, 1.35 * tall, 1.55 * tall, fat=0.66, full=2.3, rings=[(i / n, 0.17) for i in range(1, n)], bend=-0.3)
    dots = [(speckle, 0.12 + 0.8 * h01(i, 1, 2), 25 + 65 * h01(i, 5, 3), 0.2 + 0.24 * h01(i, 2, 9), 1.5) for i in range(16)] if speckle else []
    g.bone('caseR', (0.6, y + 1.2, 0.4), mirror=True)
    g.hull('b', (-length - wings, y + 0.75, 0), (1.5, y + 0.35, 0), 1.6, 1.55 * tall, 1.1, fat=0.6, full=3.4, square=2.3, part='caseR', mirror=True, shell=(0.5, 98, 0.22, 'n'),
           stripes=[(bright, 20, 27)], spots=dots)
    g.hull('a', (-0.5, y + 0.15, 0), (3.7, y + 0.05, 0), 1.85, 1.9 * tall + saddle, 1.75 * tall, full=4.2, fat=0.46, square=2.4, rings=[(0.36, 0.13), (0.62, 0.1)], stripes=[(bright, 24, 33)],
           spots=[(speckle, 0.3 + 0.4 * h01(i, 7, 7), 40 + 60 * h01(i, 3, 1), 0.22) for i in range(6)] if speckle else [])
    g.bone('head', (3.3, y + 0.2, 0))
    # the face falls straight down from the brow
    g.hull('a', (2.9, y + 0.55, 0), (5.35, y - 0.35, 0), 1.5, 1.55 * tall, 1.95 * tall, full=3.2, square=2.3, part='head', under=(bright, 128), stripes=[(bright, 58, 66)])
    g.eye((4.35, y + 1.05 * tall, 1.2), (0.62, 0.82, 0.48), part='head', out=48)
    g.tube('l', [(5.0, y - 1.5 * tall, 0.45), (5.5, y - 2.0 * tall, 0.6), (5.2, y - 2.4 * tall, 0.6)], [0.16, 0.13, 0.12], mirror=True, part='head', sides=5)
    g.feeler('l', [(5.0, y + 1.0 * tall, 0.5)] + [(5.0 + a, y + 1.0 * tall + b, 0.5 + c) for a, b, c in feelers], [0.16, 0.09, 0.06])
    for x, slant in ((2.9, 1.6), (1.2, -0.5)):
        g.leg('al', [(x, y - 1.1, 1.0), (x + slant * 0.5, y - 0.2, 2.5), (x + slant, 0.45, 3.0), (x + slant + 0.8, 0.12, 3.3)], (0.36, 0.26, 0.2, 0.11), spines=3)
    knee = y + 3.5 * tall
    g.leg('al', [(-0.5, y - 0.4, 1.35), (-5.3, knee, 2.5), (-6.3, 0.5, 3.0), (-4.7, 0.12, 3.3)], (0.62, 0.4, 0.24, 0.13), thigh=2.0, spines=8, use='spring')
    if cerci:
        g.tube('l', [(-length + 0.4, y + 0.3, 0.5), (-length - 1.6, y + 0.9, 1.1), (-length - 3.4, y + 0.9, 1.6)], [0.18, 0.12, 0.05], mirror=True, sides=5)
    return g


add('grasshopper', hopper({'a': '#74cc4c', 'b': '#4f9e3a', 'c': '#c4ee9a', 'e': '#3a2f18', 'l': '#8aa83c'}))
add('locust', hopper({'a': '#cbb35a', 'b': '#a58f4c', 'c': '#ecdc96', 's': '#6e5230', 'e': '#4c2c1c', 'l': '#b06a3c'}, length=9.6, wings=2.6, speckle='s', saddle=0.35, feelers=((1.4, 1.2, 0.6), (2.6, 1.6, 1.2))))
add('cricket', hopper({'a': '#5a3a28', 'b': '#3e2a20', 'c': '#9a7048', 'e': '#1a100c', 'l': '#5c3c28'}, length=7.2, tall=0.82, wings=-1.2, cerci=True, gloss=0.6, feelers=((1.5, 1.8, 0.9), (0.5, 3.2, 2.4), (-3.2, 3.6, 4.0), (-7.0, 2.8, 5.0))))


def cicada():
    """A stout wedge of a body, a broad blunt head with the eyes at its corners, glassy wings pitched like a roof."""
    g = new({'a': '#6fae54', 'b': '#2b3626', 'k': '#2b3626', 'l': '#4a6a3a', 'n': '#8cc872'}, {'a': 0.4, 'b': 0.45, 'n': 0.4}, eye='#c23a2c')
    y = 2.6
    g.hull('b', (-7.2, y - 0.4, 0), (0.8, y, 0), 2.3, 2.0, 1.8, fat=0.72, full=2.2, rings=[(i / 8, 0.16) for i in range(1, 8)], bands=[('a', i / 8 - 0.05, i / 8) for i in range(1, 8)])
    g.hull('a', (-1.0, y, 0), (4.4, y - 0.05, 0), 2.75, 2.15, 1.9, full=3.4, rings=[(0.58, 0.16)], spots=[('b', 0.32, 24, 0.62, 1.6, True), ('b', 0.8, 40, 0.5, 0.8, True), ('n', 0.3, 0, 0.5, 2.0)], under=('n', 120))
    g.bone('head', (4.0, y, 0))
    g.hull('a', (3.6, y, 0), (5.7, y - 0.3, 0), 2.75, 1.45, 1.4, full=3, part='head', bands=[('b', 0.66, 0.78)], spots=[('b', 0.45, 0, 0.42)])
    g.eye((4.55, y + 0.35, 2.75), 0.68, part='head')
    g.ball('n', (5.75, y - 0.55, 0), (0.6, 0.75, 1.0), part='head', rings=[(0.5, 0.1)])
    g.feeler('l', [(5.3, y + 0.35, 1.2), (5.9, y + 0.5, 1.5), (6.6, y + 0.6, 1.8)], [0.12, 0.05])
    walkers(g, (3.2, 1.9, 0.7), 1.4, 2.5, 2.8, slant=(1.8, 0.2, -2.0), y=1.3)
    cells = w.blades((2.6, lambda i: (5, 9, 11, 9)[min(3, i)], 4, -0.2, lambda i, k: 'V' if i == 0 or k in (0, 5) else 'G'))
    # long panes along the back: drawn as leaves pointing to the tail
    pane = {}
    for x in range(-11, 3):
        for z in range(1, 6):
            wide = 4.6 * min(1, (x + 12.2) / 3.2) * min(1, (4.2 - x) / 3.4)
            if z <= wide:
                pane[(x, z)] = 'V' if (x + 2 * z) % 7 == 0 or z == 1 else 'G'
    grid, pal, glassy = w.fine(pane or cells, {'G': '#e8f6ee', 'V': '#7fae90'})
    for name in ('wingL', 'wingR'):
        g.wing(name, grid, pal, {c: 0.4 for c in glassy}, (1.2, y + 2.15), turn=(0.82, 0))
    return g


def springtail():
    """A plump little body of shrinking segments, short feelers, a forked spring under the tail."""
    g = new({'a': '#7a94d8', 'b': '#5f7ac4', 'l': '#44589a', 'f': '#a8bcf0'}, {'a': 0.25, 'b': 0.25, 'f': FUR}, eye='#1c2440')
    y = 1.9
    for i, (x, r) in enumerate(((-3.3, 1.35), (-1.7, 1.75), (0.1, 1.85), (1.8, 1.55))):
        g.ball('ab'[i % 2], (x, y - 0.1, 0), (1.45, r, r * 0.95), fuzz=[('f', 26, 0.55, 0.2, 0.9, 110, 0.6)])
    g.bone('head', (2.6, y, 0))
    g.ball('a', (3.5, y - 0.05, 0), (1.35, 1.25, 1.3), part='head')
    g.eye((3.95, y + 0.4, 0.92), 0.4, part='head')
    g.feeler('l', [(4.4, y + 0.6, 0.5), (5.3, y + 1.3, 1.0), (6.4, y + 1.2, 1.7)], [0.22, 0.2, 0.14])
    walkers(g, (1.9, 0.7, -0.6), 0.9, 1.9, 1.9, r=(0.26, 0.2, 0.15, 0.09), slant=(1.0, 0.1, -1.0), y=0.95)
    g.tube('l', [(-3.6, 0.9, 0.2), (-4.5, 0.45, 0.5), (-5.8, 0.25, 0.8)], [0.2, 0.16, 0.07], mirror=True, sides=5)
    return g


add('cicada', cicada())
add('springtail', springtail())


# --- the ones of their own kind ---------------------------------------------------------------------------

def mantis():
    """A long abdomen under leaf wings, a thin raised chest, a triangle of a head, forelegs folded as in prayer."""
    g = new({'a': '#86d859', 'b': '#5aac3a', 'c': '#d2f4a8', 's': '#3f7a2c', 'l': '#6fb648', 'q': '#e8f0a0'}, {k: SKIN for k in 'abcsl'}, eye='#caa93a')
    y = 3.4
    g.hull('c', (-8.4, y - 0.5, 0), (0.6, y, 0), 1.7, 1.0, 1.35, fat=0.45, full=2.4, rings=[(i / 7, 0.16) for i in range(1, 7)], bend=-0.35)
    g.bone('caseR', (0.4, y + 0.7, 0.3), mirror=True)
    g.hull('b', (-9.4, y + 0.15, 0), (0.9, y + 0.25, 0), 1.9, 1.2, 0.6, fat=0.5, full=2.6, part='caseR', mirror=True, shell=(0.5, 92, 0.2, 'c'), stripes=[('a', 8, 12), ('a', 40, 44)])
    # the long neck, rising to the head
    g.hull('a', (-0.4, y, 0), (3.2, y + 1.0, 0), 1.0, 0.95, full=2.8)
    g.hull('a', (2.2, y + 0.65, 0), (7.4, y + 4.2, 0), 0.85, 0.72, full=5, fat=0.66, stripes=[('b', 84, 96)])
    g.bone('head', (7.2, y + 4.3, 0))
    g.hull('a', (6.7, y + 5.0, 0), (8.9, y + 3.9, 0), 1.75, 0.72, 0.8, fat=0.36, full=2.0, part='head')
    g.eye((7.45, y + 5.1, 1.5), (0.78, 0.95, 0.66), part='head', out=40, spots=[('s', 0.8, 78, 0.17)])
    g.feeler('l', [(7.9, y + 5.2, 0.4), (9.4, y + 6.7, 1.1), (11.2, y + 7.4, 2.0)], [0.12, 0.05])
    hindwings(g, 8, (0.2, y + 0.75))
    for x, slant in ((1.3, 2.0), (-0.3, -2.6)):
        g.leg('l', [(x, y - 0.6, 0.6), (x + slant * 0.55, y + 1.1, 3.0), (x + slant * 1.2, 0.5, 4.6), (x + slant * 1.4, 0.1, 5.2)], (0.3, 0.2, 0.16, 0.09), thigh=1.0)
    g.leg('aas', [(6.2, y + 3.0, 0.55), (7.2, y + 0.6, 1.05), (10.0, y + 3.1, 1.0), (8.4, y + 0.5, 0.95)], (0.42, 0.66, 0.36, 0.1), thigh=1.1, spines=8, use='hold')
    return g


def stick_insect():
    """A twig: a very long thin body with knots, six long thin legs spread wide, feelers held straight ahead."""
    g = new({'a': '#a8a566', 'b': '#7a7446', 'l': '#8f8a52'}, {'a': 0.1, 'b': 0.1, 'l': 0.1}, eye='#2e2c1c')
    y = 3.4
    for x0, x1, r in ((-11.4, -6.8, 0.5), (-7.2, -1.6, 0.62), (-2.0, 3.6, 0.6), (3.2, 8.8, 0.5)):
        g.hull('a', (x0, y, 0), (x1, y, 0), r, r, full=9, rings=[(0.3, 0.05), (0.62, 0.06)], bands=[('b', 0.88, 1.0)], bend=0.15)
    g.bone('head', (8.6, y, 0))
    g.ball('a', (9.4, y + 0.05, 0), (1.05, 0.58, 0.6), part='head', full=3)
    g.eye((9.8, y + 0.25, 0.5), 0.26, part='head')
    g.feeler('l', [(10.2, y + 0.3, 0.3), (12.0, y + 0.7, 0.7), (15.0, y + 0.8, 1.2)], [0.12, 0.05])
    for x, slant in ((7.6, 4.6), (2.6, 0.8), (-2.0, -4.6)):
        g.leg('a', [(x, y - 0.1, 0.35), (x + slant * 0.5, y + 1.7, 3.2), (x + slant * 0.95, 0.5, 5.6), (x + slant * 1.05, 0.1, 6.4)], (0.26, 0.2, 0.17, 0.09), thigh=1.0)
    return g


def earwig():
    """A flat brown body in rings, short wing cases, a pair of pincers at the tail, feelers ahead."""
    g = new({'a': '#8a4522', 'b': '#6a341e', 'c': '#d29a48', 'k': '#43200f', 'p': '#b8682a', 'l': '#c08a4e'}, {'a': 0.7, 'b': 0.7, 'c': 0.5, 'k': 0.75, 'p': 0.8})
    y = 1.35
    n = 9
    g.bone('tail1', (-3.6, y, 0))
    g.bone('tail0', (0.2, y, 0))
    g.hull('a', (-7.4, y + 0.1, 0), (1.2, y, 0), 1.6, 0.85, 0.8, fat=0.42, full=3.2, part=['tail1', 'tail0'], rings=[(i / n, 0.16) for i in range(1, n)], under=('b', 105))
    g.tube('p', [(-6.9, y, 0.7), (-8.6, y + 0.15, 1.55), (-10.4, y + 0.3, 1.35), (-11.6, y + 0.4, 0.35)], [0.46, 0.34, 0.24, 0.08], mirror=True, part='tail1', sides=8)
    g.hull('c', (-1.8, y + 0.2, 0), (1.6, y + 0.15, 0), 1.6, 0.95, 0.5, full=4, mirror=True, shell=(1, 95, 0.2, 'b'))
    g.hull('k', (1.0, y + 0.1, 0), (3.0, y + 0.05, 0), 1.45, 0.8, 0.8, full=3.6, stripes=[('c', 60, 95)])
    g.bone('head', (2.8, y, 0))
    g.hull('k', (2.6, y + 0.1, 0), (5.0, y - 0.1, 0), 1.35, 0.85, 0.75, full=2.4, fat=0.45, part='head')
    g.eye((3.75, y + 0.35, 1.08), 0.3, part='head')
    g.feeler('l', [(4.6, y + 0.35, 0.6), (6.2, y + 1.0, 1.3), (8.0, y + 0.9, 2.3), (9.6, y + 0.5, 2.9)], [0.15, 0.13, 0.12, 0.06])
    walkers(g, (2.2, 0.9, -0.5), 0.8, 2.2, 2.9, r=(0.28, 0.22, 0.16, 0.09), slant=(1.7, 0.1, -2.1), y=1.0)
    return g


def ant(colours, gloss=0.62):
    """Three beads — a heart of a head, a chest, a big gaster — on a thread of a waist, elbowed feelers, long legs."""
    g = new(colours, {'a': gloss, 'b': gloss, 'k': gloss})
    y = 2.5
    g.bone('abdomen', (-1.5, y - 0.1, 0))
    g.hull('b', (-6.5, y + 0.05, 0), (-1.7, y + 0.1, 0), 1.8, 1.7, 1.55, fat=0.6, part='abdomen', rings=[(0.3, 0.12), (0.52, 0.12), (0.74, 0.12)], fuzz=[('b', 24, 0.45, 0.05, 0.6, 120, 0.6)])
    g.ball('a', (-1.35, y + 0.15, 0), (0.42, 0.7, 0.4), part='abdomen')  # the scale of its waist
    g.hull('a', (-1.2, y - 0.05, 0), (2.7, y + 0.4, 0), 0.92, 0.95, 0.85, fat=0.64, full=2.4, rings=[(0.48, 0.2)])
    g.bone('head', (2.6, y + 0.35, 0))
    g.hull('a', (2.5, y + 0.45, 0), (5.7, y + 0.0, 0), 1.65, 1.25, 1.2, fat=0.38, full=2.3, part='head')
    g.eye((3.9, y + 0.7, 1.28), 0.36, part='head')
    g.tube('k', [(5.2, y - 0.4, 0.55), (6.2, y - 0.55, 0.75), (6.6, y - 0.55, 0.15)], [0.3, 0.24, 0.08], mirror=True, part='head')
    g.feeler('l', [(5.2, y + 0.6, 0.55), (6.2, y + 2.1, 1.5), (7.5, y + 1.7, 2.1), (8.7, y + 0.9, 2.4)], [0.15, 0.13, 0.16, 0.2])
    walkers(g, (2.0, 1.0, 0.0), 0.5, 3.6, 4.2, r=(0.27, 0.19, 0.14, 0.08), slant=(2.6, 0.3, -3.0), y=1.9)
    return g


def caterpillar():
    """A row of soft rings that arches as it goes, dots along the sides, a dark shiny head, stubby feet."""
    g = new({'a': '#8fdf62', 'b': '#79cf4e', 's': '#ffe052', 'k': '#33462a', 'l': '#4f9434', 'f': '#dff5b8'}, {'a': SKIN, 'b': SKIN, 'k': 0.85, 'f': FUR})
    y, n = 1.75, 9
    for i in range(n):
        x = -7.6 + i * 1.75
        r = 1.5 if 0 < i < n - 1 else 1.32
        part = g.bone(f'ring{i}', (x, 0, 0))
        g.ball('ab'[i % 2], (x, y, 0), (1.32, r, r), part=part, full=2.8, spots=[('s', 0.5, 66, 0.34, 1, True), ('k', 0.5, 40, 0.15, 1, True)], fuzz=[('f', 10, 0.55, 0.35, 0.65, 80, 0.12)])
        if i not in (1, 2, 7):
            g.leg('l' if i > 5 else 'b', [(x, 1.25, 0.7), (x, 0.08, 1.0)], (0.42, 0.34), use='soft')
    g.bone('head', (7.4, y, 0))
    g.ball('k', (8.3, y + 0.05, 0), (1.25, 1.3, 1.28), part='head')
    g.eye((8.95, y + 0.4, 0.78), 0.34, part='head')
    g.feeler('l', [(9.1, y - 0.4, 0.45), (9.6, y - 0.6, 0.6), (9.9, y - 0.5, 0.75)], [0.13, 0.08])
    g.tube('k', [(-7.9, y + 1.1, 0), (-8.6, y + 2.0, 0), (-9.2, y + 2.4, 0)], [0.3, 0.2, 0.06], part='ring0')  # the tail spike
    return g


def spider():
    """A round abdomen with a pale cross, a small front part with a row of eyes, eight bent, banded legs."""
    g = new({'a': '#bf8344', 'b': '#7c5630', 'c': '#fff4dc', 'f': '#e0b478', 'l': '#a8743c'}, {'a': 0.15, 'b': 0.2, 'c': 0.1, 'f': FUR, 'l': 0.15}, eye='#141010')
    y = 3.0
    g.bone('abdomen', (-0.2, y, 0))
    cross = [('c', 0.62, 0, 0.42), ('c', 0.76, 0, 0.36), ('c', 0.5, 0, 0.44), ('c', 0.38, 0, 0.36), ('c', 0.28, 0, 0.26), ('c', 0.62, 24, 0.42, 1, True), ('c', 0.6, 44, 0.3, 1, True)]
    g.hull('a', (-7.4, y - 0.1, 0), (0.2, y + 0.3, 0), 3.2, 3.0, 2.6, fat=0.6, full=2.2, part='abdomen', under=('b', 118),
           spots=cross + [('b', 0.46, 62, 0.8, 1.5, True), ('b', 0.28, 48, 0.7, 1.4, True), ('b', 0.74, 66, 0.66, 1.2, True)], fuzz=[('fb', 90, 0.5, 0.05, 0.95, 140, 0.6)])
    g.tube('b', [(-7.0, y - 0.7, 0.25), (-7.9, y - 0.9, 0.35)], [0.28, 0.12], mirror=True, part='abdomen', sides=6)
    g.hull('b', (-0.6, y - 0.4, 0), (4.4, y - 0.4, 0), 1.75, 1.2, 1.1, fat=0.45, full=2.4, stripes=[('a', 0, 24)], fuzz=[('f', 60, 0.45, 0.2, 0.95, 90, 0.5)])
    g.eye((4.05, y + 0.1, 0.36), 0.36)
    g.eye((3.7, y + 0.42, 0.78), 0.24)
    g.eye((3.85, y - 0.25, 0.86), 0.2, glint=None)
    g.tube('b', [(4.0, y - 0.8, 0.45), (4.6, y - 1.5, 0.45), (4.4, y - 2.0, 0.35)], [0.42, 0.34, 0.1], mirror=True)
    g.tube('la', [(3.9, y - 0.6, 0.9), (5.4, y - 0.5, 1.2), (5.8, y - 1.6, 1.1)], [0.26, 0.24, 0.24], mirror=True)
    for x, slant, reach in ((3.0, 4.8, 6.6), (2.2, 1.9, 6.4), (1.3, -1.7, 6.0), (0.6, -4.8, 6.8)):
        g.leg('lba', [(x, y - 0.7, 1.1), (x + slant * 0.45, y + 2.3, 1.2 + reach * 0.45), (x + slant * 0.9, 1.1, 1.2 + reach * 0.86), (x + slant, 0.1, 1.2 + reach)], (0.44, 0.34, 0.24, 0.1), spines=4)
    return g


def pill_bug(colours, gloss=0.5):
    """An arched armour of overlapping plates that rolls into a ball, a fringe of feet, two bent feelers."""
    g = new(colours, {'a': gloss, 'b': gloss, 'k': gloss})
    n = 8
    for i in range(n):  # from the tail to the neck, each plate over the one behind it
        x = -4.6 + i * 1.22
        r = (2.15, 2.75, 3.1, 3.3, 3.35, 3.25, 2.95, 2.5)[i]
        part = g.bone(f'ring{i}', (x, 0.6, 0))
        g.hull('a', (x - 1.05, 0.6, 0), (x + 1.0, 0.6, 0), r, r * 0.92, 0.35, fat=0.36, full=4.5, part=part, stripes=[('b', 66, 100)], bands=[('k', 0.0, 0.1)], spots=[('b', 0.5, 26, 0.24, 1.4, True)])
        if i:
            g.leg('l', [(x, 0.75, r * 0.62), (x, 0.06, r * 0.95)], (0.24, 0.12))
    g.tube('k', [(-5.4, 0.7, 0.55), (-6.2, 0.5, 0.8)], [0.24, 0.12], mirror=True, part='ring0', sides=5)
    g.bone('head', (4.6, 0.8, 0))
    g.ball('k', (5.1, 1.0, 0), (0.85, 1.0, 1.35), part='head')
    g.eye((5.35, 1.35, 1.0), 0.32, part='head')
    g.feeler('l', [(5.7, 1.2, 0.6), (6.7, 1.9, 1.5), (7.9, 0.8, 2.3)], [0.2, 0.17, 0.08])
    return g


def snail(colours, gloss=0.62, moss=False):
    """A shell wound in bands on a long soft foot, two eye stalks and two little feelers under them."""
    import math
    g = new(colours, {'a': gloss, 'c': gloss, 'b': 0.45, 'd': 0.4, 'm': FUR})
    for i, x in enumerate((-6.4, -2.2, 2.2, 5.6)):
        g.bone(f'foot{i}', (x, 0, 0))
    foot = ['foot0', 'foot1', 'foot2', 'foot3']
    g.hull('b', (-7.2, 0.5, 0), (6.6, 0.75, 0), 1.75, 0.95, 0.42, fat=0.62, full=3.0, square=2.3, part=foot, stripes=[('d', 80, 100)])
    g.hull('b', (0.8, 1.0, 0), (7.4, 2.2, 0), 1.35, 1.1, 1.3, fat=0.6, full=2.6, part=['foot2', 'foot3'])
    # the shell: a tube that widens as it winds, each turn a little further out to the side
    turns, steps = 2.6, 12
    cx, cy = -1.5, 4.5
    line, radii = [], []
    n = int(turns * steps)
    for k in range(n + 1):
        t = k / n
        a = -0.35 + (1 - t) * turns * 2 * math.pi
        out = 0.5 + 2.35 * t ** 1.35
        line.append((cx + math.cos(a) * out, cy + math.sin(a) * out, (1 - t) * 1.35))
        radii.append(0.42 + 1.62 * t ** 1.25)
    g.bone('shell', (cx, 1.6, 0))
    g.tube('a', line, radii, part='shell', sides=16, steps=2, stripe=('c', [215, 325], 21))
    for sign in (1, -1):  # the middle of the coil on both sides
        g.ball('c', (cx, cy, 0.95 * sign), (0.62, 0.62, 0.75), part='shell')
    if moss:
        g.hull('m', (cx - 3.9, cy, 0), (cx + 3.7, cy, 0), 2.05, 4.35, 1.0, part='shell', fat=0.4, shell=(-58, 58, 0.5, 'm'), fuzz=[('mn', 420, 0.6, 0.08, 0.86, 58, 0.1)])
    g.feeler('b', [(6.5, 2.7, 0.5), (7.2, 4.0, 0.9), (7.8, 5.3, 1.3)], [0.32, 0.22, 0.2])
    g.eye((7.85, 5.5, 1.33), 0.4, part='tipR0')
    g.tube('b', [(7.1, 1.7, 0.45), (8.0, 1.5, 0.75)], [0.22, 0.12], mirror=True, part='foot3', sides=6)
    return g


def pond_skater():
    """A thin body held above the water on four long legs spread like oars, short forelegs ahead."""
    g = new({'a': '#5a6c8a', 'b': '#37455c', 'w': '#d8e8f4', 'l': '#3c4a62'}, {'a': 0.35, 'b': 0.35, 'w': 0.3})
    y = 2.6
    g.hull('a', (-6.2, y + 0.2, 0), (1.0, y, 0), 0.75, 0.62, 0.62, fat=0.6, full=2.6, rings=[(i / 7, 0.1) for i in range(1, 6)], under=('w', 112))
    g.hull('b', (-1.0, y, 0), (3.8, y, 0), 0.92, 0.72, 0.72, full=2.8, under=('w', 115), stripes=[('a', 0, 12)])
    g.bone('head', (3.6, y, 0))
    g.ball('b', (4.4, y, 0), (0.85, 0.62, 0.66), part='head')
    g.eye((4.6, y + 0.15, 0.6), 0.36, part='head')
    g.feeler('l', [(5.1, y + 0.2, 0.25), (6.2, y + 0.7, 0.6), (7.4, y + 0.2, 1.0)], [0.1, 0.07])
    g.leg('l', [(3.0, y - 0.4, 0.5), (4.6, y + 0.1, 1.5), (6.0, 0.4, 1.7), (6.9, 0.05, 1.6)], (0.24, 0.18, 0.14, 0.09), thigh=1.0)
    g.leg('l', [(1.0, y - 0.3, 0.6), (2.6, y + 1.1, 5.0), (4.6, 0.6, 8.8), (5.8, 0.05, 10.2)], (0.25, 0.18, 0.14, 0.08), thigh=1.0, use='oar')
    g.leg('l', [(0.0, y - 0.3, 0.6), (-2.6, y + 1.0, 4.4), (-5.6, 0.6, 7.6), (-7.2, 0.05, 8.6)], (0.25, 0.18, 0.14, 0.08), thigh=1.0)
    return g


def crab():
    """A broad shell on eight bent legs, two claws held up in front, eyes on stalks."""
    g = new({'a': '#e2613f', 'b': '#b84a34', 'c': '#f7a884', 'w': '#ffe8d4', 'l': '#cf5638'}, {'a': 0.6, 'b': 0.6, 'c': 0.6, 'w': 0.5})
    y = 2.3
    g.hull('a', (-2.9, y, 0), (2.9, y + 0.2, 0), 4.0, 1.5, 1.1, full=2.8, fat=0.56, under=('w', 104), spots=[('c', 0.4, 0, 0.6), ('c', 0.6, 34, 0.42, 1, True), ('c', 0.4, 48, 0.5, 1, True), ('b', 0.7, 0, 0.36)])
    g.tube('a', [(2.2, y + 0.5, 0.9), (3.0, y + 1.5, 1.1)], [0.26, 0.24], mirror=True)
    g.eye((3.1, y + 1.85, 1.15), 0.48)
    g.tube('w', [(2.7, y - 0.3, 0.3), (3.1, y - 0.6, 0.3)], [0.3, 0.2], mirror=True)
    for x, slant in ((1.3, 1.6), (0.3, 0.4), (-0.7, -1.0), (-1.6, -2.4)):
        g.leg('lbl', [(x, y - 0.3, 3.0), (x + slant * 0.5, y + 1.0, 5.0), (x + slant, 0.9, 6.8), (x + slant * 1.2, 0.05, 7.3)], (0.42, 0.34, 0.28, 0.1), thigh=1.1)
    # the claws: an arm, and a pair of fingers on it
    for side_r, grow in ((1.0, 1.0),):
        g.bone('clawR', (4.4, y + 0.2, 3.6), mirror=True)
        g.tube('l', [(2.0, y - 0.2, 2.8), (3.6, y - 0.1, 4.2), (4.5, y + 0.2, 3.6)], [0.5, 0.46, 0.4], mirror=True)
        g.hull('a', (4.0, y + 0.2, 3.7), (6.9, y + 0.7, 2.6), 0.95 * grow, 1.05, 0.9, fat=0.42, part='clawR', mirror=True)
        g.tube('a', [(5.9, y + 1.1, 2.9), (7.1, y + 1.3, 2.3), (7.9, y + 0.8, 1.7)], [0.42, 0.34, 0.1], mirror=True, part='clawR')
        g.tube('w', [(5.9, y + 0.0, 2.9), (7.0, y - 0.1, 2.3), (7.8, y + 0.4, 1.7)], [0.36, 0.28, 0.1], mirror=True, part='clawR')
    return g


add('mantis', mantis())
add('stick_insect', stick_insect())
add('earwig', earwig())
add('ant', ant({'a': '#8a4030', 'b': '#4c221c', 'k': '#5c2c20', 'l': '#6e3426'}))
add('caterpillar', caterpillar())
add('garden_spider', spider())
add('pill_bug', pill_bug({'a': '#8d94ae', 'b': '#b4bace', 'k': '#565d76', 'l': '#6a7088'}))
add('snail', snail({'a': '#e0a566', 'c': '#a5683c', 'b': '#d8cdb8', 'd': '#b9ab92'}))
add('pond_skater', pond_skater())


# --- of the islets (their data is in content/expeditions) -----------------------------------------------------
add('expeditions:pool_crab', crab())
add('expeditions:cave_cricket', hopper({'a': '#d8c4a8', 'b': '#b8a284', 'c': '#efe2cc', 'e': '#3a3028', 'l': '#c0a888'}, length=6.6, tall=1.05, wings=-3.2, cerci=True, gloss=0.4, feelers=((2.0, 2.2, 1.0), (2.2, 4.4, 2.6), (-1.8, 5.8, 4.6), (-7.0, 5.0, 6.0))))
add('expeditions:glow_snail', snail({'a': '#5ad8c8', 'c': '#23908f', 'b': '#c8f0e8', 'd': '#96d4cc'}, gloss=0.85))
add('expeditions:moss_snail', snail({'a': '#9a8450', 'c': '#6e5c36', 'b': '#e4d8b8', 'd': '#c2b48e', 'm': '#7fae4c', 'n': '#a6cc66'}, moss=True))
dune = beetle({'a': '#d0ac68', 'b': '#a88a52', 'c': '#f4e0a8', 'k': '#6a5432', 'l': '#7c6238'}, (9.0, 6.4, 3.4), (2.6, 4.8, 2.4), (2.0, 2.8, 1.7), gloss={'a': 0.5, 'b': 0.5, 'c': 0.5}, leg=4.2, lift=1.9, fly=False,
              feelers=((1.0, 0.6, 0.8), (2.2, 0.4, 1.6)), shell_more={'stripes': [('c', a, a + 5) for a in (16, 34, 52, 70)]})
add('expeditions:dune_beetle', dune)
add('expeditions:heather_pillbug', pill_bug({'a': '#a573b6', 'b': '#cfa4dc', 'k': '#5f3f74', 'l': '#7a5294'}))
add('expeditions:salt_ant', ant({'a': '#efe9df', 'b': '#cfc7bb', 'k': '#a8a096', 'l': '#b8b0a4'}, gloss=0.8))
add('expeditions:azure_ladybug', beetle({'a': '#3f83ea', 'b': '#1a2438', 'k': '#1a2438', 'w': '#f4faff', 'l': '#28324a'}, (8.4, 8.6, 3.9), (2.3, 5.2, 2.2), (1.5, 2.9, 1.7), leg=1.9, thick=0.85, spines=0,
                                       feelers=((0.7, 0.35, 0.7), (1.2, 0.2, 1.3)), club=2.0, shell_more=LADY_DOTS, shield_more=LADY_FACE))
add('expeditions:emerald_chafer', beetle({'a': '#2fbf70', 'b': '#1f8a50', 'k': '#1b3828', 'c': '#a8f0c8', 'l': '#24583c'}, (8.4, 7.0, 3.4), (2.8, 5.8, 2.6), (1.9, 2.8, 1.7), gloss={'a': 0.95, 'b': 0.95, 'c': 0.95}, leg=2.5, club=2.2, blunt=2.8,
                                        shell_more={'stripes': [('c', 22, 25), ('c', 46, 49), ('c', 70, 73)]}))
