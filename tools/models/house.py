#!/usr/bin/env python3
"""
The player's house in three sizes (about 4 × 4 cells at 1/8 scale, door at the front, +z) and its mailbox.
The houses are generated buildings (content/house/models/*.glb, made light by tools/models/house_glb.mjs);
the mailbox is made of boards and tin (made.py), the tent of cloth. Writes content/house/models.json5. Run: python3 tools/models/house.py
"""
import json
import os

from made import board, both, model, nail, panel, part, rod, turned

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'content', 'house', 'models.json5')

# level → its building, how long its longest side is (voxels, 8 a cell: the house grows with its level, about
# 4.3, 4.6 and 4.9 cells across on its 5 × 5 plot), where the lantern by its door shines from (voxels from its least corner; a little in
# front of the door, so the wall behind is lit too), how bright and how far, and its shutters' colour.
# The files: node tools/models/house_glb.mjs <source>.glb content/house/models/<name>.glb 14000 1024 0.25 with the
# options '{"dropBase":true}' (the house stands on the game's ground, not on its slab), for mossroof
# '{"glass":{"fill":0.4},"dropBase":true}' (its glass shines through curtains). The tool prints how to keep the scale.
HOUSES = {
    1: ('house:hearthwood', 34.3, [13.9, 8.8, 38.4], 1.5, 4, '#5f8a5a'),
    2: ('house:mosswood', 37.4, [17.1, 8.1, 34.4], 1.6, 4.5, '#7d3a34'),
    3: ('house:mossroof', 39.2, [19.6, 7.8, 37.5], 1.8, 5, '#4f7398'),
}
# the top of each house's chimney (voxels from its least corner, as the game fits the mesh): smoke leaves from there.
# Found as the highest narrow column on the roof, in a map of the mesh's heights.
CHIMNEYS = {1: [18.4, 29.9, 10.4], 2: [5.4, 37.4, 14.6], 3: [6.5, 34.2, 13.5]}
# the door that turns apart from the wall and the hall seen behind it (`cut`, see docs/06-modding.md): voxels from the
# middle of the house, read off a picture of its front with its depths
DOORS = {
    1: "cut: { door: { outline: [[-2.9, 2.3], [2.8, 2.3], [2.85, 7.6], [2.5, 9.3], [1.95, 10.1], [1, 10.7], [0.2, 10.95], [-0.9, 10.8], [-2, 10.2], [-2.75, 9.1], [-2.9, 8]], from: 9.6, to: 10.5, hinge: [-2.9, 0, 10.16], open: [0, 1.25, 0], hole: { deep: 7, wall: '#c9a27a', floor: '#7a5236', glow: 0.5 } } },",
    2: "cut: { door: { outline: [[-1.1, 2.4], [5, 2.4], [5, 9.6], [4.75, 10.3], [4.1, 11.1], [2.8, 11.75], [1.2, 11.8], [0.1, 11.4], [-0.75, 10.6], [-1.1, 9.6]], from: 11, to: 11.9, hinge: [5, 0, 11.36], open: [0, -1.25, 0], hole: { deep: 7, wall: '#c9a27a', floor: '#7a5236', glow: 0.5 } } },",
    3: "cut: { door: { outline: [[-6.85, 2.35], [-3.2, 2.35], [-3.2, 10.2], [-6.85, 10.2]], from: 5.3, to: 6.15, hinge: [-6.85, 0, 5.8], open: [0, 1.25, 0], hole: { deep: 7, wall: '#d8bd98', floor: '#7a5236', glow: 0.5, sill: 2 } } },",
}
# the windows light up at dusk this brightly (1 = as a bare lamp): their glass is painted lit already
WINDOW_LIGHT = 0.6


