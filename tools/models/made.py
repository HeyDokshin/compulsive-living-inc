"""
Made things in Python: short words for the shapes of src/engine/models/made.ts, and the json5 they are kept as.
Lengths are voxels (a sixteenth of a block at scale 1/16); x and z are counted from the middle of the thing, y from the
ground; the front looks to +z. What every shape can do: docs/06-modding.md. Used by projects.py, house.py.

    from made import *
    top = board('w', (-8, 10.5, 0), (8, 10.5, 0), (3, 1))
    legs = both(board('w', (6.5, 0, 4), (6, 10, 3.6), (1.4, 1.4), end=(1.8, 1.8)), 'xz')
    print(model('decor:table', {'w': '#a8703f'}, {'w': 'wood'}, [*row(top, 3, (0, 0, 3.2)), legs]))
"""
import math
import re

EPS = 1e-9


def _shape(kind, key, **fields):
    out = {'is': kind}
    if key is not None:
        out['key'] = key
    out.update({k: v for k, v in fields.items() if v is not None})
    return out


def board(key, a, b, size, end=None, roll=None, bend=None, edge=None, uneven=None, **kw):
    """From a to b; size: width (level across it; along x for an upright one), thickness; end: the same at b."""
    return _shape('board', key, **{'from': a}, to=b, size=size, end=end, roll=roll, bend=bend, edge=edge, uneven=uneven, **kw)


