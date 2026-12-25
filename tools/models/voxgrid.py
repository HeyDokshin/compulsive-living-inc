"""
The voxel grid the model generators draw on, and a few shapes.

Model format (see docs/05-plugins.md): layers bottom → top, rows back (-z) → front (+z),
chars left → right (x), '.' = empty, palette char → color.
"""


class Grid:
    def __init__(self):
        self.v = {}
        self.balls = []  # the ellipsoids drawn, for a grid that redraws them finer: (centre, radii, only_top)

    def set(self, x, y, z, c):
        self.v[(int(x), int(y), int(z))] = c

    def get(self, x, y, z):
        return self.v.get((int(x), int(y), int(z)))

    def has(self, x, y, z):
        return (int(x), int(y), int(z)) in self.v

    def layers(self):
        xs = [k[0] for k in self.v]
        ys = [k[1] for k in self.v]
        zs = [k[2] for k in self.v]
        x0, x1, y0, y1, z0, z1 = min(xs), max(xs), min(ys), max(ys), min(zs), max(zs)
        out = []
        for y in range(y0, y1 + 1):
            rows = []
            for z in range(z0, z1 + 1):
                rows.append(''.join(self.v.get((x, y, z), '.') for x in range(x0, x1 + 1)))
            out.append(rows)
        return out


def h01(x, y, z, s=0):
    """Deterministic hash → [0, 1)."""
    n = (x * 374761393 + y * 668265263 + z * 2147483647 + s * 1442695041) & 0xFFFFFFFF
    n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65536


def ellipsoid(g, cx, cy, cz, rx, ry, rz, color, only_top=False):
    g.balls.append(((cx, cy, cz), (rx, ry, rz), only_top))
    for x in range(int(cx - rx) - 1, int(cx + rx) + 2):
        for y in range(int(cy - ry) - 1, int(cy + ry) + 2):
            if only_top and y + 0.5 < cy:
                continue
            for z in range(int(cz - rz) - 1, int(cz + rz) + 2):
                d = ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 + ((z + 0.5 - cz) / rz) ** 2
                if d <= 1:
                    g.set(x, y, z, color(x, y, z) if callable(color) else color)


def refine(v):
    """
    The same thing on a grid twice as fine: every voxel becomes eight, and the outer corners and edges
    of what is at least two voxels thick lose their little voxel, so a ball is rounder and a box has a
    worked edge. Thin parts (stems, strings, posts one voxel thick) keep their shape.
    """
    out = {}
    for (x, y, z), c in v.items():
        for i in (0, 1):
            for j in (0, 1):
                for k in (0, 1):
                    d = (2 * i - 1, 2 * j - 1, 2 * k - 1)
                    # along each axis: open on this side and backed from the other
                    bare = [
                        (x + d[0], y, z) not in v and (x - d[0], y, z) in v,
                        (x, y + d[1], z) not in v and (x, y - d[1], z) in v,
                        (x, y, z + d[2]) not in v and (x, y, z - d[2]) in v,
                    ]
                    if sum(bare) >= 2:
                        continue
                    out[(2 * x + i, 2 * y + j, 2 * z + k)] = c
    return out
