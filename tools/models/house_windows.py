"""Windows and shutters of a generated building (called by tools/models/house_glb.mjs).

  python3 -I tools/models/house_windows.py in.glb out_dir px options.json

Reads the building's one textured mesh and writes to out_dir:
  color.webp, normal.webp — its pictures, px square: the house's own a little lower, a strip of boards for the shutters under it;
  mask.webp — the zones, half as fine (see src/engine/models/paintMaterial.ts): green `b` the window glass (lights up at
    dusk), blue `c` the shutters (the palette paints them);
  shutters.json — the shutters' boxes (positions, normals, picture coordinates already in the taller picture,
    indices), how much the old picture coordinates shrink along v, and how light the zones are (linear).

Glass is what is painted like a lit window (warm, bright, saturated) on walls, cleaned of thin streaks; a window
is a patch of glass in space, and its shutters stand beside it where a ray finds flat wall behind both of them.
Options (JSON): glass: { hue: [from, to], sat, val } — what lit glass looks like in the picture;
shutters: false to leave them out.
"""

import io
import json
import struct
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

DEBUG = bool(os.environ.get('DEBUG'))
SIZES = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
TYPES = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}

# A wall: its triangles lean less than this from upright (|normal.y|).
WALL = 0.35
# Lit glass, by default: hue (degrees), saturation (from, to), brightness, and how much of a window it fills
# (`fill`, in space: glints on boards are scattered); no window starts lower than `ground` (a share of the
# building's height from its foot: flowers and lamps by the steps).
GLASS = {'hue': [28, 60], 'sat': 0.35, 'satMax': 1.0, 'val': 0.62, 'fill': 0.62, 'ground': 0.15}
# A patch of glass in the picture: at least so many pixels, filling so much of its box (not a streak).
MIN_PX = 6
MIN_FILL = 0.3
# Windows in space (the building's own units, about 2 across): a grid this fine, panes this close are one window.
CELL = 0.012
JOIN = 2
# Inside a window, glass is what is at least this × as bright as lit glass.
INSIDE = 0.8
# Panes of one window are no further apart than this.
PANE_GAP = 0.06
# A window is at least / at most so wide and tall, and as flat as this.
MIN_SIDE = 0.04
MAX_SIDE = 0.7
FLAT = 0.05
# Shutters: each half as wide as the window, as tall, this thick, this far out from the glass's edge (share of
# the window's width + a little), this far off the wall; the wall behind them is flat to within `EVEN`.
THICK = 0.012
GAP_SHARE = 0.12
GAP = 0.01
OFF_WALL = 0.003
EVEN = 0.04
# The wall behind a shutter faces out at least this much (logs and beams are round).
FACING = 0.05
# Shutters as wide as these shares of the window, the first that fits; no narrower than this.
WIDTHS = (0.5, 0.38, 0.28, 0.2)
MIN_SHUTTER = 0.03
# Shutters reach a little above and below the glass, to the frame: × its height.
TALL = 1.12
# Rays look for the wall from this far out.
RAY_FROM = 0.4
# The strip of boards under the picture: a sixteenth of its height; one board panel is half as wide as tall.
STRIP = 16
# Rows between the picture and the boards (the picture's edge drawn on), so they don't blur into each other.
GUTTER = 8


