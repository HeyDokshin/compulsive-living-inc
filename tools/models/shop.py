#!/usr/bin/env python3
"""
The shop's keeper — Тоша, a red panda in an apron (rig: body + head); the shop outside is a file model. The dressing of the shop's room is in market.py. Crafting items too: recipe card, paint, bait.
Writes content/shop/models.json5 and content/shop/rigs.json5.
Run: python3 tools/models/shop.py
"""
import json
import math
import os

import market

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


class G:
    def __init__(self):
        self.v = {}

    def box(self, x0, x1, y0, y1, z0, z1, c):
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                for z in range(z0, z1 + 1):
                    self.v[(x, y, z)] = c(x, y, z) if callable(c) else c
        return self

    def set(self, x, y, z, c):
        self.v[(x, y, z)] = c
        return self

    def bounds(self):
        xs = [k[0] for k in self.v]; ys = [k[1] for k in self.v]; zs = [k[2] for k in self.v]
        return (min(xs), min(ys), min(zs)), (max(xs) - min(xs) + 1, max(ys) - min(ys) + 1, max(zs) - min(zs) + 1)

    def layers(self, full=None):
        (x0, y0, z0), (sx, sy, sz) = full or self.bounds()
        return [[''.join(self.v.get((x, y, z), '.') for x in range(x0, x0 + sx)) for z in range(z0, z0 + sz)] for y in range(y0, y0 + sy)]


# the skinned models of the pack, kept as they are (made by rig_fit.py, not here)
SKINNED = """  // Тоша (content/shop/models/*.glb, made by tools/models/rig_fit.py): she plays the player's clips.
  { id: 'shop:tosha', skinned: { height: 1.46, wide: { side: 0.44, front: 0.39 }, light: 'shop:tosha_light', clipsFrom: 'player:boy', clips: { walk: 'Casual_Walk' }, gait: { roll: 2.5, shift: 0.02 },
      eyes: { left: [0.187, 1.354], right: [-0.187, 1.352], size: [0.05, 0.053], front: 0.1, color: '#1c1312', lid: '#cd6a3b', drawn: true },
      mouth: { at: [0, 1.176], wide: 0.056 },
      surfaces: [
        { color: '#5e311a', is: 'fur', from: 1 }, { color: '#d16536', is: 'fur' }, { color: '#c75b2c', is: 'fur' }, { color: '#f2eae1', is: 'fur' }, { color: '#5e311a', is: 'fur', to: 0.45 },
        { color: '#71714c', is: 'cloth', from: 0.45, to: 1.02, within: 0.5 }, { color: '#62492b', is: 'cloth', from: 0.27, to: 0.95, within: 0.36, front: 0.15 },
        { color: '#274a30', is: 'cloth', from: 0.25, to: 0.9, within: 0.36, front: 0.05 }, { color: '#325337', is: 'cloth', from: 0.25, to: 0.9, within: 0.36, front: 0.05 },
        { color: '#6e4226', is: 'leather', from: 0.54, to: 1, within: 0.37 }, { color: '#2a1c18', is: 'gloss', from: 1.24, to: 1.33, within: 0.07, front: 0.3 },
        { color: '#30211c', is: 'gloss', from: 1.24, to: 1.33, within: 0.07, front: 0.3 },
      ],
      soft: [
        { bone: 'spine005', from: [0.34, 1.6, -0.05], to: [0.42, 1.88, -0.05], size: [0.14, 0.1, 0.14], mirror: true, freq: 3.6, most: 14, twitch: { deg: 10, every: 8 } },
        { bone: 'spine', from: [0.15, 0.34, -0.3], to: [0.75, 0.3, -0.32], size: [0.2, 0.24, 0.24], ramp: 0.8, freq: 1.6, damp: 0.3, most: 22, wag: { deg: 15, freq: 1.8 } },
        { bone: 'spine001', from: [0, 0.6, 0.22], to: [0, 0.3, 0.26], size: [0.25, 0.03, 0.05], ramp: 1, edge: 1.5, freq: 2.2, damp: 0.5, most: 9 },
      ],
      // (past broad cheeks: the paws clap lower, and wave and cheer further from the head)
      moves: {
        clap: { seconds: 1.1, upper: true, keys: [
          { at: 0.18, bones: { upper_armR: [-53, 0, 16], forearmR: [-15, 0, 4], upper_armL: [-53, 0, -16], forearmL: [-15, 0, -4] } },
          { at: 0.3, ease: 'in', meet: true, bones: { upper_armR: [-55, 0, 36], forearmR: [-15, 0, 14], upper_armL: [-55, 0, -36], forearmL: [-15, 0, -14] } },
          { at: 0.42, bones: { upper_armR: [-53, 0, 16], forearmR: [-15, 0, 4], upper_armL: [-53, 0, -16], forearmL: [-15, 0, -4] } },
          { at: 0.54, ease: 'in', meet: true, bones: { upper_armR: [-55, 0, 36], forearmR: [-15, 0, 14], upper_armL: [-55, 0, -36], forearmL: [-15, 0, -14] } },
          { at: 0.66, bones: { upper_armR: [-53, 0, 16], forearmR: [-15, 0, 4], upper_armL: [-53, 0, -16], forearmL: [-15, 0, -4] } },
          { at: 0.78, ease: 'in', meet: true, bones: { upper_armR: [-55, 0, 36], forearmR: [-15, 0, 14], upper_armL: [-55, 0, -36], forearmL: [-15, 0, -14] } },
        ] },
        wave: { seconds: 1.1, upper: true, keys: [
          { at: 0.2, bones: { spine005: [0, 0, 5], upper_armR: [-24, 0, -84], forearmR: [0, 0, -20] } },
          { at: 0.36, bones: { spine005: [0, 0, 6], upper_armR: [-24, 0, -84], forearmR: [0, 0, 8] } },
          { at: 0.52, bones: { spine005: [0, 0, 6], upper_armR: [-24, 0, -84], forearmR: [0, 0, -20] } },
          { at: 0.68, bones: { spine005: [0, 0, 6], upper_armR: [-24, 0, -84], forearmR: [0, 0, 8] } },
          { at: 0.8, bones: { spine005: [0, 0, 5], upper_armR: [-24, 0, -84], forearmR: [0, 0, -13] } },
        ] },
        cheer: { seconds: 1, upper: true, keys: [
          { at: 0.16, crouch: 26, bones: { upper_armR: [20, 0, -8], upper_armL: [20, 0, 8] } },
          { at: 0.36, ease: 'out', bones: { spine002: [-8, 0, 0], spine005: [-10, 0, 0], upper_armR: [-20, 0, -100], forearmR: [0, 0, -4], upper_armL: [-20, 0, 100], forearmL: [0, 0, 12] } },
          { at: 0.54, crouch: 18, bones: { spine002: [-4, 0, 0], spine005: [-6, 0, 0], upper_armR: [-20, 0, -76], forearmR: [0, 0, -4], upper_armL: [-20, 0, 76], forearmL: [0, 0, 12] } },
          { at: 0.72, ease: 'out', bones: { spine002: [-8, 0, 0], spine005: [-10, 0, 0], upper_armR: [-20, 0, -100], forearmR: [0, 0, -4], upper_armL: [-20, 0, 100], forearmL: [0, 0, 12] } },
        ] },
      },
    },
  },
"""