def mailbox():
    """A round-topped tin on a post, blue as the tent; its door opens down on a hinge, its flag stands up for letters."""
    z = (0, 0, 1)
    shell = dict(round=(.7, .7, 3.6, 3.6), edge=.3)
    body = [
        # the post, its foot in a collar of stones; a shelf on two braces
        board('q', (0, -.4, 0), (0, 10.1, 0), (2.1, 2.1), edge=.3),
        *[turned('s', (x, -.35, d), ((r, 0), (r * 1.05, r * .5), (r * .6, r * .95), (0, r)), smooth=True, sides=9, oval=(1, w)) for x, d, r, w in
          ((1.5, .7, .85, 1.2), (.5, 1.75, .95, .85), (-1.3, 1.3, .8, 1), (-1.75, -.3, .75, 1.3), (-.6, -1.6, .9, .9), (1.2, -1.2, .75, 1))],
        board('q', (0, 10.4, -4.5), (0, 10.4, 4.7), (5, .85)),
        both(board('q', (0, 6.3, .9), (0, 10, 3.9), (1.15, 1.05)), 'z'),
        *[nail('i', (x, 7.1, 1.05)) for x in (0,)],
        *[nail('i', (x, 10.85, d), (0, 1, 0)) for x in (-1.9, 1.9) for d in (-3.9,)],
        # the tin: a body with a rolled hem at either end, dark inside
        panel('p', (0, 10.85, 0), size=(7.2, 7.4), thick=9, **shell),
        panel('p', (0, 10.75, -4.35), size=(7.6, 7.7), thick=.6, tone=.94, **shell),
        panel('p', (0, 10.75, 4.2), size=(7.6, 7.7), thick=.6, tone=.94, **shell),
        panel('k', (0, 11.1, 4.52), size=(6.5, 6.8), round=(.5, .5, 3.2, 3.2), thick=.1, edge=0),
        rod('i', (-2.7, 10.85, 4.75), (2.7, 10.85, 4.75), .3, sides=8),
        # the flag turns on this
        turned('m', (3.55, 12.7, 1.6), ((.95, 0), (.95, .22), (.4, .34), (.4, .75)), along=(1, 0, 0), edge=.08, sides=12),
    ]
    door = [
        panel('p', (0, 0, .25), size=(7.2, 7.35), thick=.5, **shell),
        panel('p', (0, .85, .55), size=(5.5, 5.75), round=(.5, .5, 2.7, 2.7), thick=.26, edge=.12, tone=1.05),
        turned('m', (0, 5.75, .55), ((.75, 0), (.75, .15), (.3, .3), (.28, .7), (.62, .95), (.66, 1.3), (.35, 1.55), (0, 1.6)), along=z, edge=.1, sides=12),
        panel('o', (0, 1.55, .75), size=(3.5, 2.5), round=.55, thick=.24, edge=.1, face='house:number'),
        *[nail('m', (x, 2.8, .87), z, r=.17) for x in (-1.45, 1.45)],
    ]
    flag = [
        board('r', (0, -.8, 0), (0, 5.4, 0), (.3, .85), edge=.1, uneven=0),
        panel('r', (.02, 2.9, -.3), outline=((0, 0), (3, .1), (2.45, 1.3), (3, 2.5), (0, 2.5)), thick=.3, turn=(0, 90, 0), edge=.1),
        turned('m', (.1, 0, 0), ((.45, 0), (.45, .18), (0, .36)), along=(1, 0, 0), edge=.08, sides=9),
    ]
    return model(
        'house:mailbox',
        {'q': '#96643c', 'p': '#5b97d2', 'r': '#e2574c', 'm': '#ecbd5e', 'o': '#fbf3e2', 'k': '#2c2a30', 'i': '#4a4a50', 's': '#a39c92'},
        {'q': 'wood', 'p': 'enamel', 'r': 'enamel', 'm': 'brass', 'o': 'enamel', 'k': 'plain', 'i': 'iron', 's': 'stone'},
        body,
        parts={'door': part((0, 10.95, 4.75), *door), 'flag': part((4.35, 12.7, 1.6), *flag)},
    )


