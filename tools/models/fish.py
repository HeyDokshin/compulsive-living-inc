"""
Every fish and sea creature there is to catch, by family (references: docs/24-species-references.md). Imported by
collection.py, which writes the models. A body is an outline of its species with fins of rays (tools/models/fish_kit.py);
all lengths are hundredths of the body without its tail.

    ROSTER = [(id, Fish)]
"""
import math

from fish_kit import Fish

ROSTER = []


def add(name, f):
    ROSTER.append((name if ':' in name else f'collection:{name}', f))
    return f


def outline(D, p=None, hump=60, up=0.55, snout=0.14, head=0.33):
    """Back and belly of a spindle D high: p: half the root of its tail; hump: where it is highest; up: the back's share; head: how high the back is over the eye."""
    p = p if p is not None else 0.2 * D
    down = 1 - up
    k = hump / 60
    a = min(1, k)
    # (from the hump to the snout it only gets steeper: no dent over the eyes, no beak)
    brow, lip = max(head * up / 0.55, 0.68 * up) * D, max(0.74 * head, 0.47 * up) * D
    snout = max(snout, 0.3 * up)
    back = [(0, p), (10 * a, p * 1.03), (28 * a, max(p * 1.2, 0.56 * up * D)), (46 * a, 0.87 * up * D), (hump, up * D), (max(hump + 8, 74), 0.89 * up * D), (86, brow), (94, lip), (100, snout * D)]
    belly = [(0, p), (10 * a, p), (28 * a, max(p * 1.15, 0.58 * down * D)), (46 * a, 0.9 * down * D), (hump, down * D), (max(hump + 8, 74), 0.9 * down * D), (86, 0.72 * down * D), (94, 0.52 * down * D), (100, snout * D * 0.9)]
    return back, belly


def girth(W, tail=0.2, head=0.72, snout=0.4):
    return [(0, tail * W), (10, max(tail, 0.28) * W), (30, 0.68 * W), (50, 0.94 * W), (64, W), (78, 0.95 * W), (90, head * W), (97, 1.3 * snout * W), (100, snout * W)]


def carpish(blocks, D, W, palette, scales=0.16, hump=60, p=None, head=0.33, snout=0.14, up=0.55, gill=76, eye=3.4, eye_at=(88, 66), mouth=(5, -0.1, 0.12), gloss=None, **body):
    back, belly = outline(D, p, hump, up, snout, head)
    f = Fish(blocks, palette, gloss)
    f.body(back, belly, girth(W), nose=0.055 * D + 1.4, gill=gill, scales=scales, **body)
    f.eye(*eye_at, eye)
    if mouth:
        f.mouth(*mouth)
    return f


def soft_pairs(f, pec=13, pel=11, pec_at=(73, 118), pel_at=(50, 158), key='f', edge=('g',), **more):
    f.pair(*pec_at, [pec * 0.62, pec, pec * 0.95, pec * 0.6], out=44, drop=20, open=50, turn=35, root=3, key=key, edge=edge, **more)
    f.pair(*pel_at, [pel * 0.6, pel, pel * 0.8], out=30, drop=48, open=46, turn=30, root=2.4, key=key, edge=edge, rays=6)
    return f


# --- ponds and rivers: the carps ---------------------------------------------------------------------

f = carpish(0.56, 45, 9.5, {'b': '#c9a24e', 'd': '#8a6a2c', 'w': '#f0dc9c', 'f': '#b07a3c', 'g': '#d9a45e', 'y': '#e2a640'}, hump=62, p=7.5, head=0.3, scales=0.18, eye=3.6)
soft_pairs(f).dorsal(66, 27, [9, 13, 11, 9.5, 9, 7], rays=16, notch=0.12).anal(26, 13, [8, 8.5, 6], rays=7).tail(24, 'notch', root=6.5)
add('crucian', f)

f = carpish(0.88, 37, 11, {'b': '#c98a3e', 'd': '#80501f', 'w': '#f3dcae', 'f': '#b85f34', 'g': '#dd8d58', 'y': '#e0a23c', 'h': '#8f5f28'}, p=6.5, scales=0.2, eye=2.9, mouth=None)
soft_pairs(f, 14, 11).dorsal(64, 24, [11, 11, 8.5, 7.5, 7, 6], rays=19, notch=0.14).anal(24, 14, [8, 7, 5], rays=6).tail(24, 'fork', root=6)
f.mouth(4.5, -0.3, 0.12).whisker(97, -4.6, 1.8, 7, r=0.55, key='h').whisker(98.6, -2.8, 1.6, 4, r=0.4, key='h')
add('carp', f)

f = carpish(0.52, 32, 7.5, {'b': '#c4d2da', 'd': '#5f8398', 'w': '#f6f9fa', 'f': '#d9604a', 'g': '#f0927c', 'y': '#e0452f', 't': '#8b8f88'}, p=5, scales=0.13, top=('d', 0.1, 0.75), eye=3.9)
soft_pairs(f, 12, 10).dorsal(54, 40, [15, 13, 7], key='t', rays=9).anal(30, 18, [11, 8, 5], rays=8).tail(25, 'deep', root=4.6, key='t', edge=('f', 0.3, 1))
f.side_line('d')
add('roach', f)

f = carpish(0.7, 42, 6.5, {'b': '#b79a5c', 'd': '#6f5c34', 'w': '#ece0b8', 'f': '#6a5a40', 'g': '#93805a', 'y': '#e8d49a'}, hump=60, p=5.5, up=0.57, head=0.27, snout=0.11, scales=0.13, eye=3.3, eye_at=(89, 68))
soft_pairs(f, 15, 12).dorsal(52, 40, [18, 13, 6.5], rays=9).anal(38, 10, [14, 8, 6, 4.5], rays=15).tail(28, 'deep', root=5, top=0.92)
f.side_line('d', y=0.0)
add('bream', f)