def load(path):
    b = open(path, 'rb').read()
    jl = struct.unpack_from('<I', b, 12)[0]
    j = json.loads(b[20:20 + jl])
    start = 20 + jl + 8
    data = b[start:start + struct.unpack_from('<I', b, 20 + jl)[0]]

    def view(i):
        v = j['bufferViews'][i]
        o = v.get('byteOffset', 0)
        return data[o:o + v['byteLength']], v

    def accessor(i):
        a = j['accessors'][i]
        raw, v = view(a['bufferView'])
        n = SIZES[a['type']]
        t = np.dtype(TYPES[a['componentType']])
        stride = v.get('byteStride', n * t.itemsize)
        return np.ndarray((a['count'], n), dtype=t, buffer=raw, offset=a.get('byteOffset', 0), strides=(stride, t.itemsize)).copy()

    node = next(n for n in j['nodes'] if 'mesh' in n)
    prim = j['meshes'][node['mesh']]['primitives'][0]
    mat = j['materials'][prim['material']]

    def image(tex):
        if not tex:
            return None
        im = j['images'][j['textures'][tex['index']]['source']]
        return Image.open(io.BytesIO(view(im['bufferView'])[0])).convert('RGB')

    return (
        accessor(prim['attributes']['POSITION']).astype(np.float64),
        accessor(prim['attributes']['TEXCOORD_0']).astype(np.float64),
        accessor(prim['indices']).reshape(-1, 3),
        image(mat['pbrMetallicRoughness']['baseColorTexture']),
        image(mat.get('normalTexture')),
    )


def components(mask):
    """Patches of a 2D mask (4-connected): (ys, xs) each."""
    ys, xs = np.nonzero(mask)
    at = {(y, x): i for i, (y, x) in enumerate(zip(ys.tolist(), xs.tolist()))}
    seen = np.zeros(len(ys), bool)
    out = []
    for s in range(len(ys)):
        if seen[s]:
            continue
        stack, comp = [s], []
        seen[s] = True
        while stack:
            i = stack.pop()
            comp.append(i)
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                k = at.get((ys[i] + dy, xs[i] + dx))
                if k is not None and not seen[k]:
                    seen[k] = True
                    stack.append(k)
        out.append((ys[comp], xs[comp]))
    return out


def candidates(color, glass):
    """Pixels coloured like lit glass."""
    mx = color.max(2)
    sat = (mx - color.min(2)) / np.maximum(mx, 1e-4)
    r, g, b = color[..., 0], color[..., 1], color[..., 2]
    hue = np.degrees(np.arctan2(np.sqrt(3) * (g - b), 2 * r - g - b)) % 360
    return (hue > glass['hue'][0]) & (hue < glass['hue'][1]) & (sat > glass['sat']) & (sat < glass['satMax']) & (mx > glass['val'])


def glass_mask(color, wall, glass):
    """Patches coloured like lit glass on walls, not streaks."""
    m = candidates(color, glass) & wall
    keep = np.zeros_like(m)
    for ys, xs in components(m):
        box = (ys.max() - ys.min() + 1) * (xs.max() - xs.min() + 1)
        if len(ys) >= MIN_PX and len(ys) / box >= MIN_FILL:
            keep[ys, xs] = True
    return keep


