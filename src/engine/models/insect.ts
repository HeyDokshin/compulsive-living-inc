/**
 * Insects and other small crawlers (pure, no three.js): a body of smooth hulls — head, chest, abdomen, wing cases apart,
 * with rings, bands and spots cut clean — legs of three links, feelers, fur. Everything hangs on bones, so one mesh
 * walks, looks about and opens its wing cases (`@shared/insectBody` moves them). Units are the model's voxels: +x is
 * where it looks, +z its right side, the origin the ground under its middle. What is `mirror`ed stands on the left too.
 */
import { z } from 'zod'
import type { GeometryData } from './voxelModel'

const Point = z.tuple([z.number(), z.number(), z.number()])
const Key = z.string().length(1)
/** A bone's name, or several along the shape: it bends from the first to the last. */
const Part = z.union([z.string(), z.array(z.string()).min(2)])

const HullSchema = z.object({
  part: Part.default('body'),
  key: Key,
  /** The ends of its axis: the hull closes round at both. */
  from: Point,
  to: Point,
  /** Half its width, how high it stands over the axis and how low it hangs under it, where it is widest. */
  wide: z.number().positive(),
  up: z.number().positive(),
  down: z.number().positive().optional(),
  /** How full the ends are (2: an egg, more: blunter) and where along it is widest (0…1). */
  full: z.number().min(1.2).max(12).default(2),
  fat: z.number().min(0.15).max(0.85).default(0.5),
  /** Its section: 2 round, more: squarer. */
  square: z.number().min(1.2).max(8).default(2),
  /** How far the middle of the axis bows up. */
  bend: z.number().default(0),
  mirror: z.boolean().default(false),
  /** Its belly: another colour from this angle on (degrees from the top). */
  under: z.object({ key: Key, from: z.number().min(5).max(175) }).optional(),
  /** Bands across it, by the share of its length. */
  bands: z.array(z.object({ key: Key, from: z.number().min(0).max(1), to: z.number().min(0).max(1) })).default([]),
  /** Stripes along it, by the angle from the top, on both sides. */
  stripes: z.array(z.object({ key: Key, from: z.number().min(0).max(180), to: z.number().min(0).max(180) })).default([]),
  /** Grooves between its rings: where (share of the length), how deep. */
  rings: z.array(z.tuple([z.number(), z.number()])).default([]),
  /** A shell, not a body: only this part of its girth (degrees from the top, on the right), so thick, lined with another colour. */
  shell: z.object({ from: z.number(), to: z.number(), thick: z.number().positive(), lining: Key }).optional(),
  /** Round spots: where (share of the length, degrees from the top towards the right), how big, how much longer than wide. */
  spots: z
    .array(
      z.object({
        key: Key,
        at: z.tuple([z.number(), z.number()]),
        r: z.number().positive(),
        long: z.number().positive().default(1),
        both: z.boolean().default(false),
      }),
    )
    .default([]),
  /** Tufts of hair: how many, how long, their colours by turns, the part of the length and of the girth they stand on. */
  fuzz: z
    .array(
      z.object({
        keys: z.string().min(1),
        count: z.number().int().min(1).max(900),
        length: z.number().positive(),
        from: z.number().default(0),
        to: z.number().default(1),
        girth: z.number().default(180),
        /** How far they lie back towards the tail (0 straight out … 1 along the body). */
        lean: z.number().min(-1).max(1).default(0.45),
      }),
    )
    .default([]),
})
type Hull = z.infer<typeof HullSchema>

const TubeSchema = z.object({
  part: Part.default('body'),
  /** A colour, or one for every stretch between two points by turns. */
  keys: z.string().min(1),
  points: z.array(Point).min(2),
  /** Its radius at each point, or at both ends. */
  r: z.array(z.number().positive()).min(1),
  mirror: z.boolean().default(false),
  sides: z.number().int().min(4).max(24).default(7),
  /** Rings between two points. */
  steps: z.number().int().min(1).max(8).default(3),
  /** Stripes all along it: their colour, where round it their middles run (degrees from its right side, in order) and half their width. */
  stripe: z.object({ key: Key, at: z.array(z.number()).min(1), half: z.number().positive() }).optional(),
})