f = carpish(0.68, 31, 9.5, {'b': '#6f8a3e', 'd': '#3f5426', 'w': '#d6c878', 'f': '#46562c', 'g': '#61733c', 'y': '#e2482c'}, p=8.4, scales=0.09, eye=2.6, under=('w', -0.35, -0.95))
soft_pairs(f, 14, 14).dorsal(56, 42, [13, 15, 13, 10], rays=9, notch=0.03).anal(28, 18, [10, 12, 9], rays=7, notch=0.03).tail(21, 'square', root=7.6, notch=0.03)
f.whisker(97.5, -3, 1.4, 2.6, r=0.35, key='f')
add('tench', f)

f = carpish(0.42, 36, 6.5, {'b': '#c6cede', 'd': '#6e7f9c', 'w': '#f6b4c4', 'f': '#e2768e', 'g': '#f4a8b6', 'y': '#f0c24a', 's': '#4fc3c8'}, p=4.8, scales=0.12, eye=4.6, under=('w', 0.0, -0.8))
f.stripe('s', [(3, 0.05), (30, 0.08), (55, 0.1)], [(3, 0.13), (35, 0.1), (55, 0.01)])
soft_pairs(f, 13, 11).dorsal(55, 33, [16, 15, 11, 8], rays=11).anal(34, 18, [13, 10, 6], rays=9).tail(26, 'fork', root=4.4)
add('bitterling', f)

f = carpish(0.8, 30, 10.5, {'b': '#fff4e4', 'd': '#fff0dc', 'w': '#fffaf2', 'f': '#ffe2cc', 'g': '#fff8f0', 'y': '#7a8a9c', 'r': '#f0482a', 'k': '#33313f', 'h': '#f6c8a8'}, p=5.8, scales=0.09, eye=2.9, mouth=None, top=None, under=None)
f.patch('r', (87, 0.75), (9, 1.05), rough=0.12, seed=2).patch('r', (57, 0.72), (15, 0.95), rough=0.25, seed=5).patch('r', (22, 0.7), (11, 1.1), rough=0.25, seed=9)
f.patch('k', (44, 0.8), (5.5, 0.55), rough=0.3, seed=3, side=1).patch('k', (67, 0.55), (4.5, 0.5), rough=0.3, seed=7, side=-1).patch('k', (33, 0.35), (4, 0.4), rough=0.3, seed=11, side=-1).patch('k', (72, 0.9), (3.5, 0.3), rough=0.3, seed=4)
soft_pairs(f, 15, 11).dorsal(63, 26, [10, 11, 9, 8, 7.5, 6], rays=18, notch=0.14).anal(25, 15, [8, 8, 5], rays=6).tail(25, 'fork', root=5.4)
f.mouth(4.5, -0.3, 0.12).whisker(97, -3.8, 1.7, 7, r=0.5, key='h').whisker(98.6, -2.2, 1.5, 4, r=0.36, key='h')
add('koi', f)

f = carpish(0.36, 50, 15, {'b': '#ff9422', 'd': '#f0641a', 'w': '#ffd888', 'f': '#ff9a3e', 'g': '#ffe0b0', 'y': '#ffe07a'}, hump=58, p=8, head=0.34, snout=0.145, scales=0.15, eye=5, eye_at=(88, 68), mouth=(4, -0.15, 0.1))
soft_pairs(f, 16, 15).dorsal(66, 26, [15, 20, 17, 14, 11], rays=14, notch=0.1)
f.anal(28, 16, [10, 15, 12], rays=6)
# a veil of two lobes, and of two halves
f.tail(46, 'deep', root=7, spread=(-52, 40), curl=0.2, rays=19)
add('goldfish', f)

f = carpish(0.8, 26, 8.6, {'b': '#c6bf98', 'd': '#6b6a44', 'w': '#f5f0dc', 'f': '#cf5f48', 'g': '#e8917a', 'y': '#ecc85a', 't': '#8d7a66'}, p=5, scales=0.17, eye=2.8)
soft_pairs(f, 12, 11).dorsal(52, 39, [14, 13, 8], key='t', edge=None, rays=9).anal(29, 17, [11, 9, 6], rays=8).tail(23, 'deep', root=4.6, key='t', edge=('f', 0.4, 1.2))
f.side_line('d', y=-0.05)
add('ide', f)

f = carpish(0.92, 24, 10, {'b': '#b3b68e', 'd': '#55603f', 'w': '#f4f0de', 'f': '#d9563c', 'g': '#ec8a6e', 'y': '#e0c878', 't': '#3f4638'}, p=5.4, scales=0.24, snout=0.17, head=0.38, eye=2.5, mouth=(7.5, -0.05, 0.14))
soft_pairs(f, 12, 10).dorsal(50, 38, [12, 12.5, 9], key='t', edge=None, rays=9).anal(28, 17, [9, 10.5, 8], rays=8).tail(20, 'notch', root=5, key='t', edge=None)
add('chub', f)

f = carpish(0.72, 19, 4.6, {'b': '#d3dfe8', 'd': '#4d8c94', 'w': '#ffffff', 'f': '#b9c6c8', 'g': '#dce6e6', 'y': '#e9eef0', 's': '#f4fbff'}, p=3.4, up=0.45, hump=58, scales=0.1, top=('d', 0.3, 0.7), eye=4, eye_at=(89, 72), mouth=(4, 0.35, 0.35), gloss={'b': 0.6, 's': 0.7})
f.stripe('s', [(2, 0.18), (74, 0.2)], 0.12)
soft_pairs(f, 14, 8).dorsal(44, 34, [11, 9, 5], rays=8).anal(38, 14, [9, 6, 4.5, 3.5], rays=14).tail(23, 'deep', root=3.2)
add('bleak', f)

