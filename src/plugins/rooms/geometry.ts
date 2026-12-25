/**
 * Geometry for room shells: boxes and panels with texture coordinates in world units (a material
 * tiles evenly over walls of any size, edges line up from piece to piece). Pure arrays; the plugin
 * turns them into three.js geometry.
 */

/** Where an edge crosses whole blocks across the ground, with both its ends (shares of its length). */
function cuts(a: readonly [number, number, number], b: readonly [number, number, number]): number[] {
  const k = Math.abs(b[0] - a[0]) >= Math.abs(b[2] - a[2]) ? 0 : 2
  const long = b[k] - a[k]
  const out = [0]
  const step = Math.sign(long)
  if (step)
    for (let c = step > 0 ? Math.floor(a[k]) + 1 : Math.ceil(a[k]) - 1; (b[k] - c) * step > 1e-4; c += step)
      if ((c - a[k]) * step > 1e-4) out.push((c - a[k]) / long)
  out.push(1)
  return out
}

export class MeshBuilder {
  readonly pos: number[] = []
  readonly nor: number[] = []
  readonly uv: number[] = []
  readonly col: number[] = []
  readonly idx: number[] = []

  constructor(
    /** Texture repeats per world unit. */
    private scale = 1,
  ) {}

  get empty(): boolean {
    return this.idx.length === 0
  }

  /**
   * A quad from 4 corners (counter-clockwise seen from the front), uv from world coordinates. It is cut at every whole
   * block: the world's curve bends vertices, so a long face with corners alone would part from its shorter neighbours.
   */
  quad(p: ReadonlyArray<readonly [number, number, number]>, n: readonly [number, number, number], shade: readonly number[] = []): void {
    const base = this.pos.length / 3
    const across = cuts(p[0]!, p[1]!)
    const up = cuts(p[1]!, p[2]!)
    // uv: project on the plane the normal is most across
    const ax = Math.abs(n[0])
    const ay = Math.abs(n[1])
    for (const v of up)
      for (const u of across) {
        const at = (c0: number, c1: number, c2: number, c3: number) => (c0 + (c1 - c0) * u) * (1 - v) + (c3 + (c2 - c3) * u) * v
        const x = at(p[0]![0], p[1]![0], p[2]![0], p[3]![0])
        const y = at(p[0]![1], p[1]![1], p[2]![1], p[3]![1])
        const z = at(p[0]![2], p[1]![2], p[2]![2], p[3]![2])
        this.pos.push(x, y, z)
        this.nor.push(n[0], n[1], n[2])
        if (ay >= ax && ay >= Math.abs(n[2])) this.uv.push(x * this.scale, z * this.scale)
        else if (ax >= Math.abs(n[2])) this.uv.push(z * this.scale, y * this.scale)
        else this.uv.push(x * this.scale, y * this.scale)
        const s = at(shade[0] ?? 1, shade[1] ?? 1, shade[2] ?? 1, shade[3] ?? 1)
        this.col.push(s, s, s)
      }
    const row = across.length
    for (let j = 0; j + 1 < up.length; j++)
      for (let i = 0; i + 1 < row; i++) {
        const o = base + j * row + i
        this.idx.push(o, o + 1, o + row + 1, o, o + row + 1, o + row)
      }
  }

