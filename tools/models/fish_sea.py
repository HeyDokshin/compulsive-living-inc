"""The fish of the sea and other sea creatures (see fish.py, which this goes on from)."""
import math

from fish import ROSTER, add, carpish, soft_pairs
from fish_kit import Fish
from fish_kit import at as value

# --- silver shoals and swift hunters -----------------------------------------------------------------

def herring(blocks, colours, D=22, **more):
    f = carpish(blocks, D, 5.2, {'y': '#eef2f0', 's': '#f4fbff', **colours}, p=3.4, hump=56, scales=0.13, top=('d', 0.2, 0.6), eye=3.8, eye_at=(89, 68), mouth=(5.5, 0.15, 0.3), gloss={'b': 0.65, 's': 0.75, 'w': 0.55}, **more)
    f.stripe('s', [(2, 0.1), (75, 0.14)], 0.1)
    return soft_pairs(f, 11, 6, pec_at=(73, 138)).dorsal(56, 43, [12, 9, 5.5], rays=10).anal(28, 14, [4.5, 3.6, 3], rays=10).tail(23, 'deep', root=3.2)


add('herring', herring(0.57, {'b': '#b9cfde', 'd': '#2f5f8c', 'w': '#fbfdfe', 'f': '#7d9fb8', 'g': '#b9cdd9'}))
f = herring(0.68, {'b': '#c3d2de', 'd': '#7f98ae', 'w': '#ffffff', 'f': '#a4b8ca', 'g': '#dce8f2', 'q': '#ffffff'}, D=20)
f.dots('q', 20, (0.5, 0.9), seed=3, where=(10, 74, -0.1, 0.8))
add('expeditions:mist_herring', f)

f = carpish(0.67, 22, 7, {'b': '#a8d0d8', 'd': '#2f8a9e', 'w': '#fdfefe', 'f': '#4f8696', 'g': '#8fb8c2', 'y': '#f0ead0', 's': '#173f52'}, p=1.9, hump=60, snout=0.11, head=0.3, scales=0, top=('d', 0.12, 0.32), eye=3.1, mouth=(9, -0.05, 0.2), gloss={'b': 0.7, 'd': 0.6, 's': 0.6})
f.band('s', 8, 1.15, count=15, step=4.9, lean=-0.25, wave=1.1, waves=0.75, where=(3, 78, 0.2, 1.01))
soft_pairs(f, 9, 8, pel_at=(64, 158)).dorsal(62, 48, [10, 9, 5, 2], rays=10, notch=0.2, lean=(20, 45)).dorsal(38, 26, [6.5, 4.5, 2.5], rays=8).anal(36, 25, [6, 4.5, 2.5], rays=8).tail(21, 'moon', root=1.8, spread=(-44, 44))
for i in range(5):
    x = 21 - i * 4
    f.dorsal(x, x - 2.4, [1.6, 2.2], rays=3, lean=(40, 60), edge=None, notch=0).anal(x, x - 2.4, [1.6, 2.2], rays=3, lean=(40, 60), edge=None, notch=0)
add('mackerel', f)

f = carpish(0.92, 29, 11.5, {'b': '#7f9cb8', 'd': '#1f3560', 'w': '#f4f7f9', 'f': '#2f466c', 'g': '#4d6892', 'y': '#e2d9b0', 't': '#ffd02e'}, p=1.6, hump=62, snout=0.08, head=0.32, scales=0, top=('d', 0.0, 0.4), under=('w', -0.1, -0.5), eye=2.7, mouth=(8, -0.1, 0.15), gill=(75, 0.04, 0.6), gloss={'b': 0.7, 'd': 0.7, 'w': 0.6})
soft_pairs(f, 19, 9, pec_at=(70, 98), pel_at=(63, 158)).dorsal(66, 48, [11, 8, 5, 3], rays=12, notch=0.16, lean=(15, 45)).dorsal(43, 35, [8, 17, 6], key='t', edge=None, rays=9, lean=(42, 60), curl=0.3).anal(40, 32, [7, 16, 6], key='t', edge=None, rays=9, lean=(42, 60), curl=0.3).tail(22, 'moon', root=1.7, spread=(-60, 60), curl=0.14)
for i in range(7):
    x = 31 - i * 4
    f.dorsal(x, x - 2.4, [1.4, 2.4], rays=3, key='t', edge=None, lean=(40, 60), notch=0).anal(x, x - 2.4, [1.4, 2.4], rays=3, key='t', edge=None, lean=(40, 60), notch=0)
add('tuna', f)

f = Fish(1.66, {'b': '#7a8eac', 'd': '#25365c', 'w': '#eef2f5', 'f': '#2e4166', 'g': '#4c6290', 'y': '#4f9ad8', 's': '#46597c'}, gloss={'b': 0.68, 'd': 0.68, 's': 0.6})
f.body([(0, 1.1), (6, 1.4), (20, 5), (38, 8), (52, 8.6), (60, 7), (66, 4), (70, 1.5), (76, 0.8), (100, 0.35)], [(0, 1.1), (6, 1.3), (20, 4.6), (38, 7.2), (52, 7.4), (60, 5.8), (65, 3), (69, 0.8), (76, 0.5), (100, 0.3)],
       [(0, 1.1), (6, 1.3), (20, 3.6), (38, 6), (52, 6.6), (60, 5.6), (66, 3.6), (71, 1.9), (80, 1.6), (94, 1.1), (100, 0.5)], line=[(0, 0), (60, 0), (72, 0.9), (100, 1.2)], nose=0.6, gill=(54, 0.05, 0.5), top=('d', 0.0, 0.45), under=('w', -0.15, -0.55))