const LegSchema = z.object({
  /** Hip (sunk in the body), knee, ankle, toe; two points: a stub that only swings. On the right; the left mirrors it. */
  points: z.array(Point).min(2).max(4),
  r: z.array(z.number().positive()).min(2).max(4),
  keys: z.string().min(1),
  /** How much thicker the thigh is in its middle, and little spines along the shin. */
  thigh: z.number().min(1).max(4).default(1.15),
  spines: z.number().int().min(0).max(12).default(0),
  /** What it is for: a step (default), a spring behind (grasshoppers), an oar on the water, held up in front (a mantis). */
  use: z.enum(['walk', 'soft', 'spring', 'oar', 'hold']).default('walk'),
})

export const InsectSchema = z.object({
  /** Its size (voxels), wings and all. */
  size: Point,
  /** Bones besides `body` (the ground point) and those of legs (`legR0`, `shinR0`, `footR0`…) and feelers (`feelerR0`, `tipR0`…). */
  bones: z.array(z.object({ name: z.string(), at: Point })).default([]),
  hulls: z.array(HullSchema).default([]),
  tubes: z.array(TubeSchema).default([]),
  legs: z.array(LegSchema).default([]),
  /** Feelers: points from the head out, bending at `elbow` (which point); `comb`: teeth down both sides (a moth's). */
  feelers: z
    .array(
      z.object({
        points: z.array(Point).min(3),
        r: z.array(z.number().positive()).min(1),
        keys: z.string().min(1),
        elbow: z.number().int().min(1).default(1),
        comb: z.object({ count: z.number().int().min(1).max(40), length: z.number().positive() }).optional(),
      }),
    )
    .default([]),
})
export type InsectDef = z.infer<typeof InsectSchema>

