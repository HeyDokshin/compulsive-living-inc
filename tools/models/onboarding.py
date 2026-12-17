#!/usr/bin/env python3
"""
The introduction: Ося the otter (the ferry) in her captain's cap, Капа the capybara (keeps the
island) with a flower behind her ear — heads for the chibi rig like the villagers' (8 wide × 7 deep
at 1/12, front = +z) — and Ося's rowing boat (at 1/8: 3 blocks long, bow towards +z).
Writes content/onboarding/models.json5. Run: python3 tools/models/onboarding.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'content', 'onboarding', 'models.json5')


class G:
    def __init__(self):
        self.v = {}

    def set(self, x, y, z, c):
        self.v[(x, y, z)] = c
        return self

    def box(self, x0, x1, y0, y1, z0, z1, c):
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                for z in range(z0, z1 + 1):
                    self.v[(x, y, z)] = c
        return self

    def layers(self):
        xs = [k[0] for k in self.v]; ys = [k[1] for k in self.v]; zs = [k[2] for k in self.v]
        assert min(xs) >= 0 and min(zs) >= 0 and min(ys) >= 0, 'models keep their min corner at 0'
        return [[''.join(self.v.get((x, y, z), '.') for x in range(max(xs) + 1)) for z in range(max(zs) + 1)] for y in range(max(ys) + 1)]


def head(muzzle=True):
    """The villagers' head: a rounded 8 × 6 × 7 block, eyes and blush on the front (drawn over later)."""
    g = G()
    for x in range(8):
        for y in range(6):
            for z in range(7):
                if (x in (0, 7)) and (y in (0, 5)):
                    continue
                if (z in (0, 6)) and (y == 5) and x in (0, 7):
                    continue
                g.set(x, y, z, 's')
    g.set(2, 3, 6, 'e').set(5, 3, 6, 'e')
    g.set(1, 2, 6, 'b').set(6, 2, 6, 'b')
    if muzzle:
        g.box(3, 4, 1, 2, 6, 6, 'S')
    return g


def otter():
    g = head(muzzle=False)
    # a wide pale muzzle with a dark nose, small round ears low on the sides
    g.box(2, 5, 0, 2, 6, 6, 'S').box(3, 4, 1, 2, 7, 7, 'S').set(3, 2, 8, 'n').set(4, 2, 8, 'n')
    g.box(0, 0, 3, 4, 2, 3, 's').box(7, 7, 3, 4, 2, 3, 's').set(0, 4, 3, 'i').set(7, 4, 3, 'i')
    # the captain's cap: a white crown, a dark band and a visor over the forehead, a little anchor
    g.box(1, 6, 6, 7, 1, 5, 'w').box(1, 6, 6, 6, 1, 5, 'd').box(2, 5, 8, 8, 2, 4, 'w')
    g.box(1, 6, 6, 6, 6, 7, 'd')
    g.set(3, 7, 6, 'y').set(4, 7, 6, 'y')
    return g


def capybara():
    g = head(muzzle=False)
    # a long, square snout and little ears up at the back
    g.box(1, 6, 0, 3, 6, 6, 'S').box(2, 5, 0, 2, 7, 7, 'S').box(2, 5, 1, 2, 8, 8, 'S')
    g.set(2, 2, 9, 'n').set(5, 2, 9, 'n')
    g.box(1, 1, 6, 6, 1, 2, 's').box(6, 6, 6, 6, 1, 2, 's').set(1, 6, 2, 'i').set(6, 6, 2, 'i')
    # an orange flower behind the right ear
    g.box(6, 7, 6, 7, 3, 4, 'y').set(7, 7, 4, 'r').set(6, 6, 3, 'l')
    return g


HEAD_PAL = {'s': '#8a6448', 'S': '#e8d6bf', 'e': '#2a2230', 'n': '#3a2420', 'b': '#ffadbb', 'i': '#d8a890', 'd': '#2f3e5c', 'w': '#fffaf0',
            'y': '#ffb34a', 'r': '#ff8a5c', 'l': '#7cc47f'}
