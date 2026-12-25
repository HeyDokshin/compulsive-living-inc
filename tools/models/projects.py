#!/usr/bin/env python3
"""
What the community projects put on the island, made of boards and turned brass (tools/models/made.py).
Writes its models into content/projects/models.json5. Run: python3 tools/models/projects.py
"""
import os

from made import board, group, hoop, model, panel, part, put, ring, rod, turned

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def telescope():
    # a tripod: two rails hold the lower leg between them, a brass collar clamps it, a brass spike stands on the deck
    foot, top = (5.6, .9, 0), (1.5, 14, 0)
    at = lambda t, z=0: (foot[0] + (top[0] - foot[0]) * t, foot[1] + (top[1] - foot[1]) * t, z)
    down = (foot[0] - top[0], foot[1] - top[1], 0)
    leg = ring(group(
        board('w', at(0), at(.62), (.95, .8), end=(.95, .8)),
        board('w', at(.4, .82), at(1, .72), (.55, 1.05)),
        board('w', at(.4, -.82), at(1, -.72), (.55, 1.05)),
        board('m', at(.42), at(.48), (2.5, 1.35), edge=.12, uneven=0),
        turned('m', at(.45, 1.2), ((.42, 0), (.5, .35), (.3, .7), (0, .75)), along=(0, 0, 1), sides=7, edge=0),
        turned('m', at(.07), ((.62, 0), (.62, .5), (.45, 1.1), (.12, 1.75), (0, 1.8)), along=down, edge=.1, sides=8),
        turn=(0, 45, 0)), 3)
    tray = [
        turned('w', (0, 6.3, 0), ((2.3, 0), (2.5, .25), (2.5, .75), (2.15, .75), (2.1, .5)), edge=.12),
        group(ring(board('m', (2.1, 6.5, 0), (3.75, 6.5, 0), (.5, .22), uneven=0, edge=.06), 3), turn=(0, 45, 0)),
    ]
    head = [
        turned('w', (0, 13.1, 0), ((1.2, 0), (2, .5), (2, 1.5), (1.3, 2)), edge=.2),
        turned('m', (0, 15.05, 0), ((1.35, 0), (1.35, .35), (.75, .5), (.75, 1.2)), edge=.12),
        turned('m', (0, 13.75, 0), ((2.08, 0), (2.08, .4)), edge=.12),
    ]
    # the fork turns on the head, the tube tips in the fork
    fork = [
        turned('m', (0, 0, 0), ((1.5, 0), (1.5, .55), (1.1, .8)), edge=.15),
        board('m', (0, .75, -2.5), (0, .75, 2.5), (1.5, .55), uneven=0, edge=.16),
        *[panel('m', (0, .5, z), outline=((-.75, 0), (.75, 0), (.62, 2.1), (.62, 2.5), (.35, 3), (-.35, 3), (-.62, 2.5), (-.62, 2.1)), thick=.42, edge=.12) for z in (-2.42, 2.42)],
        turned('m', (0, 2.9, 2.6), ((.35, 0), (.35, .3), (.8, .4), (.8, .8), (.5, 1)), along=(0, 0, 1), ribs=(8, .12), edge=.1, sides=16),
        turned('m', (0, 2.9, -2.6), ((.35, 0), (.5, .15), (.3, .4)), along=(0, 0, -1), edge=.1, sides=10),
    ]
    x = (1, 0, 0)
    back = (-1, 0, 0)
    band = lambda at, r, w=.55: turned('m', (at, 0, 0), ((r - .15, -.12), (r, 0), (r, w), (r - .15, w + .12)), along=x, edge=.12)
    barrel = [
        turned('b', (-6.6, 0, 0), ((1.62, 0), (1.72, .2), (1.72, 11.4)), along=x, edge=.15),
        turned('l', (-3.4, 0, 0), ((1.76, 0), (1.86, .12), (1.86, 2.3), (1.76, 2.42)), along=x, edge=.1),
        band(-6.7, 1.92, .7), band(-3.95, 1.92, .5), band(-1, 1.92, .5), band(4.3, 2.12, .6),
        # the dew shield, open in front, and the lens deep in it
        turned('b', (4.9, 0, 0), ((1.95, 0), (2.08, .25), (2.2, 3.9), (1.95, 3.9), (1.85, .7), (0, .7)), along=x, edge=.12),
        turned('m', (8.5, 0, 0), ((2.3, 0), (2.42, .15), (2.42, .75), (2.2, .95), (1.98, .8), (1.92, .1), (2.05, 0)), along=x, edge=.12),
        turned('m', (6.4, 0, 0), ((1.95, 0), (1.95, .3), (1.72, .36), (1.72, .1)), along=x, edge=.08),
        turned('g', (6.45, 0, 0), ((1.74, 0), (1.35, .3), (.8, .5), (0, .58)), along=x, edge=0),
        # the drawtube, the eyepiece and the knob that focuses it
        turned('m', (-6.6, 0, 0), ((1.55, 0), (1.55, .35), (1.05, .6), (.98, .9), (.98, 2.3), (.78, 2.4), (.78, 3.1)), along=back, edge=.1),
        turned('k', (-9.5, 0, 0), ((.86, 0), (1.02, .2), (.98, .8), (1.2, 1.15), (1.12, 1.4), (.72, 1.3), (.55, .8)), along=back, edge=.1),
        rod('m', (-7.5, -.9, -1.3), (-7.5, -.9, 1.3), .2, sides=8),
        *[turned('m', (-7.5, -.9, z), ((.55, 0), (.62, .12), (.62, .5), (.45, .6)), along=(0, 0, z), ribs=(6, .14), edge=.08, sides=12) for z in (-1.2, 1.2)],
        # the finder rides on top
        turned('k', (-4.6, 2.7, 0), ((.36, 0), (.4, .1), (.4, 5.2)), along=x, edge=.08, sides=10),
        turned('m', (.5, 2.7, 0), ((.42, 0), (.56, .2), (.6, 1), (.46, 1), (.4, .5)), along=x, edge=.08, sides=12),
        turned('m', (-4.5, 2.7, 0), ((.48, 0), (.48, .35), (.3, .7)), along=back, edge=.08, sides=10),
        *[turned('m', (a, 1.7, 0), ((.34, 0), (.24, .3), (.24, .6), (.5, .7), (.5, 1.2), (.3, 1.4)), edge=.08, sides=10) for a in (-3.7, -.75)],
    ]
    # a stool to look from, and what was seen last night
    stool = group(
        turned('w', (0, 5, 0), ((2.1, 0), (2.5, .3), (2.55, .8), (2.3, 1.05), (0, 1.0)), edge=.2),
        ring(turned('w', (1.7, 0, 0), ((.3, 0), (.42, 1.6), (.3, 2.2), (.36, 4.9)), along=(-.16, 1, 0), smooth=True, sides=7), 3),
        hoop('w', (0, 1.9, 0), 1.42, .2, points=9, sides=5),
        group(
            panel('l', (0, 0, 0), size=(2.3, 2.9), round=.2, thick=.14, turn=(-90, 0, 0)),
            panel('p', (0, .15, -.1), size=(2.05, 2.65), round=.12, thick=.2, turn=(-90, 0, 0), edge=.03, face='projects:star_map'),
            rod('m', (-.7, .42, -.6), (.5, .42, -2), .1, sides=6),
            at=(.25, 6.05, 1.35), turn=(0, 24, 0)),
        at=(5, 0, 4.9))
    return model(
        'projects:stars',
        {'w': '#a56d3f', 'b': '#2e4c80', 'm': '#ecbd5e', 'l': '#7a4329', 'k': '#262b38', 'g': '#a9d8ee', 'p': '#f6ecd2'},
        {'w': 'wood', 'b': 'enamel', 'm': 'brass', 'l': 'leather', 'k': 'leather', 'g': 'glass', 'p': 'paper'},
        [leg, *tray, *head, stool],
        # (it looks across the picture, so that all of it is seen from the usual side)
        parts={'fork': part((0, 16.2, 0), *fork, turn=(0, 45, 0)), 'tube': part((0, 2.9, 0), *barrel, turn=(0, 0, 25), on='fork')},
        note='Generated by tools/models/projects.py, as every model here with a `made`.',
    )


put(os.path.join(ROOT, 'content', 'projects', 'models.json5'), telescope())