f.eye(63, 70, 1.55, bulge=0.35).line('m', [(60.5, -0.6), (66, -0.3), (71, -0.2)], 0.3)
f.pair(50, 128, [6, 13, 9, 5], out=48, drop=30, open=26, turn=60, root=2, rays=8, curl=0.3)
f.dorsal(52, 40, [10, 17, 9, 4, 2.5], rays=13, lean=(28, 58), curl=0.35).dorsal(8, 4, [1.5, 2.6], rays=3, lean=(45, 60)).anal(26, 18, [4, 8.5, 4], rays=9, lean=(35, 60), curl=0.3).anal(8, 4, [1.2, 2.2], rays=3, lean=(45, 60)).tail(17, 'moon', root=1.2, spread=(-62, 62), curl=0.16)
add('swordfish', f)

f = Fish(1.58, {'b': '#a9cfcf', 'd': '#22707e', 'w': '#fbfdfc', 'f': '#5f9698', 'g': '#a0c4c4', 'y': '#f0ecc8', 's': '#e8fbfa'}, gloss={'b': 0.72, 'd': 0.6, 'w': 0.6})
f.body([(0, 1.2), (10, 1.7), (30, 2.8), (55, 3.2), (68, 2.9), (74, 2.1), (79, 0.8), (100, 0.25)], [(0, 1.2), (10, 1.7), (30, 2.9), (55, 3.4), (68, 2.9), (74, 1.9), (79, 0.8), (100, 0.3)],
       [(0, 0.7), (10, 1.1), (30, 2), (55, 2.4), (68, 2.2), (75, 1.6), (80, 0.75), (100, 0.25)], nose=0.4, gill=(68.5, 0.02, 0.22), top=('d', 0.15, 0.5), under=('w', -0.1, -0.5))
f.stripe('s', [(2, 0.05), (70, 0.1)], 0.13).eye(73.6, 68, 1.3).mouth(26, 0.0, 0.0, half=0.16)
soft_pairs(f, 6, 4, pec_at=(66, 100), pel_at=(38, 158)).dorsal(22, 4, [5.5, 4, 2.4, 1.6], rays=12, lean=(25, 50)).anal(24, 4, [6, 4.2, 2.4, 1.6], rays=13, lean=(25, 50)).tail(11, 'deep', root=1.1)
add('garfish', f)

f = carpish(0.88, 26, 9.4, {'b': '#a98f5c', 'd': '#6a5a36', 'w': '#f6efdc', 'f': '#8c7a4e', 'g': '#c0ad7c', 'y': '#e0c070', 's': '#5e4a2c', 'q': '#fbf4e0'}, p=2.8, hump=64, up=0.5, snout=0.155, head=0.32, scales=0.05, eye=3.4, mouth=(8.5, -0.3, 0.12))
f.dapple('s', 4.2, over=0.63, seed=6, where=(2, 90, 0.05, 1.01)).side_line('q', y=0.12, a=3, b=74, up=0.35, half=0.5)
f.tube('b', [(93, -5.6, 0), (92, -8.4, 0), (90, -9.6, 0)], [0.5, 0.4, 0.2], sides=5)
soft_pairs(f, 11, 8, pel_at=(72, 158)).dorsal(66, 53, [9, 12, 6], rays=10).dorsal(51, 33, [8, 10, 5], rays=12).dorsal(31, 15, [6, 7.5, 4], rays=11).anal(48, 31, [7, 8, 4.5], rays=12).anal(29, 14, [5.5, 6.5, 4], rays=10).tail(15, 'square', root=2.6)
add('cod', f)

# --- on the bottom -----------------------------------------------------------------------------------

def goby(blocks, colours, D, W, eye=5.4, lips='q', **more):
    """A big blunt head with high eyes, two fins along the back, fans at the sides."""
    f = Fish(blocks, colours)
    f.body([(0, 0.17 * D), (12, 0.19 * D), (40, 0.36 * D), (64, 0.5 * D), (80, 0.52 * D), (90, 0.42 * D), (97, 0.26 * D), (100, 0.16 * D)], [(0, 0.17 * D), (12, 0.18 * D), (40, 0.34 * D), (64, 0.44 * D), (80, 0.42 * D), (90, 0.34 * D), (97, 0.24 * D), (100, 0.16 * D)],
           [(0, 0.2 * W), (12, 0.3 * W), (40, 0.62 * W), (64, 0.9 * W), (80, W), (90, 0.94 * W), (97, 0.7 * W), (100, 0.48 * W)], nose=3.4, gill=(74, 0.045, 0.9), **more)
    f.eye(88, 40, eye, bulge=0.75).mouth(8, -0.2, 0.05, half=0.75, key=lips)
    return f


f = goby(0.46, {'b': '#bfa46c', 'd': '#7c6640', 'w': '#f4ead0', 'f': '#b0935c', 'g': '#ecd9a8', 'y': '#f0b440', 's': '#5c4a2e', 'q': '#8a5a4a', 'o': '#4fa8c0'}, 24, 10, scales=0.12)
f.dapple('s', 6.5, over=0.56, long=1.3, seed=8, where=(2, 90, -0.2, 1.01)).dots('o', 14, (0.7, 1.0), seed=5, where=(8, 92, -0.4, 0.5))
f.pair(70, 108, [12, 18, 18, 12], out=58, drop=12, open=78, turn=20, root=4, rays=10, bars=[('s', 0.4, 0.5), ('s', 0.7, 0.78)]).pair(66, 160, [8, 10, 7], out=24, drop=55, open=50, root=2)
f.dorsal(66, 49, [10, 13, 10, 5], rays=8, notch=0.25, bars=[('s', 0.4, 0.55)]).dorsal(45, 16, [11, 12, 11, 7], rays=14, bars=[('s', 0.4, 0.52)]).anal(42, 17, [7, 8.5, 6], rays=12).tail(21, 'round', root=3.8, bars=[('s', 0.4, 0.5), ('s', 0.7, 0.78)])
add('expeditions:tide_goby', f)

