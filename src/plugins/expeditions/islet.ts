/** An islet as a small model on a table, seen from a corner: painted from its layout (gen.ts), with the shallows round it, its trees and the flag at the route's end. */
import { hash01, Top, type Layout, type Shape } from './gen'

type Rgb = readonly [number, number, number]
type Pen = Pick<
  CanvasRenderingContext2D,
  'fillStyle' | 'strokeStyle' | 'lineWidth' | 'globalAlpha' | 'beginPath' | 'moveTo' | 'lineTo' | 'closePath' | 'fill' | 'stroke' | 'arc' | 'ellipse'
>

/** Of each top (`Top`): how it is lit from above; its sides are the same darker. */
const TOPS: Record<Exclude<Top, Top.Water>, Rgb> = {
  [Top.Sand]: [242, 221, 172],
  [Top.Grass]: [142, 198, 92],
  [Top.Stone]: [158, 156, 170],
  [Top.Planks]: [186, 138, 96],
}
const SEA: Rgb = [96, 196, 214]
const SNOW: Rgb = [244, 248, 255]
const LEAVES: Record<Shape, Rgb> = { caves: [86, 158, 92], cape: [112, 148, 84], spring: [92, 172, 84] }
/** How far out (cells) the shallows are seen, and how often a tree stands on grass or sand. */
const SHALLOWS = 4
/** Down for a step across, and room over the ground for hills and trees (both in halves of a cell). */
const FLAT = 0.56
const ABOVE = 7
const TREES = { grass: 0.05, sand: 0.012 }

const css = ([r, g, b]: Rgb, light: number) =>
  `rgb(${Math.round(Math.min(255, r * light))} ${Math.round(Math.min(255, g * light))} ${Math.round(Math.min(255, b * light))})`

/** Steps from each cell of water to the nearest land, no further than `far`. */
export function shallows(l: Layout, far = SHALLOWS): Uint8Array {
  const out = new Uint8Array(l.w * l.d).fill(far + 1)
  let edge: number[] = []
  for (let i = 0; i < out.length; i++) if (l.top[i] !== Top.Water) (edge.push(i), (out[i] = 0))
  for (let n = 1; n <= far; n++) {
    const next: number[] = []
    for (const i of edge)
      for (const j of [i - 1, i + 1, i - l.w, i + l.w])
        if (j >= 0 && j < out.length && Math.abs((j % l.w) - (i % l.w)) < 2 && out[j]! > n) (next.push(j), (out[j] = n))
    edge = next
  }
  return out
}

/** Its height to its width. */
export const LOW = 0.74

/** Paint it `size` px wide, `LOW` as high; `snow`: it is winter there. */
export function paintIslet(g: Pen, l: Layout, shape: Shape, seed: number, size: number, snow = false): void {
  const near = shallows(l)
  // the land alone fills the picture
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity]
  for (let i = 0; i < near.length; i++) {
    if (near[i]! > 2) continue
    const x = i % l.w
    const z = (i - x) / l.w
    ;[x0, x1, y0, y1] = [Math.min(x0, x - z), Math.max(x1, x - z), Math.min(y0, x + z), Math.max(y1, x + z)]
  }
  /** Half a cell across and down, and a block up. */
  const a = Math.min((size * 0.98) / (x1 - x0 + 2), (size * LOW * 0.98) / ((y1 - y0 + 2) * FLAT + ABOVE))
  const b = a * FLAT
  const up = a * 1.15
  const ox = size / 2 - ((x0 + x1) / 2) * a
  const oy = (size * LOW) / 2 - ((y0 + y1) / 2) * b + (ABOVE * a) / 2
  const quad = (fill: string, ...p: number[]) => {
    g.beginPath()
    g.moveTo(p[0]!, p[1]!)
    for (let i = 2; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!)
    g.closePath()
    g.fillStyle = fill
    g.strokeStyle = fill
    g.lineWidth = 0.7
    g.fill()
    g.stroke()
  }
  const tall = (x: number, z: number) => {
    const i = x + z * l.w
    return x < 0 || z < 0 || x >= l.w || z >= l.d || l.top[i] === Top.Water ? 0 : Math.max(l.height[i]!, l.roof[i]!)
  }
  for (let s = 0; s < l.w + l.d - 1; s++)
    for (let x = Math.max(0, s - l.d + 1); x <= Math.min(s, l.w - 1); x++) {
      const z = s - x
      const i = x + z * l.w
      const px = ox + (x - z) * a
      const ground = oy + (x + z) * b
      const kind = l.top[i] as Top
      if (kind === Top.Water) {
        const d = near[i]!
        if (d > SHALLOWS) continue
        g.globalAlpha = 0.95 - (d - 1) * 0.24
        quad(css(SEA, 1.12 - d * 0.05), px, ground - b, px + a, ground, px, ground + b, px - a, ground)
        g.globalAlpha = 1
        continue
      }
      const h = tall(x, z)
      const roofed = l.roof[i]! > l.height[i]!
      const c = snow && kind !== Top.Planks ? SNOW : roofed ? TOPS[Top.Stone] : TOPS[kind]
      const side = roofed ? TOPS[Top.Stone] : kind === Top.Grass ? ([168, 122, 84] as const) : TOPS[kind]
      const y = ground - h * up
      const left = tall(x, z + 1)
      const right = tall(x + 1, z)
      if (h > left) quad(css(side, 0.84), px - a, y, px, y + b, px, y + b + (h - left) * up, px - a, y + (h - left) * up)
      if (h > right) quad(css(side, 0.68), px + a, y, px, y + b, px, y + b + (h - right) * up, px + a, y + (h - right) * up)
      quad(css(c, 0.96 + hash01(seed, x, z, 71) * 0.08 + h * 0.012), px, y - b, px + a, y, px, y + b, px - a, y)
      const tree = kind === Top.Grass ? TREES.grass : kind === Top.Sand && !roofed ? TREES.sand : 0
      if (hash01(seed, x, z, 72) < tree) crown(g, px, y, a * (1.5 + hash01(seed, x, z, 73) * 0.7), snow ? SNOW : LEAVES[shape])
      if (x === l.goal.x && z === l.goal.z) flag(g, px, y, a)
    }
}

function crown(g: Pen, x: number, y: number, r: number, c: Rgb): void {
  g.fillStyle = 'rgb(40 50 40 / .18)'
  g.beginPath()
  g.ellipse(x, y, r * 1.05, r * 0.55, 0, 0, Math.PI * 2)
  g.fill()
  g.strokeStyle = '#8a6242'
  g.lineWidth = r * 0.34
  g.beginPath()
  g.moveTo(x, y)
  g.lineTo(x, y - r * 1.3)
  g.stroke()
  for (const [dx, dy, k, light] of [
    [0, 1.7, 1, 0.82],
    [-0.15, 2.05, 0.82, 1],
    [-0.3, 2.35, 0.42, 1.2],
  ] as const) {
    g.fillStyle = css(c, light)
    g.beginPath()
    g.arc(x + dx * r, y - dy * r, r * k, 0, Math.PI * 2)
    g.fill()
  }
}

function flag(g: Pen, x: number, y: number, a: number): void {
  g.strokeStyle = '#6b4a36'
  g.lineWidth = a * 0.3
  g.beginPath()
  g.moveTo(x, y)
  g.lineTo(x, y - a * 5.2)
  g.stroke()
  g.fillStyle = '#ef6a5b'
  g.beginPath()
  g.moveTo(x, y - a * 5.3)
  g.lineTo(x + a * 2.9, y - a * 4.4)
  g.lineTo(x, y - a * 3.4)
  g.closePath()
  g.fill()
}
