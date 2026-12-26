/**
 * The body of a fish (pure, no three.js): a skin over the real outline of its back, belly and flanks, rounded off at the
 * snout, with a gill cover standing a little proud, a net of scales, eyes with an iris and a glint.
 */
import { z } from 'zod'
import { clamp, curve, CurveSchema, isCut, Key, MarkSchema, painter, smooth, strew, type Curve, type Mark, type Spot } from './fishPaint'
import { add, cross, unit, type Dye, type FishSheets, type P3, type Point } from './fishSheet'

export const SkinSchema = z.object({
  key: Key,
  /** From the root of its tail (0) to the snout (1), voxels, and where the root is. */
  long: z.number().positive(),
  at: z.tuple([z.number(), z.number()]).default([0, 0]),
  /** How far its back stands over the middle line, how far the belly hangs under it, half its width (voxels, by the share of the length). */
  back: CurveSchema,
  belly: CurveSchema,
  wide: CurveSchema,
  /** The middle line itself, up and down. */
  line: CurveSchema.default([[0, 0]]),
  /** Its section: 2 round, more — squarer, less — with edges (a ray's wings). */
  square: CurveSchema.default([[0, 2]]),
  /** How far the snout is rounded off past the end (voxels). */
  nose: z.number().positive().default(1),
  /** It lies on its belly, broad (a flounder, a ray): what is painted on it is seen from above. */
  flat: z.boolean().default(false),
  /** The colours its own passes into on the back and on the belly: all of it past `full`, none before `from` (−1 the belly … 1 the back). */
  top: z.object({ key: Key, from: z.number(), full: z.number() }).optional(),
  under: z.object({ key: Key, from: z.number(), full: z.number() }).optional(),
  /** The gill cover: where its edge is, how far that bows, how proud it stands. */
  gill: z
    .object({ at: z.number(), bow: z.number().default(0.035), lift: z.number().default(0.35), low: z.number().default(-0.85), high: z.number().default(0.55) })
    .optional(),
  /** Scales: how deep the net between them shows. */
  scales: z.number().min(0).max(0.6).default(0),
  marks: z.array(MarkSchema).default([]),
  /** How much closer its points lie than on others: what is painted on it is fine. */
  close: z.number().min(0.5).max(2.5).default(1),
})
export type Skin = z.infer<typeof SkinSchema>

export const EyeSchema = z.object({
  /** Where: the share of the length, degrees from the top. */
  at: z.tuple([z.number(), z.number()]),
  r: z.number().positive(),
  iris: Key,
  pupil: Key.default('e'),
  glint: Key.default('i'),
  /** The skin round it. */
  rim: Key.optional(),
  /** How far the lens bulges (of its radius) and how much of the eye the pupil takes. */
  bulge: z.number().default(0.42),
  open: z.number().min(0.2).max(0.95).default(0.56),
  mirror: z.boolean().default(true),
})
export type Eye = z.infer<typeof EyeSchema>

const RAD = Math.PI / 180
/** What lies on the skin stands this far off it (voxels). */
const OVER = 0.07
/** How dark the belly lies, and the seam behind the gill cover. */
const BELLY = 0.84
const SEAM = 0.5
/** How far round the gill's edge the rows of the skin bend with it. */
const BENDS = 0.24
/** How far past the root of the tail it runs out into the fin (of its length). */
const HEEL = 0.035
/** How much less of that at its top and its bottom, and where the wedge of it is as steep as its flanks are lit. */
const BOW = 0.45
const WEDGE = -0.3
/** The last of the body, by which it is told how steeply its lines fall at the snout (of its length). */
const END = 0.02
/** Steps of the skin: so many along it at least and at most, and round it. */
const ALONG = [26, 46] as const
const ROUND = [12, 28] as const

/** How much of the colour of its back or its belly there is at a height. */
const shareOf = (by: { from: number; full: number } | undefined, v: number) => (by ? smooth(0, 1, (v - by.from) / (by.full - by.from)) : 0)

/** A place on it, whichever way it is asked for. */
export interface OnSkin {
  p: P3
  n: P3
}

export class FishSkin {
  readonly long: number
  private readonly back
  private readonly belly
  private readonly wide
  private readonly line
  private readonly square
  /** How steeply its back, belly and flanks fall at the snout (of its rounding off): the tip goes on from there. */
  private readonly falls: readonly [number, number, number]

