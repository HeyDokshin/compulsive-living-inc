#!/usr/bin/env python3
"""
The introduction: Ося the seal (the ferry) and Капа the capybara (keeps the island) are file models, kept here as they
are; Ося's rowing boat with its oars is built here (at 1/16: 3.75 blocks long, bow towards +z).
Writes content/onboarding/models.json5. Run: python3 tools/models/onboarding.py
"""
import json
import os

from signs import put_signs
from surfaces import surfaces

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


models = []

# --- Ося's rowing boat: 60 long (z, bow towards +z) × 26 wide (x) at 1/16. Planks in two tones, a painted
# band under a dark gunwale, ribs, floor boards, three seats (the stern's with the newcomer's things), a
# foredeck with a coil of rope, rowlocks and a lantern on a pole at the stern.
b = G()
L, W, MID = 60, 26, 13
FLOOR, SEAT, RIM = 5, 9, 11
BILGE = [6, 4, 3, 2, 1, 1]


def half_width(z):
    """Hull half-width along the boat: full amidships, drawn to a point at the bow, a little narrower at the transom."""
    if z >= 34:
        return max(1, round(13 * (1 - ((z - 34) / 25.5) ** 1.7)))
    if z < 10:
        return 13 - round((10 - z) * 0.3)
    return 13


def rim(z):
    """The gunwale's row: the sheer rises to the bow and a little to the stern."""
    return RIM + (2 if z >= 55 else 1 if z >= 47 else 0) + (1 if z <= 3 else 0)


def inside(x, y, z):
    if not (0 <= z < L and 0 <= y <= rim(z)):
        return False
    hw = half_width(z) - (BILGE[y] if y < len(BILGE) else 0)
    # the stem rakes: the bow's lowest rows end sooner
    if z >= 50 and y < (z - 50) // 2:
        return False
    return hw >= 1 and MID - hw <= x <= MID - 1 + hw


def hollow(x, y, z):
    return y > FLOOR and all(inside(x + dx, y, z + dz) for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)))


