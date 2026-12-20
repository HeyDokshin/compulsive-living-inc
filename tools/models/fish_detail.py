"""Dorsal markings and fins for the playable camera. Coordinates run tail to nose."""
import math



def blend(a, b, t):
    return '#' + ''.join('%02x' % round(int(a[i:i+2], 16)*(1-t) + int(b[i:i+2], 16)*t) for i in (1, 3, 5))


def ray(g):
    g.v.clear()
    # Diamond wings, raised shoulders, trailing whip, contrasting ocelli.
    for x, span in enumerate([1, 1, 2, 3, 4, 5, 7, 8, 6, 4, 2, 1]):
        for z in range(-span, span+1):
            edge = abs(z) == span
            y = 1 if 2 <= x <= 10 and abs(z) < min(4, span) else 0
            g.set(x, 0, z, 'f' if edge else 'w' if y else 'b')
            if y:
                g.set(x, 1, z, 'b')
            if abs(z) < 2 and 5 <= x <= 9:
                g.set(x, 2, z, 'd')
            if abs(z) in (3, 5) and x == 7 or abs(z) == 2 and x in (4, 9):
                g.set(x, y, z, 'h')
    for side in (-1, 1):
        g.set(9, 2, side, 'e')
    for i in range(1, 10):
        g.set(-i, 0, round(1.5*math.sin(i/3)), 'd' if i < 8 else 'f')


def ribbon(g):
    g.v.clear()
    for x in range(24):
        radius = 0.4 + 1.35*math.sin(math.pi*x/29)
        for z in range(-2, 3):
            for y in range(-2, 3):
                if math.hypot(z, y) <= radius:
                    g.set(x, y, z, 'w' if y < 0 else 'b' if y == 0 else 'd')
        if x < 18:
            g.set(x, int(radius)+1, 0, 'f')
        if x in (18, 19):
            for sign in (-1, 1):
                g.set(x, 0, sign*2, 'f')
    for sign in (-1, 1):
        g.set(22, 0, sign, 'e')


def detail(g, name, pal):
    name = name.split(':')[-1]
    pal['h'] = blend(pal['b'], '#fff5d4', .48)
    pal.setdefault('r', blend(pal.get('d', pal['b']), '#142a43', .38))
    if name in ('clownfish','goldfish'):
        reef_fish(g, pal, name == 'goldfish')
        return
    if name == 'ray':
        pal.update(b='#547c91', d='#44677f', f='#33556d', h='#95e0e2')
        ray(g)
        return
    if name == 'eel':
        ribbon(g)
        return
    if name in ('flounder', 'fog_flounder'):
        # Both eyes on the upper face, scalloped sandy margins.
        for x, y, z in list(g.v):
            if g.v[x,y,z]=='e':
                g.set(x,y,z,'b')
            if not g.has(x,y+1,z) and (not g.has(x,y,z+1) or not g.has(x,y,z-1)):
                g.set(x,y,z, 'h' if x%3==0 else 'f')
        for z in (3,5):
            x=7 if name=='fog_flounder' else 8
            y=max(j for i,j,k in g.v if i==x and k==z)
            g.set(x,y+1,z,'e')
        return
    if name in ('squid','octopus','seahorse','ocean_sunfish'):
        for (x,y,z),c in list(g.v.items()):
            if c=='e' and g.has(x,y-1,z):
                g.set(x,y-1,z,'h')
            if name=='octopus' and y>7 and z in (4,5) and x in (4,5):
                g.set(x,y,z,'h')
            if name=='squid' and x%4==0 and c=='b' and not g.has(x,y+1,z):
                g.set(x,y,z,'r')
        if name=='seahorse':
            for y in (7,8,9,10):
                for z in (-2,2):
                    g.set(3,y,z,'h' if y%2 else 'b')
        return

    # Centre even-width grids about the spine, retaining the existing flank patterns.
    body = [(x,y,z) for (x,y,z),c in g.v.items() if c not in 'ft']
    left, right = min(x for x,y,z in body), max(x for x,y,z in body)
    mid = (min(z for x,y,z in body)+max(z for x,y,z in body))/2
    width = max(z for x,y,z in body)-min(z for x,y,z in body)+1
    if width<=3:
        for (x,y,z),c in list(g.v.items()):
            u=(x-left)/(right-left)
            if c in 'ft' or not .24<u<.78 or abs(z-mid)<.45:
                continue
            if not g.has(x,y-1,z) or not g.has(x,y+1,z):
                continue
            dz=1 if z>mid else -1
            if not g.has(x,y,z+dz):
                g.set(x,y,z+dz,c)
    if name in ('koi','lantern_carp'):
        if name=='koi':
            pal.update(s='#ed4926', b='#fff3de', d='#f5e7d5', f='#ffad82', r='#35354a')
        for (x,y,z),c in list(g.v.items()):
            if c=='e' or x>=right+1 or x<left:
                continue
            u=(x-left)/(right-left)
            if name=='koi':
                red=any(((u-a)/rx)**2+((z-mid-b)/rz)**2<1 for a,b,rx,rz in
                        [(.2,.6,.14,1.55),(.52,-.8,.17,1.8),(.85,.2,.12,1.65)])
                g.set(x,y,z,'s' if red and y>=2 else 'r' if x in (4,8) and z-mid>.4 and y>3 else 'b' if c!='f' else 'f')
            elif y>=3 and x in (2,6,10):
                g.set(x,y,z,'h')
    if name=='pike':
        for x in range(right+1,right+4):
            for z in (-1,0,1):
                g.set(x,2,z+int(mid),'b' if z else 'h')
                g.set(x,3,z+int(mid),'d')
        for x,y,z in list(g.v):
            if x in (2,3,4):
                g.set(x,5,int(mid),'f')
            if 5<=x<=10 and y>4 and g.get(x,y,z)=='f':
                del g.v[x,y,z]
    if name=='pufferfish':
        for x,y,z in list(g.v):
            if y>=6 and not g.has(x,y+1,z) and x%2 and z%2:
                g.set(x,y+1,z,'h')
    if name=='cave_blindfish':
        for xyz,c in list(g.v.items()):
            if c=='e':
                g.v[xyz]='h'
    if name == 'sturgeon':
        for x in range(left+1,right-2,2):
            y=max(j for i,j,k in g.v if i==x)
            g.set(x,y+1,int(mid),'s')
    # Swept paired fins extend the silhouette in plan view. Preserve hand-built wings.
    if name not in ('lionfish','tub_gurnard','swordfish','blue_tang'):
        x=left+round((right-left)*.66)
        ys=[j for i,j,k in g.v if i==x and g.get(i,j,k) not in 'ft']
        y=(min(ys)+max(ys))//2
        zs=[k for i,j,k in g.v if i==x and j==y]
        if zs:
            for sign,z in ((-1,min(zs)),(1,max(zs))):
                for d in range(1, 4 if right-left>=13 else 3 if right-left>=8 else 2):
                    g.set(x-d+1,y,z+sign*d,'f')
                    g.set(x-d,y,z+sign*d,'h' if d==2 else 'f')
    # Dorsal light, gill seam and a broken lateral line, keeping existing markings.
    for (x,y,z),c in list(g.v.items()):
        if c not in ('b','d') or name in ('koi','clownfish'):
            continue
        u=(x-left)/(right-left)
        if not g.has(x,y+1,z) and abs(z-mid)<=1 and .22<u<.83:
            if name in ('perch','mackerel','cape_wrasse','zander') and x%3==1:
                g.set(x,y,z,'r')
            elif x%5 in (1,2):
                g.set(x,y,z,'h')
        if c=='b' and g.get(x+1,y,z)=='e':
            g.set(x,y,z,'r')


