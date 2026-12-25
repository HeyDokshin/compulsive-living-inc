"""
What an insect is drawn with: smooth hulls, tubes, legs, feelers and fur on bones (the `insect` of a model, see
src/engine/models/insect.ts). Imported by insects.py.

Coordinates are those of the drawing: 24 units to a block, the head at +x, y = 0 the ground, +z the right side; what is
`mirror`ed stands on the left too. `out()` moves the middle of the body to x = 0 and writes 48 units to a block.
"""

FINE = 2  # written units to a drawn one


def r3(p):
    return [round(v * FINE, 2) + 0.0 for v in p]


class Insect:
    def __init__(self, palette, gloss=None):
        self.palette = dict(palette)
        self.gloss = dict(gloss or {})
        self.bones, self.hulls, self.tubes, self.legs, self.feelers = [], [], [], [], []
        self.wings = []
        self.lo, self.hi = [1e9] * 3, [-1e9] * 3
        self.body = [1e9, -1e9]  # where the body lies along x: its middle becomes 0

    def _reach(self, p, r, both=True, body=False):
        for i in range(3):
            self.lo[i] = min(self.lo[i], p[i] - r)
            self.hi[i] = max(self.hi[i], p[i] + r)
        if both:
            m = max(abs(p[2]) + r, self.hi[2])
            self.lo[2], self.hi[2] = -m, m
        if body:
            self.body = [min(self.body[0], p[0]), max(self.body[1], p[0])]

    def bone(self, name, at, mirror=False):
        self.bones.append((name, at))
        if mirror:
            self.bones.append((name[:-1] + 'L', (at[0], at[1], -at[2])))
        return name

    def hull(self, key, a, b, wide, up, down=None, **more):
        """A closed shape round the axis a → b. more: full, fat, square, bend, part, mirror, under=(key, degrees),
        bands=[(key, from, to)], stripes=[(key, from, to)], rings=[(where, how deep)], shell=(from, to, thick, lining),
        spots=[(key, along, degrees, r[, long[, both]])], fuzz=[(keys, count, length[, from, to, girth, lean])]."""
        h = {'key': key, 'from': a, 'to': b, 'wide': wide, 'up': up, 'down': up if down is None else down, **more}
        self.hulls.append(h)
        for p in (a, b):
            self._reach(p, 0, body=True)
        middle = [(a[i] + b[i]) / 2 for i in range(3)]
        self._reach((middle[0], middle[1] + up, middle[2]), 0)
        self._reach((middle[0], middle[1], middle[2] + wide), 0)
        return h

    def ball(self, key, at, r, **more):
        r = (r, r, r) if isinstance(r, (int, float)) else r
        return self.hull(key, (at[0] - r[0], at[1], at[2]), (at[0] + r[0], at[1], at[2]), r[2], r[1], **more)

    def eye(self, at, r, key='e', glint='i', out=52, **more):
        """A pair of round eyes, one glint in each: up, ahead and outward."""
        r = (r, r, r) if isinstance(r, (int, float)) else r
        spots = [(glint, 0.66, out, min(r) * 0.3)] if glint else []
        return self.ball(key, at, r, mirror=True, spots=spots + more.pop('spots', []), **more)

    def tube(self, keys, points, r, **more):
        self.tubes.append({'keys': keys, 'points': points, 'r': r, **more})
        for p in points:
            self._reach(p, max(r), both=more.get('mirror', False))

    def leg(self, keys, points, r, **more):
        self.legs.append({'keys': keys, 'points': points, 'r': r, **more})
        for p in points:
            self._reach(p, 0.1)

    def feeler(self, keys, points, r, elbow=1, **more):
        self.feelers.append({'keys': keys, 'points': points, 'r': r, 'elbow': elbow, **more})
        for p in points:
            self._reach(p, 0.1)

    def wing(self, name, grid, palette, clear, hinge, root=0, hidden=False, turn=None):
        """A painted wing hung at `hinge` (x, y on the body) by x = `root` of its drawing; clear: how much each colour of a glassy one hides;
        turn: (round x, round y) at rest, the right wing's: raised by minus x, swept back by minus y."""
        self.wings.append((name, grid, palette, clear, hinge, root, hidden, turn))
        if not hidden:
            xs, zs = [k[0] / FINE for k in grid.v], [k[2] / FINE for k in grid.v]
            for x in (min(xs), max(xs)):
                self._reach((x - root + hinge[0], hinge[1], max(zs) + 1), 0)

    def out(self):
        """(the model's `insect`, the shift along x it was moved by)."""
        dx = -(self.body[0] + self.body[1]) / 2
        at = lambda p: r3((p[0] + dx, p[1], p[2]))
        n = lambda v: round(v * FINE, 2)
        out = {'size': [round((self.hi[i] - self.lo[i]) * FINE, 1) for i in range(3)]}
        if self.bones:
            out['bones'] = [{'name': name, 'at': at(p)} for name, p in self.bones]
        hulls = []
        for h in self.hulls:
            o = {k: h[k] for k in ('part', 'key') if k in h}
            o.update({'from': at(h['from']), 'to': at(h['to']), 'wide': n(h['wide']), 'up': n(h['up'])})
            if h['down'] != h['up']:
                o['down'] = n(h['down'])
            for k in ('full', 'fat', 'square', 'mirror'):
                if k in h:
                    o[k] = h[k]
            if 'bend' in h:
                o['bend'] = n(h['bend'])
            if 'under' in h:
                o['under'] = {'key': h['under'][0], 'from': h['under'][1]}
            for k in ('bands', 'stripes'):
                if h.get(k):
                    o[k] = [{'key': c, 'from': round(a, 3), 'to': round(b, 3)} for c, a, b in h[k]]
            if h.get('rings'):
                o['rings'] = [[round(a, 3), n(d)] for a, d in h['rings']]
            if 'shell' in h:
                a, b, thick, lining = h['shell']
                o['shell'] = {'from': a, 'to': b, 'thick': n(thick), 'lining': lining}
            if h.get('spots'):
                o['spots'] = [
                    {'key': s[0], 'at': [round(s[1], 3), s[2]], 'r': n(s[3]), **({'long': s[4]} if len(s) > 4 and s[4] != 1 else {}), **({'both': True} if len(s) > 5 else {})}
                    for s in h['spots']
                ]
            if h.get('fuzz'):
                names = ('from', 'to', 'girth', 'lean')
                o['fuzz'] = [{'keys': f[0], 'count': f[1], 'length': n(f[2]), **dict(zip(names, f[3:]))} for f in h['fuzz']]
            hulls.append(o)
        out['hulls'] = hulls
        line = lambda t: {'points': [at(p) for p in t['points']], 'r': [n(r) for r in t['r']], 'keys': t['keys']}
        if self.tubes:
            out['tubes'] = [{**line(t), **{k: v for k, v in t.items() if k not in ('points', 'r', 'keys', 'stripe')}, **({'stripe': dict(zip(('key', 'at', 'half'), t['stripe']))} if 'stripe' in t else {})} for t in self.tubes]
        if self.legs:
            out['legs'] = [{**line(t), **{k: v for k, v in t.items() if k not in ('points', 'r', 'keys')}} for t in self.legs]
        if self.feelers:
            out['feelers'] = []
            for f in self.feelers:
                more = {k: v for k, v in f.items() if k not in ('points', 'r', 'keys', 'comb')}
                if 'comb' in f:
                    more['comb'] = {'count': f['comb'][0], 'length': n(f['comb'][1])}
                out['feelers'].append({**line(f), **more})
        return out, dx