f = carpish(0.75, 33, 7.5, {'b': '#d9b250', 'd': '#7c7434', 'w': '#f8eec8', 'f': '#e23c22', 'g': '#ff7a50', 'y': '#f0a02c', 't': '#b4502e'}, p=5, scales=0.17, eye=3.6, mouth=(4.5, 0.2, 0.3))
soft_pairs(f, 12, 12).dorsal(43, 30, [15, 13, 7.5], key='t', edge=('f',), rays=9).anal(29, 15, [12, 9, 6], rays=10).tail(26, 'deep', root=4.7)
f.side_line('d', y=-0.1)
add('rudd', f)

f = carpish(1.08, 23, 9, {'b': '#b8b080', 'd': '#6a6838', 'w': '#f2eed2', 'f': '#57543e', 'g': '#7e795a', 'y': '#d8c680'}, p=5.2, scales=0.26, snout=0.18, head=0.36, eye=2.1, eye_at=(90, 84), mouth=(4, 0.05, 0.2))
soft_pairs(f, 13, 11).dorsal(53, 43, [13, 12, 8], rays=9).anal(25, 16, [10, 8, 5], rays=8).tail(22, 'fork', root=5)
add('grass_carp', f)

f = carpish(0.66, 18, 7.4, {'b': '#b9ac86', 'd': '#756a48', 'w': '#f6f1e2', 'f': '#cdbd94', 'g': '#e6dcc0', 'y': '#d9c07a', 's': '#4a5a72', 'h': '#8a7a58'}, p=3.6, up=0.6, scales=0.12, snout=0.18, head=0.34, eye=3.5, eye_at=(88, 58), mouth=None)
for i in range(8):
    f.patch('s', (8 + i * 9, 0.02), (2.9, 0.2), rough=0.12, seed=i)
soft_pairs(f, 15, 11, pec_at=(73, 132)).dorsal(58, 45, [14, 12, 7], rays=9, bars=[('s', 0.42, 0.55)]).anal(28, 20, [9, 8, 5], rays=6).tail(20, 'fork', root=3.4, bars=[('s', 0.5, 0.62)])
f.mouth(4, -0.5, 0.15).whisker(97, -2.4, 1.6, 6, r=0.45, key='h')
add('gudgeon', f)

f = carpish(0.8, 37, 11, {'b': '#f6b02c', 'd': '#d9761c', 'w': '#fff0be', 'f': '#f08424', 'g': '#ffd27a', 'y': '#fff2b0', 'h': '#d9761c', 's': '#fff6d8'}, p=6.5, scales=0.2, eye=3.2, mouth=None, gloss={'b': 0.6})
f.dots('s', 13, (0.9, 1.7), seed=6, where=(10, 70, -0.35, 0.75))
soft_pairs(f, 17, 14).dorsal(65, 24, [15, 15, 12, 10, 9, 8], rays=18, notch=0.12).anal(26, 13, [11, 11, 8], rays=7).tail(31, 'deep', root=6)
f.mouth(4.5, -0.3, 0.12).whisker(97, -4.6, 1.8, 8, r=0.5, key='h').whisker(98.6, -2.8, 1.6, 4.5, r=0.38, key='h')
add('expeditions:lantern_carp', f)

f = carpish(0.42, 20, 6, {'b': '#a9ccae', 'd': '#3f7a58', 'w': '#fbfbf0', 'f': '#a4c49a', 'g': '#d9ecc8', 'y': '#f2d25c', 's': '#2f5e46', 'r': '#ee6a50'}, p=4, scales=0.06, eye=4.6, mouth=(4, -0.05, 0.15))
f.stripe('r', [(56, -0.72), (90, -0.6)], 0.2).stripe('s', [(0, 0.05), (74, 0.08)], [(0, 0.16), (40, 0.2), (74, 0.12)]).band('s', 8, 1.7, count=8, step=8.6, taper=0.4, where=(2, 76, 0.1, 0.85))
soft_pairs(f, 12, 9).dorsal(48, 36, [12, 12, 8], rays=8).anal(33, 22, [11, 9, 6], rays=7).tail(21, 'fork', root=3.6)
add('expeditions:spring_minnow', f)

# --- perches, basses and their kin: a spiny fin before a soft one -------------------------------------

f = carpish(0.56, 33, 8.4, {'b': '#93a83e', 'd': '#4a5c24', 'w': '#f6f0cc', 'f': '#f0642a', 'g': '#ff9a5a', 'y': '#f0b840', 's': '#33421f', 't': '#8a9468', 'k': '#2c3020'}, p=4.6, hump=64, head=0.35, scales=0.1, eye=3.7, mouth=(8.5, -0.05, 0.25))
f.band('s', 14, 2.6, count=6, step=11, taper=0.75, where=(4, 74, -0.55, 1.01))
soft_pairs(f, 13, 12, pel_at=(64, 158)).dorsal(68, 38, [12, 16, 14, 9, 4], key='t', edge=None, rays=12, notch=0.32, lean=(12, 40)).dorsal(36, 18, [11, 10, 6], key='t', edge=None, rays=10).anal(30, 18, [10, 9, 5], rays=8).tail(20, 'notch', root=4.4)
f.patch('k', (42, 1.05), (3, 0.14))
add('perch', f)

f = carpish(0.46, 28, 8.2, {'b': '#b39a58', 'd': '#6d5a30', 'w': '#f0e6c0', 'f': '#a08a50', 'g': '#cfbd86', 'y': '#b9a0d8', 's': '#54452a'}, p=4, hump=66, head=0.36, scales=0.1, eye=5, mouth=(7, -0.25, 0.2))
f.dots('s', 26, (0.7, 1.2), seed=3, where=(8, 74, -0.25, 0.9))
soft_pairs(f, 14, 12, pel_at=(64, 158)).dorsal(68, 20, [12, 17, 15, 9, 11, 10, 6], rays=21, notch=0.36, spiny=(0, 0.55), lean=(12, 45), bars=[('s', 0.4, 0.5), ('s', 0.7, 0.78)]).anal(30, 19, [10, 9, 5], rays=7).tail(20, 'notch', root=3.8, bars=[('s', 0.4, 0.48), ('s', 0.68, 0.76)])
add('ruffe', f)