  /** An axis-aligned box; `skip` leaves faces out (e.g. 'top' when a cap sits on it), `shade` darkens by height. */
  box(
    min: readonly [number, number, number],
    max: readonly [number, number, number],
    skip: ReadonlyArray<'top' | 'bottom' | 'px' | 'nx' | 'pz' | 'nz'> = [],
    shade?: (y: number) => number,
  ): void {
    const [x0, y0, z0] = min
    const [x1, y1, z1] = max
    if (x1 <= x0 || y1 <= y0 || z1 <= z0) return
    const hi = shade?.(y1) ?? 1
    const lo = shade?.(y0) ?? 1
    if (!skip.includes('top'))
      this.quad(
        [
          [x0, y1, z1],
          [x1, y1, z1],
          [x1, y1, z0],
          [x0, y1, z0],
        ],
        [0, 1, 0],
        shade && [hi, hi, hi, hi],
      )
    if (!skip.includes('bottom'))
      this.quad(
        [
          [x0, y0, z0],
          [x1, y0, z0],
          [x1, y0, z1],
          [x0, y0, z1],
        ],
        [0, -1, 0],
        shade && [lo, lo, lo, lo],
      )
    if (!skip.includes('pz'))
      this.quad(
        [
          [x0, y0, z1],
          [x1, y0, z1],
          [x1, y1, z1],
          [x0, y1, z1],
        ],
        [0, 0, 1],
        shade && [lo, lo, hi, hi],
      )
    if (!skip.includes('nz'))
      this.quad(
        [
          [x1, y0, z0],
          [x0, y0, z0],
          [x0, y1, z0],
          [x1, y1, z0],
        ],
        [0, 0, -1],
        shade && [lo, lo, hi, hi],
      )
    if (!skip.includes('px'))
      this.quad(
        [
          [x1, y0, z1],
          [x1, y0, z0],
          [x1, y1, z0],
          [x1, y1, z1],
        ],
        [1, 0, 0],
        shade && [lo, lo, hi, hi],
      )
    if (!skip.includes('nx'))
      this.quad(
        [
          [x0, y0, z0],
          [x0, y0, z1],
          [x0, y1, z1],
          [x0, y1, z0],
        ],
        [-1, 0, 0],
        shade && [lo, lo, hi, hi],
      )
  }

  /**
   * A moulding along a wall: a board `out` deep from `y0` to `y1` (its underside open), its upper edge cut slanting
   * over its whole depth. Seen from far a flat top is thinner than a pixel and breaks into dashes; a slope is not.
   * `face`: the wall's own face across, `into`: which way the room is (±1).
   */
  moulding(alongX: boolean, a: number, b: number, y0: number, y1: number, face: number, into: 1 | -1, out: number): void {
    const cut = Math.max(y0, y1 - out)
    const front = face + into * out
    // from left to right as seen from the room
    const [l, r] = alongX === into > 0 ? [a, b] : [b, a]
    const at = (along: number, y: number, across: number): [number, number, number] => (alongX ? [along, y, across] : [across, y, along])
    const slope = Math.hypot(out, y1 - cut) || 1
    const [flat, up] = [((y1 - cut) / slope) * into, out / slope]
    this.quad([at(l, y0, front), at(r, y0, front), at(r, cut, front), at(l, cut, front)], alongX ? [0, 0, into] : [into, 0, 0])
    this.quad([at(l, cut, front), at(r, cut, front), at(r, y1, face), at(l, y1, face)], alongX ? [0, up, flat] : [flat, up, 0])
  }

  /**
   * A hanging cloth panel (a curtain): `width` along the wall from `a`, hanging from `top` to
   * `bottom`, with `folds` soft waves of `depth`, its middle at `perp` across the wall.
   */
  cloth(alongX: boolean, a: number, width: number, perp: number, top: number, bottom: number, folds: number, depth: number, facing: 1 | -1): void {
    const n = Math.max(4, Math.round(folds * 6))
    const base = this.pos.length / 3
    for (let i = 0; i <= n; i++) {
      const t = i / n
      const along = a + t * width
      // folds deepen towards the bottom (gathered at the rod, falling open)
      // (it ends on a crest: an edge seen from the side is a line that breaks into dashes)
      const wave = Math.cos(t * folds * Math.PI * 2) * depth
      const dw = -Math.sin(t * folds * Math.PI * 2) * folds * Math.PI * 2 * depth
      for (const [y, grow] of [
        [top, 0.55],
        [bottom, 1],
      ] as const) {
        const off = perp + wave * grow * facing
        const nx = alongX ? -dw * grow : facing
        const nz = alongX ? facing : -dw * grow
        const len = Math.hypot(nx, nz) || 1
        if (alongX) this.pos.push(along, y, off)
        else this.pos.push(off, y, along)
        this.nor.push((alongX ? nx : nz) / len, 0, (alongX ? nz : nx) / len)
        this.uv.push(along * this.scale, y * this.scale)
        // inner folds a little darker
        const s = 0.86 + 0.14 * (0.5 + 0.5 * Math.sin(t * folds * Math.PI * 2 + Math.PI / 2))
        this.col.push(s, s, s)
      }
    }
    for (let i = 0; i < n; i++) {
      const p = base + i * 2
      // front faces towards `facing` (the winding flips between walls along x and along z)
      if (alongX ? facing === -1 : facing === 1) this.idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3)
      else this.idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2)
    }
  }
}
