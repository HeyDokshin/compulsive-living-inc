#!/usr/bin/env python3
"""
Pictures in the museum's halls (src/engine/models/drawings.ts): the emblems of its halls, the boards behind its open scenes, the
map of the islets. Writes into content/museum/drawings.json5, each in the place of the one with its id.
Run: python3 tools/models/museum_pictures.py
"""
import math
import os
import random
import re

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'content', 'museum', 'drawings.json5')
pictures = {}


def C(x, y, r, fill):
    """A disc."""
    return {'d': f'M{x - r:.1f} {y:.1f}A{r:.4g} {r:.4g} 0 1 0 {x + r:.1f} {y:.1f}A{r:.4g} {r:.4g} 0 1 0 {x - r:.1f} {y:.1f}Z', 'fill': fill}


def ln(d, color, width):
    return {'d': d, 'line': color, 'width': width}


def f(d, color):
    return {'d': d, 'fill': color}


def pic(id, size, ink, note=None):
    line = lambda o: '{ ' + ', '.join(f"{k}: '{v}'" if isinstance(v, str) else f'{k}: {v}' for k, v in o.items()) + ' }'
    pictures[id] = '  {\n' + (f'    // {note}\n' if note else '') + f"    id: '{id}', size: [{size[0]}, {size[1]}],\n    ink: [\n" + ''.join(f'      {line(i)},\n' for i in ink) + '    ],\n  },\n'


def em(name, ground, rim, ink, note):
    pic(name, (128, 128), [C(64, 64, 64, ground), ln('M8 64A56 56 0 1 0 120 64A56 56 0 1 0 8 64Z', rim, 4), *ink], note)


fish=[f('M26 66C38 38 74 36 92 60L110 44C114 58 114 74 110 86L92 72C74 96 38 94 26 66Z','#4f9fc4'),f('M52 45C60 30 74 32 80 44C70 42 60 42 52 45ZM56 86C62 98 72 98 78 88Z','#3a7fa3'),f('M26 66C38 84 74 90 92 72C74 78 44 78 26 66Z','#bfe4ee'),C(44,60,4.5,'#2b3350'),ln('M58 52Q66 66 58 80','#3a7fa3',3)]
em('museum:emblem','#fbf3df','#c9a35c',fish,'the halls, as their doors show them: the aquarium')
butterfly=[f('M62 60C44 26 18 30 20 52C21 66 38 72 62 66C40 72 32 86 40 96C50 106 62 90 64 72Z','#f09a4a'),f('M66 60C84 26 110 30 108 52C107 66 90 72 66 66C88 72 96 86 88 96C78 106 66 90 64 72Z','#f09a4a'),C(34,48,5.5,'#fff3d6'),C(94,48,5.5,'#fff3d6'),C(48,88,4,'#fff3d6'),C(80,88,4,'#fff3d6'),ln('M64 48V96','#5b3b28',7),ln('M62 48Q56 34 46 30M66 48Q72 34 82 30','#5b3b28',3)]
em('museum:emblem_insects','#eef4d8','#8fae5c',butterfly,'insects')
ammonite=[C(56,66,34,'#c98f5a'),C(56,66,22,'#e0b27c'),C(58,64,11,'#c98f5a')]+[ln(f'M{56+22*math.cos(a):.1f} {66+22*math.sin(a):.1f}L{56+34*math.cos(a):.1f} {66+34*math.sin(a):.1f}','#9a6a40',3) for a in [i*.52 for i in range(12)]]+[f('M88 96L78 78L88 58L104 66L106 86Z','#8fc7e0'),f('M88 58L92 78L78 78ZM92 78L104 66L106 86Z','#c9ecf6')]
em('museum:emblem_stones','#f6ead0','#c9a05c',ammonite,'stones and fossils')
urn=[f('M44 34H84L78 46C98 58 94 88 74 98H54C34 88 30 58 50 46Z','#c9765a'),f('M36 62H92V72H36Z','#f4dfb4'),ln('M38 67L46 63L54 71L62 63L70 71L78 63L86 71L90 67','#7a4a3a',3),ln('M46 42Q28 42 34 58M82 42Q100 42 94 58','#a85c46',6),f('M50 98H78V104H50Z','#8f4e3c')]
em('museum:emblem_memory','#f3e6ee','#b98aa8',urn,'old things')
compass=[C(64,64,38,'#f7efdc'),ln('M26 64A38 38 0 1 0 102 64A38 38 0 1 0 26 64Z','#3f8f86',6),f('M64 32L74 64H54Z','#d9654f'),f('M64 96L74 64H54Z','#3f7f8f'),f('M34 64L58 58V70ZM94 64L70 58V70Z','#c9b88a'),C(64,64,5,'#5b3b28')]
em('museum:emblem_expeditions','#dff0ea','#5fa89a',compass,'expeditions')
house=[f('M24 58L64 28L104 58V64H24Z','#6f8fc0'),f('M32 64H96V98H32Z','#fff8e8'),f('M56 98V76Q64 66 72 76V98Z','#a8703f'),f('M38 66H46V96H38ZM82 66H90V96H82Z','#e3d6bb'),C(64,48,6,'#ffe08a'),f('M26 98H102V104H26Z','#b9a98a')]
em('museum:emblem_lobby','#fbf3df','#c9a35c',house,'back to the lobby')
ray=lambda a,r:(64+r*math.sin(math.radians(a)),92-r*math.cos(math.radians(a)))
at='{0[0]:.1f} {0[1]:.1f}'.format
rays=[-70,-42,-14,14,42,70]
lobes=''.join('A11 11 0 0 1 '+at(ray(a,54 if abs(a)<60 else 44)) for a in rays[1:])
shell=[f('M44 82H84Q88 97 75 97H53Q40 97 44 82Z','#cf8468'),f('M60 93L'+at(ray(-70,44))+lobes+'L68 93Z','#f0a98e'),
       ln(''.join('M64 90L'+at(ray(a,47)) for a in rays[1:-1]),'#c0704f',3.5),ln('M46 74Q64 62 82 74M38 60Q64 42 90 60','#fbdccb',3),C(64,91,5,'#c0704f')]
