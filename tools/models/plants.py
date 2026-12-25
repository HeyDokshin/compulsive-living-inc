"""
Plants in Python: short words for what the `plant` builder makes (src/engine/models/plantMesh.ts): stalks, whorls of leaves
or petals, fruit, a heap of earth. A cell is 16 voxels wide; x and z from its middle, y from the ground, angles in radians.
What each can do: docs/06-modding.md. Used by crops.py, greenhouse.py.
"""
import math

from made import j5

TAU = math.tau
WAXY = .2


class Plant:
    """A recipe being written: every call adds a piece."""

    def __init__(self, still=False):
        self.still = still
        self.parts = {'stalks': [], 'whorls': [], 'balls': [], 'fruits': [], 'mounds': []}

    def earth(self, r=5.6, high=.8, clods=9):
        self.parts['mounds'].append({'key': 'm', 'r': r, 'high': high, 'clods': clods})
        return self

    def stalk(self, key, *points, **kw):
        self.parts['stalks'].append({'key': key, 'through': points, **kw})

    def leaves(self, key, at, count, length, width, rise, curl=0, turn=0, **kw):
        kw.setdefault('outline', 'leaf')
        kw.setdefault('shine', WAXY)
        self.parts['whorls'].append({'key': key, 'at': at, 'count': count, 'turn': turn, 'rise': rise, 'curl': curl, 'length': length, 'width': width, **kw})

    def ball(self, key, at, r, high=None):
        self.parts['balls'].append({'key': key, 'at': at, 'r': (r, high or r)})

    def fruit(self, key, at, profile, along=None, **kw):
        self.parts['fruits'].append({'key': key, 'at': at, **({'along': along} if along else {}), 'profile': profile, **kw})

    def recipe(self):
        return {**({'still': True} if self.still else {}), **{k: v for k, v in self.parts.items() if v}}


def write(mid, palette, plant):
    """One model as an entry of models.json5, a piece to a line."""
    lines = ['  {', f'    id: {j5(mid)}, scale: 0.0625,', f'    palette: {j5(palette)},', '    plant: {']
    for name, value in plant.recipe().items():
        if name == 'still':
            lines.append('      still: true,')
        else:
            lines += [f'      {name}: [', *(f'        {j5(v)},' for v in value), '      ],']
    return '\n'.join(lines + ['    },', '  },'])


def out(at, yaw, along, up):
    """A point so far from `at`, that way round."""
    return (at[0] + math.cos(yaw) * along, at[1] + up, at[2] + math.sin(yaw) * along)


def arc(at, yaw, reach, up, r, end=None):
    """A stalk that leaves `at` upright and leans over: its points."""
    a, b, c = at, out(at, yaw, reach * .3, up * .62), out(at, yaw, reach, up)
    e = end or r * .7
    return [(*a, r), (*b, (r + e) / 2), (*c, e)]