def windows(pos, uv, tris, normals, wall, glass, px, glass_opts):
    """Patches of glass in space: middle, outward normal, sideways axis, width, height, how far out along the normal."""
    n = 5
    bary = np.array([(i / n, j / n, 1 - (i + j) / n) for i in range(n + 1) for j in range(n + 1 - i)])
    t = tris[wall]
    pts = np.einsum('sk,tkc->tsc', bary, pos[t])
    tex = np.einsum('sk,tkc->tsc', bary, uv[t])
    x = np.clip((tex[..., 0] * px).astype(int), 0, px - 1)
    y = np.clip((tex[..., 1] * px).astype(int), 0, px - 1)
    hit = glass[y, x]
    points = pts[hit]
    face = np.repeat(normals[wall][:, None, :], len(bary), 1)[hit]
    owner = np.repeat(np.nonzero(wall)[0][:, None], len(bary), 1)[hit]
    cells = {}
    for i, c in enumerate(map(tuple, np.floor(points / CELL).astype(int).tolist())):
        cells.setdefault(c, []).append(i)
    near = [(a, b, c) for a in range(-JOIN, JOIN + 1) for b in range(-JOIN, JOIN + 1) for c in range(-JOIN, JOIN + 1)]
    floor = pos[:, 1].min() + (pos[:, 1].max() - pos[:, 1].min()) * glass_opts['ground']
    seen = set()
    out = []
    for start in cells:
        if start in seen:
            continue
        seen.add(start)
        stack, idx = [start], []
        while stack:
            c = stack.pop()
            idx += cells[c]
            for d in near:
                k = (c[0] + d[0], c[1] + d[1], c[2] + d[2])
                if k in cells and k not in seen:
                    seen.add(k)
                    stack.append(k)
        p = points[idx]
        nm = face[idx].mean(0)
        nm[1] = 0
        if len(idx) < 8 or np.linalg.norm(nm) < 0.5:
            continue
        nm /= np.linalg.norm(nm)
        side = np.array([nm[2], 0.0, -nm[0]])
        a, h, d = p @ side, p[:, 1], p @ nm
        w, hh = a.max() - a.min(), h.max() - h.min()
        if not (MIN_SIDE <= w <= MAX_SIDE and MIN_SIDE <= hh <= MAX_SIDE) or d.max() - d.min() > FLAT:
            continue
        cols = np.floor((a - a.min()) / CELL).astype(int)
        rows = np.floor((h - h.min()) / CELL).astype(int)
        fill = len(set(zip(cols.tolist(), rows.tolist()))) / ((cols.max() + 1) * (rows.max() + 1))
        if DEBUG:
            print(f'  patch {nm.round(2)} a {(a.max() + a.min()) / 2:.2f} y {(h.max() + h.min()) / 2:.2f} w {w:.3f} h {hh:.3f} fill {fill:.2f}')
        if fill < glass_opts['fill'] or h.min() < floor:
            continue
        out.append(
            {'a': (a.max() + a.min()) / 2, 'y': (h.max() + h.min()) / 2, 'd': float(np.median(d)), 'n': nm, 't': side, 'w': w, 'h': hh, 'tris': set(owner[idx].tolist())}
        )
    return merge(out)


def merge(found):
    """Panes side by side on one wall (a double window, a transom) are one window."""
    while True:
        for i, a in enumerate(found):
            for b in found[i + 1:]:
                if a['n'] @ b['n'] < 0.95 or abs(a['d'] - b['d']) > FLAT:
                    continue
                ga = abs(a['a'] - b['a']) - (a['w'] + b['w']) / 2
                gy = abs(a['y'] - b['y']) - (a['h'] + b['h']) / 2
                if ga < PANE_GAP and gy < PANE_GAP:
                    lo_a, hi_a = min(a['a'] - a['w'] / 2, b['a'] - b['w'] / 2), max(a['a'] + a['w'] / 2, b['a'] + b['w'] / 2)
                    lo_y, hi_y = min(a['y'] - a['h'] / 2, b['y'] - b['h'] / 2), max(a['y'] + a['h'] / 2, b['y'] + b['h'] / 2)
                    a.update(a=(lo_a + hi_a) / 2, w=hi_a - lo_a, y=(lo_y + hi_y) / 2, h=hi_y - lo_y, d=(a['d'] + b['d']) / 2, tris=a['tris'] | b['tris'])
                    found.remove(b)
                    break
            else:
                continue
            break
        else:
            return found


def overlaps(box, wnd, others):
    """Would a shutter (side range, up range) on this window's wall cover another window?"""
    for o in others:
        if o is wnd or o['n'] @ wnd['n'] < 0.95 or abs(o['d'] - wnd['d']) > EVEN * 3:
            continue
        if box[0] < o['a'] + o['w'] / 2 and box[1] > o['a'] - o['w'] / 2 and box[2] < o['y'] + o['h'] / 2 and box[3] > o['y'] - o['h'] / 2:
            return True
    return False