em('museum:emblem_museum','#fbf3df','#c9a35c',shell,"the museum's own shield")
waves=[ln('M24 54Q34 40 44 54T64 54T84 54T104 54','#3f7fa3',8),ln('M24 74Q34 60 44 74T64 74T84 74T104 74','#5fa9c9',8),ln('M34 94Q44 82 54 94T74 94T94 94','#8fcbe0',7)]
em('museum:emblem_tides','#fbf3df','#5f9fbd',waves,'the three chains of finds: tides, canopy, stone')
leaf=[f('M64 24C98 40 98 84 64 104C30 84 30 40 64 24Z','#6fae5c'),ln('M64 32V104M64 56L82 44M64 72L86 60M64 88L82 78M64 56L46 44M64 72L42 60M64 88L46 78','#3f7a3a',4)]
em('museum:emblem_canopy','#fbf3df','#7fae5c',leaf,None)
mountains=[f('M22 92L48 42L64 66L78 48L106 92Z','#9a8fa8'),f('M48 42L58 57L48 62L40 57ZM78 48L88 64L78 66L71 57Z','#fffaf0'),C(92,38,8,'#ffd76a')]
em('museum:emblem_stone','#fbf3df','#b08a5c',mountains,None)
pic('museum:words',(80,30),[ln('M8 9H52','#6b5644',3.5),ln('M8 16H70M8 22H60','#a08a74',2.2)],'a few words about whoever lives here')
rnd=random.Random(3)
# meadow
meadow=[f('M0 0H480V180H0Z','#bfe3ee'),f('M0 0H480V50Q300 80 180 56T0 66Z','#a9d6ea'),f('M60 40Q70 24 88 32Q104 18 120 32Q138 32 134 46H64Q52 48 60 40ZM330 26Q340 12 356 20Q372 8 388 20Q404 20 400 34H334Q322 34 330 26Z','#fffdf6'),
 f('M0 104Q70 66 150 92T300 84T480 96V180H0Z','#a9d08a'),f('M0 128Q90 96 200 122T400 112T480 120V180H0Z','#8cc070'),f('M0 152Q120 128 250 146T480 142V180H0Z','#74ae5c'),
 f('M392 92L412 72L432 92V108H392Z','#fff8e8'),f('M386 94L412 68L438 94Z','#cf7a5c')]