f = goby(0.52, {'b': '#84985e', 'd': '#50623a', 'w': '#eef0d0', 'f': '#e07c4a', 'g': '#ffc08a', 'y': '#f4c84a', 's': '#33472e', 'q': '#c05a48', 'h': '#d9583e'}, 25, 9, eye=5.2)
f.band('s', 8, 2.8, count=8, step=9, taper=0.45, wave=0.9, waves=0.4, where=(2, 82, -0.45, 1.01)).dots('w', 18, (0.5, 0.9), seed=14, where=(8, 92, -0.3, 0.8))
f.pair(70, 112, [11, 17, 17, 12], out=58, drop=14, open=74, turn=20, root=4, rays=10).pair(74, 162, [8, 9], out=20, drop=62, open=16, root=1, rays=3)
f.dorsal(74, 6, [11, 12, 11, 9, 11, 11, 9, 6], rays=26, notch=0.16, lean=(12, 45), edge=('g', 0.6, 1)).anal(48, 7, [6, 8, 8, 5], rays=18).tail(18, 'round', root=4)
# brows, always a little cross
f.tube('h', [(87, 13.8, 3.6), (88.5, 18.5, 5), (86, 22, 6)], [0.7, 0.5, 0.3], mirror=True, sides=5).tube('h', [(87.6, 14.4, 3.4), (90.5, 18, 4), (91, 20, 5)], [0.55, 0.4, 0.25], mirror=True, sides=5)
add('expeditions:rock_blenny', f)

f = carpish(0.57, 27, 8.4, {'b': '#f6d2cc', 'd': '#eab4ae', 'w': '#fff4f0', 'f': '#f2bcb6', 'g': '#ffeae6', 's': '#f8e2de', 'q': '#e2948e', 'm': '#c4807a'}, p=4.4, hump=64, snout=0.17, head=0.36, scales=0.09, eye=0.01, mouth=(7, -0.25, 0.1), gloss={'b': 0.6, 'd': 0.6})
f.eyes = []
# where eyes were, smooth skin; a row of pores feels the way
f.patch('q', (87.5, 0.42), (1.5, 0.11)).line('q', [(6, 0.02), (40, 0.04), (76, 0.2)], 0.3)
for i in range(5):
    f.patch('q', (80 + i * 3, -0.12 + 0.06 * i), (0.55, 0.05))
soft_pairs(f, 16, 12).dorsal(56, 38, [11, 14, 11, 7], rays=11).anal(32, 16, [10, 12, 7], rays=10).tail(24, 'fork', root=4.2)
f.whisker(98, -3, 1.4, 7, out=0.6, drop=0.4, back=0.1, r=0.36, key='q')
add('expeditions:cave_blindfish', f)

f = Fish(0.88, {'b': '#e8804c', 'd': '#b04a30', 'w': '#fdf0e2', 'f': '#e4603e', 'g': '#f49a6a', 'y': '#f2cf7c', 'p': '#2c63c4', 'q': '#4fd0dc', 'k': '#16264a', 'h': '#f0b08a'})
f.body([(0, 2.2), (12, 2.6), (38, 6), (62, 9.4), (76, 10.6), (85, 9.4), (94, 5), (100, 2)], [(0, 2.2), (12, 2.4), (38, 4.8), (62, 6.6), (76, 6.6), (88, 5), (96, 3.2), (100, 1.9)],
       [(0, 1.3), (12, 2), (38, 5), (62, 8), (76, 9.2), (86, 8.2), (95, 5), (100, 3.2)], nose=2, gill=(71, 0.05, 0.9), scales=0.08, square=[(0, 2), (70, 2.1), (82, 2.6), (100, 2.4)])
f.eye(82.5, 38, 3, bulge=0.6).mouth(9, -0.35, 0.05).side_line('d', y=0.15, a=4, b=70)
# the wings: blue, edged with light, spots near the body
f.pair(67, 104, [20, 27, 30, 28, 22], out=66, drop=2, open=88, turn=72, root=5, rays=13, key='p', edge=('q', 0.72, 1), bars=[('q', 0.34, 0.4), ('k', 0.44, 0.6)], notch=0.1)
for i, (x, n) in enumerate(((76, 9), (74.4, 11), (72.8, 12))):
    f.tube('h', [(x, -5.6, 4), (x + 3, -8.4, 7.2 + i), (x + 1.5 - i * 1.5, -8 - n * 0.42, 9 + i * 1.6)], [0.75, 0.6, 0.35], mirror=True, sides=5)
f.pair(65, 158, [8, 11, 9], out=30, drop=45, open=46, root=2, rays=6).dorsal(62, 47, [10, 14, 9, 4], rays=9, notch=0.25, lean=(14, 40)).dorsal(44, 12, [7, 8, 7, 5], rays=16).anal(42, 11, [6, 7, 6, 4], rays=15).tail(19, 'notch', root=2.1)
add('tub_gurnard', f)


