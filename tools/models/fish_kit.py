"""
What a fish is drawn with (the `fish` of a model, see src/engine/models/fish.ts). Imported by fish.py.

Coordinates are hundredths of the body from the root of its tail (0) to the snout (100): the middle line is y = 0, the
right side +z. `out()` writes voxels, 48 to a block. Angles go from the back (0) round the right side to the belly (180);
heights on the flank from −1 (the belly) to 1 (the back).
"""

import math

GRID = 48


def at(points, x):
    """The value of a line through points there."""
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        if x <= x1:
            return y0 + (y1 - y0) * max(0.0, (x - x0) / (x1 - x0 or 1))
    return points[-1][1]


def r2(v):
    v = round(v, 3)
    return int(v) if v == int(v) else v


def pts(points, kx=0.01, ky=1.0):
    """[(where 0…100, value)] → [[share, voxels]]."""
    return [[r2(x * kx), r2(y * ky)] for x, y in points]


def even(values):
    """Values at even steps from 0 to 1 — or [(where, value)] as they are."""
    if isinstance(values, (int, float)):
        return [(0, values)]
    if isinstance(values[0], tuple):
        return values
    return [(i / (len(values) - 1), v) for i, v in enumerate(values)]


class Fish:
    """blocks: how long the body is in the world, without its tail."""

    def __init__(self, blocks, palette, gloss=None):
        self.k = blocks * GRID / 100
        self.palette = {'e': '#1d1a22', 'i': '#ffffff', 'm': '#5a3f3c', **palette}
        self.gloss = {**{c: 0.42 for c in 'bdwskrophq'}, 'm': 0.3, 'e': 0.92, 'i': 0.3, 'y': 0.8, **(gloss or {})}
        self.skin, self.fins, self.eyes, self.hulls, self.tubes = {}, [], [], [], []

    # --- the body -------------------------------------------------------------------------------------

    def body(self, back, belly, wide, line=((0, 0),), nose=2.6, square=2, key='b', top=('d', 0.15, 0.85), under=('w', -0.2, -0.75), gill=None, scales=0.0, flat=False, long=100, at=None, close=1):
        """top, under: (colour, where it begins, where it is full); gill: (where, bow, lift)."""
        k = self.k
        s = {'key': key, 'long': r2(long * k), 'back': pts(back, ky=k), 'belly': pts(belly, ky=k), 'wide': pts(wide, ky=k), 'nose': r2(nose * k)}
        if at:
            s['at'] = [r2(v * k) for v in at]
        if any(v for _, v in line):
            s['line'] = pts(line, ky=k)
        if square != 2:
            s['square'] = pts(square if isinstance(square, (list, tuple)) else [(0, square)])
        if flat:
            s['flat'] = True
        if close != 1:
            s['close'] = close
        for name, by in (('top', top), ('under', under)):
            if by:
                s[name] = {'key': by[0], 'from': by[1], 'full': by[2]}
        if gill:
            at, bow, lift = (*gill, *(0.045, 0.8)[len(gill) - 1:]) if isinstance(gill, tuple) else (gill, 0.045, 0.8)
            s['gill'] = {'at': r2(at / 100), 'bow': bow, 'lift': r2(lift * k)}
        if scales:
            s['scales'] = scales
        s['marks'] = []
        self.skin = s
        return self

    def mark(self, **m):
        self.skin['marks'].append(m)
        return self

    @staticmethod
    def _where(at):
        """(from, to, low, high) → what of the skin a mark keeps to."""
        if not at:
            return {}
        a, b, low, high = at
        return {**({'from': r2(a / 100)} if a else {}), 'to': r2(b / 100), 'low': low, 'high': high}

    def band(self, key, at, half, count=1, step=10, lean=0, bow=0, wave=0, waves=0.2, taper=0, where=None):
        m = {'is': 'band', 'key': key, 'at': r2(at / 100), 'half': r2(half * self.k)}
        if count > 1:
            m.update(count=count, step=r2(step / 100))
        for name, v in (('lean', lean), ('bow', bow * self.k), ('wave', wave * self.k), ('taper', taper)):
            if v:
                m[name] = r2(v)
        if wave:
            m['waves'] = r2(waves / self.k)
        return self.mark(**m, **self._where(where))

    def stripe(self, key, line, half, where=None):
        """line: [(where, height)]; half: how wide to either side, in heights too: a number or [(where, …)]."""
        return self.mark(**{'is': 'stripe', 'key': key, 'line': pts(line), 'half': pts([(0, half)] if isinstance(half, (int, float)) else half)}, **self._where(where))

    def patch(self, key, at, r, rough=0.0, seed=1, side=0):
        m = {'is': 'patch', 'key': key, 'at': [r2(at[0] / 100), at[1]], 'r': [r2(r[0] * self.k), r[1]]}
        if rough:
            m.update(rough=rough, seed=seed)
        if side:
            m['side'] = side
        return self.mark(**m)

    def dapple(self, key, size, over=0.58, long=1, seed=1, where=None):
        return self.mark(**{'is': 'dapple', 'key': key, 'size': r2(size * self.k), 'long': long, 'over': over, 'seed': seed}, **self._where(where))

    def dots(self, key, count, r, ring=None, seed=1, where=None):
        a, b = r if isinstance(r, tuple) else (r, r)
        return self.mark(**{'is': 'dots', 'key': key, 'count': count, 'r': [r2(a * self.k), r2(b * self.k)], 'seed': seed}, **({'ring': ring} if ring else {}), **self._where(where))

    def line(self, key, line, half=0.35, tone=1):
        return self.mark(**{'is': 'line', 'key': key, 'line': pts(line), 'half': r2(half * self.k)}, **({'tone': tone} if tone != 1 else {}))

    def mouth(self, back=5, y=-0.1, drop=0.1, half=0.42, key='m'):
        """From the tip of the snout back along both sides, down by `drop` and up a little at its corner: they are in good spirits."""
        return self.line(key, [(100 - back, y - drop * 0.55), (100 - back * 0.45, y - drop), (110, y - drop * 0.3), (150, y), (190, y)], half)

    def side_line(self, key, y=0.05, a=6, b=74, up=0.12, half=0.28):
        return self.line(key, [(a, y), ((a + b) / 2, y), (b, y + up)], half)

    def eye(self, x, deg, r, iris='y', rim=None, both=True, **more):
        e = {'at': [r2(x / 100), deg], 'r': r2(r * 1.1 * self.k), 'iris': iris, **more}
        if rim:
            e['rim'] = rim
        if not both:
            e['mirror'] = False
        self.eyes.append(e)
        return self

    # --- fins ----------------------------------------------------------------------------------------

    def _fin(self, f, key, edge, bars, rays, notch, spiny, curl):
        f.update(key=key, rays=rays)
        if edge:
            c, a, b = (*edge, 0.35, 1.0)[:3] if len(edge) == 1 else edge
            f['edge'] = {'key': c, 'from': a, 'full': b}
        if bars:
            f['bars'] = [{'key': c, 'from': a, 'to': b} for c, a, b in bars]
        for name, v, usual in (('notch', notch, 0.1), ('curl', curl, 0.12)):
            if v != usual:
                f[name] = v
        if spiny:
            f['spiny'] = list(spiny)
        self.fins.append(f)
        return self

    def edge_fin(self, side, a, b, high, lean, key='f', edge=('g',), bars=None, rays=11, notch=0.1, spiny=None, curl=0.12):
        """From a (the front) to b (behind)."""
        f = {'is': 'edge', **({'side': side} if side else {}), 'from': r2(a / 100), 'to': r2(b / 100), 'high': pts(even(high), 1, self.k), 'lean': list(lean)}
        return self._fin(f, key, edge, bars, rays, notch, spiny, curl)

    def dorsal(self, a, b, high, lean=(28, 50), **more):
        return self.edge_fin(0, a, b, high, lean, **more)

    def anal(self, a, b, high, lean=(30, 55), **more):
        return self.edge_fin(180, a, b, high, lean, **more)

    def fringe(self, a, b, high, lean=(15, 45), **more):
        return self.edge_fin(90, a, b, high, lean, **more)

    TAILS = {
        'fork': ([1, 0.78, 0.5, 0.78, 1], 37),
        'deep': ([1, 0.7, 0.36, 0.7, 1], 38),
        'notch': ([0.96, 0.9, 0.74, 0.9, 0.96], 34),
        'square': ([0.92, 0.95, 0.93, 0.95, 0.92], 27),
        'round': ([0.72, 0.93, 1, 0.93, 0.72], 40),
        'moon': ([1, 0.62, 0.26, 0.2, 0.26, 0.62, 1], 58),
    }

    def tail(self, long, kind='fork', root=None, spread=None, at=3, flat=False, top=1.0, key='f', edge=('g',), bars=None, rays=15, notch=0.06, curl=0.08):
        """top: how much longer its upper lobe is."""
        shape, open_ = self.TAILS[kind] if isinstance(kind, str) else (kind, 37)
        n = len(shape) - 1
        high = [v * long * (1 + (top - 1) * max(0, 2 * i / n - 1)) for i, v in enumerate(shape)]
        spread = spread or (-open_, open_)
        root = root if root is not None else self.skin['back'][0][1] / self.k * 0.9
        f = {'is': 'tail', 'long': pts(even(high), 1, self.k), 'spread': list(spread), 'root': r2(root * self.k), 'at': r2(at / 100), **({'flat': True} if flat else {})}
        return self._fin(f, key, edge, bars, rays, notch, None, curl)

    def pair(self, x, deg, long, out=42, drop=18, open=52, turn=25, root=3, one=False, key='f', edge=('g',), bars=None, rays=8, notch=0.08, curl=0.14):
        f = {'is': 'pair', 'at': [r2(x / 100), deg], 'long': pts(even(long), 1, self.k), 'out': out, 'drop': drop, 'open': open, 'turn': turn, 'root': r2(root * self.k), **({'one': True} if one else {})}
        return self._fin(f, key, edge, bars, rays, notch, None, curl)

    # --- round shapes besides -----------------------------------------------------------------------

    def p(self, p):
        return [r2(v * self.k) for v in p]

    def tube(self, keys, points, r, mirror=False, sides=6, steps=3, stripe=None):
        r = r if isinstance(r, (list, tuple)) else [r]
        t = {'keys': keys, 'points': [self.p(p) for p in points], 'r': [r2(v * self.k) for v in r], 'sides': sides, 'steps': steps}
        if mirror:
            t['mirror'] = True
        if stripe:
            t['stripe'] = {'key': stripe[0], 'at': stripe[1], 'half': stripe[2]}
        self.tubes.append(t)
        return self

    def hull(self, key, a, b, wide, up, down=None, mirror=False, **more):
        """A closed round shape from a to b; more as in insect_kit.py, lengths in the units of the body."""
        k = self.k
        h = {'key': key, 'from': self.p(a), 'to': self.p(b), 'wide': r2(wide * k), 'up': r2(up * k), **({'down': r2(down * k)} if down else {}), **({'mirror': True} if mirror else {})}
        for name in ('full', 'fat', 'square'):
            if name in more:
                h[name] = more[name]
        if 'bend' in more:
            h['bend'] = r2(more['bend'] * k)
        if 'under' in more:
            h['under'] = {'key': more['under'][0], 'from': more['under'][1]}
        if 'bands' in more:
            h['bands'] = [{'key': c, 'from': a, 'to': b} for c, a, b in more['bands']]
        if 'rings' in more:
            h['rings'] = [[r2(a), r2(d * k)] for a, d in more['rings']]
        if 'spots' in more:
            h['spots'] = [{'key': c, 'at': [r2(s), d], 'r': r2(r * k), 'both': True} for c, s, d, r in more['spots']]
        self.hulls.append(h)
        return self

    def whisker(self, x, y, z, long, out=0.5, drop=0.6, back=0.6, r=0.42, key='f'):
        """A pair of them from the lips, bending down and back."""
        return self.tube(key, [(x, y, z), (x + long * 0.12, y - long * drop * 0.45, z + long * out * 0.55), (x - long * back * 0.6, y - long * drop, z + long * out)], [r, r * 0.8, r * 0.35], mirror=True, sides=5)

    def size(self):
        """How big it is, fins and all (voxels): the box of what fish.ts will build, within a few hundredths."""
        b = self.skin
        (ax, ay), long = b.get('at', (0, 0)), b['long']
        spots = []

        def on(s, deg):
            c, n = math.cos(math.radians(deg)), math.sin(math.radians(deg))
            e = 2 / at(b.get('square', [[0, 2]]), s)
            r = at(b['back' if c > 0 else 'belly'], s)
            return (ax + s * long, ay + at(b.get('line', [[0, 0]]), s) + math.copysign(abs(c) ** e, c) * r, math.copysign(abs(n) ** e, n) * at(b['wide'], s))

        for i in range(41):
            spots += [on(i / 40, d) for d in (0, 90, 180)]
        spots += [(ax + long + b['nose'], ay, 0), (ax - long * 0.035, ay, 0)]
        for f in self.fins:
            for i in range(25):
                t = i / 24
                if f['is'] == 'edge':
                    side = f.get('side', 0)
                    p = on(f['from'] + (f['to'] - f['from']) * t, side)
                    a, r = math.radians(f['lean'][0] + (f['lean'][1] - f['lean'][0]) * t), at(f['high'], t)
                    up = (0, math.cos(a)) if side % 180 else (math.cos(a) * (-1 if side else 1), 0)
                    way = (-math.sin(a), *up)
                elif f['is'] == 'tail':
                    p, q = on(f['at'], 0), on(f['at'], 180)
                    a, r, y = math.radians(f['spread'][0] + (f['spread'][1] - f['spread'][0]) * t), at(f['long'], t), (t * 2 - 1) * f['root']
                    p = (p[0], (p[1] + q[1]) / 2 + (0 if f.get('flat') else y), y if f.get('flat') else 0)
                    way = (-math.cos(a), 0, math.sin(a)) if f.get('flat') else (-math.cos(a), math.sin(a), 0)
                else:
                    p, r = on(*f['at']), at(f['long'], t)
                    p = (p[0], p[1], p[2] - 0.3)  # (sunk in the body)
                    o, d, turn, a = (math.radians(v) for v in (f['out'], f['drop'], f['turn'], (t - 0.5) * f['open']))
                    w = (-math.cos(o) * math.cos(d), -math.sin(d), math.sin(o) * math.cos(d))
                    k = math.sqrt(1 - w[1] ** 2)
                    u = tuple((j - w[1] * w[i2]) / k for i2, j in enumerate((0, 1, 0)))
                    v = (w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0])
                    wide = [u[j] * math.cos(turn) + v[j] * math.sin(turn) for j in range(3)]
                    way = tuple(w[j] * math.cos(a) + wide[j] * math.sin(a) for j in range(3))
                    p = tuple(p[j] + wide[j] * (t - 0.5) * f['root'] for j in range(3))
                spots.append((p[0] + way[0] * r - r * f.get('curl', 0.12), p[1] + way[1] * r, p[2] + way[2] * r))
        for e in self.eyes:
            x, y, z = on(*e['at'])
            up = e['r'] if b.get('flat') else 0
            spots.append((x, y + up, z + (0 if up else e['r'] * 0.2)))
        for t in self.tubes:
            for i, (x, y, z) in enumerate(t['points']):
                r = at([[k / max(1, len(t['r']) - 1), v] for k, v in enumerate(t['r'])], i / (len(t['points']) - 1))
                spots += [(x, y + r, abs(z) + r if t.get('mirror') else z + r), (x, y - r, z - r)]
        for h in self.hulls:
            (x0, y0, z0), (x1, y1, _) = h['from'], h['to']
            y = (y0 + y1) / 2 if abs(y1 - y0) < abs(x1 - x0) else None
            low, high = (y - h.get('down', h['up']), y + h['up']) if y is not None else (min(y0, y1), max(y0, y1))
            spots += [(x0, low, z0 - h['wide']), (x1, high, (abs(z0) if h.get('mirror') else z0) + h['wide'])]
        both = max(abs(p[2]) for p in spots)
        sides = 2 * both
        return [round(max(p[0] for p in spots) - min(p[0] for p in spots), 1), round(max(p[1] for p in spots) - min(p[1] for p in spots), 1), round(sides, 1)]

    def out(self):
        fish = {'size': self.size(), 'body': self.skin}
        for name in ('fins', 'eyes', 'hulls', 'tubes'):
            if getattr(self, name):
                fish[name] = getattr(self, name)
        used = set(''.join(collect(fish)))
        palette = {c: v for c, v in self.palette.items() if c in used}
        return {'palette': palette, 'gloss': {c: self.gloss.get(c, 0.16) for c in palette}, 'fish': fish}


def collect(o):
    """Every colour a shape uses."""
    if isinstance(o, dict):
        for k, v in o.items():
            if k in ('key', 'keys', 'iris', 'rim', 'ring', 'pupil', 'glint') and isinstance(v, str):
                yield v
            else:
                yield from collect(v)
        if 'iris' in o:
            yield 'ei'
    elif isinstance(o, list):
        for v in o:
            yield from collect(v)