def write(path, models, header, first=''):
    with open(path, 'w') as f:
        f.write(f'// Generated by tools/models/shop.py — {header}\n[\n{first}')
        for m in models:
            f.write(f"  {{\n    id: '{m['id']}',\n    scale: {m['scale']},\n")
            if 'pivot' in m:
                f.write(f"    pivot: {json.dumps(m['pivot'])},\n")
            f.write(f"    palette: {json.dumps(m['palette'])},\n")
            for extra in ('surface', 'round', 'glow', 'lights', 'fur', 'fabric', 'face'):
                if extra in m:
                    f.write(f"    {extra}: {json.dumps(m[extra])},\n")
            f.write("    layers: [\n")
            for layer in m['layers']:
                f.write('      [' + ', '.join(f"'{r}'" for r in layer) + '],\n')
            f.write('    ],\n  },\n')
        f.write(']\n')


# --- the shop outside: a file model (content/shop/models/shopfront.glb, made by tools/models/house_glb.mjs) ---
STALL = """  // The shop outside: a house with a door and a shop window under an awning (models/shopfront.glb, made by
  // tools/models/house_glb.mjs). Its longest side (the width) is 55.4 voxels at 1/8: 6.9 blocks, so its door
  // opening is 1.68 — 120 % of the player.
  { id: 'shop:stall', scale: 0.125, mesh: { file: 'shop:shopfront', node: 'house', lod: 'house_lod', size: 55.4 }, lights: [{ at: [27.7, 16.0, 34.0], color: '#ffb469', intensity: 1.4, reach: 5 }] },
"""

# --- the keeper: a red panda in a green apron -------------------------------------------------
body = G()
BW, BH, BD = 10, 9, 8
for x in range(BW):
    for y in range(BH):
        for z in range(BD):
            if x in (0, BW - 1) and z in (0, BD - 1):
                continue
            c = 'o'
            if y <= 2:
                c = 'd'  # dark legs
            if z == BD - 1 and 2 <= x <= BW - 3 and 2 <= y <= BH - 2:
                c = 'a'  # apron
            body.set(x, y, z, c)