def flatfish(blocks, colours, wide, thick, spots):
    """It lies on its side: both eyes above, fins all round."""
    f = Fish(blocks, colours)
    f.body([(0, 1.2), (12, 0.28 * thick), (35, 0.8 * thick), (60, thick), (80, 0.92 * thick), (92, 0.7 * thick), (100, 1.8)], [(0, 1), (12, 1), (60, 1.6), (92, 1.4), (100, 1.1)],
           [(0, 0.17 * wide), (6, 0.19 * wide), (18, 0.48 * wide), (38, 0.88 * wide), (56, wide), (72, 0.93 * wide), (86, 0.6 * wide), (95, 0.3 * wide), (100, 0.15 * wide)],
           nose=2, square=1.8, flat=True, top=None, under=('w', -0.05, -0.3), scales=0.11)
    spots(f)
    f.fringe(88, 7, [2.5, 7, 9.5, 10.5, 10, 7.5, 4], rays=30, notch=0.12, lean=(5, 45), bars=[('s', 0.35, 0.44)])
    f.tail(21, 'round', root=0.15 * wide, flat=True, bars=[('s', 0.4, 0.5), ('s', 0.72, 0.8)])
    f.eye(87, -22, 3.1, both=False, bulge=1.0, rim='d').eye(82, 36, 3.1, both=False, bulge=1.0, rim='d')
    f.line('d', [(8, 0.02), (55, 0.04), (72, 0.2), (80, 0.12)], 0.4).line('m', [(90, -0.55), (97, -0.35), (140, -0.1)], 0.45)
    # the upper of its side fins lies along it, its tips up a little
    return f.pair(71, 14, [7, 11, 9, 6], out=16, drop=-9, open=50, turn=78, root=2.4, rays=7, one=True)


def plaice(f):
    f.dapple('s', 7, over=0.62, seed=4).dots('o', 17, (1.0, 1.7), ring='d', seed=9, where=(12, 84, -0.75, 0.75))


add('flounder', flatfish(0.6, {'b': '#ab9266', 'd': '#7a6442', 'w': '#fbf6ec', 'f': '#a58c60', 'g': '#d9c396', 'y': '#f0c24c', 's': '#84704a', 'o': '#ee8a36'}, 29, 8.5, plaice))
add('expeditions:fog_flounder', flatfish(0.6, {'b': '#a7a29c', 'd': '#77736e', 'w': '#fafafa', 'f': '#a09c98', 'g': '#dcdcdc', 'y': '#f2dc8c', 's': '#85827e', 'o': '#e6ecee'}, 25, 9.5,
    lambda f: f.dapple('s', 9, over=0.55, long=1.4, seed=11).dots('o', 26, (0.7, 1.5), seed=13, where=(10, 90, -0.8, 0.8))))

f = Fish(0.5, {'b': '#5d8198', 'd': '#3d6078', 'w': '#f8f8f4', 'g': '#8fb4c4', 'y': '#f0cf5c', 's': '#7fd4dc', 'k': '#25405a', 'f': '#48697f'}, gloss={'b': 0.5, 'd': 0.5})
f.body([(0, 1.6), (12, 5), (32, 10), (55, 13), (74, 12), (88, 7), (96, 3), (100, 1.4)], [(0, 1.2), (20, 3), (55, 3.6), (88, 2.6), (100, 1.1)],
       [(0, 3), (8, 12), (22, 34), (38, 54), (50, 65), (57, 66), (66, 54), (78, 36), (90, 17), (97, 6.5), (100, 2.4)], nose=2, square=[(0, 1.3), (30, 0.92), (60, 0.88), (90, 1.15), (100, 1.5)], flat=True, top=None, under=('w', -0.02, -0.12))
f.stripe('d', [(4, 0), (92, 0)], [(4, 0.3), (30, 0.2), (55, 0.13), (80, 0.24), (92, 0.3)])
for a, b, r in ((58, 0.45, 4.6), (58, -0.45, 4.6), (36, 0.4, 3.4), (36, -0.4, 3.4)):
    f.patch('k', (a, b), (r, r / (66 if a > 50 else 52)))
    f.patch('s', (a, b), (r * 0.62, r * 0.62 / (66 if a > 50 else 52)))
f.dots('s', 34, (0.8, 1.5), seed=5, where=(14, 88, -0.86, 0.86))
f.eye(83, -34, 3.0, both=False, bulge=1.1, rim='d').eye(83, 34, 3.0, both=False, bulge=1.1, rim='d')
f.pair(9, 92, [9, 15, 12], out=24, drop=0, open=56, turn=90, root=6, key='f', rays=7)
# the whip, with its spine
f.tube('dddf', [(6, 2, 0), (-22, 2.6, 0), (-52, 1.6, 2), (-82, 1.4, -2), (-108, 1.2, 1)], [2.6, 1.8, 1.2, 0.8, 0.3], sides=7).tube('w', [(-26, 3.6, 0), (-36, 5.4, 0), (-44, 5.6, 0)], [0.9, 0.7, 0.15], sides=5)
add('ray', f)

# --- of the reef -------------------------------------------------------------------------------------

f = carpish(0.41, 46, 10.5, {'b': '#ff7a1c', 'd': '#e2560e', 'w': '#ffa348', 'f': '#ff8a26', 'g': '#26202c', 'y': '#f2a040', 's': '#fffdf6', 'k': '#26202c'}, hump=60, p=8, head=0.36, snout=0.145, scales=0.1, eye=5.2, eye_at=(88, 66), mouth=(4, -0.1, 0.08), close=1.35)
for at, half, bow in ((75, 4.4, -3.5), (43, 4.6, 5), (6, 3.4, 0)):
    f.band('k', at, half + 1.9, bow=bow).band('s', at, half, bow=bow)