type P3 = readonly [number, number, number]
const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const length = (a: P3) => Math.hypot(a[0], a[1], a[2])
const unit = (a: P3): P3 => {
  const l = length(a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
const RAD = Math.PI / 180

export interface InsectBone {
  name: string
  at: P3
}
export interface InsectGeometry extends GeometryData {
  /** How light or dark each vertex is of its colour (grooves, roots of hair, bellies). */
  tone: number[]
  /** The bones each vertex follows (four a vertex, the last two unused) and how much. */
  skinIndex: number[]
  skinWeight: number[]
  bones: InsectBone[]
}

/** How dark a groove is at its bottom, how wide against the length, and how dark a belly lies. */
const GROOVE = { dark: 0.5, wide: 0.022 } as const
const BELLY = 0.8
/** Spots and hairs stand this far off what they lie on (voxels). */
const OVER = 0.06
/** Angles over which the edge of a shell rounds off. */
const EDGE = [0, 0.08, 0.25, 0.55, 1] as const

const other = (name: string) => name.replace(/R(\d*)$/, 'L$1')

/** The names of a leg's bones and of a feeler's, by side. */
export const legBones = (side: 'R' | 'L', i: number) => [`leg${side}${i}`, `shin${side}${i}`, `foot${side}${i}`] as const
export const feelerBones = (side: 'R' | 'L', i: number) => [`feeler${side}${i}`, `tip${side}${i}`] as const

/** Every bone of an insect, in the order its mesh has them. */
export function insectBones(def: InsectDef): InsectBone[] {
  const out: InsectBone[] = [{ name: 'body', at: [0, 0, 0] }, ...def.bones]
  const both = (name: string, at: P3) => {
    out.push({ name, at }, { name: other(name), at: [at[0], at[1], -at[2]] })
  }
  def.legs.forEach((l, i) => legBones('R', i).forEach((name, k) => k < l.points.length - 1 && both(name, l.points[k]!)))
  def.feelers.forEach((f, i) => feelerBones('R', i).forEach((name, k) => both(name, f.points[k ? f.elbow : 0]!)))
  return out
}

/** Build it; `chars` are the palette's characters in order, `fine` how close the points of its hulls lie. */
export function buildInsect(def: InsectDef, chars: readonly string[], fine = 1): InsectGeometry {
  const bones = insectBones(def)
  const boneOf = new Map(bones.map((b, i) => [b.name, i]))
  const out: InsectGeometry = { position: [], normal: [], colorIndex: [], index: [], tone: [], skinIndex: [], skinWeight: [], bones }
  const colorOf = (key: string) => {
    const i = chars.indexOf(key)
    if (i < 0) throw new Error(`insect: no colour "${key}" in the palette`)
    return i + 1
  }
  const boneAt = (part: string | string[], share: number): readonly [number, number, number] => {
    const names = typeof part === 'string' ? [part] : part
    const at = clamp(share, 0, 1) * (names.length - 1)
    const i = Math.min(names.length - 1, Math.floor(at))
    const [a, b] = [names[i]!, names[Math.min(names.length - 1, i + 1)]!].map((n) => {
      const k = boneOf.get(n)
      if (k === undefined) throw new Error(`insect: no bone "${n}"`)
      return k
    }) as [number, number]
    return [a, b, at - i]
  }
  const vertex = (p: P3, n: P3, color: number, tone: number, bone: readonly [number, number, number]) => {
    out.position.push(...p)
    out.normal.push(...n)
    out.colorIndex.push(color)
    out.tone.push(tone)
    out.skinIndex.push(bone[0], bone[1], 0, 0)
    out.skinWeight.push(1 - bone[2], bone[2], 0, 0)
    return out.position.length / 3 - 1
  }
  /** Triangles between two rows of vertices, facing the way their normals do. */
  const strip = (a: readonly number[], b: readonly number[]) => {
    for (let i = 0; i + 1 < a.length; i++) {
      face(a[i]!, a[i + 1]!, b[i + 1]!)
      face(a[i]!, b[i + 1]!, b[i]!)
    }
  }
  const at = (i: number): P3 => [out.position[i * 3]!, out.position[i * 3 + 1]!, out.position[i * 3 + 2]!]
  const normalOf = (i: number): P3 => [out.normal[i * 3]!, out.normal[i * 3 + 1]!, out.normal[i * 3 + 2]!]
  const face = (a: number, b: number, c: number) => {
    const m = cross(add(at(b), at(a), -1), add(at(c), at(a), -1))
    if (dot(m, m) < 1e-10) return
    if (dot(m, add(add(normalOf(a), normalOf(b)), normalOf(c))) >= 0) out.index.push(a, b, c)
    else out.index.push(a, c, b)
  }

  /** A round shape round a line: its middle and radius by the ring; closed with round ends. */
  const tube = (
    line: ReadonlyArray<{ p: P3; r: number; color: number; share: number }>,
    part: string | string[],
    sides: number,
    angles = Array.from({ length: sides + 1 }, (_, i) => (i / sides) * 360),
  ) => {
    const n = line.length
    let u: P3 = [0, 0, 1]
    let last: number[] | null = null
    const ring = (p: P3, w: P3, r: number, lean: number, color: number, share: number) => {
      // (each ring turns with the line, not about it: no twist)
      u = unit(add(u, w, -dot(u, w)))
      if (length(u) < 0.5) u = unit(cross(w, [1, 0.3, 0]))
      const v = cross(w, u)
      const bone = boneAt(part, share)
      return angles.map((deg) => {
        const a = deg * RAD
        const m = add([u[0] * Math.cos(a), u[1] * Math.cos(a), u[2] * Math.cos(a)], v, Math.sin(a))
        return vertex(add(p, m, r), unit(add(m, w, lean)), color, 1 - (1 - BELLY) * clamp(-m[1], 0, 1), bone)
      })
    }
    const along = (i: number): P3 => unit(add(line[Math.min(n - 1, i + 1)]!.p, line[Math.max(0, i - 1)]!.p, -1))
    const end = (i: number, side: 1 | -1) => {
      const { p, r, color, share } = line[i]!
      const w = along(i)
      const cap = [0.85, 0.35].map((s) => ring(add(p, w, side * r * Math.sqrt(1 - s * s)), w, r * s, (side * Math.sqrt(1 - s * s)) / s, color, share))
      return side < 0 ? cap.reverse() : cap
    }
    const rows = (list: number[][]) => {
      for (const row of list) {
        if (last) strip(last, row)
        last = row
      }
    }
    rows(end(0, -1))
    line.forEach((s, i) => {
      const w = along(i)
      const before = line[i - 1]
      const slope = before ? (before.r - s.r) / Math.max(1e-3, length(add(s.p, before.p, -1))) : 0
      // (a new colour starts on a ring of its own: a clean edge)
      if (before && before.color !== s.color) {
        rows([ring(s.p, w, s.r, slope, before.color, s.share)])
        last = null
      }
      rows([ring(s.p, w, s.r, slope, s.color, s.share)])
    })
    rows(end(n - 1, 1))
  }

  /** A smooth line through points (Catmull–Rom), `steps` to a stretch. */
  const through = (points: readonly P3[], radii: readonly number[], keys: string, steps: number) => {
    const n = points.length - 1
    const radius = (t: number) => {
      const x = (t / n) * (radii.length - 1)
      const i = Math.min(radii.length - 1, Math.floor(x))
      const next = radii[Math.min(radii.length - 1, i + 1)]!
      return radii[i]! + (next - radii[i]!) * (x - i)
    }
    return Array.from({ length: n * steps + 1 }, (_, k) => {
      const t = k / steps
      const i = Math.min(n - 1, Math.floor(t))
      const f = t - i
      const [a, b, c, d] = [points[Math.max(0, i - 1)]!, points[i]!, points[i + 1]!, points[Math.min(n, i + 2)]!]
      const p = [0, 1, 2].map(
        (j) =>
          0.5 * (2 * b[j]! + (c[j]! - a[j]!) * f + (2 * a[j]! - 5 * b[j]! + 4 * c[j]! - d[j]!) * f * f + (3 * b[j]! - a[j]! - 3 * c[j]! + d[j]!) * f * f * f),
      ) as unknown as P3
      return { p, r: radius(t), color: colorOf(keys[Math.min(n - 1, Math.max(0, Math.ceil(t) - 1)) % keys.length]!), share: t / n }
    })
  }

  /** A hair or a spine; `like`: the way what it stands on faces — hairs lit so are one soft coat, not so many thorns. */
  const spike = (from: P3, dir: P3, long: number, wide: number, color: number, bone: readonly [number, number, number], roots: number, like?: P3) => {
    const w = unit(dir)
    const u = unit(cross(w, Math.abs(w[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0]))
    const v = cross(w, u)
    const foot = [0, 1, 2].map((i) => {
      const a = (i / 3) * Math.PI * 2
      const m = add([u[0] * Math.cos(a), u[1] * Math.cos(a), u[2] * Math.cos(a)], v, Math.sin(a))
      return { p: add(from, m, wide), n: unit(add(m, w, 0.4)), like: like ? unit(add(like, m, 0.25)) : null }
    })
    const at3 = foot.map((f) => vertex(f.p, f.like ?? f.n, color, roots, bone))
    const tip = vertex(add(from, w, long), like ?? w, color, 1.08, bone)
    for (let i = 0; i < 3; i++) {
      const [a, b] = [foot[i]!, foot[(i + 1) % 3]!]
      const m = cross(add(b.p, a.p, -1), add(add(from, w, long), a.p, -1))
      if (dot(m, add(a.n, b.n)) >= 0) out.index.push(at3[i]!, at3[(i + 1) % 3]!, tip)
      else out.index.push(at3[(i + 1) % 3]!, at3[i]!, tip)
    }
  }

  const hull = (h: Hull, flip: 1 | -1) => {
    const part = flip < 0 ? (typeof h.part === 'string' ? other(h.part) : h.part.map(other)) : h.part
    const axis = add(h.to, h.from, -1)
    const long = length(axis)
    const w = unit(axis)
    const side: P3 = unit(cross(w, Math.abs(w[1]) > 0.95 ? [-1, 0, 0] : [0, 1, 0]))
    const top = cross(side, w)
    const down = h.down ?? h.up
    const warp = Math.log(0.5) / Math.log(h.fat)
    /** How wide it is at a share of its length (0…1 of the widest). */
    const profile = (s: number) => Math.sqrt(Math.max(0, 1 - Math.abs(2 * clamp(s, 0, 1) ** warp - 1) ** h.full))
    const groove = (s: number) => {
      let deep = 0
      for (const [where, d] of h.rings) deep = Math.max(deep, d * Math.exp(-(((s - where) / GROOVE.wide) ** 2)))
      return deep
    }
    const shell = h.shell
    /** The surface at a share of its length and an angle (degrees from the top); `inner`: a shell's lining. */
    const surface = (s: number, deg: number, inner = 0): P3 => {
      const a = deg * RAD
      const p = profile(s)
      const [c, n] = [Math.cos(a), Math.sin(a)]
      const e = 2 / h.square
      const x = Math.sign(n) * Math.abs(n) ** e * h.wide
      const y = Math.sign(c) * Math.abs(c) ** e * (c > 0 ? h.up : down)
      const r = Math.hypot(x, y) || 1
      let less = groove(s) + inner
      if (shell && !inner) {
        const edge = Math.min(deg - shell.from, shell.to - deg) / 14
        if (edge < 1) less += shell.thick * (1 - Math.sqrt(1 - (1 - clamp(edge, 0, 1)) ** 2))
      }
      const k = p * Math.max(0.02, 1 - less / r)
      const middle = add(add(h.from, w, s * long), top, h.bend * 4 * s * (1 - s))
      const q = add(add(middle, side, x * k), top, y * k)
      return [q[0], q[1], q[2] * flip]
    }
    const outward = (s: number, deg: number): P3 => {
      const [s0, s1] = [Math.max(0.0004, s - 0.002), Math.min(0.9996, s + 0.002)]
      const m = cross(add(surface(s1, deg), surface(s0, deg), -1), add(surface(clamp(s, s0, s1), deg + 0.6), surface(clamp(s, s0, s1), deg - 0.6), -1))
      const l = length(m)
      const ends: P3 = [w[0] * (s < 0.5 ? -1 : 1), w[1] * (s < 0.5 ? -1 : 1), w[2] * (s < 0.5 ? -1 : 1) * flip]
      if (l < 1e-9 || s < 0.0005 || s > 0.9995) return ends
      return unit([-m[0] * flip, -m[1] * flip, -m[2] * flip])
    }

    const big = Math.max(h.wide, h.up, down)
    const rows = Math.round(clamp(7 + long * 0.5, 8, 20) * fine)
    const lines = new Set<number>()
    for (let i = 0; i <= rows; i++) lines.add(((1 - Math.cos((Math.PI * i) / rows)) / 2) ** (1 / warp))
    for (const b of h.bands) lines.add(b.from).add(b.to)
    for (const [where] of h.rings) for (const k of [-1.8, -0.9, -0.35, 0, 0.35, 0.9, 1.8]) lines.add(clamp(where + k * GROOVE.wide, 0, 1))
    const across = new Set<number>()
    const [a0, a1] = shell ? [shell.from, shell.to] : [-180, 180]
    const around = Math.round(clamp(9 + big * 2, 10, 30) * fine * ((a1 - a0) / 360) + (shell ? 3 : 0))
    for (let i = 0; i <= around; i++) across.add(a0 + ((a1 - a0) * i) / around)
    if (shell) for (const e of EDGE) across.add(a0 + e * 14).add(a1 - e * 14)
    const marks = [...h.stripes.flatMap((b) => [b.from, b.to]), ...(h.under ? [h.under.from] : [])]
    for (const m of marks) for (const v of [m, -m]) if (v > a0 && v < a1) across.add(v)
    /** Sorted, those almost on one another once (the marks stay: colours change there). */
    const settle = (set: Set<number>, least: number, keep: readonly number[]) => {
      const all = [...set].sort((x, y) => x - y)
      return all.filter(
        (v, i) =>
          i === 0 ||
          i === all.length - 1 ||
          keep.includes(v) ||
          !all.some((o, j) => j !== i && Math.abs(o - v) < least && (keep.includes(o) || j < i || j === all.length - 1)),
      )
    }
    const us = settle(
      lines,
      0.004,
      h.bands.flatMap((b) => [b.from, b.to]),
    )
    const angles = settle(
      across,
      0.8,
      marks.flatMap((m) => [m, -m]),
    )
    const colorAt = (s: number, deg: number) => {
      let key = h.key
      const a = Math.abs(deg)
      for (const b of h.bands) if (s > b.from && s < b.to) key = b.key
      for (const b of h.stripes) if (a > b.from && a < b.to) key = b.key
      if (h.under && a > h.under.from) key = h.under.key
      return colorOf(key)
    }
    const toneAt = (s: number, n: P3) => {
      const deepest = Math.max(0.001, ...h.rings.map((r) => r[1]))
      return (1 - GROOVE.dark * Math.min(1, groove(s) / deepest)) * (1 - (1 - BELLY) * clamp(-n[1], 0, 1))
    }
    // patches of one colour, each with its own edge: bands along by stretches of angle
    const stretches: number[][] = [[angles[0]!]]
    for (let i = 1; i < angles.length; i++) {
      stretches.at(-1)!.push(angles[i]!)
      if (i < angles.length - 1 && marks.includes(Math.abs(angles[i]!))) stretches.push([angles[i]!])
    }
    const normals = new Map<string, P3>()
    const normalAt = (s: number, a: number) => {
      const k = `${s}|${a}`
      let n = normals.get(k)
      if (!n) normals.set(k, (n = outward(s, a)))
      return n
    }
    for (const angle of stretches) {
      const middle = (angle[0]! + angle.at(-1)!) / 2
      let row: number[] | null = null
      let color = 0
      for (let i = 0; i < us.length; i++) {
        const s = us[i]!
        const next = i + 1 < us.length ? colorAt((s + us[i + 1]!) / 2, middle) : color
        const make = (c: number) => angle.map((a) => vertex(surface(s, a), normalAt(s, a), c, toneAt(s, normalAt(s, a)), boneAt(part, s)))
        if (row) {
          const here = make(color)
          strip(row, here)
          row = next === color ? here : make(next)
        } else row = make(next)
        color = next
      }
    }
    if (shell) {
      const lining = colorOf(shell.lining)
      const some = angles.filter((_, i) => i % 2 === 0 || i === angles.length - 1)
      let row: number[] | null = null
      for (const s of us.filter((_, i) => i % 2 === 0 || i === us.length - 1)) {
        const here = some.map((a) => {
          const n = normalAt(s, a)
          return vertex(surface(s, a, shell.thick), [-n[0], -n[1], -n[2]], lining, 0.8, boneAt(part, s))
        })
        if (row) strip(row, here)
        row = here
      }
    }

    for (const spot of h.spots)
      for (const turned of spot.both ? [1, -1] : [1]) {
        const [s0, d0] = [spot.at[0], spot.at[1] * turned]
        const color = colorOf(spot.key)
        // how far a voxel goes there, along and around
        const per = long || 1
        const about = length(add(surface(s0, d0 + 4), surface(s0, d0 - 4), -1)) / 8 || 1
        const put = (r: number, a: number) => {
          const s = clamp(s0 + (Math.cos(a) * r * spot.long) / per, 0.01, 0.99)
          const d = clamp(d0 + (Math.sin(a) * r) / about, a0, a1)
          const n = outward(s, d)
          return vertex(add(surface(s, d), n, OVER * (r < spot.r ? 1.6 : 1)), n, color, 1, boneAt(part, s))
        }
        const sides = Math.round(clamp(10 + spot.r * 2, 10, 20))
        const turn = Array.from({ length: sides + 1 }, (_, i) => (i / sides) * Math.PI * 2)
        const inner = turn.map((a) => put(spot.r * 0.55, a))
        const middle = put(0, 0)
        for (let i = 0; i < sides; i++) face(middle, inner[i]!, inner[i + 1]!)
        strip(
          inner,
          turn.map((a) => put(spot.r, a)),
        )
      }

    for (const f of h.fuzz)
      for (let i = 0; i < f.count; i++) {
        // (a golden-angle spread: even, and never in rows)
        const t = (i + 0.5) / f.count
        const deg = (((i * 137.508) % 360) - 180) * (f.girth / 180)
        const s = f.from + (f.to - f.from) * t
        if (shell && (deg < a0 || deg > a1)) continue
        const n = outward(s, deg)
        const rough = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1
        const back: P3 = [-w[0], -w[1], -w[2] * flip]
        spike(
          add(surface(s, deg), n, -OVER),
          add([n[0] * (1 - Math.abs(f.lean)), n[1] * (1 - Math.abs(f.lean)), n[2] * (1 - Math.abs(f.lean))], back, f.lean),
          f.length * (0.7 + 0.6 * rough),
          Math.max(0.12, f.length * 0.24),
          colorOf(f.keys[i % f.keys.length]!),
          boneAt(part, s),
          0.86,
          n,
        )
      }
  }

  const mirrored = (points: readonly P3[], flip: 1 | -1) => points.map((p) => [p[0], p[1], p[2] * flip] as P3)
  for (const h of def.hulls) for (const flip of h.mirror ? ([1, -1] as const) : ([1] as const)) hull(h, flip)
  for (const t of def.tubes)
    for (const flip of t.mirror ? ([1, -1] as const) : ([1] as const)) {
      const part = flip > 0 ? t.part : typeof t.part === 'string' ? other(t.part) : t.part.map(other)
      const line = through(mirrored(t.points, flip), t.r, t.keys, t.steps)
      const { stripe } = t
      if (!stripe) {
        tube(line, part, t.sides)
        continue
      }
      // (each colour is a sheet of its own round the tube: a clean line between them)
      const some = (a: number, b: number) => {
        const n = Math.max(2, Math.round((t.sides * (b - a)) / 360))
        return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n)
      }
      const striped = line.map((l) => ({ ...l, color: colorOf(stripe.key) }))
      stripe.at.forEach((at, i) => {
        tube(striped, part, t.sides, some(at - stripe.half, at + stripe.half))
        tube(line, part, t.sides, some(at + stripe.half, (stripe.at[i + 1] ?? stripe.at[0]! + 360) - stripe.half))
      })
    }
  def.feelers.forEach((f, i) => {
    for (const flip of [1, -1] as const) {
      const [root, tip] = feelerBones(flip > 0 ? 'R' : 'L', i)
      const line = through(mirrored(f.points, flip), f.r, f.keys, 2)
      // stiff up to the elbow, then of the outer link: a joint, not a hose
      const bend = f.elbow / (f.points.length - 1)
      tube(
        line.map((s) => ({ ...s, share: s.share <= bend ? 0 : 1 })),
        [root, tip],
        5,
      )
      const comb = f.comb
      if (!comb) continue
      for (let k = 0; k < comb.count; k++) {
        const t = 0.15 + (0.85 * k) / comb.count
        const j = Math.min(line.length - 2, Math.floor(t * (line.length - 1)))
        const [a, b] = [line[j]!, line[j + 1]!]
        const dir = unit(add(b.p, a.p, -1))
        const flat = unit(cross(dir, [0, 1, 0]))
        // (longest in the middle: a feather)
        const long = comb.length * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, t * 1.05)))
        for (const side of [1, -1]) {
          const from = add(a.p, dir, (t * (line.length - 1) - j) * length(add(b.p, a.p, -1)))
          spike(
            from,
            add([flat[0] * side, flat[1] * side + 0.15, flat[2] * side], dir, 0.55),
            long,
            a.r * 0.55,
            a.color,
            boneAt(t <= bend ? root : tip, 0),
            0.9,
          )
        }
      }
    }
  })
  def.legs.forEach((l, i) => {
    for (const flip of [1, -1] as const) {
      const names = legBones(flip > 0 ? 'R' : 'L', i)
      const p = mirrored(l.points, flip)
      for (let k = 0; k + 1 < p.length; k++) {
        const [a, b] = [p[k]!, p[k + 1]!]
        const [ra, rb] = [l.r[Math.min(k, l.r.length - 1)]!, l.r[Math.min(k + 1, l.r.length - 1)]!]
        const color = colorOf(l.keys[Math.min(k, l.keys.length - 1)]!)
        const fat = k === 0 ? l.thigh : 1
        // the thigh swells and thins to the knee; the shin widens a little to the foot's joint
        const stops = k === 0 ? [0, 0.3, 0.65, 1] : k === 1 ? [0, 0.12, 0.88, 1] : [0, 1]
        tube(
          stops.map((t) => ({
            p: add(a, add(b, a, -1), t),
            r: (ra + (rb - ra) * t) * (1 + (fat - 1) * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 1.5) * (k === 1 && t > 0.05 && t < 0.8 ? 0.82 : 1),
            color,
            share: 0,
          })),
          names[k]!,
          k === 0 && ra * fat > 1.4 ? 9 : 6,
        )
        if (k !== 1) continue
        const dir = unit(add(b, a, -1))
        for (let j = 0; j < l.spines; j++) {
          const t = 0.3 + (0.62 * j) / Math.max(1, l.spines - 1)
          const back = unit(add([-0.7, 0.15, (j % 2 ? 0.5 : -0.5) * flip], dir, 0.45))
          spike(add(a, add(b, a, -1), t), back, rb * 2.4, rb * 0.42, color, boneAt(names[k]!, 0), 0.9)
        }
      }
    }
  })
  return out
}