for y in range(3, 7):
    body.set(-1, y, 4, 'd').set(BW, y, 4, 'd')  # arms
body.set(4, 6, BD, 'w').set(5, 6, BD, 'w')  # apron pocket stitch
# striped tail behind
for i in range(7):
    body.box(4, 5, 1 + i // 2, 2 + i // 2, -1 - i, -1 - i, 'o' if (i // 2) % 2 == 0 else 'w')
head = G()
HW, HH, HD = 10, 8, 9
for x in range(HW):
    for y in range(HH):
        for z in range(HD):
            if x in (0, HW - 1) and y in (0, HH - 1):
                continue
            head.set(x, y, z, "o")
# white face marks: cheeks, muzzle and brows on the front face
for (x, y) in [(1, 1), (2, 1), (1, 2), (2, 2), (7, 1), (8, 1), (7, 2), (8, 2), (3, 1), (4, 1), (5, 1), (6, 1), (4, 2), (5, 2), (2, 6), (7, 6)]:
    head.set(x, y, HD - 1, 'w')
head.box(3, 6, 0, 2, HD, HD, 'w')
head.set(4, 2, HD + 1, 'n').set(5, 2, HD + 1, 'n')
head.set(2, 4, HD, 'e').set(7, 4, HD, 'e')
# ears: orange outside, white inside
for ex in (0, 8):
    head.box(ex, ex + 1, HH, HH + 1, 3, 4, 'o')
    head.set(ex + (1 if ex == 0 else 0), HH, 5, 'w')

def norm(g):
    (x0, y0, z0), size = g.bounds()
    n = G()
    n.v = {(x - x0, y - y0, z - z0): c for (x, y, z), c in g.v.items()}
    return n, (x0, y0, z0)

KEEP = {'o': '#d9643a', 'd': '#5a2e22', 'a': '#7cc45e', 'w': '#fff4e6', 'n': '#2a1e1e', 'e': '#2a2230'}
bn, bmin = norm(body)
hn, hmin = norm(head)
keeper_models = [
    # round rig: a fluffy red panda with a drawn face (eyes erased to fur, drawn by the faces plugin)
    {'id': 'shop:keeper_body', 'scale': 0.0625, 'palette': KEEP, 'layers': bn.layers(),
     'fur': {'keys': {'o': 1, 'd': 0.8}, 'length': 0.9, 'density': 5, 'droop': 0.35},
     'fabric': {'keys': {'a': 'core:linen'}, 'tile': 3}},
    {'id': 'shop:keeper_head', 'scale': 0.0625, 'palette': KEEP, 'layers': hn.layers(),
     'fur': {'keys': {'o': 1, 'w': 0.8}, 'length': 1.0, 'density': 5, 'droop': 0.3},
     'face': {'center': [5, 3.2], 'size': [9, 6.2], 'front': 9, 'erase': {'e': 'o'},
              'style': {'eyeGap': 2.5, 'eyeY': 4.5, 'eyeSize': 0.8, 'mouthY': 1.2, 'mouthWide': 1.1}}},
]
rig = {'id': 'shop:keeper', 'scale': 0.0625, 'parts': [
    {'name': 'body', 'model': 'shop:keeper_body', 'pivot': [BW / 2 - bmin[0], 0, BD / 2 - bmin[2]], 'at': [0, 0, 0]},
    {'name': 'head', 'model': 'shop:keeper_head', 'pivot': [HW / 2 - hmin[0], 0, HD / 2 - hmin[2]], 'at': [0, BH - 1, 0.5], 'parent': 'body'},
]}

write(os.path.join(ROOT, 'content', 'shop', 'models.json5'), keeper_models, 'stall, keeper and the dressing of the room (market.py)', SKINNED + market.build(ROOT) + STALL)
with open(os.path.join(ROOT, 'content', 'shop', 'rigs.json5'), 'w') as f:
    f.write('// Generated by tools/models/shop.py — the shopkeeper.\n[\n')
    f.write(f"  {{ id: '{rig['id']}', scale: {rig['scale']}, round: {{ subdiv: 3, smooth: 2, iso: 0.42 }}, parts: [\n")
    for p in rig['parts']:
        extra = f", parent: '{p['parent']}'" if 'parent' in p else ''
        f.write(f"    {{ name: '{p['name']}', model: '{p['model']}', pivot: {json.dumps(p['pivot'])}, at: {json.dumps(p['at'])}{extra} }},\n")
    f.write('  ] },\n]\n')
print('keeper written')