def first_hit(pos, tris, origin, direction):
    """How far along the ray the nearest triangle is, and that triangle (Möller–Trumbore over all of them)."""
    v0, v1, v2 = pos[tris[:, 0]], pos[tris[:, 1]], pos[tris[:, 2]]
    e1, e2 = v1 - v0, v2 - v0
    p = np.cross(direction, e2)
    det = (e1 * p).sum(1)
    ok = np.abs(det) > 1e-12
    inv = np.where(ok, 1 / np.where(ok, det, 1), 0)
    s = origin - v0
    u = (s * p).sum(1) * inv
    q = np.cross(s, e1)
    v = (q * direction).sum(1) * inv
    dist = (e2 * q).sum(1) * inv
    good = ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (dist > 0)
    if not good.any():
        return None, None, None
    i = np.argmin(np.where(good, dist, np.inf))
    return dist[i], i, (u[i], v[i])


def shutter_boxes(pos, uv, tris, normals, near_glass, found, uv_box):
    """Two boxes beside each window that has flat wall on both sides: as wide as fits, from half the window's width down."""
    out_pos, out_nor, out_uv, out_ix = [], [], [], []
    placed = 0
    for wnd in found:
        boxes = next((b for share in WIDTHS for b in [fit(pos, uv, tris, normals, near_glass, found, wnd, share)] if b), None)
        if not boxes:
            continue
        placed += 1
        n, t = wnd['n'], wnd['t']
        corner = lambda a, y, d: t * a + np.array([0, y, 0]) + n * d
        for a0, a1, d0 in boxes:
            add_box(out_pos, out_nor, out_uv, out_ix, corner, (a0, a1), (wnd['y'] - wnd['h'] * TALL / 2, wnd['y'] + wnd['h'] * TALL / 2), (d0, d0 + THICK), t, n, uv_box)
    return placed, out_pos, out_nor, out_uv, out_ix


def why(reason, wnd, share):
    """No shutters of this width here (and, debugging, why)."""
    if DEBUG:
        print(f"  window a {wnd['a']:.2f} y {wnd['y']:.2f} w {wnd['w']:.2f}, shutters {share}: {reason}")
    return None


def fit(pos, uv, tris, normals, near_glass, found, wnd, share):
    """The two shutters, each `share` of the window wide, if there is flat wall behind them and no other window."""
    n, t = wnd['n'], wnd['t']
    sw = wnd['w'] * share
    if sw < MIN_SHUTTER:
        return None
    gap = wnd['w'] * GAP_SHARE + GAP
    y0, y1 = wnd['y'] - wnd['h'] * TALL / 2, wnd['y'] + wnd['h'] * TALL / 2
    boxes = []
    for sign in (-1, 1):
        inner = wnd['a'] + sign * (wnd['w'] / 2 + gap)
        outer = inner + sign * sw
        if overlaps((min(inner, outer), max(inner, outer), y0, y1), wnd, found):
            return why('another window', wnd, share)
        depths = []
        for a in (inner, (inner + outer) / 2, outer):
            for y in (y0, wnd['y'], y1):
                origin = t * a + np.array([0, y, 0]) + n * (wnd['d'] + RAY_FROM)
                dist, i, (bu, bv) = first_hit(pos, tris, origin, -n)
                if dist is None or normals[i] @ n < FACING:
                    return why('no wall', wnd, share)
                # not over glass (a window found only in part)
                x, y_ = ((1 - bu - bv) * uv[tris[i, 0]] + bu * uv[tris[i, 1]] + bv * uv[tris[i, 2]]) * len(near_glass)
                if near_glass[min(int(y_), len(near_glass) - 1), min(int(x), len(near_glass) - 1)]:
                    return why('over glass', wnd, share)
                depths.append(wnd['d'] + RAY_FROM - dist)
        if max(depths) - min(depths) > EVEN:
            return why(f'uneven {max(depths) - min(depths):.3f}', wnd, share)
        boxes.append((min(inner, outer), max(inner, outer), max(depths) + OFF_WALL))
    return boxes