  /** `tailed`: there is a fin at the root of its tail, and it runs out into that. */
  constructor(
    readonly def: Skin,
    private readonly tailed: boolean,
  ) {
    this.long = def.long
    this.back = curve(def.back)
    this.belly = curve(def.belly)
    this.wide = curve(def.wide)
    this.line = curve(def.line)
    this.square = curve(def.square)
    const fall = (of: Curve) => clamp(((of(1 - END) - of(1)) / (END * def.long)) * (def.nose / (of(1) || 1)), 0, 0.7)
    this.falls = [fall(this.back), fall(this.belly), fall(this.wide)]
  }

  /** The point at `k` along it (0…1, past them round the ends) and `deg` from the top towards the right. */
  point(k: number, deg: number, lift = 0): P3 {
    const { def } = this
    const s = clamp(k, 0, 1)
    const past = k > 1 ? (k - 1) * 90 * RAD : k < 0 ? k * 90 * RAD : 0
    const less = Math.cos(past)
    const u = Math.sin(past)
    const tip = (fall: number) => (k > 1 ? Math.max(0, less - fall * u * (1 - u)) : less)
    const [c, n] = [Math.cos(deg * RAD), Math.sin(deg * RAD)]
    const e = 2 / this.square(s)
    // (a tail's root is a wedge: as high as it was, or as broad where the tail lies flat, bowed a little)
    const wedge = k < 0 && this.tailed
    const up = Math.sign(c) * Math.abs(c) ** e
    const aside = Math.sign(n) * Math.abs(n) ** e
    const y = up * (c > 0 ? this.back(s) * tip(this.falls[0]) : this.belly(s) * tip(this.falls[1])) * (wedge && !def.flat ? 1 / less : 1)
    const w = aside * this.wide(s) * tip(this.falls[2]) * (wedge && def.flat ? 1 / less : 1)
    const out = 1 + lift / (Math.hypot(y, w) || 1)
    const bow = wedge ? 1 - BOW * (def.flat ? aside : up) ** 2 : 1
    const x = s * this.long + u * (k > 1 ? def.nose : this.long * HEEL * bow)
    return [def.at[0] + x, def.at[1] + this.line(s) + y * out, w * out]
  }

  on(k: number, deg: number): OnSkin {
    if (Math.abs(k - 0.5) > 1.495 && !(k < 0 && this.tailed)) return { p: this.point(k, deg), n: [k > 0 ? 1 : -1, 0, 0] }
    const d = 0.004
    // (the flanks of the wedge go on as they were: no dark end before the tail)
    const from = k < 0 && this.tailed ? Math.max(k, WEDGE) : k
    const along = add(this.point(from + d, deg), this.point(from - d, deg), -1)
    const round = add(this.point(from, deg + 1.5), this.point(from, deg - 1.5), -1)
    const n = cross(round, along)
    return { p: this.point(k, deg), n: n[0] * n[0] + n[1] * n[1] + n[2] * n[2] < 1e-14 ? [0, Math.cos(deg * RAD), Math.sin(deg * RAD)] : unit(n) }
  }

  /** The angle of a height (−1 the belly … 1 the back) on the right side; of a flat one, from its left edge to the right. */
  degrees(s: number, v: number): number {
    const e = this.square(clamp(s, 0, 1)) / 2
    const u = Math.sign(v) * Math.min(1, Math.abs(v)) ** e
    return this.def.flat ? Math.asin(u) / RAD : Math.acos(u) / RAD
  }

  /** The place as marks ask for it. */
  spot(k: number, deg: number, p: P3): Spot {
    const [c, n] = [Math.cos(deg * RAD), Math.sin(deg * RAD)]
    const e = 2 / this.square(clamp(k, 0, 1))
    const { flat, at } = this.def
    const u = flat ? n : c
    const round = flat ? p[2] : (deg * RAD * (this.back(k) + this.belly(k) + 2 * this.wide(k))) / 4
    // (its underside is nowhere on a flat one)
    const v = flat && c < 0 ? 9 : Math.sign(u) * Math.abs(u) ** e
    return { s: k > 1 ? 1 + (k - 1) * 0.02 : k < 0 ? k * HEEL : k, v, x: p[0] - at[0], y: flat ? p[2] : p[1] - at[1], round, side: flat || n >= 0 ? 1 : -1 }
  }