for z in range(L):
    top = rim(z)
    for y in range(top + 1):
        for x in range(W):
            if not inside(x, y, z) or hollow(x, y, z):
                continue
            if y == FLOOR and inside(x, y + 1, z) and hollow(x, y + 1, z):
                c = 'f' if (x // 2) % 2 else 'g'  # floor boards along the boat
            elif y == top:
                c = 'R'
            elif y >= top - 2:
                c = 'T' if y == top - 1 else 'W'  # the painted band
            elif y <= 1:
                c = 'K'
            else:
                c = 'h' if (y // 2) % 2 else 'H'  # planks
            b.set(x, y, z, c)
# ribs up the inside of the planking
for z in range(6, 48, 7):
    for y in range(FLOOR + 1, rim(z)):
        xs = [x for x in range(W) if hollow(x, y, z)]
        if xs:
            b.set(min(xs), y, z, 'r').set(max(xs), y, z, 'r')


def across(z0, z1, y, c):
    for z in range(z0, z1 + 1):
        for x in range(W):
            if hollow(x, y, z):
                b.set(x, y, z, c)


across(40, 44, SEAT, 'k')  # the newcomer's seat
across(22, 26, SEAT, 'k')  # the rower's
across(1, 8, SEAT, 'k')  # the stern sheets
for z in (22, 26, 40, 44):  # knees under the seats' ends
    xs = [x for x in range(W) if hollow(x, SEAT - 1, z)]
    b.set(min(xs), SEAT - 1, z, 'r').set(max(xs), SEAT - 1, z, 'r')
# a footrest for the rower (she faces the stern)
across(14, 14, FLOOR + 1, 'r')
# the foredeck, a coil of rope on it and the stem post
for z in range(49, L):
    across(z, z, rim(z) - 1, 'k')
for x, z in ((12, 50), (13, 50), (11, 51), (14, 51), (11, 52), (14, 52), (12, 53), (13, 53)):
    b.set(x, rim(z), z, 'o')
b.box(12, 13, rim(L - 1) + 1, rim(L - 1) + 2, L - 2, L - 1, 'R')
# rowlocks on the gunwale, ahead of the rower
for x in (0, W - 1):
    b.set(x, RIM + 1, 20, 'm').set(x, RIM + 1, 21, 'm').set(x, RIM + 1, 22, 'm').set(x, RIM + 2, 20, 'm').set(x, RIM + 2, 22, 'm')
# the newcomer's things on the stern sheets: a suitcase with straps, a rolled blanket, a plant in a pot
b.box(5, 12, SEAT + 1, SEAT + 5, 3, 6, 'c').box(7, 7, SEAT + 1, SEAT + 5, 3, 6, 's').box(10, 10, SEAT + 1, SEAT + 5, 3, 6, 's')
b.box(8, 9, SEAT + 6, SEAT + 6, 4, 5, 's')
b.box(5, 12, SEAT + 6, SEAT + 7, 4, 5, 'B').set(5, SEAT + 6, 4, 'W').set(12, SEAT + 6, 4, 'W')
b.box(15, 17, SEAT + 1, SEAT + 2, 4, 6, 'p').box(16, 16, SEAT + 3, SEAT + 5, 5, 5, 'l')
b.box(15, 17, SEAT + 4, SEAT + 6, 4, 6, 'l').set(16, SEAT + 7, 5, 'l')
# a lantern on a pole at the transom, a pennant under it
b.box(21, 21, SEAT + 1, SEAT + 15, 2, 2, 'm').box(19, 21, SEAT + 15, SEAT + 15, 2, 2, 'm')
b.box(18, 20, SEAT + 13, SEAT + 13, 1, 3, 'm').box(18, 20, SEAT + 10, SEAT + 12, 1, 3, 'L').box(18, 20, SEAT + 9, SEAT + 9, 1, 3, 'm')
b.set(19, SEAT + 14, 2, 'm')
b.box(21, 21, SEAT + 4, SEAT + 6, 3, 6, 'F').box(21, 21, SEAT + 5, SEAT + 5, 7, 8, 'F')
boat_pal = {
    'h': '#c8875a', 'H': '#d69a68', 'K': '#6f4a36', 'R': '#8f5e3c', 'T': '#3f9aa8', 'W': '#f4ead8', 'f': '#b07a50', 'g': '#a06c46',
    'r': '#8f5e3c', 'k': '#d9a56c', 'o': '#e8d6a8', 'm': '#4a4450', 'c': '#b5654a', 's': '#5a3a2c', 'B': '#e8645a', 'p': '#c8704a',
    'l': '#6fb56a', 'L': '#ffd76a', 'F': '#e8645a',
}
models.append({
    'id': 'onboarding:boat', 'scale': 0.0625, 'pivot': [MID, 0, L / 2], 'palette': boat_pal,
    'surface': surfaces(boat_pal, 'hHKRfgrk wood, TW painted, o wicker, m metal, cs leather, BF cloth, p clay, lL plain', ''),
    'layers': b.layers(),
})

# --- an oar (along x, the blade at +x) at 1/16: a dark grip, a leather collar where it lies in the rowlock, a painted blade
o = G()
o.box(0, 4, 1, 1, 1, 1, 'd').box(5, 29, 1, 1, 1, 1, 'o').box(6, 8, 0, 2, 0, 2, 'c')
o.box(28, 29, 1, 2, 1, 1, 'o').box(30, 37, 0, 3, 1, 1, 'o').box(35, 37, 0, 3, 1, 1, 'T')
for y in (0, 3):
    del o.v[(37, y, 1)]
    del o.v[(30, y, 1)]
OAR_PIVOT = [7.5, 1.5, 1.5]
models.append({
    'id': 'onboarding:oar', 'scale': 0.0625, 'pivot': OAR_PIVOT,
    'palette': {'o': '#e0b47c', 'd': '#8f5e3c', 'c': '#5a3a2c', 'T': '#3f9aa8'},
    'surface': {'o': 'wood', 'd': 'wood', 'c': 'leather', 'T': 'painted'}, 'layers': o.layers(),
})

# the skinned models of the pack, kept as they are (made by rig_fit.py, not here)
SKINNED = """  // Капа (content/onboarding/models/*.glb, made by tools/models/rig_fit.py): she plays the player's clips.
  { id: 'onboarding:kapa', skinned: { height: 1.5, wide: { side: 0.41, front: 0.37 }, light: 'onboarding:kapa_light', clipsFrom: 'player:boy', clips: { walk: 'Thoughtful_Walk' }, gait: { roll: 3, shift: 0.03 },
      eyes: { left: [0.162, 1.383], right: [-0.158, 1.383], size: [0.037, 0.046], front: 0.1, color: '#2a1512', lid: '#a2714a', lashes: 2, drawn: true },
      mouth: { at: [0, 1.172], wide: 0.066, drawn: true, color: '#4a2817', cat: 0.8 },
      surfaces: [
        { color: '#efae35', is: 'skin', from: 1.55 }, { color: '#9c6a41', is: 'fur', from: 0.75, dye: 's' }, { color: '#91623b', is: 'fur', from: 0.75, dye: 's' }, { color: '#805534', is: 'fur', from: 0.75, dye: 's' },
        { color: '#a2b597', is: 'wool', from: 0.4, to: 1.16, dye: 't' }, { color: '#92a485', is: 'wool', from: 0.4, to: 1.16, dye: 't' }, { color: '#c4aa8d', is: 'wool', from: 0.12, to: 0.22 },
        { color: '#5f7a2c', is: 'cloth', from: 1.7 }, { color: '#805534', is: 'cloth', from: 0.2, to: 0.52, dye: 'p' }, { color: '#4d2c1b', is: 'leather', to: 0.13, dye: 'o' },
      ],
      attachment: [
        { slot: 'wrap', bone: 'spine003', at: [0, 0.98, -0.03], scale: [0.142, 0.118, 0.137], turn: [8, 0, 0] },
      ],
      soft: [
        { bone: 'spine005', from: [-0.23, 1.68, 0], to: [-0.25, 1.81, 0], size: [0.09, 0.1, 0.09], freq: 5, most: 10, thin: true, twitch: { deg: 7, every: 9 } },
        { bone: 'spine005', from: [0.28, 1.64, -0.02], to: [0.29, 1.85, -0.02], size: [0.16, 0.2, 0.16], ramp: 0.25, freq: 4, most: 10 },
      ],
    },
  },
  // Ося, the same way: a seal in a sailor's jersey.
  { id: 'onboarding:osya', skinned: { height: 1.36, wide: { side: 0.55, front: 0.40 }, light: 'onboarding:osya_light', clipsFrom: 'player:boy', clips: { walk: 'Casual_Walk' }, gait: { roll: 5, shift: 0.04 },
      eyes: { left: [0.155, 1.355], right: [-0.158, 1.355], size: [0.046, 0.046], front: 0.1, color: '#1d1a20', drawn: true },
      mouth: { at: [0, 1.192], wide: 0.066, color: '#33271f', bends: { wide: 0.17, by: 0.03 } },
      surfaces: [
        { color: '#cec6b8', is: 'fur', from: 1.02, dye: 'S' }, { color: '#bdb7ae', is: 'fur', from: 1.02, dye: 'S' }, { color: '#969da3', is: 'fur', from: 1, dye: 's' }, { color: '#787e84', is: 'fur', from: 1, dye: 's' },
        { color: '#a3a8ac', is: 'fur', from: 1, dye: 's' }, { color: '#787e84', is: 'fur', from: 0.65, to: 1, dye: 's' }, { color: '#969da3', is: 'fur', to: 0.5, dye: 's' }, { color: '#787e84', is: 'fur', to: 0.5, dye: 's' },
        { color: '#cec6b8', is: 'fur', to: 0.5, dye: 'S' }, { color: '#616b78', is: 'wool', from: 0.95, to: 1.18, within: 0.5, dye: 'u' }, { color: '#a0a09e', is: 'wool', from: 0.65, to: 1.15, within: 0.67, dye: 't' },
        { color: '#676e78', is: 'wool', from: 0.65, to: 1.15, within: 0.67, dye: 'u' }, { color: '#85878b', is: 'wool', from: 0.65, to: 1.15, within: 0.67, dye: 't' },
        { color: '#e6dfd0', is: 'wool', from: 0.5, to: 1.12, within: 0.67, dye: 't' }, { color: '#2b3c54', is: 'wool', from: 0.5, to: 1.18, within: 0.67, dye: 'u' },
        { color: '#99332b', is: 'cloth', from: 0.65, to: 1.02, front: 0.1, dye: 'a' }, { color: '#2b2b30', is: 'gloss', from: 1.27, to: 1.34 },
      ],
      soft: [
        { bone: 'spine003', from: [0, 0.9, 0.39], to: [0, 0.69, 0.45], size: [0.15, 0.05, 0.04], freq: 2.4, most: 10 },
      ],
      // (flippers too short to meet in front of so wide a chest: they pat it)
      moves: {
        clap: { seconds: 1.1, upper: true, pair: true, keys: [
          { at: 0.18, bones: { upper_armR: [-70, 0, 0], forearmR: [-20, 0, 0], upper_armL: [-70, 0, 0], forearmL: [-20, 0, 0] } },
          { at: 0.3, ease: 'in', bones: { upper_armR: [-70, 0, 36], forearmR: [-20, 0, 36], upper_armL: [-70, 0, -36], forearmL: [-20, 0, -36] } },
          { at: 0.42, bones: { upper_armR: [-70, 0, 0], forearmR: [-20, 0, 0], upper_armL: [-70, 0, 0], forearmL: [-20, 0, 0] } },
          { at: 0.54, ease: 'in', bones: { upper_armR: [-70, 0, 36], forearmR: [-20, 0, 36], upper_armL: [-70, 0, -36], forearmL: [-20, 0, -36] } },
          { at: 0.66, bones: { upper_armR: [-70, 0, 0], forearmR: [-20, 0, 0], upper_armL: [-70, 0, 0], forearmL: [-20, 0, 0] } },
          { at: 0.78, ease: 'in', bones: { upper_armR: [-70, 0, 36], forearmR: [-20, 0, 36], upper_armL: [-70, 0, -36], forearmL: [-20, 0, -36] } },
        ] },
      },
    },
  },
"""

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'w') as f:
    f.write('// Generated by tools/models/onboarding.py\n[\n' + SKINNED)
    for m in models:
        f.write(f"  {{\n    id: '{m['id']}',\n    scale: {m['scale']},\n    palette: {json.dumps(m['palette'])},\n")
        for extra in ('pivot', 'surface'):
            if extra in m:
                f.write(f"    {extra}: {json.dumps(m[extra], ensure_ascii=False)},\n")
        f.write("    layers: [\n")
        for layer in m['layers']:
            f.write('      [' + ', '.join(f"'{r}'" for r in layer) + '],\n')
        f.write('    ],\n  },\n')
    f.write(']\n')
print(f'{len(models)} models → {os.path.relpath(OUT, ROOT)}')
put_signs('onboarding')