rim = ('g', 0.7, 0.86)
soft_pairs(f, 20, 14, pel_at=(64, 160), edge=rim).dorsal(68, 20, [8, 11, 10, 9, 14, 15, 9], rays=18, notch=0.16, lean=(14, 45), edge=rim).anal(34, 17, [10, 14, 9], rays=9, edge=rim).tail(23, 'round', root=7.2, edge=rim)
add('clownfish', f)

f = carpish(0.76, 47, 7, {'b': '#2361ea', 'd': '#1c50d0', 'w': '#2f78f6', 'f': '#ffd21e', 'g': '#ffe772', 'y': '#8a5a2a', 'k': '#15183a', 't': '#1c50d0'}, hump=56, p=5.4, up=0.53, head=0.31, snout=0.11, scales=0.06, gill=(77, 0.04, 0.6), eye=3.7, eye_at=(88, 60), mouth=(3.5, -0.1, 0.05))
# the painter's palette
f.stripe('k', [(4, 0.3), (18, 0.42), (40, 0.62), (62, 0.66), (80, 0.62), (90, 0.45)], [(4, 0.36), (18, 0.36), (40, 0.24), (62, 0.2), (80, 0.18), (90, 0.12)])
f.stripe('k', [(20, 0.1), (42, 0.0), (60, 0.12), (74, 0.42)], [(20, 0.22), (42, 0.16), (60, 0.17), (74, 0.2)]).stripe('f', [(-9, 0), (14, 0)], [(-9, 1.6), (0, 1.4), (5, 0.6), (14, 0.04)])
soft_pairs(f, 15, 10, pel_at=(68, 160), key='t', edge=('f', 0.55, 1)).dorsal(74, 9, [4, 7, 8, 8, 8, 7.5, 5], rays=24, notch=0.08, key='t', edge=('k', 0.7, 0.9)).anal(56, 9, [5, 7, 7, 7, 5], rays=20, notch=0.08, key='t', edge=('k', 0.7, 0.9)).tail(24, 'notch', root=5, spread=(-36, 36))
f.tube('f', [(7, 0, 0.9), (10, 0, 2.6), (13.5, 0, 2.9)], [0.7, 0.6, 0.15], mirror=True, sides=5)
add('blue_tang', f)

f = carpish(0.67, 38, 10.5, {'b': '#fdeedd', 'd': '#fbe4cf', 'w': '#fff8f0', 'f': '#c2452e', 'g': '#fbe6d4', 's': '#a83222', 'q': '#d9694a', 'y': '#e85a34'}, hump=64, p=5.6, head=0.36, snout=0.16, scales=0, eye=4, mouth=(8, -0.1, 0.15), top=None, under=None, close=1.3)
f.band('q', 6, 3.3, count=8, step=9, lean=-0.12, wave=0.5, waves=0.3).band('s', 6, 2.3, count=8, step=9, lean=-0.12, wave=0.5, waves=0.3).band('s', 88, 1.7, bow=-2, where=(80, 110, -0.95, 1.01)).band('q', 94.5, 1.0, bow=-2, where=(80, 110, -0.2, 1.01))
stripes = [('g', 0.2, 0.32), ('g', 0.45, 0.57), ('g', 0.7, 0.82)]
# free spines like quills, wings of single rays
f.dorsal(72, 36, [18, 27, 30, 29, 25, 17], rays=11, notch=0.78, lean=(4, 48), bars=stripes, edge=None, curl=0.2).dorsal(32, 14, [13, 15, 9], rays=9, bars=stripes, edge=None)
f.pair(70, 102, [20, 33, 38, 38, 32], out=62, drop=4, open=112, turn=38, root=6, rays=11, notch=0.62, bars=stripes, edge=None, curl=0.22)
f.pair(64, 158, [12, 17, 13], out=34, drop=40, open=50, root=2.4, rays=6, bars=stripes, edge=None, notch=0.2).anal(30, 16, [11, 14, 8], rays=8, bars=stripes, edge=None).tail(24, 'round', root=5, bars=stripes, edge=None)
f.tube('s', [(88, 11, 3.4), (89.5, 16, 4.6), (87.5, 19, 5)], [0.8, 0.6, 0.2], mirror=True, sides=5).whisker(97, -4, 2, 5, r=0.6, key='s')
add('lionfish', f)

f = Fish(0.68, {'b': '#b0a050', 'd': '#77703a', 'w': '#ddd094', 'f': '#8c8248', 'g': '#c4b878', 'y': '#e8cc60', 's': '#85793c', 'k': '#26262a', 'q': '#f4e8b4'}, gloss={'b': 0.55})
f.body([(0, 4), (8, 5), (24, 21), (44, 31), (60, 32), (76, 25), (88, 15), (95, 8), (100, 4)], [(0, 4), (8, 5), (24, 20), (44, 29), (60, 30), (76, 24), (88, 14), (95, 8.5), (100, 4.4)],
       [(0, 1.1), (10, 1.8), (30, 5), (55, 6.4), (76, 6.6), (90, 5), (100, 2.8)], line=[(0, 0), (80, 0), (100, 3)], nose=2.4, gill=(74, 0.035, 0.8), scales=0.05, close=1.3)