  /** The most round it (voxels). */
  girth(): number {
    let most = 0
    for (let i = 0; i <= 10; i++) {
      const s = i / 10
      most = Math.max(most, Math.PI * Math.hypot((this.back(s) + this.belly(s)) / 2, this.wide(s)) * Math.SQRT2)
    }
    return most
  }

  /** The angles its columns stand at: evenly round it where it is stoutest. */
  private columns(count: number): number[] {
    let s = 0
    for (let i = 0; i <= 20; i++) if (this.back(i / 20) + this.wide(i / 20) > this.back(s) + this.wide(s)) s = i / 20
    const steps = 180
    const way = [0]
    let last = this.point(s, 0)
    for (let i = 1; i <= steps; i++) {
      const p = this.point(s, (i / steps) * 180)
      way.push(way[i - 1]! + Math.hypot(p[1] - last[1], p[2] - last[2]))
      last = p
    }
    const half = count / 2
    const right = Array.from({ length: half + 1 }, (_, i) => {
      const at = (way[steps]! * i) / half
      const k = Math.max(
        1,
        way.findIndex((w) => w >= at - 1e-9),
      )
      return ((k - 1 + (at - way[k - 1]!) / (way[k]! - way[k - 1]! || 1)) / steps) * 180
    })
    right[half] = 180
    return [
      ...right
        .slice(1)
        .reverse()
        .map((a) => -a),
      ...right,
    ]
  }

  /** The edge of the gill cover at a height, and how far a row that runs by it bends. */
  private gillAt(v: number): number {
    const g = this.def.gill!
    return g.at + g.bow * (v + 0.1) ** 2
  }

  build(out: FishSheets, colorOf: (key: string) => number, quality: number): void {
    const { def, long } = this
    // (a light copy is cut finer along its marks instead)
    const fine = quality < 0.8 ? quality * Math.min(1, def.close) : quality * def.close
    const g = def.gill
    const girth = this.girth()
    const step = clamp(girth / 24, long / ALONG[1], long / ALONG[0]) / fine
    const count = 2 * Math.round(clamp(girth / step, ROUND[0] * Math.max(0.7, fine), ROUND[1] * fine) / 2)
    const angles = this.columns(count)
    // even rows as far as the gills (the scales are laid out by them), closer ones on the head
    const [neck, trunk] = [g ? g.at - 0.02 : 1, Math.max(4, Math.round(((g ? g.at - 0.02 : 1) * long) / step))]
    const rows: Array<{ k: number; edge: number; scaled: boolean }> = []
    for (let i = 0; i <= trunk; i++) rows.push({ k: (neck * i) / trunk, edge: 0, scaled: i > 0 && i < trunk })
    if (g) {
      rows.push({ k: g.at - 0.007, edge: 1, scaled: false }, { k: g.at, edge: 2, scaled: false })
      const head = Math.max(4, Math.round(((1 - g.at) * long * 1.25) / step))
      for (let i = 1; i <= head; i++) rows.push({ k: g.at + ((1 - g.at) * i) / head, edge: 0, scaled: false })
    }
    const caps = quality < 0.8 ? [0.5, 0.995] : [0.35, 0.7, 0.995]
    for (const c of caps) rows.push({ k: 1 + c, edge: 0, scaled: false })
    for (const c of quality < 0.8 ? [0.995] : [0.55, 0.995]) rows.unshift({ k: -c, edge: 0, scaled: false })
    const paint = painter(def.marks, long)
    const grid = rows.map((row, r) =>
      angles.map((deg, i): Point => {
        let { k } = row
        let lift = 0
        let tone = 1
        if (g) {
          const height = Math.cos(deg * RAD)
          k += clamp(1 - Math.abs(row.k - g.at) / BENDS, 0, 1) * (this.gillAt(height) - g.at)
          const seen = smooth(g.low - 0.1, g.low + 0.1, height) * smooth(g.high + 0.12, g.high - 0.12, height)
          const ahead = k - this.gillAt(height)
          if (row.edge !== 1 && ahead > -1e-6) lift = g.lift * seen * Math.exp(-Math.max(0, ahead) / 0.07)
          if (row.edge === 1) tone = 1 - (1 - SEAM) * seen
        }
        const { p, n } = this.on(k, deg)
        const at = lift ? this.point(k, deg, lift) : p
        const c = Math.cos(deg * RAD)
        if (def.scales && row.scaled && (!def.flat || c > 0)) tone *= (r + i) % 2 ? 1 - def.scales : 1 + def.scales * 0.45
        tone *= 1 - (1 - BELLY) * clamp(-n[1], 0, 1)
        return { ...this.spot(k, deg, p), p: at, n, tone, up: shareOf(def.top, c), down: shareOf(def.under, c) }
      }),
    )
    const dye: Dye = { own: colorOf(def.key), ...(def.top ? { up: colorOf(def.top.key) } : {}), ...(def.under ? { down: colorOf(def.under.key) } : {}) }
    const cuts = def.marks.some(isCut)
    // (the squares are halved from dark corner to dark: the net between the scales)
    out.stretch(
      grid,
      dye,
      cuts
        ? (at) => {
            const key = paint(at)
            return key === null ? null : colorOf(key)
          }
        : null,
      (r, i) => (r + i) % 2 === 0,
      quality < 0.8 ? 4 : 2,
    )
    for (const m of def.marks) this.lay(m, out, colorOf, quality)
  }