def reef_fish(g, pal, gold):
    """A deeper belly and twin veils for the goldfish, saddle bands for the clown."""
    g.v.clear()
    pal.update(r='#e95a16' if gold else '#422635', h='#ffda83' if gold else '#fff4e1')
    for x in range(15):
        u = (x-8)/7
        radius = math.sqrt(max(0, 1-u*u))
        ry, rz = (5 if gold else 4)*radius, (3.5 if gold else 2.85)*radius
        for y in range(-5, 6):
            for z in range(-3, 4):
                if (y/max(ry,.9))**2 + (z/max(rz,.9))**2 > 1 and (abs(y)>1 or z):
                    continue
                c = 'w' if y < -ry*.58 else 'b'
                if gold:
                    if y > 2 and x < 10:
                        c = 'r'
                    if y == 1 and x in (5,7,9):
                        c = 'h'
                else:
                    if x in (2, 7, 12) or (x == 8 and y >= 0):
                        c = 's'
                    elif x in (1, 6, 11):
                        c = 'r'
                g.set(x,y,z,c)
        if 3 <= x <= 10:
            for i in range(1, 2 + int(x in (8,9,10))):
                g.set(x,int(ry)+i,0,'r' if i==2 else 'f')
    for side in (-1,1):
        g.set(13,1,side*2,'e')
        for i in range(3):
            for x in range(8-i,11-i):
                g.set(x,-1,side*(3+i),'h' if gold else 'r' if i==2 else 'f')
        for i in range(7 if gold else 4):
            for y in range(-1-i//2,2+i//2):
                if gold and i>=5 and abs(y)<i-4:
                    continue
                g.set(-i,y,side*(i//2) if gold else 0,
                      ('h' if gold else 'r') if i==(6 if gold else 3) else 'f')


def join_details(g):
    """Bridge diagonal voxel contacts on thin rays, whiskers and arm tips."""
    def neighbours(p):
        x,y,z = p
        return ((x-1,y,z),(x+1,y,z),(x,y-1,z),(x,y+1,z),(x,y,z-1),(x,y,z+1))

    pending = set(g.v)
    groups = []
    while pending:
        group = [min(pending)]
        pending.remove(group[0])
        for p in group:
            for q in neighbours(p):
                if q in pending:
                    pending.remove(q)
                    group.append(q)
        groups.append(group)
    if len(groups) == 1:
        return
    root = set(max(groups, key=len))
    pending = set(g.v) - root
    while pending:
        # Grow out from the connected component. Never span an arbitrary gap.
        paths = {p: [] for p in sorted(root)}
        for _ in range(4):
            paths = {q: path+[q] for p,path in paths.items() for q in neighbours(p)
                     if q not in root and q not in paths}
            hit = next((p for p in paths if p in pending), None)
            if hit:
                break
        if not hit:
            raise ValueError('Detached feature at %r' % (min(pending),))
        for p in paths[hit][:-1]:
            g.set(*p, 'b' if g.v[hit]=='e' else g.v[hit])
            root.add(p)
        group = next(group for group in groups if hit in group)
        root.update(group)
        pending.difference_update(group)


def fine_grid(g, mid, pal):
    """Two steps per source cell. Keep planar faces and unbroken one-cell features."""
    name = mid.split(':')[-1]
    pal.update(A='#fff9dc', B='#182037',
               C=blend(pal['b'], '#fffad6', .29),
               D=blend(pal['b'], '#102344', .33),
               F=blend(pal.get('f', pal['b']), '#fff2bc', .44),
               G=blend(pal.get('f', pal['b']), '#222440', .32))
    eye = {'blue_tang':'i', 'swordfish':'g', 'zander':'g', 'rudd':'g',
           'stickleback':'g', 'paddlefish':'g'}.get(name, 'e')
    source = g.v
    g.v = {}
    flat = name in ('flounder', 'fog_flounder', 'ray')
    shell = name in ('squid', 'octopus', 'seahorse')
    eye_x = max((x for (x,y,z),c in source.items() if c == eye), default=None)
    nose = max(x for x,y,z in source)
    xs = [x for x,y,z in source if source[x,y,z] not in 'ft']
    lo, hi = min(xs), max(xs)
    ys = [y for x,y,z in source if x == nose]
    lip = min(ys)+max(ys)
    if name == 'koi':
        pal.update(C='#ff9056', D='#ad2a26')
    if name == 'eel':
        pal.update(C='#b3c887', D='#233844')
    for (x,y,z),c in source.items():
        for i in (0,1):
            for j in (0,1):
                for k in (0,1):
                    X,Y,Z = 2*x+i, 2*y+j, 2*z+k
                    dx,dy,dz = 2*i-1, 2*j-1, 2*k-1
                    end = (x+dx,y,z) not in source
                    cap = (x,y+dy,z) not in source
                    side = (x,y,z+dz) not in source
                    # Cut one stair step from convex shoulders. Do not thin whiskers.
                    if c in ('b','w','d','s','h') and cap and side and (
                            (x,y-dy,z) in source and (x,y,z-dz) in source and
                            (x,y-dy,z-dz) in source):
                        continue
                    if x == nose and i and end and not flat and not shell and c in ('b','d','w'):
                        if (cap and (x,y-dy,z) in source or side and (x,y,z-dz) in source):
                            continue
                    color = c
                    if c == eye:
                        # Catchlight, pigment and pupil on the visible face.
                        row = k if flat else j
                        color = 'A' if row and i else 'B' if i or row else c
                    elif c in ('f','t'):
                        if end and not i or cap and j:
                            color = 'F' if c=='f' else 'C'
                        elif c=='f' and (Y-X)%4==0:
                            color = 'G'
                    elif name == 'koi' and c=='s':
                        if not j and (x,y-1,z) in source and source[x,y-1,z]!='s':
                            color='D'
                        elif j and cap and not k and i and source.get((x+1,y,z)) != c:
                            color='C'
                    elif c in ('b','d') and (side or cap and j):
                        if name == 'ray':
                            if (X+abs(Z+.5)+.5)%7==0 and cap and j:
                                color='h'
                        elif name in ('flounder','fog_flounder','pufferfish','trout','cod','gudgeon'):
                            if (X*11+Y*3+Z*7)%19==0:
                                color='D'
                        elif name == 'eel':
                            if side and Y==0 and X%5!=0:
                                color='C'
                            elif cap and j and Z in (-1,0):
                                color='D'
                        elif name == 'octopus':
                            if Y<5 and (X+Z)%3==0:
                                color='A'
                        elif name in ('koi','clownfish','lionfish','blue_tang','cave_blindfish'):
                            pass
                        elif name in ('mackerel','perch','zander','snakehead') and (X+Y//3)%6==0:
                            color='D'
                        elif c=='b' and (X+2*(Y//2%2))%5==0 and Y%2==0 and lo<x<hi-1:
                            color='C'
                        if not flat and not shell and eye_x is not None and side:
                            if X==2*eye_x-3-(Y%5==0) and c=='b':
                                color='D'
                    if not flat and not shell and name!='cave_blindfish' and x==nose and Y==lip and c in ('b','w','d'):
                        color='B' if i else 'D'
                    g.set(X,Y,Z,color)