f = carpish(1.12, 21, 7.6, {'b': '#b4b888', 'd': '#6b7046', 'w': '#f6f4e6', 'f': '#9a9670', 'g': '#c8c49c', 'y': '#eef4d2', 's': '#4e5438'}, p=3.8, hump=62, snout=0.145, head=0.32, scales=0.09, eye=3, eye_at=(87, 62), mouth=(11, -0.05, 0.2))
f.band('s', 10, 2.1, count=8, step=8.6, taper=0.65, wave=0.8, waves=0.5, where=(3, 75, -0.35, 1.01))
soft_pairs(f, 11, 11, pel_at=(65, 155)).dorsal(68, 42, [9, 12, 11.5, 9, 5], rays=14, notch=0.26, lean=(14, 38), bars=[('s', 0.35, 0.46), ('s', 0.66, 0.76)]).dorsal(39, 14, [10, 9, 7, 5], rays=15, bars=[('s', 0.45, 0.55)]).anal(30, 18, [9, 8, 5], rays=9).tail(20, 'fork', root=3.6, bars=[('s', 0.45, 0.53)])
add('zander', f)

f = carpish(0.72, 27, 8.6, {'b': '#a9bdc9', 'd': '#4c6b82', 'w': '#f7fafb', 'f': '#5d7d92', 'g': '#8fabba', 'y': '#e8d488', 's': '#7d98a8'}, p=4.6, hump=64, scales=0.14, eye=3.2, mouth=(9, -0.05, 0.25), gloss={'b': 0.55})
for v in (0.62, 0.36, 0.1):
    f.line('s', [(5, v), (72, v + 0.03)], 0.42)
soft_pairs(f, 13, 12, pel_at=(64, 158)).dorsal(66, 42, [9, 13, 12, 8, 4], rays=10, notch=0.3, lean=(14, 40)).dorsal(37, 20, [11, 10, 6], rays=10).anal(33, 20, [10, 9, 5], rays=9).tail(23, 'fork', root=4.3)
add('sea_bass', f)

f = carpish(0.72, 60, 7.6, {'b': '#7f9c4e', 'd': '#4d6f48', 'w': '#f6a83a', 'f': '#93a45a', 'g': '#c8cc86', 'y': '#c8402a', 's': '#35b4d8', 'o': '#f4902e', 'k': '#1f2a38', 'r': '#ee3a26'}, hump=56, p=7.5, up=0.53, head=0.3, snout=0.1, scales=0.1, gill=74, eye=4.4, eye_at=(87, 72), mouth=(5, 0.0, 0.1), under=('w', -0.1, -0.7))
f.dots('o', 34, (1.0, 1.7), seed=8, where=(6, 70, -0.75, 0.75))
for a, b in ((0.0, 0.18), (-0.22, -0.12), (-0.45, -0.42)):
    f.line('s', [(76, a - 0.04), (84, (a + b) / 2 + 0.03), (94, b)], 0.75)
f.dots('s', 16, (0.9, 1.3), seed=21, where=(8, 70, -0.5, 0.7))
f.patch('k', (71.5, 0.12), (3.6, 0.13)).patch('r', (68.6, 0.1), (1.7, 0.09))
soft_pairs(f, 17, 13, pel_at=(64, 160)).dorsal(66, 20, [8, 11, 11, 10, 15, 15, 9], rays=20, notch=0.24, spiny=(0, 0.52), lean=(12, 45)).anal(34, 17, [11, 14, 9], rays=10).tail(23, 'notch', root=7)
add('pumpkinseed', f)

f = carpish(0.6, 32, 7.4, {'b': '#35b09c', 'd': '#1f7486', 'w': '#f0f4cc', 'f': '#f49a34', 'g': '#ffd27c', 'y': '#f4c040', 's': '#1d5684', 'o': '#ffb44a'}, p=6, hump=60, scales=0.13, snout=0.145, eye=3.2, mouth=(5, -0.1, 0.1))
for i in range(6):
    f.band('s', 10 + i * 11.5, 2.2, taper=0.6, lean=0.12, where=(4, 74, -0.6, 1.01))
f.line('o', [(77, -0.1), (86, 0.0), (95, -0.12)], 0.8).line('s', [(78, 0.35), (86, 0.3), (96, 0.05)], 0.7)
soft_pairs(f, 14, 11, pel_at=(62, 158)).dorsal(68, 16, [8, 10, 10, 10, 12, 12, 8], rays=20, notch=0.2, spiny=(0, 0.6), lean=(14, 45), bars=[('s', 0.55, 0.7)]).anal(38, 16, [9, 11, 8], rays=11, bars=[('s', 0.55, 0.7)]).tail(20, 'round', root=5.6, bars=[('s', 0.6, 0.72)])
add('expeditions:cape_wrasse', f)

# --- salmon and their kin: an adipose fin behind the first -------------------------------------------

def trouty(f, key='t', adipose='t', pec=12, tail='notch', long=20, dorsal=(11, 12, 8), root=4, edge=('g',), low='f'):
    soft_pairs(f, pec, pec * 0.85, pel_at=(45, 160), key=low)
    f.dorsal(56, 42, list(dorsal), rays=10, key=key, edge=None).dorsal(20, 15, [1.5, 4, 5], rays=4, key=adipose, edge=None, lean=(50, 68), notch=0)
    return f.anal(27, 17, [10, 8, 5], rays=8, key=low, edge=edge).tail(long, tail, root=root, key=key, edge=None)


