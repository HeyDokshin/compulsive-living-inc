/**
 * The island in small, for the table in the office, and how its map lies on the wall (pure, tested in
 * tests/plugins/administration/hall.test.ts): both are made of the land as the maps read it.
 */
export interface Land {
  x: number
  z: number
  w: number
  d: number
  /** Y one stands at, per cell. */
  height: ArrayLike<number>
  kind: ArrayLike<number>
  land: { x: number; z: number; w: number; d: number }
}

/** A square of the place with all the land in it, `margin` cells of sea round that. */
export function squareOf(m: Pick<Land, 'land'>, margin: number): { x: number; z: number; size: number } {
  const size = Math.max(m.land.w, m.land.d) + margin * 2
  return { x: m.land.x + m.land.w / 2 - size / 2, z: m.land.z + m.land.d / 2 - size / 2, size }
}

export interface Relief {
  position: Float32Array
  /** Where on the picture of the whole place each corner lies (0…1, v down). */
  uv: Float32Array
  index: number[]
  /** How high the land is at a point of the place (blocks of the model). */
  at(x: number, z: number): number
}

/**
 * The land as a carved board `width` blocks across, its middle at 0, the sea at height 0. `step`: cells to a facet;
 * `rise`: how many times steeper than it is; `water`: what kind of cell is not land.
 */
export function relief(m: Land, opts: { width: number; step: number; rise: number; margin: number; water: (kind: number) => boolean }): Relief {
  const { x, z, size } = squareOf(m, opts.margin)
  const n = Math.max(2, Math.round(size / opts.step))
  const k = opts.width / size
  let low = Infinity
  for (let i = 0; i < m.w * m.d; i++) if (!opts.water(m.kind[i]!)) low = Math.min(low, m.height[i]!)
  /** The shore stands a little out of the water. */
  const cell = (cx: number, cz: number): number => {
    if (cx < m.x || cz < m.z || cx >= m.x + m.w || cz >= m.z + m.d) return 0
    const i = cx - m.x + (cz - m.z) * m.w
    return opts.water(m.kind[i]!) ? 0 : (m.height[i]! - low + 0.5) * k * opts.rise
  }
  // (a corner is as high as the cells about it on the average: hills come out round)
  const corner = (px: number, pz: number): number => {
    const cx = Math.round(px)
    const cz = Math.round(pz)
    return (cell(cx - 1, cz - 1) + cell(cx, cz - 1) + cell(cx - 1, cz) + cell(cx, cz)) / 4
  }
  const position = new Float32Array((n + 1) ** 2 * 3)
  const uv = new Float32Array((n + 1) ** 2 * 2)
  const index: number[] = []
  for (let j = 0, v = 0; j <= n; j++)
    for (let i = 0; i <= n; i++, v++) {
      const px = x + (i / n) * size
      const pz = z + (j / n) * size
      position.set([(i / n - 0.5) * opts.width, corner(px, pz), (j / n - 0.5) * opts.width], v * 3)
      uv.set([(px - m.x) / m.w, (pz - m.z) / m.d], v * 2)
      if (i < n && j < n) index.push(v, v + n + 1, v + 1, v + 1, v + n + 1, v + n + 2)
    }
  return { position, uv, index, at: corner }
}

/** Where a point of the place is on the model (blocks from its middle), or null off its edge. */
export function onModel(m: Pick<Land, 'land'>, margin: number, width: number, x: number, z: number): { x: number; z: number } | null {
  const s = squareOf(m, margin)
  const u = (x - s.x) / s.size - 0.5
  const v = (z - s.z) / s.size - 0.5
  return Math.abs(u) > 0.49 || Math.abs(v) > 0.49 ? null : { x: u * width, z: v * width }
}

/** How the picture of the place lies on a chart w × h: all its land in the middle, `pad` free round it (pixels to a cell, and where cell 0, 0 is). */
export function onChart(m: Land, w: number, h: number, pad: number): { k: number; x: number; y: number } {
  const k = Math.min((w - pad * 2) / m.land.w, (h - pad * 2) / m.land.d)
  return { k, x: w / 2 - (m.land.x - m.x + m.land.w / 2) * k, y: h / 2 - (m.land.z - m.z + m.land.d / 2) * k }
}

/** A house or a tree on the model: its middle and foot (blocks of the model), how wide, what colour its walls and its roof are. */
export interface Bit {
  x: number
  y: number
  z: number
  size: number
  /** Null: a tree, all of it `roof`. */
  wall: Rgb | null
  roof: Rgb
}
export type Rgb = readonly [number, number, number]

const RING = 6

/** Little houses with a gable and pointed trees, all in one mesh of flat faces. */
export function carve(bits: readonly Bit[]): { position: Float32Array; color: Float32Array } {
  const position: number[] = []
  const color: number[] = []
  const face = (b: Bit, c: Rgb, ...p: number[]) => {
    for (let i = 0; i < p.length; i += 3) {
      position.push(b.x + p[i]! * b.size, b.y + p[i + 1]! * b.size, b.z + p[i + 2]! * b.size)
      color.push(...c)
    }
  }
  const quad = (b: Bit, c: Rgb, p: readonly number[], q: readonly number[], r: readonly number[], s: readonly number[]) =>
    face(b, c, ...p, ...q, ...r, ...p, ...r, ...s)
  for (const b of bits) {
    if (!b.wall) {
      for (let i = 0; i < RING; i++) {
        const a = (i / RING) * Math.PI * 2
        const e = ((i + 1) / RING) * Math.PI * 2
        face(b, b.roof, 0, 1.3, 0, Math.sin(a) / 2, 0.15, Math.cos(a) / 2, Math.sin(e) / 2, 0.15, Math.cos(e) / 2)
      }
      continue
    }
    const [w, h, t, o] = [0.42, 0.5, 0.95, 0.52]
    quad(b, b.wall, [-w, 0, w], [w, 0, w], [w, h, w], [-w, h, w])
    quad(b, b.wall, [w, 0, w], [w, 0, -w], [w, h, -w], [w, h, w])
    quad(b, b.wall, [w, 0, -w], [-w, 0, -w], [-w, h, -w], [w, h, -w])
    quad(b, b.wall, [-w, 0, -w], [-w, 0, w], [-w, h, w], [-w, h, -w])
    face(b, b.wall, -w, h, w, w, h, w, 0, t, w, w, h, -w, -w, h, -w, 0, t, -w)
    // (the roof reaches over the walls)
    quad(b, b.roof, [o, h - 0.08, o], [o, h - 0.08, -o], [0, t, -o], [0, t, o])
    quad(b, b.roof, [-o, h - 0.08, -o], [-o, h - 0.08, o], [0, t, o], [0, t, -o])
  }
  return { position: new Float32Array(position), color: new Float32Array(color) }
}