def add_box(P, N, U, I, corner, ra, ry, rd, t, n, uv_box):
    """A box between ranges along the side axis, up and out; its front shows the board panel, its edges the panel's rim."""
    u0, v0, u1, v1 = uv_box
    up = np.array([0.0, 1.0, 0.0])
    rim = (u0, v0, u0 + (u1 - u0) * 0.08, v1)
    faces = [
        (n, [(ra[0], ry[0], rd[1]), (ra[1], ry[0], rd[1]), (ra[1], ry[1], rd[1]), (ra[0], ry[1], rd[1])], uv_box),
        (-n, [(ra[1], ry[0], rd[0]), (ra[0], ry[0], rd[0]), (ra[0], ry[1], rd[0]), (ra[1], ry[1], rd[0])], rim),
        (t, [(ra[1], ry[0], rd[1]), (ra[1], ry[0], rd[0]), (ra[1], ry[1], rd[0]), (ra[1], ry[1], rd[1])], rim),
        (-t, [(ra[0], ry[0], rd[0]), (ra[0], ry[0], rd[1]), (ra[0], ry[1], rd[1]), (ra[0], ry[1], rd[0])], rim),
        (up, [(ra[0], ry[1], rd[1]), (ra[1], ry[1], rd[1]), (ra[1], ry[1], rd[0]), (ra[0], ry[1], rd[0])], rim),
        (-up, [(ra[0], ry[0], rd[0]), (ra[1], ry[0], rd[0]), (ra[1], ry[0], rd[1]), (ra[0], ry[0], rd[1])], rim),
    ]
    for normal, quad, (a, b, c, d) in faces:
        base = len(P)
        for k, q in enumerate(quad):
            P.append(corner(*q).tolist())
            N.append(normal.tolist())
            U.append([(a, c, c, a)[k], (d, d, b, b)[k]])
        I += [base, base + 1, base + 2, base, base + 2, base + 3]


def boards(w, h):
    """One shutter panel, light grey: three upright boards with grooves, two battens across, a little grain."""
    rng = np.random.default_rng(7)
    x = (np.arange(w) + 0.5) / w
    y = (np.arange(h) + 0.5) / h
    img = np.full((h, w), 0.78)
    groove = np.abs(((x * 3) % 1) - 0.5) > 0.44
    img[:, groove] = 0.5
    for at in (0.2, 0.8):
        img[np.abs(y - at) < 0.05, :] = 0.86
    img *= 1 + 0.04 * rng.standard_normal((1, w))
    img[[0, -1], :] = 0.45
    img[:, [0, -1]] = 0.45
    return np.clip(img, 0, 1)