for x,y in ((40,96),(52,92),(270,84),(286,82),(300,86)): meadow+=[C(x,y,11,'#5f9f58')]
for i in range(26): meadow+=[C(rnd.uniform(4,476),rnd.uniform(134,176),rnd.uniform(1.8,3.4),rnd.choice(['#fffaf0','#f7a8c0','#ffd76a','#c9a0e0']))]
pic('museum:back_meadow',(480,180),meadow,'behind the open scenes: a meadow, a wood, a night by the pond')
wood=[f('M0 0H480V180H0Z','#cfe6b8'),f('M0 0H480V120Q240 80 0 120Z','#dff0c4')]
for x,t,c in ((30,16,'#a8bf8a'),(92,12,'#a8bf8a'),(150,18,'#a8bf8a'),(236,14,'#a8bf8a'),(310,18,'#a8bf8a'),(372,12,'#a8bf8a'),(440,17,'#a8bf8a')): wood+=[f(f'M{x-t/2} 0H{x+t/2}L{x+t*.8} 150H{x-t*.8}Z',c)]
wood+=[f('M0 132Q120 112 240 130T480 124V180H0Z','#8fbf6a')]
for x,t in ((64,26),(196,30),(272,24),(408,30)): wood+=[f(f'M{x-t/2} 0H{x+t/2}Q{x+t*.5} 90 {x+t} 166H{x-t}Q{x-t*.5} 90 {x-t/2} 0Z','#8a6a50'),ln(f'M{x-t*.2:.0f} 10V130M{x+t*.18:.0f} 30V150','#6f523e',3)]
for i in range(34): wood+=[C(rnd.uniform(0,480),rnd.uniform(-6,26),rnd.uniform(13,24),rnd.choice(['#5f9f50','#74b05c','#8cc46c']))]
wood+=[f('M0 158Q100 142 220 156T480 150V180H0Z','#6fa552')]
for x in (24,130,330,356): wood+=[f(f'M{x-3} 172V160H{x+3}V172Z','#fff3e0'),f(f'M{x-10} 162Q{x} 144 {x+10} 162Z','#d9654f'),C(x-3,156,1.6,'#fffaf0'),C(x+4,158,1.4,'#fffaf0')]
pic('museum:back_wood',(480,180),wood)
night=[f('M0 0H480V180H0Z','#33406e'),f('M0 60Q200 30 480 70V180H0Z','#3f4f82'),f('M0 100Q260 70 480 104V180H0Z','#52649a'),C(390,46,26,'#fff3c4'),C(381,40,22,'#ffe9a0')]
for i in range(46): night+=[C(rnd.uniform(4,476),rnd.uniform(4,92),rnd.choice([1.2,1.6,2.4]),'#fff6d8')]
night+=[f('M0 124Q80 96 180 118T360 112T480 120V180H0Z','#2f4a5c'),f('M0 146H480V180H0Z','#5a78a8'),ln('M362 152H420M374 160H408M382 168H400','#fff0b8',3),f('M0 150Q60 138 130 152T240 158Q160 176 0 180Z','#26404a')]
for x in (30,44,60,430,444,460): night+=[ln(f'M{x} 178Q{x+3} 140 {x+(x%7)-3} {104+x%20}','#26404a',3.5)]
for i in range(16): night+=[C(rnd.uniform(20,460),rnd.uniform(96,150),2.6,'#e8ff9a')]
pic('museum:back_night',(480,180),night)
strata=[f('M0 0H480V220H0Z','#bfe3ee'),f('M0 34Q120 18 240 32T480 26V220H0Z','#7fb35c'),f('M0 48Q120 32 240 46T480 40V220H0Z','#8a5e42'),f('M0 84Q140 66 260 86T480 74V220H0Z','#c99480'),f('M0 122Q130 104 250 126T480 112V220H0Z','#e3c48c'),f('M0 158Q150 142 270 162T480 150V220H0Z','#a08a94'),f('M0 192Q150 178 270 196T480 186V220H0Z','#6f6278')]
for i in range(30): strata+=[C(rnd.uniform(6,474),rnd.uniform(56,74),rnd.uniform(1.5,3.5),'#6f4a34')]
sp=lambda x,y,r:[C(x,y,r,'#f7ecd2'),ln(f'M{x} {y}m0 0A{r*.25} {r*.25} 0 0 1 {x+r*.4} {y}A{r*.5} {r*.5} 0 0 1 {x-r*.5} {y}A{r*.7} {r*.7} 0 0 1 {x+r*.75} {y}'.replace('m0 0',''),'#a98a64',3)]
strata+=sp(92,104,15)+sp(388,138,13)
strata+=[ln('M190 142Q236 128 292 140','#f7ecd2',5)]+[ln(f'M{x} {138-(x-190)*(292-x)/520:.0f}V{154-(x-190)*(292-x)/900:.0f}','#f7ecd2',3.5) for x in range(202,290,11)]+[f('M290 132Q316 126 326 142L308 150H290Z','#f7ecd2'),C(306,138,2.6,'#8a6a50'),ln('M190 142Q166 148 152 138','#f7ecd2',4)]
strata+=[f('M96 214L106 190L118 214ZM112 214L124 182L138 214Z','#a8d8ee'),f('M330 212L342 184L352 212ZM350 212L358 194L368 212Z','#d8b8f0'),ln('M30 170L60 178M200 176L236 184M420 168L452 172','#c9b4bc',4)]
pic('museum:strata_board',(480,220),strata,'the island cut like a cake')
islets=[f('M0 0H384V247H0Z','#f3e6c8'),f('M12 12H372V235H12Z','#bfe0e0'),{'d':'M12 12H372V235H12Z','line':'#a8815a','width':4},ln('M12 86H372M12 160H372M102 12V235M192 12V235M282 12V235','#a9d0d2',1.5)]
isl=lambda x,y,k,c:[f(f'M{x-30*k:.0f} {y}Q{x-28*k:.0f} {y-24*k:.0f} {x-4*k:.0f} {y-20*k:.0f}T{x+30*k:.0f} {y-6*k:.0f}Q{x+34*k:.0f} {y+18*k:.0f} {x+6*k:.0f} {y+20*k:.0f}T{x-30*k:.0f} {y}Z','#f0dca8'),f(f'M{x-22*k:.0f} {y}Q{x-20*k:.0f} {y-16*k:.0f} {x-2*k:.0f} {y-13*k:.0f}T{x+22*k:.0f} {y-4*k:.0f}Q{x+24*k:.0f} {y+11*k:.0f} {x+4*k:.0f} {y+13*k:.0f}T{x-22*k:.0f} {y}Z',c)]
islets+=isl(190,132,1.5,'#8cc070')+isl(76,62,.8,'#9a94a8')+isl(312,66,.9,'#8fbf8a')+isl(304,190,.8,'#a9d0b8')+isl(74,194,.7,'#c9b07a')
islets+=[{'d':'M170 118Q120 100 92 72M214 116Q260 96 294 74M216 148Q256 170 286 184M162 146Q120 164 92 184','line':'#d9654f','width':3}]
islets+=[f('M70 52L76 40L82 52ZM306 56L312 42L318 56Z','#6b5a86'),f('M182 132V118L192 110L202 118V132Z','#fff8e8'),f('M178 120L192 106L206 120Z','#cf6148'),f('M334 214L342 190L350 214L342 208Z','#5b3b28'),ln('M126 206Q132 200 138 206T150 206M240 36Q246 30 252 36T264 36','#7fb3b8',3)]
pic('museum:map',(384,247),islets,'the islets, found one by one')