for i, v in enumerate((0.78, 0.5, 0.22, -0.3, -0.62)):
    f.stripe('s', [(14, v * 0.8), (40, v), (74, v * 0.92)], [(14, 0.05), (40, 0.065), (74, 0.03)])
f.patch('q', (47, 0.0), (9, 0.3)).patch('k', (47, 0.0), (7, 0.235)).eye(86.5, 52, 4).line('m', [(89, -0.75), (94, -0.3), (110, 0.1), (180, 0.2)], 0.6)
soft_pairs(f, 12, 16, pec_at=(68, 104), pel_at=(68, 164))
# long threads from the first fin
f.dorsal(70, 42, [26, 38, 42, 40, 32, 18], rays=9, notch=0.55, lean=(18, 62), curl=0.4).dorsal(40, 11, [8, 9, 8, 6], rays=18).anal(56, 44, [8, 9, 7], rays=5, notch=0.4).anal(42, 11, [8, 9, 8, 6], rays=18).tail(25, 'round', root=3.8)
add('john_dory', f)

# --- of their own shape ------------------------------------------------------------------------------

f = Fish(0.52, {'b': '#e6c45c', 'd': '#a8813a', 'w': '#fffaf0', 'f': '#eab64a', 'g': '#ffe49a', 'y': '#58b8c0', 's': '#6b4f2a', 'q': '#fff6da', 'm': '#f6eeda'})
back = [(0, 6), (9, 8), (22, 22), (40, 32), (56, 34), (72, 32), (86, 25.5), (95, 17), (100, 10)]
belly = [(0, 6), (9, 9), (22, 28), (40, 41), (56, 44), (72, 40), (86, 30), (95, 19), (100, 11)]
wide = [(0, 4), (9, 7), (22, 22), (40, 34), (56, 37), (72, 35.5), (86, 30), (95, 21), (100, 13)]
f.body(back, belly, wide, nose=5, under=('w', 0.08, -0.22), scales=0)
f.dapple('s', 10, over=0.58, seed=5, where=(6, 92, 0.0, 1.01)).dots('s', 14, (1.3, 2.4), seed=3, where=(8, 90, 0.12, 0.6))
# short soft quills all over
for i in range(74):
    t = (i + 0.5) / 74
    s, deg = 0.14 + 0.7 * t, ((i * 137.508) % 360) - 180
    a = math.radians(deg)
    from_ = s * 100
    y, z = value(back if math.cos(a) > 0 else belly, from_) * math.cos(a), value(wide, from_) * math.sin(a)
    f.tube('q', [(from_, y * 0.95, z * 0.95), (from_ - 1.6, y * 1.11, z * 1.11)], [1.25, 0.2], sides=4, steps=1)
f.eye(82, 58, 8, bulge=0.6, open=0.6).pair(62, 98, [14, 21, 21, 15], out=60, drop=6, open=80, turn=15, root=8, rays=9)
f.dorsal(20, 10, [13, 17, 12], rays=8, lean=(30, 48)).anal(20, 11, [12, 15, 10], rays=7, lean=(30, 48)).tail(28, 'round', root=6, rays=11)
f.hull('m', (102, -1, 0), (109, -1, 0), 6, 5, full=2.6)
f.tube('s', [(108.6, -1, -3.6), (109.2, -1, 0), (108.6, -1, 3.6)], [0.7], sides=5)
add('pufferfish', f)

f = Fish(0.76, {'b': '#9fb0bc', 'd': '#5b6e80', 'w': '#eef2f2', 'f': '#62768a', 'g': '#90a4b4', 'y': '#d4dce0', 's': '#cfdae0', 'm': '#5a5f6c'})
f.body([(0, 32), (6, 36), (22, 41), (42, 41), (62, 37), (78, 29), (90, 19), (96, 12.5), (100, 8)], [(0, 32), (6, 35), (22, 40), (42, 40), (62, 36), (78, 28), (90, 19), (96, 13), (100, 8.5)],
       [(0, 2.4), (8, 5), (25, 10), (45, 13), (65, 13), (82, 10.5), (93, 7), (100, 4)], nose=3, scales=0, top=('d', 0.15, 0.95))
f.dapple('s', 9, over=0.6, long=1.2, seed=3, where=(4, 96, -0.75, 0.75)).eye(82, 62, 3.6).pair(62, 90, [12, 17, 17, 13], out=50, drop=-14, open=80, turn=12, root=6, rays=9)
f.patch('m', (68, -0.02), (1.2, 0.1))
# the two tall fins, and the frill in place of a tail
f.dorsal(32, 7, [24, 42, 36, 22], rays=13, notch=0.02, lean=(20, 32), curl=0.2).anal(32, 7, [24, 41, 35, 22], rays=13, notch=0.02, lean=(20, 32), curl=0.2)
f.tail(13, [0.7, 1, 0.8, 1, 0.82, 1, 0.8, 1, 0.7], root=31, spread=(-24, 24), rays=17, notch=0.12)
f.hull('w', (100, -0.2, 0), (106, -0.2, 0), 4.6, 5, full=2.4).tube('m', [(105.4, -0.4, -2.6), (106.2, -0.4, 0), (105.4, -0.4, 2.6)], [0.6], sides=5)
add('ocean_sunfish', f)