f = carpish(0.84, 25, 8.8, {'b': '#d9897c', 'd': '#6e7f94', 'w': '#fbeee6', 'f': '#b06a60', 'g': '#d99a8c', 'y': '#e8cc80', 's': '#38344a', 't': '#7a7284'}, p=4.2, scales=0.09, top=('d', 0.25, 0.75), snout=0.13, eye=2.6, mouth=(10, -0.05, 0.25), gloss={'b': 0.55})
f.dots('s', 30, (0.55, 0.95), seed=5, where=(10, 88, 0.22, 0.95))
trouty(f, tail='notch', long=20)
add('salmon', f)

f = carpish(0.68, 25, 8.2, {'b': '#c2ab62', 'd': '#6a7040', 'w': '#fbf0d6', 'f': '#cf8a44', 'g': '#fff4dc', 'y': '#eacb6c', 's': '#3a3626', 'r': '#ea3f2c', 'q': '#e8e6e0', 't': '#94845a'}, p=4.6, scales=0.07, snout=0.145, eye=3, mouth=(10, -0.05, 0.25))
f.dots('s', 26, (0.7, 1.15), seed=12, where=(8, 90, 0.3, 0.92)).dots('r', 13, (0.75, 1.0), ring='q', seed=31, where=(8, 72, -0.35, 0.3))
trouty(f, tail='notch', long=19)
add('trout', f)

f = carpish(0.98, 23, 8.2, {'b': '#5f8a86', 'd': '#345854', 'w': '#f4592c', 'f': '#e2542e', 'g': '#ffffff', 'y': '#e6c25c', 's': '#ffd9b4', 't': '#56706a'}, p=3.8, scales=0.05, under=('w', 0.12, -0.45), snout=0.13, eye=2.6, mouth=(10, -0.05, 0.25))
f.dots('s', 34, (0.6, 1.0), seed=17, where=(8, 76, -0.15, 0.85))
soft_pairs(f, 13, 11, pel_at=(45, 160), edge=('g', 0.78, 0.95))
f.dorsal(56, 42, [10, 11, 8], rays=10, key='t', edge=None).dorsal(20, 15, [1.5, 4, 5], rays=4, key='t', edge=None, lean=(50, 68), notch=0)
f.anal(27, 17, [10, 8, 5], rays=8, edge=('g', 0.72, 0.95)).tail(21, 'fork', root=3.7, key='t', edge=None)
add('arctic_char', f)

f = carpish(0.88, 24, 7.2, {'b': '#a6b6bf', 'd': '#586a7c', 'w': '#f2f4ee', 'f': '#a03a5c', 'g': '#e2607c', 'y': '#e8cf78', 'k': '#2c3446', 't': '#8c7c98', 'q': '#5a90c0'}, p=3.8, scales=0.17, snout=0.13, eye=3.3, mouth=(5, -0.1, 0.12), gloss={'b': 0.55})
f.dots('k', 11, (0.5, 0.75), seed=9, where=(52, 78, 0.0, 0.75))
soft_pairs(f, 12, 13, pel_at=(47, 160), key='t', edge=('g', 0.5, 1.2))
# the sail
f.dorsal(68, 34, [14, 20, 23, 24, 25, 27, 20], rays=19, notch=0.08, lean=(14, 52), bars=[('q', 0.42, 0.5), ('q', 0.68, 0.76)], edge=('g', 0.5, 1))
f.dorsal(20, 15, [1.5, 4, 5], rays=4, key='t', edge=None, lean=(50, 68), notch=0).anal(26, 17, [9, 7, 4], rays=8, key='t').tail(22, 'deep', root=3.6, key='t')
add('grayling', f)

# --- long hunters ------------------------------------------------------------------------------------

f = Fish(1.02, {'b': '#84994a', 'd': '#4c6230', 'w': '#f2efcc', 'f': '#a4713a', 'g': '#d09a58', 'y': '#f0cf50', 's': '#dce49a', 'k': '#4a4422'})
f.body([(0, 3.4), (12, 3.8), (28, 7.2), (50, 8.6), (66, 8.2), (77, 6.6), (85, 4.6), (93, 2.3), (100, 1.1)], [(0, 3.4), (12, 3.6), (28, 6.6), (50, 7.8), (66, 7.6), (77, 6), (85, 4.2), (93, 2.6), (100, 1.6)],
       [(0, 1.8), (12, 2.4), (30, 5), (52, 6.4), (70, 6.2), (79, 5.2), (87, 3.8), (95, 3.4), (100, 2.7)], nose=1.8, gill=(74, 0.05, 0.6), scales=0.08, square=[(0, 2), (80, 2.2), (92, 2.6), (100, 2.6)])
f.dots('s', 46, (0.75, 1.35), seed=2, where=(6, 73, -0.6, 0.72)).line('s', [(77, 0.05), (90, 0.2)], 0.5)
f.eye(84.5, 52, 2.1).mouth(14, 0.0, 0.05, half=0.35)
soft_pairs(f, 9, 9, pec_at=(72, 135), pel_at=(44, 158)).dorsal(24, 10, [7, 11, 10, 6], rays=14, lean=(20, 45), bars=[('k', 0.35, 0.45), ('k', 0.65, 0.75)]).anal(22, 10, [7, 10, 9, 5], rays=12, bars=[('k', 0.4, 0.5)]).tail(17, 'fork', root=3.2, bars=[('k', 0.35, 0.43), ('k', 0.62, 0.7)])
add('pike', f)