models = []
# the tent the house begins as (level 0; 36 × 24 × 34 voxels on the house's plot): canvas in broad bands of the
# mailbox's blue over a ridge pole with a pennant, a flap for a door in front. The neighbours' tents are smaller
# and striped in red (content/villagers/models.json5).
tent = {}
TW, TH, TD = 36, 24, 34
for y in range(TH - 2):
    half = round((TH - 2 - y) * (TW / 2 - 2) / (TH - 2)) + 1  # the canvas leans in to the ridge
    x0, x1 = TW // 2 - half, TW // 2 + half - 1
    for z in range(2, TD - 2):
        band = 'B' if (z - 2) // 6 % 2 == 0 else 'c'
        end = z in (2, TD - 3)
        for x in range(x0, x1 + 1):
            if x in (x0, x1) or end:
                door = z == TD - 3 and abs(x - (TW - 1) / 2) < 3.5 and y < 13
                tent[(x, y, z)] = 'd' if door else 'B' if end and x in (x0, x1) else band if not end else 'c'
    if y == 0:
        for z in range(3, TD - 3):
            for x in range(x0 + 1, x1):
                tent[(x, y, z)] = 'f'
for z in range(0, TD):
    for x in (TW // 2 - 1, TW // 2):
        tent[(x, TH - 3, z)] = 'w'
for y in range(TH - 2, TH):
    tent[(TW // 2, y, TD - 1)] = 'w'
for x in range(TW // 2 + 1, TW // 2 + 5):
    tent[(x, TH - 1, TD - 1)] = 'r'
    if x < TW // 2 + 4:
        tent[(x, TH - 2, TD - 1)] = 'r'
# how it is drawn (src/engine/models/canvas.ts); the voxels are its size, and its look on the lowest graphics
TENT = '''\
    // cloth on two crossed poles at either end, a ridge pole across them
    canvas: {
      sheets: [
        { strips: 'BcBcB', corners: [[18, 22.4, 0.6], [18, 22.4, 33.2], [0.8, 0.3, 33.4], [0.8, 0.3, 0.4]], sag: [1.5, -0.9, 0], folds: { count: 6.5, depth: 0.42 }, rows: 8 },
        { strips: 'BcBcB', corners: [[18, 22.4, 33.2], [18, 22.4, 0.6], [35.2, 0.3, 0.4], [35.2, 0.3, 33.4]], sag: [-1.5, -0.9, 0], folds: { count: 6.5, depth: 0.42, shift: 0.3 }, rows: 8 },
        // the front, drawn open, and the back
        { strips: 'ccc', corners: [[17.5, 20.6, 31.6], [18, 21.2, 31.6], [13.2, 0.2, 32.2], [3, 0.2, 31.4]], sag: [1.6, -0.9, -0.5], folds: { count: 3.5, depth: 0.5 }, rows: 6 },
        { strips: 'ccc', corners: [[18, 21.2, 31.6], [18.5, 20.6, 31.6], [33, 0.2, 31.4], [22.8, 0.2, 32.2]], sag: [-1.6, -0.9, -0.5], folds: { count: 3.5, depth: 0.5, shift: 0.5 }, rows: 6 },
        { strips: 'ccc', corners: [[18.5, 20.6, 2], [18, 21.2, 2], [18, 0.2, 2.2], [33, 0.2, 2.2]], sag: [-1.6, -0.9, 0.3], folds: { count: 3, depth: 0.4 }, rows: 6 },
        { strips: 'ccc', corners: [[18, 21.2, 2], [17.5, 20.6, 2], [3, 0.2, 2.2], [18, 0.2, 2.2]], sag: [1.6, -0.9, 0.3], folds: { count: 3, depth: 0.4 }, rows: 6 },
        // dusk inside, and the ground sheet
        { strips: 'd', corners: [[17.6, 20.6, 28], [18.4, 20.6, 28], [31, 0.3, 28], [5, 0.3, 28]], rows: 2 },
        { strips: 'fff', corners: [[2.2, 0.35, 2.4], [33.8, 0.35, 2.4], [33.8, 0.35, 32], [2.2, 0.35, 32]], thickness: 0.5, rows: 2 },
        { strips: 'rr', corners: [[18.3, 28.4, 33.6], [23.4, 27, 33.6], [23.4, 26.6, 33.6], [18.3, 25, 33.6]], folds: { count: 1.2, depth: 0.5 }, rows: 3 },
      ],
      rods: [
        { key: 'w', from: [18, 22.7, -0.4], to: [18, 22.7, 34.2], radius: 0.6 },
        { key: 'w', from: [0.4, 0, 33.9], to: [19.4, 24.6, 33.5], radius: [0.65, 0.5] },
        { key: 'w', from: [35.6, 0, 33.9], to: [16.6, 24.6, 33.5], radius: [0.65, 0.5] },
        { key: 'w', from: [0.4, 0, -0.1], to: [19.4, 24.6, 0.2], radius: [0.65, 0.5] },
        { key: 'w', from: [35.6, 0, -0.1], to: [16.6, 24.6, 0.2], radius: [0.65, 0.5] },
        { key: 'w', from: [18, 23, 33.6], to: [18, 28.8, 33.6], radius: [0.32, 0.26] },
        // the flaps rolled back and tied
        { key: 'c', rope: true, from: [16.9, 18.4, 32.3], to: [12.9, 0.6, 33], radius: [0.5, 1.15] },
        { key: 'c', rope: true, from: [19.1, 18.4, 32.3], to: [23.1, 0.6, 33], radius: [0.5, 1.15] },
        { key: 'r', rope: true, from: [14.1, 7.2, 32.8], to: [14.3, 8, 32.8], radius: 1.25 },
        { key: 'r', rope: true, from: [21.9, 7.2, 32.8], to: [21.7, 8, 32.8], radius: 1.25 },
        // pegs at the hem
        { key: 'w', from: [-0.5, 1.7, 8], to: [0.7, -0.4, 8], radius: [0.42, 0.25], sides: 6 },
        { key: 'w', from: [-0.5, 1.7, 17], to: [0.7, -0.4, 17], radius: [0.42, 0.25], sides: 6 },
        { key: 'w', from: [-0.5, 1.7, 26], to: [0.7, -0.4, 26], radius: [0.42, 0.25], sides: 6 },
        { key: 'w', from: [36.5, 1.7, 8], to: [35.3, -0.4, 8], radius: [0.42, 0.25], sides: 6 },
        { key: 'w', from: [36.5, 1.7, 17], to: [35.3, -0.4, 17], radius: [0.42, 0.25], sides: 6 },
        { key: 'w', from: [36.5, 1.7, 26], to: [35.3, -0.4, 26], radius: [0.42, 0.25], sides: 6 },
      ],
    },
'''
models.append({'id': 'house:tent', 'scale': 0.125, 'canvas': TENT,
               'palette': {'c': '#f3e6c8', 'B': '#6aa0d8', 'd': '#5a4636', 'f': '#c9a878', 'w': '#9a6b48', 'r': '#e8645a'},
               'layers': [[''.join(tent.get((x, y, z), '.') for x in range(TW)) for z in range(TD)] for y in range(TH)]})


with open(OUT, 'w') as f:
    f.write('// Generated by tools/models/house.py — the house in three sizes, its mailbox and the tent it begins as.\n[\n')
    for level, (file, size, at, intensity, reach, shutters) in HOUSES.items():
        lamp = json.dumps([{'at': at, 'color': '#ffb469', 'intensity': intensity, 'reach': reach}])
        # zones (see tools/models/house_windows.py): a — the house as drawn, b — window glass, c — shutters
        palette = json.dumps({'a': 'own', 'b': 'own', 'c': shutters})
        paint = f"paint: {{ pattern: 'a', glow: 'b', light: {WINDOW_LIGHT} }}"
        f.write(f"  {{\n    id: 'house:house_{level}',\n    scale: 0.125,\n    palette: {palette},\n")
        f.write(f"    mesh: {{ file: '{file}', node: 'house', lod: 'house_lod', size: {size}, shutters: true, {paint} }},\n    {DOORS[level]}\n    lights: {lamp},\n")
        f.write(f"    smoke: {json.dumps([CHIMNEYS[level]])},\n  }},\n")
    f.write(mailbox() + '\n')
    for m in models:
        f.write(f"  {{\n    id: '{m['id']}',\n    scale: {m['scale']},\n    palette: {json.dumps(m['palette'])},\n")
        f.write(m.get('canvas', ''))
        f.write("    layers: [\n")
        for layer in m['layers']:
            f.write('      [' + ', '.join(f"'{r}'" for r in layer) + '],\n')
        f.write('    ],\n  },\n')
    f.write(']\n')
print(f'{len(models) + len(HOUSES) + 1} models → {os.path.relpath(OUT, ROOT)}')