def block(key, x0, y0, z0, x1, y1, z1, grain='x', **kw):
    """A board by its two far corners, its grain along x, y or z."""
    mx, my, mz = (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2
    w, h, d = x1 - x0, y1 - y0, z1 - z0
    if grain == 'x':
        return board(key, (x0, my, mz), (x1, my, mz), (d, h), **kw)
    if grain == 'y':
        return board(key, (mx, y0, mz), (mx, y1, mz), (w, d), **kw)
    return board(key, (mx, my, z0), (mx, my, z1), (w, h), **kw)


def turned(key, at, profile, along=None, smooth=None, edge=None, sides=None, flat=None, oval=None, ribs=None, **kw):
    """profile: (radius, how far along the axis) from one end to the other; up the outside, down the inside."""
    ribs = {'count': ribs[0], 'depth': ribs[1]} if ribs else None
    return _shape('turned', key, at=at, along=along, profile=profile, smooth=smooth, edge=edge, sides=sides, flat=flat, oval=oval, ribs=ribs, **kw)


def rod(key, a, b, r, **kw):
    """A round bar with flat ends from a to b; r: a radius, or one at each end."""
    r0, r1 = (r, r) if isinstance(r, (int, float)) else r
    d = [b[i] - a[i] for i in range(3)]
    return turned(key, a, ((r0, 0), (r1, math.dist(a, b))), along=d, **kw)


def ball(key, at, r, high=1.0, **kw):
    """A ball (high: its height against its width), its middle at `at`."""
    pts = [(r * math.sin(a), r * high * -math.cos(a)) for a in [i * math.pi / 6 for i in range(7)]]
    return turned(key, at, [(max(0, x), y) for x, y in pts], **kw)


def nail(key, at, along=(0, 0, 1), r=0.26):
    """A nail's or a rivet's round head."""
    return turned(key, at, ((r, -0.05), (r * 0.9, r * 0.35), (0, r * 0.6)), along=along, edge=0, sides=7)


def tube(key, path, r, smooth=None, closed=None, sides=None, **kw):
    return _shape('tube', key, path=path, r=r, smooth=smooth, closed=closed, sides=sides, **kw)


def hoop(key, at, r, wire, points=10, up=(0, 1, 0), **kw):
    """A closed ring of wire round `at`, lying level (up: y) or standing (up: x or z)."""
    path = []
    for i in range(points):
        a = 2 * math.pi * i / points
        c, s = r * math.cos(a), r * math.sin(a)
        d = (0, c, s) if up[0] else (c, s, 0) if up[2] else (c, 0, s)
        path.append(tuple(at[k] + d[k] for k in range(3)))
    return tube(key, path, wire, closed=True, **kw)


def cushion(key, at, size, corner=None, puff=None, dent=None, piping=None, turn=None, **kw):
    """at: the middle of its underside; size: width, height, depth."""
    return _shape('cushion', key, at=at, turn=turn, size=size, corner=corner, puff=puff, dent=dent, piping=piping, **kw)


def sheet(strips, corners, sag=None, folds=None, scallop=None, curl=None, thickness=None, rows=None, face=None, **kw):
    """corners: top left, top right, bottom right, bottom left, seen from outside; curl: how far each has curled up."""
    folds = {'count': folds[0], 'depth': folds[1]} if folds else None
    return _shape('sheet', None, strips=strips, corners=corners, sag=sag, folds=folds, scallop=scallop, curl=curl, thickness=thickness, rows=rows, face=face, **kw)


def leaf(key, at, length, width, yaw=None, rise=None, curl=None, cup=None, outline=None, **kw):
    return _shape('leaf', key, at=at, outline=outline, length=length, width=width, yaw=yaw, rise=rise, curl=curl, cup=cup, **kw)


def panel(key, at, size=None, outline=None, round=None, thick=None, turn=None, edge=None, grain=None, smooth=None, face=None, margin=None, **kw):
    """Cut to an outline: size (width, height; `round` its corners: bottom left, bottom right, top right, top left) or outline (counterclockwise)."""
    return _shape('panel', key, at=at, turn=turn, size=size, outline=outline, round=round, thick=thick, edge=edge, grain=grain, smooth=smooth, face=face, margin=margin, **kw)


def group(*shapes, at=None, turn=None, **kw):
    return _shape('group', None, at=at, turn=turn, shapes=flat(shapes), **kw)


def both(shape, sides='x'):
    """The shape and its mirror image: 'x' left and right, 'z' front and back, 'xz' all four."""
    return {**shape, 'mirror': sides}


def row(shape, count, step):
    """Copies `step` apart."""
    return [{**shape, 'repeat': {'count': count, 'step': step}}]


def ring(shape, count, turn=None, about=None):
    """Copies all round the upright through `about` (x, z)."""
    again = {'count': count, 'turn': 360 / count if turn is None else turn}
    if about:
        again['about'] = about
    return {**shape, 'repeat': again}


def part(at, *shapes, turn=None, on=None):
    """What can turn about `at`; its shapes are counted from there."""
    out = {'at': at}
    if turn:
        out['turn'] = turn
    if on:
        out['on'] = on
    return {**out, 'shapes': flat(shapes)}


def over(key, start=-1, end=0, side=None):
    """A second colour along a turned shape, a tube or a leaf (`over=`): none of it at `start`, all at `end`; `side`: degrees round."""
    return {k: v for k, v in {'key': key, 'from': start, 'to': end, 'side': side}.items() if v is not None}


# what of a shape is a length
LONG = {'from', 'to', 'at', 'size', 'end', 'bend', 'edge', 'profile', 'path', 'r', 'corner', 'sag', 'thickness', 'corners', 'length', 'width', 'outline', 'round', 'thick', 'margin', 'step', 'about'}


def sized(shapes, k):
    """The same shapes `k` times as big."""
    grow = lambda v: [grow(x) for x in v] if isinstance(v, (list, tuple)) else v * k if isinstance(v, (int, float)) else v
    def one(s):
        out = {n: grow(v) if n in LONG else v for n, v in s.items()}
        if 'shapes' in s:
            out['shapes'] = sized(s['shapes'], k)
        if 'repeat' in s:
            out['repeat'] = one(s['repeat'])
        return out
    return [one(s) for s in flat(shapes)]


def flat(shapes):
    out = []
    for s in shapes:
        out.extend(flat(s) if isinstance(s, (list, tuple)) else [s])
    return out


# --- json5 ---------------------------------------------------------------------------------------------------------

def _number(v):
    s = f'{v + 0.0:.2f}'.rstrip('0').rstrip('.')
    return '0' if s in ('-0', '') else re.sub(r'^(-?)0\.', r'\1.', s)


def j5(v):
    """Short json5: no quotes where they can be left out, hundredths of a voxel."""
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return _number(v)
    if isinstance(v, str):
        return "'" + v.replace('\\', '\\\\').replace("'", "\\'") + "'"
    if isinstance(v, dict):
        return '{' + ','.join((k if re.fullmatch(r'[A-Za-z_$][\w$]*', k) else j5(k)) + ':' + j5(x) for k, x in v.items()) + '}'
    return '[' + ','.join(j5(x) for x in v) + ']'


def model(id, palette, of, shapes, parts=None, scale=0.0625, dye=None, note=None, **fields):
    """A model as an entry of models.json5, a shape to a line. `fields`: the rest of its def (glow, lights, tags…)."""
    lines = ['  {', f'    id: {j5(id)}, scale: {scale:g},' + ''.join(f' {k}: {j5(v)},' for k, v in fields.items()), f'    palette: {j5(palette)},']
    if note:
        lines.insert(1, f'    // {note}')
    lines.append('    made: {')
    lines.append(f'      of: {j5(of)},' + (f' dye: {j5(dye)},' if dye is not None else ''))
    if shapes:
        lines += ['      shapes: [', *(f'        {j5(s)},' for s in flat(shapes)), '      ],']
    if parts:
        lines.append('      parts: {')
        for name, p in parts.items():
            head = ','.join(f'{k}:{j5(v)}' for k, v in p.items() if k != 'shapes')
            lines += [f'        {name}: {{{head},shapes:[', *(f'          {j5(s)},' for s in p['shapes']), '        ]},']
        lines.append('      },')
    lines += ['    },', '  },']
    return '\n'.join(lines)


def put(path, *models):
    """Write models (as `model` returns them) into a models.json5, each in the place of the one with its id, new ones at its end."""
    with open(path) as f:
        text = f.read()
    for m in models:
        id = re.search(r"id: '([^']+)'", m).group(1)
        found = re.search(r"^  \{\n(?:    //[^\n]*\n)*    id: '" + re.escape(id) + r"',.*?^  \},\n", text, re.S | re.M)
        found = found or re.search(r'^  \{ ?"?id"?: [\'"]' + re.escape(id) + r'[\'"][^\n]*\n', text, re.M)
        if found:
            text = text[:found.start()] + m + '\n' + text[found.end():]
        else:
            text = text.rstrip()[:-1].rstrip() + '\n' + m + '\n]\n'
    with open(path, 'w') as f:
        f.write(text)
    print(f'{len(models)} models, {sum(map(len, models)) / 1024:.1f} KB → {path}')