f = Fish(1.34, {'b': '#a3a06c', 'd': '#626a42', 'w': '#f4efd8', 'f': '#b98a4c', 'g': '#dcb878', 'y': '#e8d272', 's': '#38371f'})
f.body([(0, 3), (12, 3.4), (30, 5.4), (50, 5.8), (62, 5), (70, 3.6), (76, 1.7), (84, 0.95), (100, 0.75)], [(0, 3), (12, 3.4), (30, 5.2), (50, 5.6), (62, 4.6), (70, 3), (76, 1.4), (84, 0.8), (100, 0.7)],
       [(0, 1.8), (14, 2.8), (32, 5), (52, 5.4), (64, 4.6), (71, 3.4), (77, 1.8), (85, 1.1), (96, 0.95), (100, 1.3)], nose=1, gill=(60, 0.04, 0.45), scales=0.22)
f.dots('s', 22, (0.7, 1.25), seed=6, where=(2, 58, -0.35, 0.55)).line('s', [(60, 0.0), (70, 0.0)], 0.5).eye(68.6, 66, 1.35).mouth(28, 0.0, 0.0, half=0.22)
soft_pairs(f, 7, 7, pec_at=(57, 132), pel_at=(34, 158)).dorsal(12, 4, [6, 8.5, 6], rays=8, lean=(25, 45)).anal(14, 6, [6, 8, 5], rays=8, lean=(25, 45)).tail(13, 'round', root=2.8, bars=[('s', 0.42, 0.5), ('s', 0.68, 0.75)])
add('longnose_gar', f)

f = Fish(1.2, {'b': '#a78f58', 'd': '#6c5a34', 'w': '#efe4c2', 'f': '#7c6a42', 'g': '#a8935e', 'y': '#dca43c', 's': '#3d3020'})
f.body([(0, 4), (15, 5), (40, 7), (62, 7.6), (76, 7.2), (86, 5.4), (95, 3), (100, 1.6)], [(0, 4), (15, 4.8), (40, 6.4), (62, 7), (76, 6.6), (86, 5), (95, 3.2), (100, 1.9)],
       [(0, 2), (15, 3.2), (40, 6), (64, 7.2), (76, 7.6), (87, 7), (95, 5.4), (100, 3.6)], nose=2.2, gill=(74, 0.05, 0.7), scales=0.16, square=[(0, 2), (75, 2.2), (92, 2.7), (100, 2.6)])
f.dapple('s', 7.5, over=0.55, long=1.25, seed=4, where=(0, 74, -0.75, 1.01)).line('s', [(75, 0.2), (91, 0.3)], 0.9).line('s', [(75, -0.2), (90, 0.05)], 0.7)
f.eye(90.5, 48, 1.9).mouth(9, 0.0, 0.1)
soft_pairs(f, 11, 8, pec_at=(71, 122), pel_at=(63, 158)).dorsal(68, 4, [5, 7.5, 8, 8, 8, 8.5, 6], rays=30, notch=0.06, lean=(30, 50)).anal(44, 5, [5, 6.5, 6.5, 7, 5], rays=20, notch=0.06).tail(15, 'round', root=3.8)
add('snakehead', f)

f = Fish(1.12, {'b': '#b0904c', 'd': '#6f5830', 'w': '#f2e8c4', 'f': '#8a7240', 'g': '#b89c60', 'y': '#e0b050', 's': '#4a3a22'}, gloss={'b': 0.55, 'd': 0.55, 's': 0.55})
f.body([(0, 1.6), (15, 2.8), (40, 5), (62, 7), (78, 7.6), (88, 5.8), (95, 3.4), (100, 1.7)], [(0, 1.6), (15, 2.8), (40, 5.6), (62, 8.6), (76, 8.2), (88, 5.6), (95, 3.6), (100, 2)],
       [(0, 0.9), (15, 2), (40, 4.6), (62, 7.6), (77, 8.8), (88, 8), (95, 5.8), (100, 4)], nose=2.6, gill=(74, 0.05, 0.5), square=[(0, 2), (80, 2.1), (94, 2.5), (100, 2.4)])
f.dapple('s', 5.5, over=0.52, long=1.5, seed=14, where=(0, 97, -0.45, 1.01)).eye(90, 46, 1.9).mouth(8.5, -0.15, 0.12)
f.tube('w', [(96, -4.2, 0), (95.4, -7.6, 0), (93, -9.6, 0)], [0.55, 0.4, 0.2], sides=5)
soft_pairs(f, 12, 10, pec_at=(70, 112), pel_at=(76, 155)).dorsal(62, 52, [5, 7, 5], rays=8).dorsal(50, 1.5, [5, 6, 6, 6, 6, 5], rays=28, notch=0.05, lean=(30, 60)).anal(46, 1.5, [5, 6, 6, 6, 5], rays=24, notch=0.05, lean=(30, 60)).tail(10, 'round', root=2)
add('burbot', f)

f = Fish(0.98, {'b': '#62646c', 'd': '#3c3e48', 'w': '#e6dcc4', 'f': '#4a4c56', 'g': '#6f707a', 'y': '#d9b75a', 's': '#4a4c50', 'h': '#3c3a42', 'm': '#8a6a64'}, gloss={'b': 0.6, 'd': 0.6, 's': 0.6})
f.body([(0, 2.4), (15, 3.6), (40, 5.4), (62, 8.4), (76, 9.2), (87, 7), (95, 4.4), (100, 2.4)], [(0, 2.4), (15, 4.4), (40, 6.8), (62, 10.6), (74, 10), (87, 6.6), (95, 4.8), (100, 2.8)],
       [(0, 1.2), (15, 2.4), (40, 5), (62, 9.4), (76, 12), (88, 11.6), (95, 9.6), (100, 7)], nose=3.4, gill=(74, 0.05, 0.5), square=[(0, 2), (80, 2.2), (95, 2.6), (100, 2.6)])