  /** Dots and lines, laid over it. */
  private lay(m: Mark, out: FishSheets, colorOf: (key: string) => number, fine: number): void {
    const { long, def } = this
    if (m.is === 'dots') {
      const high = def.flat ? this.wide(0.5) : (this.back(0.5) + this.belly(0.5)) / 2
      // (on both sides of it; a flat one has one)
      strew(m, long, high).forEach(([s, v], i) => {
        const r = m.r[0] + (m.r[1] - m.r[0]) * ((i * 0.618) % 1)
        const deg = this.degrees(s, v)
        for (const side of def.flat ? [1] : [1, -1]) {
          if (m.ring) this.disc(out, s, deg * side, r * 1.7, colorOf(m.ring), OVER, fine)
          this.disc(out, s, deg * side, r, colorOf(m.key), m.ring ? OVER * 2 : OVER, fine)
        }
      })
    } else if (m.is === 'line') {
      const line = curve(m.line)
      const [a, b] = [m.line[0]![0], m.line.at(-1)![0]]
      // (its steps are even over the skin, on the tip of the snout too)
      const [trunk, tip] = [Math.max(0, Math.min(b, 1) - a) * long, Math.max(0, b - Math.max(1, a)) * def.nose * 1.4]
      const n = Math.max(3, Math.round(((trunk + tip) * fine) / 0.8))
      const placed = (way: number) => (way <= trunk ? a + way / long : Math.max(1, a) + (way - trunk) / (def.nose * 1.4))
      const color = colorOf(m.key)
      for (const side of def.flat ? [1] : [1, -1]) {
        let last: [number, number] | null = null
        for (let i = 0; i <= n; i++) {
          const s = placed(((trunk + tip) * i) / n)
          const deg = this.degrees(s, line(s))
          const here = this.on(s, deg)
          const next = this.on(s + 0.01, this.degrees(s + 0.01, line(s + 0.01)))
          const across = unit(cross(here.n, add(next.p, here.p, -1)))
          const half = m.half * (0.35 + 0.65 * Math.sin((Math.PI * (i + 0.4)) / (n + 0.8)))
          const flip = (p: P3): P3 => [p[0], p[1], p[2] * side]
          const at = add(here.p, here.n, OVER)
          const pair: [number, number] = [
            out.vertex(flip(add(at, across, half)), flip(here.n), color, m.tone),
            out.vertex(flip(add(at, across, -half)), flip(here.n), color, m.tone),
          ]
          if (last) {
            out.face(last[0], last[1], pair[1])
            out.face(last[0], pair[1], pair[0])
          }
          last = pair
        }
      }
    }
  }

  private disc(out: FishSheets, s: number, deg: number, r: number, color: number, over: number, fine: number): void {
    const round = Math.hypot(...add(this.point(s, deg + 4), this.point(s, deg - 4), -1)) / 8 || 1
    const put = (x: number, y: number) => {
      const { p, n } = this.on(clamp(s + x / this.long, 0.001, 1.6), deg + y / round)
      return out.vertex(add(p, n, over), n, color)
    }
    const middle = put(0, 0)
    const sides = fine < 0.8 ? 6 : 9
    const ring = Array.from({ length: sides }, (_, i) => put(Math.cos((i / sides) * 2 * Math.PI) * r, Math.sin((i / sides) * 2 * Math.PI) * r))
    ring.forEach((v, i) => out.face(middle, v, ring[(i + 1) % sides]!))
  }