f = Fish(0.62, {'b': '#8fb4a2', 'd': '#3f7078', 'w': '#ee4a36', 'f': '#c2ccb0', 'g': '#eef0dc', 'y': '#36cfe6', 's': '#4a7a78', 'q': '#c6d8cc', 't': '#e8ecd8'}, gloss={'b': 0.6, 'q': 0.65})
f.body([(0, 1.7), (12, 1.8), (30, 5.6), (52, 10.6), (66, 11.6), (78, 10), (88, 7), (96, 3.6), (100, 1.9)], [(0, 1.7), (12, 1.7), (30, 5), (52, 9), (66, 10), (78, 9), (88, 6.6), (96, 3.8), (100, 2)],
       [(0, 1.6), (12, 1.8), (30, 3.6), (52, 6), (66, 6.8), (78, 6.4), (90, 4.6), (100, 2)], nose=1.8, gill=(75, 0.045, 0.8), under=('w', 0.05, -0.35))
f.band('q', 12, 1.35, count=13, step=4.8, where=(6, 74, -0.32, 0.45)).eye(88, 66, 4.4).mouth(5, 0.1, 0.25)
# three spines, each by itself, and one below on either side
for x, n in ((62, 10), (47, 10.5), (33, 5.5)):
    f.dorsal(x, x - 5.5, [n, n * 0.24], rays=3, notch=0.55, lean=(18, 40), key='t', edge=None, curl=0.05)
f.pair(56, 150, [11, 3], out=52, drop=28, open=18, turn=30, root=2.4, key='t', edge=None, rays=3, notch=0.5)
f.pair(70, 104, [11, 14, 14, 11], out=54, drop=10, open=62, turn=12, root=3.4, rays=8).dorsal(29, 11, [8, 6.5, 3.5], rays=10).anal(27, 11, [7, 6, 3], rays=9).tail(17, 'square', root=1.9, spread=(-32, 32), rays=11)
add('stickleback', f)


# the seahorse stands upright: a belly of rings, a tail rolled up, a crown, a long snout (hulls and tubes on a stub of a body)
f = Fish(0.9, {'b': '#e09a3c', 'd': '#a8642a', 'w': '#f8dc94', 'f': '#f4d490', 'g': '#fff4cc', 's': '#c97f30'}, gloss={'b': 0.4})
f.body([(0, 1)], [(0, 1)], [(0, 1)], nose=1, top=None, under=None, long=4, at=(0, 52))
ring = [(i / 11, 0.75) for i in range(1, 11)]
f.hull('b', (-1.5, 33, 0), (3.5, 71, 0), 6.4, 9.6, 5.6, full=2.3, fat=0.52, square=2.5, rings=ring)
f.hull('w', (3.2, 38, 0), (6.4, 66, 0), 4.9, 5.6, 4.6, full=2.4, fat=0.5, rings=[(i / 8, 0.6) for i in range(1, 8)])
curl, turns = [], 26
for i in range(turns + 1):
    a = i / turns
    if a < 0.42:
        t = a / 0.42
        curl.append((-1.5 - 5.4 * math.sin(t * math.pi * 0.62), 36 - 27 * t, 0))
    else:
        t = (a - 0.42) / 0.58
        ang = math.pi * 1.06 + t * math.pi * 2.15
        r = 7.6 * (1 - 0.72 * t)
        curl.append((2.6 + r * math.cos(ang) - 0.4 * t, 8.4 + r * math.sin(ang) + 0.4 * t, 0))
f.tube('bs', curl, [4.8, 4.0, 3.2, 2.5, 1.9, 1.4, 1.0], sides=8, steps=2)
f.tube('bs', [(2, 67, 0), (3.2, 72, 0), (3.4, 77, 0), (4.6, 82, 0)], [5, 4.2, 3.9, 4.4], sides=9, steps=2)
f.hull('b', (-2.5, 84, 0), (12.5, 82.4, 0), 5, 5.6, full=2.3, fat=0.45)
f.tube('b', [(10, 82, 0), (17, 80.4, 0), (24, 79, 0)], [3, 1.9, 1.7], sides=8).hull('w', (22.4, 79.3, 0), (26, 78.6, 0), 2.1, 2.3, full=2.8)
for x, y, dx, n in ((1.5, 88, -2.6, 7), (4, 88.6, -0.4, 8.5), (6.4, 88, 1.6, 6.5)):
    f.tube('d', [(x, y - 2, 0), (x + dx * 0.5, y + n * 0.5, 0), (x + dx, y + n, 0)], [1.5, 0.9, 0.3], sides=5)
for y in (44, 52, 60, 68):
    f.tube('d', [(-5.6 if y < 66 else -3, y, 0), (-9.4 if y < 66 else -6.4, y + 1, 0)], [1.3, 0.2], sides=5, steps=1)
f.hull('w', (6.6, 83.4, 3.6), (10.8, 83.2, 3.6), 1.6, 2.2, mirror=True, full=2.4).hull('e', (7.3, 83.4, 4.5), (10.1, 83.2, 4.5), 1.1, 1.5, mirror=True, full=2.2, spots=[('i', 0.66, 40, 0.42)])
f.tube('d', [(3, 80, 3.6), (2, 78, 3.8), (1.2, 75.6, 3.2)], [0.5], mirror=True, sides=4)
add('seahorse', f)