f.dapple('s', 5, over=0.6, long=1.4, seed=7, where=(0, 80, -0.4, 0.8)).eye(90, 52, 1.35).mouth(7, -0.05, 0.05, half=0.7)
soft_pairs(f, 14, 9, pec_at=(70, 118), pel_at=(52, 158)).dorsal(66, 60, [3.5, 7, 5], rays=5).anal(48, 4, [4, 7, 7, 7, 5], rays=24, notch=0.06, lean=(35, 55)).tail(13, 'round', root=2.4)
f.tube('h', [(97, 2.2, 7), (106, 5, 15), (101, 6, 27), (88, 2, 36)], [1.0, 0.8, 0.5, 0.2], mirror=True, sides=5)
f.whisker(96, -4.6, 4, 13, out=0.4, r=0.55, key='h').whisker(98, -4.2, 1.8, 9, out=0.3, r=0.45, key='h')
add('catfish', f)

# --- ribbons -----------------------------------------------------------------------------------------

f = Fish(1.2, {'b': '#5c6a48', 'd': '#2f3b2e', 'w': '#dcd49c', 'f': '#3c4838', 'g': '#6b7452', 'y': '#e8c860'}, gloss={'b': 0.62, 'd': 0.62, 'w': 0.55})
f.body([(0, 1), (12, 2), (35, 3), (65, 3.5), (84, 3.5), (92, 2.9), (97, 1.8), (100, 1.1)], [(0, 1), (12, 2), (35, 3), (65, 3.6), (84, 3.4), (92, 2.5), (97, 1.8), (100, 1.2)],
       [(0, 0.6), (12, 1.4), (35, 2.5), (65, 3), (84, 3), (92, 2.4), (97, 1.8), (100, 1.3)], nose=1.3, gill=(86, 0.012, 0.25), top=('d', 0.0, 0.5), under=('w', -0.15, -0.6))
f.eye(95, 56, 0.95).mouth(5, -0.05, 0.1, half=0.25)
f.pair(84, 100, [3, 5, 4.4, 2.6], out=52, drop=10, open=60, turn=20, root=1.4, rays=7)
f.dorsal(66, 1, [1, 2.4, 2.8, 3, 3.2, 3], rays=34, notch=0.03, lean=(40, 60)).anal(56, 1, [1, 2.4, 2.8, 3, 3], rays=30, notch=0.03, lean=(40, 60)).tail(4.4, 'round', root=1.4, rays=9)
add('eel', f)

f = Fish(1.36, {'b': '#8f8c62', 'd': '#4c5238', 'w': '#ece6c8', 'f': '#b3a878', 'g': '#d6cca0', 'y': '#e6d8a0', 'k': '#2c2e24', 'r': '#b86458', 'q': '#e8a89a'}, gloss={'b': 0.62, 'd': 0.62, 'w': 0.55})
f.body([(0, 0.8), (12, 1.7), (40, 2.6), (75, 2.8), (92, 2.5), (98, 2.3), (100, 2.1)], [(0, 0.8), (12, 1.7), (40, 2.6), (75, 2.9), (90, 2.6), (97, 2.7), (100, 2.6)],
       [(0, 0.5), (12, 1.1), (40, 2), (75, 2.3), (92, 2.1), (98, 2.1), (100, 2.1)], nose=0.5, top=('d', 0.0, 0.55), under=('w', -0.2, -0.65))
f.eye(92.5, 72, 0.85)
for i in range(7):
    f.patch('k', (78 + i * 1.9, 0.02), (0.5, 0.17))
# the sucker: a ring of lips, dark within
f.hull('r', (99, -0.25, 0), (101.3, -0.35, 0), 2.75, 2.75, full=3.2).hull('q', (99.4, -0.25, 0), (101.7, -0.38, 0), 2.1, 2.1, full=4, spots=[('k', 0.97, 0, 0.1)])
f.dorsal(46, 30, [0.6, 2.4, 1.2], rays=12, notch=0.02, lean=(35, 60)).dorsal(28, 1, [0.6, 3.2, 2.4, 1.6], rays=16, notch=0.02, lean=(35, 65)).anal(20, 1, [0.4, 1.4, 1.4], rays=10, notch=0.02).tail(3.6, 'round', root=1.2, rays=9)
add('river_lamprey', f)

f = Fish(0.98, {'b': '#b08e56', 'd': '#6a5230', 'w': '#f3e6c2', 'f': '#a08250', 'g': '#cdb384', 'y': '#e0b860', 's': '#46351f', 'h': '#7c6238'}, gloss={'b': 0.6, 'd': 0.6})
f.body([(0, 2.8), (12, 3.4), (40, 4.4), (68, 5), (84, 4.4), (93, 3), (100, 1.5)], [(0, 2.8), (12, 3.2), (40, 4.4), (68, 5), (84, 4), (93, 2.9), (100, 1.7)],
       [(0, 1.1), (12, 1.8), (40, 3.4), (68, 4.2), (84, 3.8), (93, 2.8), (100, 1.9)], nose=1.6, gill=(82, 0.02, 0.4))
f.stripe('s', [(1, 0.12), (96, 0.12)], [(1, 0.17), (50, 0.15), (96, 0.1)]).stripe('d', [(1, -0.38), (80, -0.38)], 0.07).dots('s', 34, (0.4, 0.8), seed=3, where=(4, 92, 0.42, 0.95))
f.eye(92, 52, 1.25)
soft_pairs(f, 8, 6, pec_at=(79, 122), pel_at=(42, 158)).dorsal(47, 37, [6, 6.5, 4.5], rays=8).anal(26, 19, [5, 5, 3], rays=6).tail(11, 'round', root=2.7, bars=[('s', 0.35, 0.42), ('s', 0.6, 0.67)])
for x, y, z, n in ((99.5, 0.4, 1, 6), (99.8, -0.6, 1.2, 5), (98.5, -1.5, 1.3, 4)):
    f.whisker(x, y, z, n, out=0.45, drop=0.55, r=0.36, key='h')