FACE = {'center': [4, 3.2], 'size': [7.6, 5.6], 'front': 7, 'erase': {'e': 's', 'b': 's'}, 'style': {'eyeGap': 1.5, 'eyeY': 3.5, 'mouthY': 1.9}}
models = [
    {'id': 'onboarding:head_otter', 'scale': 1 / 12, 'palette': HEAD_PAL, 'layers': otter().layers(), 'face': FACE,
     'fur': {'keys': {'s': 0.7, 'S': 0.5}, 'length': 0.5, 'density': 7, 'droop': 0.25}},
    {'id': 'onboarding:head_capybara', 'scale': 1 / 12, 'palette': {**HEAD_PAL, 's': '#a8784e', 'S': '#bf8f63', 'n': '#4a2e22'}, 'layers': capybara().layers(),
     'face': {**FACE, 'style': {**FACE['style'], 'eyeSize': 0.7, 'lids': 0.25, 'mouth': 'none'}},
     'fur': {'keys': {'s': 0.8, 'S': 0.6}, 'length': 0.7, 'density': 5, 'droop': 0.3}},
]

# --- Ося's boat: 24 long (z) × 12 wide (x) at 1/8; hull h, rim R, floor f, bench k, mast m, flag F, oars o
b = G()
L, W = 24, 12


def half_width(z):
    """Hull half-width along the boat: full in the middle, narrowing to a point at the bow (+z) and less at the stern."""
    if z >= 15:
        return max(1, round(6 - (z - 15) * 0.62))
    if z <= 3:
        return 5 - (3 - z) // 2
    return 6


for z in range(L):
    hw = half_width(z)
    x0, x1 = 6 - hw, 5 + hw
    for y in range(0, 6):
        # the hull narrows towards the keel
        inset = max(0, 2 - y)
        a, c = x0 + inset, x1 - inset
        if a > c:
            continue
        for x in range(a, c + 1):
            side = x in (a, c) or z in (0, L - 1) or y == 0 or hw <= 1
            if side:
                b.set(x, y, z, 'R' if y == 5 else 'h')
            elif y == 2:
                b.set(x, y, z, 'f')
# benches across, a mast with a pennant, oars resting on the rim
for z in (7, 16):
    b.box(1 if z == 7 else 2, 10 if z == 7 else 9, 3, 3, z, z + 1, 'k')
b.box(5, 6, 3, 14, 11, 12, 'm')
b.box(7, 11, 12, 14, 11, 11, 'F').box(7, 9, 11, 11, 11, 11, 'F')
for x in (0, 11):
    b.box(x, x, 5, 5, 4, 13, 'o')
boat_pal = {'h': '#c8875a', 'R': '#8f5e3c', 'f': '#b07a50', 'k': '#d9a56c', 'm': '#8f5e3c', 'F': '#e8645a', 'o': '#e0b47c'}
models.append({'id': 'onboarding:boat', 'scale': 0.125, 'palette': boat_pal, 'layers': b.layers()})

# --- a sign at the foot of the pier: a post and a board with a fish painted on it
s = G()
s.box(3, 4, 0, 9, 3, 4, 'p')
s.box(0, 7, 7, 12, 5, 5, 'B').box(1, 6, 8, 11, 6, 6, 'W')
for (x, y) in ((2, 10), (3, 9), (3, 10), (4, 9), (4, 10), (5, 10), (5, 9), (6, 9)):
    s.set(x, y, 6, 'b')
models.append({'id': 'onboarding:sign', 'scale': 0.0625, 'palette': {'p': '#8f5e3c', 'B': '#c8875a', 'W': '#fff4e0', 'b': '#68b2d2'}, 'layers': s.layers()})

# the skinned models of the pack, kept as they are (made by rig_fit.py, not here)
SKINNED = """  // Капа (content/onboarding/models/*.glb, made by tools/models/rig_fit.py): she plays the player's clips.
  { id: 'onboarding:kapa', skinned: { height: 1.5, light: 'onboarding:kapa_light', clipsFrom: 'player:boy' } },
  // Ося, the same way: a seal in a sailor's jersey.
  { id: 'onboarding:osya', skinned: { height: 1.36, light: 'onboarding:osya_light', clipsFrom: 'player:boy', clips: { walk: 'Casual_Walk' } } },
"""

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'w') as f:
    f.write('// Generated by tools/models/onboarding.py\n[\n' + SKINNED)
    for m in models:
        f.write(f"  {{\n    id: '{m['id']}',\n    scale: {m['scale']},\n    palette: {json.dumps(m['palette'])},\n")
        for extra in ('fur', 'face'):
            if extra in m:
                f.write(f"    {extra}: {json.dumps(m[extra], ensure_ascii=False)},\n")
        f.write("    layers: [\n")
        for layer in m['layers']:
            f.write('      [' + ', '.join(f"'{r}'" for r in layer) + '],\n')
        f.write('    ],\n  },\n')
    f.write(']\n')
print(f'{len(models)} models → {os.path.relpath(OUT, ROOT)}')
