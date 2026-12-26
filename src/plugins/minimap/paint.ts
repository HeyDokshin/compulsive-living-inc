/**
 * Drawing the maps. The base (land, water, paths, trees) is drawn once per change of the land, the fog
 * once per newly seen square; each frame only lays them down, turned, with the marks on top. Icons keep
 * their size on screen and stay upright however the map turns.
 */
import { ui } from '@sdk'
import { atEdge, Cell, distanceTo, FOG_CELL, isWater, placeLabels, type Fog, type LabelSpot, type MapData } from './mapData'

type RGB = readonly [number, number, number]

export const SEA = '#6fc3dd'
const FOG = '#e4ebee'
const RIM = '#fffaf0'
const INK = '#4a3b30'
const SEA_NEAR: RGB = [150, 221, 232]
const SEA_FAR: RGB = [111, 195, 221]
const RIVER: RGB = [104, 178, 226]
const POND: RGB = [122, 196, 205]
const FOAM: RGB = [240, 251, 250]
/** How far from the edge of the full map what lies past it waits (in its own sizes), and the arrow that points there. */
const EDGE = 0.95
const ARROW = 0.3
/** Cells from the coast to open sea. */
const SHELF = 7

export function rgb(hex: string): RGB {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16)
  return Number.isNaN(n) ? [155, 214, 122] : [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/**
 * The place drawn `k` pixels per block: soft coasts with foam, ledges as dark lines, paths, trees. Runs a
 * row of pixels at a time (some tens of ms in all); the canvas changes only at the very end.
 */
export function* drawBase(
  canvas: HTMLCanvasElement,
  m: MapData,
  look: {
    k: number
    ground: number
    color(block: string): RGB
    trees: Iterable<{ x: number; z: number }>
    relief?: (x: number, z: number) => number
  },
): Generator<void, void> {
  const { k, ground } = look
  const { w, d } = m
  const img = new ImageData(w * k, d * k)
  const out = img.data
  const colors = m.blocks.map(look.color)
  const toLand = distanceTo(m, (c) => !isWater(c), SHELF)
  const corner = [0, 0, 0, 0]
  const weight = [0, 0, 0, 0]
  for (let py = 0, o = 0; py < d * k; py++) {
    const v = (py + 0.5) / k - 0.5
    const j = Math.floor(v)
    const fv = v - j
    const j0 = Math.max(0, j) * w
    const j1 = Math.min(d - 1, j + 1) * w
    yield
    for (let px = 0; px < w * k; px++, o += 4) {
      const u = (px + 0.5) / k - 0.5
      const i = Math.floor(u)
      const fu = u - i
      const i0 = Math.max(0, i)
      const i1 = Math.min(w - 1, i + 1)
      corner[0] = j0 + i0
      corner[1] = j0 + i1
      corner[2] = j1 + i0
      corner[3] = j1 + i1
      weight[0] = (1 - fu) * (1 - fv)
      weight[1] = fu * (1 - fv)
      weight[2] = (1 - fu) * fv
      weight[3] = fu * fv
      let land = 0
      let paved = 0
      let high = 0
      let low = 255
      let sum = 0
      let off = 0
      let river = 0
      let pond = 0
      for (let c = 0; c < 4; c++) {
        const at = corner[c]!
        const q = weight[c]!
        const kind = m.kind[at]!
        off += toLand[at]! * q
        if (isWater(kind)) {
          if (kind === Cell.River) river += q
          else if (kind === Cell.Pond) pond += q
          continue
        }
        land += q
        if (kind !== Cell.Land) paved += q
        const h = m.height[at]!
        sum += h * q
        if (h > high) high = h
        if (h < low) low = h
      }
      let r: number
      let gg: number
      let b: number
      if (land >= 0.5) {
        // paths and decks stay crisp, the ground's own colors run into each other
        const onPath = paved > land / 2
        let n = 0
        r = gg = b = 0
        for (let c = 0; c < 4; c++) {
          const at = corner[c]!
          const kind = m.kind[at]!
          if (isWater(kind) || (kind !== Cell.Land) !== onPath) continue
          const col = colors[m.top[at]!]!
          const q = weight[c]!
          n += q
          r += col[0] * q
          gg += col[1] * q
          b += col[2] * q
        }
        const up = low < high ? (sum / land - low) / (high - low) : 1
        let shade = 1 + Math.max(-1, Math.min(6, (up >= 0.5 ? high : low) - ground)) * 0.045
        if (look.relief && !onPath) {
          const h0 = look.relief(m.x + u + 0.5, m.z + v + 0.5)
          const dh = look.relief(m.x + u, m.z + v) - look.relief(m.x + u + 1, m.z + v + 1)
          shade *= Math.max(0.88, Math.min(1.12, 1 + h0 * 0.075 - dh * 0.22))
        }
        if (low < high && Math.abs(up - 0.5) < 0.16) shade *= 0.74
        else if (land < 0.64) shade *= 0.9
        else if (onPath && paved < land * 0.66) shade *= 0.88
        const q = shade / (n || 1)
        r *= q
        gg *= q
        b *= q
      } else {
        const still = river + pond > (1 - land) / 2
        const deep = Math.min(1, Math.max(0, (off - 0.5) / (SHELF - 1)))
        const near = still ? (river >= pond ? RIVER : POND) : SEA_NEAR
        const far = still ? near : SEA_FAR
        const foam = land > (still ? 0.4 : 0.3) ? (still ? 0.35 : 0.75) : 0
        r = (near[0] + (far[0] - near[0]) * deep) * (1 - foam) + FOAM[0] * foam
        gg = (near[1] + (far[1] - near[1]) * deep) * (1 - foam) + FOAM[1] * foam
        b = (near[2] + (far[2] - near[2]) * deep) * (1 - foam) + FOAM[2] * foam
      }
      out[o] = r
      out[o + 1] = gg
      out[o + 2] = b
      out[o + 3] = 255
    }
  }
  canvas.width = w * k
  canvas.height = d * k
  const g = canvas.getContext('2d')!
  g.putImageData(img, 0, 0)
  g.save()
  g.scale(k, k)
  g.translate(-m.x, -m.z)
  for (const [color, dx, dz, r] of [
    ['rgba(40, 70, 40, 0.25)', 0.25, 0.35, 1.05],
    ['#5c9650', 0, 0, 1],
    ['#7db566', -0.25, -0.28, 0.55],
  ] as const) {
    g.fillStyle = color
    g.beginPath()
    for (const t of look.trees) {
      if (t.x < m.x || t.z < m.z || t.x >= m.x + w || t.z >= m.z + d) continue
      g.moveTo(t.x + dx + r, t.z + dz)
      g.arc(t.x + dx, t.z + dz, r, 0, Math.PI * 2)
    }
    g.fill()
  }
  g.restore()
}

/** The fog, one pixel per square and a rim of fog round it (stretched softly when laid on the map). */
export function drawFog(canvas: HTMLCanvasElement, fog: Fog, soft: number): void {
  const W = fog.cols + 2
  const H = fog.rows + 2
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')!
  const img = g.createImageData(W, H)
  const [r, gg, b] = rgb(FOG)
  for (let y = 0, o = 0; y < H; y++)
    for (let x = 0; x < W; x++, o += 4) {
      let hidden = 0
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (!fog.seenSquare(x - 1 + i, y - 1 + j)) hidden++
      const a = (hidden / 9) * (1 + soft)
      img.data[o] = r
      img.data[o + 1] = gg
      img.data[o + 2] = b
      img.data[o + 3] = Math.min(255, a * 255)
    }
  g.putImageData(img, 0, 0)
}

/** A mark to draw this frame. */
export interface Pin {
  x: number
  z: number
  color: string
  icon: string
  label: string
  ring: number
  /** Kept at the map's edge when it's further out. */
  always: boolean
}

export interface View {
  data: MapData
  base: HTMLCanvasElement
  /** Null — nothing is hidden. */
  fog: HTMLCanvasElement | null
  player: { x: number; z: number; rotY: number } | null
  footprints: ReadonlyArray<{ x: number; z: number; w: number; d: number }>
  people: ReadonlyArray<{ x: number; z: number }>
  pins: readonly Pin[]
}

const chips = new Map<string, HTMLCanvasElement>()

/** An icon on a round chip, drawn once per look and size. */
function chip(icon: string, color: string, size: number): HTMLCanvasElement {
  const px = Math.round(size)
  const key = `${icon}|${color}|${px}`
  let c = chips.get(key)
  if (c) return c
  if (chips.size > 200) chips.clear() // sizes of windows long resized
  c = document.createElement('canvas')
  c.width = c.height = px
  const g = c.getContext('2d')!
  const r = px / 2
  g.beginPath()
  g.arc(r, r, r * 0.9, 0, Math.PI * 2)
  g.fillStyle = RIM
  g.fill()
  g.lineWidth = Math.max(1, px * 0.1)
  g.strokeStyle = color
  g.stroke()
  const own = ui.iconFor(icon)
  if (own) ui.drawIcon(g, own, r, r, px * 0.66, INK)
  else {
    g.font = `${Math.round(px * 0.56)}px system-ui, sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = INK
    g.fillText(icon, r, r * 1.08)
  }
  chips.set(key, c)
  return c
}

const at: [number, number] = [0, 0]

/** The arrow at the edge of the full map, just past a chip: that way. */
function arrow(g: CanvasRenderingContext2D, x: number, y: number, turn: number, s: number, color: string): void {
  g.save()
  g.translate(x, y)
  g.rotate(turn)
  g.beginPath()
  g.moveTo(s * (0.5 + ARROW), 0)
  g.lineTo(s * 0.53, -s * ARROW * 0.8)
  g.lineTo(s * 0.53, s * ARROW * 0.8)
  g.closePath()
  g.fillStyle = color
  g.fill()
  g.restore()
}

/** `unit`: canvas pixels per CSS pixel. `round`: the map is a disc round the player. What is further out and to be found waits at its rim (or at the full map's edge, an arrow by it). */
export function paint(
  g: CanvasRenderingContext2D,
  view: View,
  opts: { radius: number; center: { x: number; z: number } | null; turn: number; unit: number; icon: number; round: boolean; labels: boolean },
): void {
  const W = g.canvas.width
  const H = g.canvas.height
  const { data: m, player } = view
  const { turn, unit, radius } = opts
  const mid = opts.center ?? player
  const scale = Math.min(W, H) / 2 / radius
  const cx = mid ? mid.x : m.land.x + m.land.w / 2
  const cz = mid ? mid.z : m.land.z + m.land.d / 2
  const cos = Math.cos(turn)
  const sin = Math.sin(turn)
  const screen = (x: number, z: number) => {
    const dx = (x - cx) * scale
    const dz = (z - cz) * scale
    at[0] = W / 2 + dx * cos - dz * sin
    at[1] = H / 2 + dx * sin + dz * cos
  }
  g.fillStyle = view.fog ? FOG : SEA
  g.fillRect(0, 0, W, H)
  g.save()
  g.translate(W / 2, H / 2)
  g.rotate(turn)
  g.scale(scale, scale)
  g.translate(-cx, -cz)
  g.imageSmoothingEnabled = true
  g.imageSmoothingQuality = 'high'
  g.drawImage(view.base, m.x, m.z, m.w, m.d)
  g.fillStyle = 'rgba(255, 246, 228, 0.95)'
  g.strokeStyle = 'rgba(120, 84, 58, 0.55)'
  g.lineWidth = 0.35
  g.beginPath()
  for (const f of view.footprints) g.roundRect(f.x - f.w / 2, f.z - f.d / 2, f.w, f.d, 0.7)
  g.fill()
  g.stroke()
  if (view.fog) g.drawImage(view.fog, m.x - FOG_CELL, m.z - FOG_CELL, view.fog.width * FOG_CELL, view.fog.height * FOG_CELL)
  g.setLineDash([2.2, 1.6])
  g.lineWidth = 0.9
  for (const p of view.pins) {
    if (!p.ring) continue
    g.strokeStyle = p.color
    g.beginPath()
    g.arc(p.x, p.z, p.ring, 0, Math.PI * 2)
    g.stroke()
  }
  g.restore()

  // from here on in pixels of the screen: nothing grows or turns with the map
  g.fillStyle = '#f08a6c'
  g.strokeStyle = RIM
  g.lineWidth = 1.2 * unit
  for (const p of view.people) {
    screen(p.x, p.z)
    g.beginPath()
    g.arc(at[0], at[1], 3.2 * unit, 0, Math.PI * 2)
    g.fill()
    g.stroke()
  }
  const size = opts.icon * unit
  const spots: LabelSpot[] = []
  const names: string[] = []
  if (opts.labels) g.font = `700 ${Math.round(13.5 * unit)}px Nunito, system-ui, sans-serif`
  for (let i = view.pins.length - 1; i >= 0; i--) {
    // the most important last, so on top
    const p = view.pins[i]!
    if (p.ring) continue
    screen(p.x, p.z)
    let s = p.icon ? size : size * 0.55
    if (opts.round) {
      const dx = at[0] - W / 2
      const dy = at[1] - H / 2
      const far = Math.hypot(dx, dy)
      const edge = W / 2 - s * 0.6
      if (far > edge) {
        if (!p.always) continue
        at[0] = W / 2 + (dx / far) * edge
        at[1] = H / 2 + (dy / far) * edge
        s *= 0.8
      }
    } else {
      const edge = atEdge(at[0], at[1], W, H, s * EDGE)
      if (edge) {
        if (!p.always) continue
        at[0] = edge.x
        at[1] = edge.y
        arrow(g, edge.x, edge.y, edge.turn, s, p.color)
      }
    }
    if (p.icon) g.drawImage(chip(p.icon, p.color, s), at[0] - s / 2, at[1] - s / 2, s, s)
    else {
      g.beginPath()
      g.arc(at[0], at[1], s / 2, 0, Math.PI * 2)
      g.fillStyle = p.color
      g.fill()
      g.stroke()
    }
    if (opts.labels && p.label) {
      spots.unshift({ x: at[0], y: at[1], r: s / 2, w: g.measureText(p.label).width + 4 * unit, h: 16 * unit })
      names.unshift(p.label)
    }
  }
  if (spots.length) {
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.lineJoin = 'round'
    g.lineWidth = 3.5 * unit
    g.strokeStyle = 'rgba(255, 250, 240, 0.92)'
    g.fillStyle = INK
    placeLabels(spots, W, H).forEach((l, i) => {
      if (!l) return
      g.strokeText(names[i]!, l.x, l.y)
      g.fillText(names[i]!, l.x, l.y)
    })
  }
  if (!player) return
  screen(player.x, player.z)
  g.save()
  g.translate(at[0], at[1])
  g.rotate(turn + Math.PI - player.rotY)
  g.scale(unit, unit)
  g.fillStyle = '#ff8f2e'
  g.strokeStyle = RIM
  g.lineWidth = 2
  g.lineJoin = 'round'
  g.beginPath()
  g.moveTo(0, -9)
  g.lineTo(7, 7)
  g.lineTo(0, 3)
  g.lineTo(-7, 7)
  g.closePath()
  g.stroke()
  g.fill()
  g.restore()
}