add('loach', f)

f = Fish(0.86, {'b': '#4fae76', 'd': '#1f6a4a', 'w': '#e8f6d4', 'f': '#3a9468', 'g': '#a6e0b0', 'y': '#f4dc6a', 's': '#1c5038', 'h': '#2c7a56'}, gloss={'b': 0.66, 'd': 0.66})
f.body([(0, 3.4), (12, 4), (40, 6), (66, 6.8), (82, 5.8), (92, 4), (100, 1.9)], [(0, 3.4), (12, 3.8), (40, 5.6), (66, 6.4), (82, 5.2), (92, 3.8), (100, 2.1)],
       [(0, 1.4), (12, 2.2), (40, 4.4), (66, 5.6), (82, 5), (92, 3.7), (100, 2.4)], nose=2, gill=(80, 0.03, 0.5))
f.band('s', 8, 2.4, count=8, step=9.2, taper=0.55, wave=0.7, waves=0.5, where=(3, 78, -0.4, 1.01)).line('s', [(82, 0.15), (96, 0.1)], 0.7)
f.eye(91, 54, 1.9)
soft_pairs(f, 11, 9, pec_at=(77, 122), pel_at=(46, 158)).dorsal(56, 38, [8, 11, 9, 6], rays=11).anal(28, 19, [7, 8, 5], rays=7).tail(18, 'notch', root=3.3, bars=[('s', 0.45, 0.54)])
for x, y, z, n in ((99.5, 0.2, 1.2, 8), (99.8, -1, 1.4, 6.5), (97.5, -2.2, 1.6, 5)):
    f.whisker(x, y, z, n, out=0.5, drop=0.5, r=0.42, key='h')
add('expeditions:jade_loach', f)

# --- old armour --------------------------------------------------------------------------------------

f = Fish(1.12, {'b': '#87929a', 'd': '#4f5a66', 'w': '#f3eee2', 'f': '#6a7680', 'g': '#98a4ac', 'y': '#d8b868', 's': '#dfe4e2', 'h': '#8f8478', 'm': '#c09484'})
f.body([(0, 2.4), (12, 3.4), (35, 6.6), (58, 8.6), (72, 7.6), (82, 5.6), (90, 3.2), (100, 1)], [(0, 2.4), (12, 3), (35, 5.4), (58, 6.4), (72, 5.8), (82, 4.4), (90, 2.6), (100, 0.8)],
       [(0, 1.4), (12, 2.4), (35, 5.4), (58, 7.2), (72, 7), (82, 5.6), (90, 4), (100, 1.5)], line=[(0, 0), (80, 0), (100, 0.8)], nose=1.4, gill=(72, 0.045, 0.6), square=[(0, 1.7), (40, 1.55), (72, 1.8), (88, 2)])
f.eye(83, 70, 1.35)
# rows of plates: on the back, the flank and low
for i in range(12):
    x = 13 + i * 5.1
    top = 3.4 + (8.4 - 3.4) * math.sin(min(1, (x - 8) / 50) * math.pi / 2)
    f.hull('s', (x - 2.4, top - 0.7, 0), (x + 1.9, top - 0.1, 0), 1.25, 1.9, 0.8, full=1.7, fat=0.3, square=1.5)
for i in range(16):
    f.patch('s', (6 + i * 4.1, 0.06), (1.25, 0.17))
for i in range(9):
    f.patch('s', (22 + i * 5.2, -0.66), (1.3, 0.13))
soft_pairs(f, 14, 8, pec_at=(68, 128), pel_at=(32, 158)).dorsal(24, 13, [6, 9, 6], rays=11, lean=(30, 50)).anal(19, 11, [5, 6.5, 4], rays=8).tail(20, [0.55, 0.42, 0.34, 0.62, 1], root=2.4, spread=(-46, 30))
for x in (91, 93.4):
    f.whisker(x, -1.4, 1.2, 5.5, out=0.12, drop=0.95, back=0.15, r=0.4, key='h')
f.hull('m', (83.5, -3.9, 0), (88, -2.7, 0), 1.9, 0.9, 1.1)
add('sturgeon', f)

f = Fish(1.42, {'b': '#8996a4', 'd': '#525f70', 'w': '#f0f1ec', 'f': '#66748a', 'g': '#94a2b2', 'y': '#c8ccd0', 's': '#434e5e', 'q': '#a4b0bc'}, gloss={'b': 0.6, 'd': 0.6})
f.body([(0, 2.5), (10, 3.2), (30, 6.8), (48, 7.6), (60, 6.6), (68, 4.4), (73, 2.2), (84, 1.3), (100, 1)], [(0, 2.5), (10, 3), (30, 6), (48, 6.6), (60, 5.8), (68, 3.8), (73, 1.3), (84, 0.7), (100, 0.6)],
       [(0, 1.4), (10, 2.4), (30, 5.2), (48, 6.2), (60, 5.8), (68, 4.6), (74, 3.4), (84, 4), (94, 4.6), (100, 3.6)], line=[(0, 0), (68, 0), (100, 1.4)], nose=2.4, gill=(52, 0.09, 0.6), square=[(0, 2), (70, 2), (78, 2.4), (100, 2.6)], under=('w', -0.25, -0.8))
f.dots('s', 40, (0.35, 0.75), seed=8, where=(10, 99, 0.3, 0.95)).eye(70.5, 78, 0.95).line('m', [(56, -0.72), (62, -0.62), (69, -0.55)], 0.35)
soft_pairs(f, 10, 8, pec_at=(49, 128), pel_at=(28, 158)).dorsal(24, 14, [6, 9.5, 7, 4], rays=12, lean=(25, 50)).anal(19, 10, [6, 8, 5], rays=9).tail(19, 'deep', root=2.6, top=1.15)
add('paddlefish', f)