chart=[f('M0 0H158V116H0Z','#f3e2bb'),f('M10 10H148V106H10Z','#d3e8e4'),f('M10 74Q38 58 60 70T104 62T148 72V106H10Z','#e6cf9c'),f('M30 80Q34 62 48 66Q60 70 56 84Q50 94 38 92Q28 90 30 80ZM86 78Q92 64 106 70Q120 76 112 90Q100 98 90 92Q82 86 86 78Z','#6f8fa8'),
       ln('M56 80Q70 88 86 82M112 84Q126 92 138 84M42 66Q44 44 60 36','#6f8fa8',7),f('M54 26H72V44H54Z','#6f8fa8')]
chart+=[ln(f'M{x} {y}Q{x+6} {y-5} {x+12} {y}T{x+24} {y}','#7fb3b8',2.2) for x,y in ((18,24),(88,22),(112,40),(22,48),(84,50))]+[ln('M10 58H148','#a8815a',1.6),ln('M58 40L42 78L98 82L132 86','#d8503e',2.6),ln('M127 81L137 91M137 81L127 91','#d8503e',3.2),{'d':'M10 10H148V106H10Z','line':'#a8815a','width':2.4}]
pic('museum:chart',(158,116),chart,'what the research finds: the grottoes under water, the old avenues')
plan=[f('M0 0H158V116H0Z','#f3e2bb'),f('M12 12H146V104H12Z','#e2e8c4'),ln('M12 58H146M79 12V104','#e8cf9c',13),C(79,58,15,'#e8cf9c'),C(79,58,8,'#8fc4d0')]
for i,(x,y) in enumerate((x,y) for y in (26,42,74,90) for x in (24,42,60,98,116,134)): plan+=[C(x,y,7,('#7fae5c','#e8a0b8','#9cc46a')[(i*5)%3]),C(x,y,2,'#7a5a3a')]
plan+=[ln('M136 108V98M136 98L132 103M136 98L140 103','#7a4a3a',2),{'d':'M12 12H146V104H12Z','line':'#a8815a','width':2.4}]
pic('museum:plan',(158,116),plan)


if __name__ == '__main__':
    with open(OUT) as file:
        text = file.read()
    for id, entry in pictures.items():
        found = re.search(r"  \{\n(?:    //[^\n]*\n)?    id: '" + re.escape(id) + r"',.*?\n  \},\n", text, re.S)
        text = text[:found.start()] + entry + text[found.end():] if found else text.rstrip()[:-1] + entry + ']\n'
    with open(OUT, 'w') as file:
        file.write(text)
    print(f'{len(pictures)} pictures → {os.path.relpath(OUT, ROOT)}')