  /** An eye: a low dome — its rim, the iris, the pupil — with a light in it, up and ahead. */
  eye(e: Eye, out: FishSheets, colorOf: (key: string) => number, fine: number): void {
    const place = this.on(e.at[0], e.at[1])
    // (it looks out to the side more than the skin there does)
    const n = this.def.flat ? place.n : unit([place.n[0] * 0.4, place.n[1] * 0.85, place.n[2]])
    const ahead = unit(add([1, 0, 0], n, -n[0]))
    const up = cross(ahead, n)[1] >= 0 ? cross(ahead, n) : cross(n, ahead)
    const sides = fine < 0.8 ? 8 : 14
    for (const side of e.mirror ? [1, -1] : [1]) {
      const flip = (p: P3): P3 => [p[0], p[1], p[2] * side]
      const at = (r: number, turn: number, more = 0) => {
        const rise = Math.sqrt(Math.max(0, 1 - r * r))
        const flat = add(add([0, 0, 0], ahead, Math.cos(turn) * r), up, Math.sin(turn) * r)
        const p = add(add(place.p, flat, e.r), n, e.r * e.bulge * (rise - 0.12) + more)
        return { p: flip(p), n: flip(unit(add(flat, n, rise * 0.8 + 0.2))) }
      }
      const ring = (r: number, color: number, tone: number) =>
        Array.from({ length: sides + 1 }, (_, i) => {
          const q = at(r, (i / sides) * 2 * Math.PI)
          return out.vertex(q.p, q.n, color, tone)
        })
      const join = (a: number[], b: number[]) => {
        for (let i = 0; i < sides; i++) {
          out.face(a[i]!, a[i + 1]!, b[i + 1]!)
          out.face(a[i]!, b[i + 1]!, b[i]!)
        }
      }
      const [iris, pupil, glint] = [colorOf(e.iris), colorOf(e.pupil), colorOf(e.glint)]
      const top = at(0, 0)
      const middle = out.vertex(top.p, top.n, pupil)
      const inner = ring(e.open, pupil, 1)
      for (let i = 0; i < sides; i++) out.face(middle, inner[i]!, inner[i + 1]!)
      const edge = e.rim ? 0.84 : 0.96
      join(ring(e.open, iris, 1.12), ring(edge, iris, 0.9))
      const lid = e.rim ? colorOf(e.rim) : pupil
      const outer = ring(1, lid, 0.9)
      join(ring(edge, lid, 1), outer)
      // (the skin round it goes down into the head, however round that is)
      const { def } = this
      const skin = colorOf(e.rim ?? def.key)
      // (of the colour the skin has at that height: a dark back stays dark between the eyes)
      const [middleLine, back, belly] = [def.at[1] + this.line(e.at[0]), this.back(e.at[0]), this.belly(e.at[0])]
      const dyed = (p: P3, m: P3, tone: number) => {
        const up = p[1] - middleLine
        const height = def.flat ? 0 : clamp(up / (up > 0 ? back : belly), -1, 1)
        const by = height > 0 ? def.top : def.under
        return e.rim || !by ? out.vertex(p, m, skin, tone) : out.vertex(p, m, skin, tone, colorOf(by.key), shareOf(by, height))
      }
      const lip = Array.from({ length: sides + 1 }, (_, i) => {
        const q = at(1, (i / sides) * 2 * Math.PI)
        return dyed(q.p, q.n, 0.86)
      })
      const deep = Array.from({ length: sides + 1 }, (_, i) => {
        const q = at(1, (i / sides) * 2 * Math.PI)
        return dyed(add(q.p, flip(n), -e.r * 0.6), q.n, 0.8)
      })
      join(lip, deep)
      const light = at(e.open * 0.72, 55 * RAD, OVER * 1.5)
      const bright = out.vertex(light.p, light.n, glint)
      const spark = Array.from({ length: 6 }, (_, i) => {
        const turn = (i / 6) * 2 * Math.PI
        const p = add(add(light.p, flip(ahead), Math.cos(turn) * e.r * 0.24), flip(up), Math.sin(turn) * e.r * 0.24)
        return out.vertex(p, light.n, glint)
      })
      spark.forEach((v, i) => out.face(bright, v, spark[(i + 1) % 6]!))
    }
  }
}