def arms(f, count, root, long, r, high, start):
    """Arms round (0, 0): out over the ground, their tips rolled up, suckers two and two along the side that shows."""
    for i in range(count):
        a = start + i * 2 * math.pi / count
        turn = (0.75, -0.6, 0.5, -0.8)[i % 4]
        points = []
        for k in range(9):
            t = k / 8
            far = root + long * (t if t < 0.8 else 0.8 + (t - 0.8) * 0.35)
            w = a + turn * t * t
            lift = high * (1 - t) ** 2.2 + r[-1] + (0 if t < 0.74 else (t - 0.74) * (46 if i % 2 else 26))
            points.append((math.cos(w) * far, lift, math.sin(w) * far))
        f.tube('b', points, r, sides=8, steps=2)
        for k in range(2, 8):
            t = k / 8
            p, q = points[k], points[k + 1]
            w = r[0] * (1 - t) ** 0.8 + r[-1]
            d = math.hypot(q[0] - p[0], q[2] - p[2]) or 1
            side = 1 if turn > 0 else -1
            nx, nz = -(q[2] - p[2]) / d * side, (q[0] - p[0]) / d * side
            for dy, out in ((0.3, 0.9), (-0.32, 0.9)):
                c = [p[0] + nx * w * out, p[1] + dy * w, p[2] + nz * w * out]
                r1 = max(0.8, w * 0.25)
                f.tube('w', [tuple(c[j] - (nx, 0, nz)[j] * r1 * k1 for j in range(3)) for k1 in (1.4, 0.55)], r1, sides=6, steps=1)


f = Fish(0.5, {'b': '#e8664c', 'd': '#b83c36', 'w': '#ffd8c6', 's': '#cc4a3e', 'y': '#ffd75a', 'q': '#f58f74'}, gloss={'b': 0.5, 'w': 0.3})
# the bag of its body leans back over the arms
f.body([(0, 9), (10, 16), (30, 23), (54, 26), (76, 22), (92, 17), (100, 14)], [(0, 9), (10, 16), (30, 23), (54, 25), (76, 21), (92, 17), (100, 14)], [(0, 9), (10, 17), (30, 25), (54, 28), (76, 24), (92, 19), (100, 16)], nose=8, top=('d', 0.3, 1.1), under=('q', -0.3, -0.9), at=(-50, 56), long=74, line=[(0, 10), (55, 5), (100, -14)])
f.dapple('s', 10, over=0.62, seed=9, where=(8, 110, -0.6, 1.01)).dots('q', 26, (1.0, 2.0), seed=4, where=(12, 96, -0.3, 0.95))
f.hull('b', (-8, 30, 0), (32, 27, 0), 19, 17, 20, full=2.5, fat=0.5)
f.hull('b', (4, 54, 13), (24, 54, 13), 8, 10, mirror=True, full=2.2)
f.hull('y', (9, 56, 17.6), (22, 56, 17.6), 5, 6.4, mirror=True, full=2.2).hull('e', (10.6, 56, 20.8), (20.8, 56, 20.8), 2.6, 2.3, mirror=True, full=2.6, spots=[('i', 0.68, 40, 1.3)])
f.hull('q', (15, 24, 17), (26, 21, 19), 3.4, 3.4, mirror=True, full=2.6)
arms(f, 8, 10, 74, [9.5, 8.2, 6, 3.8, 1.8], 17, 0.39)
add('octopus', f)

f = Fish(0.52, {'b': '#f4b9ae', 'd': '#d9695a', 'w': '#fff0ea', 'f': '#f6c8be', 'g': '#fff4f0', 's': '#c8503e', 'y': '#e8f0f2', 'q': '#f09a8c'}, gloss={'b': 0.6, 'w': 0.5})
f.body([(0, 1.2), (12, 5), (30, 9), (55, 11.4), (80, 11.8), (95, 10.8), (100, 9.6)], [(0, 1.2), (12, 5), (30, 9), (55, 11.4), (80, 11.6), (95, 10.6), (100, 9.4)], [(0, 1.2), (12, 5), (30, 9), (55, 11.6), (80, 12), (95, 11), (100, 9.8)], nose=2.4, top=('d', 0.1, 1.1), under=('w', -0.2, -0.9))
f.dots('s', 60, (0.6, 1.5), seed=6, where=(6, 98, -0.5, 1))
f.fringe(46, 1, [1, 14, 23, 25, 18, 5], rays=17, notch=0.02, lean=(0, 30), curl=0.05)
f.hull('b', (98, -0.4, 0), (124, -0.4, 0), 9.2, 8.6, full=3, spots=[('s', 0.35, 20, 1.2), ('s', 0.6, 38, 0.9), ('s', 0.5, 5, 1.0)])
f.hull('y', (105, 0.8, 7.2), (118, 0.8, 7.2), 4, 5.6, mirror=True, full=2.2).hull('e', (107.4, 0.8, 9.6), (116.6, 0.8, 9.6), 2.2, 4, mirror=True, full=2.2, spots=[('i', 0.68, 46, 1.2)])
for i in range(8):
    a = math.pi * (i + 0.5) / 4
    y, z = math.sin(a), math.cos(a)
    long = 36 + 5 * (i % 3)
    f.tube('bq', [(119, 4.6 * y - 0.4, 5 * z), (131, 6.6 * y - 0.4, 7.4 * z), (119 + long * 0.7, 5.4 * y - 1, 8.4 * z), (119 + long, 7.6 * y - 0.6, 11 * z)], [3.0, 2.5, 1.7, 0.5], sides=6)
# the two long ones, with clubs
f.tube('b', [(119, -0.6, 3), (142, -1.4, 5.4), (166, 0.2, 8.6), (180, 2, 8)], [1.5, 1.1, 1.0, 1.2], mirror=True, sides=6).hull('q', (176, 1.8, 8.2), (194, 3.4, 6.6), 2.2, 3.2, mirror=True, full=2.4)
add('squid', f)

__all__ = ['ROSTER']