def main():
    src, out, px, opts = sys.argv[1], sys.argv[2], int(sys.argv[3]), json.loads(sys.argv[4]) if len(sys.argv) > 4 else {}
    pos, uv, tris, color, relief = load(src)
    glass_opts = {**GLASS, **opts.get('glass', {})}
    p = pos[tris]
    normals = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    normals /= np.linalg.norm(normals, axis=1, keepdims=True) + 1e-12
    wall = np.abs(normals[:, 1]) < WALL

    color = color.resize((px, px), Image.LANCZOS)
    on_wall = Image.new('L', (px, px), 0)
    draw = ImageDraw.Draw(on_wall)
    for tri in tris[wall]:
        draw.polygon([(float(uv[k, 0]) * px, float(uv[k, 1]) * px) for k in tri], fill=255)
    pixels = np.asarray(color).astype(np.float64) / 255
    glass = glass_mask(pixels, np.asarray(on_wall) > 0, glass_opts)

    strip = px // STRIP
    # the whole picture stays px square: the house's own part is a little lower, the boards go under it
    tall = px
    own = px - GUTTER - strip
    panel_w = strip // 2
    # the panel's picture coordinates in the taller picture (a pixel in from its edges)
    uv_box = (1 / px, (own + GUTTER + 1) / tall, (panel_w - 1) / px, (tall - 1) / tall)
    placed, sp, sn, su, si = (0, [], [], [], [])
    found = windows(pos, uv, tris, normals, wall, glass, px, glass_opts)
    # only the windows' glass lights up, not the glints that made no window
    kept = Image.new('L', (px, px), 0)
    draw = ImageDraw.Draw(kept)
    for tri in tris[sorted(set().union(*(w['tris'] for w in found)))] if found else []:
        draw.polygon([(float(uv[k, 0]) * px, float(uv[k, 1]) * px) for k in tri], fill=255)
    glass &= np.asarray(kept) > 0
    # what is bright inside a window is glass too (a room seen through it), the dark bars between the panes not
    inside = Image.new('L', (px, px), 0)
    draw = ImageDraw.Draw(inside)
    middles = pos[tris].mean(1)
    for w in found:
        rel = middles - w['n'] * w['d']
        at = (np.abs(rel @ w['t'] - w['a']) < w['w'] / 2) & (np.abs(middles[:, 1] - w['y']) < w['h'] / 2) & (np.abs(middles @ w['n'] - w['d']) < FLAT) & wall
        for tri in tris[at]:
            draw.polygon([(float(uv[k, 0]) * px, float(uv[k, 1]) * px) for k in tri], fill=255)
    glass |= (np.asarray(inside) > 0) & (pixels.max(2) > glass_opts['val'] * INSIDE)
    # no shutter goes over glass (a window found only in part has more of it close by)
    near_glass = np.asarray(Image.fromarray((glass * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0
    if opts.get('shutters', True):
        placed, sp, sn, su, si = shutter_boxes(pos, uv, tris, normals, near_glass, found, uv_box)

    panel = boards(panel_w, strip)
    grey = (np.tile(panel, (1, px // panel_w + 1))[:, :px] * 255).astype(np.uint8)
    picture = Image.new('RGB', (px, tall))
    low = color.resize((px, own), Image.LANCZOS)
    picture.paste(low, (0, 0))
    # the picture's last row, drawn on into the gutter, so it doesn't blur into the boards
    picture.paste(low.crop((0, own - 1, px, own)).resize((px, GUTTER)), (0, own))
    picture.paste(Image.fromarray(np.stack([grey] * 3, -1)), (0, own + GUTTER))
    picture.save(f'{out}/color.webp', 'WEBP', quality=82, method=6)
    if relief is not None:
        flat = Image.new('RGB', (px, tall), (128, 128, 255))
        small = relief.resize((px, own), Image.LANCZOS)
        flat.paste(small, (0, 0))
        flat.paste(small.crop((0, own - 1, px, own)).resize((px, GUTTER)), (0, own))
        flat.save(f'{out}/normal.webp', 'WEBP', quality=82, method=6)
    mask = np.zeros((tall, px, 3), np.uint8)
    mask[:own, :, 1] = np.asarray(Image.fromarray((glass * 255).astype(np.uint8)).resize((px, own), Image.NEAREST))
    mask[own + GUTTER:, :, 2] = 255
    # the zones change slowly: half as fine is enough (and a third of the graphics memory a picture takes)
    Image.fromarray(mask).resize((px // 2, tall // 2), Image.BILINEAR).save(f'{out}/mask.webp', 'WEBP', lossless=True)

    srgb = np.asarray(picture).astype(np.float64) / 255
    lum = np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4) @ np.array([0.2126, 0.7152, 0.0722])
    mean = [0.0, float(lum[:own][mask[:own, :, 1] > 0].mean()) if glass.any() else 0.0, float(lum[own + GUTTER:, :panel_w].mean())]
    json.dump(
        {'vScale': own / tall, 'mean': mean, 'windows': len(found), 'shuttered': placed, 'position': sp, 'normal': sn, 'uv': su, 'index': si},
        open(f'{out}/shutters.json', 'w'),
    )
    print(f'{src}: glass {glass.mean():.4f} of the picture, {len(found)} windows, shutters on {placed}')


main()
