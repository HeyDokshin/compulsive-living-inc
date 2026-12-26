/**
 * The island's outline (pure). Each kind is a drawing of a few round and long shapes with proportions of its own, in
 * cells of a world 160 across, `u` towards the shore one lands on and `v` along it, the village green in the middle
 * (0, 0). Noise only roughens the shore: a bay stays a bay.
 */
import { type Config, clamp, fromStretch, type Silhouette, smin } from './genConfig'
import { calm, fillEnclosedWater, pieces } from './genGrid'

/** The world a plan is drawn on. */
export interface Sheet {
  sizeX: number
  sizeZ: number
  /** Cells here to one of a world 160 across. */
  k: number
  rng: () => number
  /** Noise in [-1, 1] by the cell, a row of its own per name. */
  noise: (name: string) => (x: number, z: number) => number
}

/** Which way the drawing is turned: from its (u, v) to the island's cells and back. */
export interface Frame {
  at(u: number, v: number): { x: number; z: number }
  /** The way to the sea, along one of the world's axes: a pier and a boat go straight. */
  out: { dx: number; dz: number }
}

export interface Outline extends Frame {
  silhouette: Silhouette
  land: Uint8Array
  lagoon: Uint8Array
}

const round = (u: number, v: number, cu: number, cv: number, r: number) => Math.hypot(u - cu, v - cv) - r
/** An islet: longer one way than the other, a cove in its side; `turn` — which way it lies. */
const islet = (u: number, v: number, [cu, cv, r, turn]: Islet) => {
  const a = Math.atan2(v - cv, u - cu) - turn
  return Math.hypot(u - cu, v - cv) - r * (1 + 0.17 * Math.cos(2 * a) + 0.11 * Math.cos(3 * a + turn))
}
/** An oval, `ru` by `rv` (about: exact along its axes). */
const oval = (u: number, v: number, cu: number, cv: number, ru: number, rv: number) => {
  const q = Math.hypot((u - cu) / ru, (v - cv) / rv)
  return (q - 1) * Math.min(ru, rv)
}
/** A bent bar: through the points [u, v, r], as thick there as said. */
const bar = (u: number, v: number, way: ReadonlyArray<readonly [number, number, number]>) => {
  let best = Infinity
  for (let i = 1; i < way.length; i++) {
    const [au, av, ar] = way[i - 1]!
    const [bu, bv, br] = way[i]!
    const du = bu - au
    const dv = bv - av
    const t = clamp(((u - au) * du + (v - av) * dv) / (du * du + dv * dv || 1), 0, 1)
    best = smin(best, Math.hypot(u - au - du * t, v - av - dv * t) - (ar + (br - ar) * t), 6)
  }
  return best
}

/** Its middle, how far its shore is from there, which way it lies. */
type Islet = readonly [number, number, number, number]

/** Distances to the land (below 0: inside), and to the water and the islets cut out of it and set by it with cleaner edges. */
interface Drawing {
  land: (u: number, v: number) => number
  /** Water that must stay water: a bay, a lagoon and its mouth. */
  water?: (u: number, v: number) => number
  lagoon?: (u: number, v: number) => number
  /** Islets, a strait of `strait` cells round each. */
  islets?: readonly Islet[]
}
const STRAIT = 5
/** An islet's middle kept this far inside the world. */
const inside = (c: number, r: number) => clamp(c, r - 69, 69 - r)

const DRAWINGS: Record<Silhouette, (rng: () => number) => Drawing> = {
  bay: (rng) => {
    const wide = 11.5 + rng() * 3
    const lean = (rng() - 0.5) * 12
    const horn = (side: number, far: number) =>
      [
        [16, side * 34, 18],
        [40, side * (29 + wide), 12],
        [far, side * (10 + wide) + lean, 10],
      ] as const
    const [one, other] = [horn(1, 57 + rng() * 7), horn(-1, 57 + rng() * 7)]
    return {
      land: (u, v) => smin(round(u, v, -14, 0, 56), Math.min(bar(u, v, one), bar(u, v, other)), 9),
      water: (u, v) =>
        bar(u, v, [
          [27 + wide, 0, wide],
          [46, lean * 0.5, wide + 12],
          [62, lean, wide - 0.5],
          [98, lean, wide + 8],
        ]),
    }
  },
  lobes: (rng) => {
    const at = -30 - rng() * 4
    const a = 9 + rng() * 3
    const b = 9 + rng() * 3
    return {
      land: (u, v) => oval(u, v, -11, 0, 51, 70),
      // two gulfs from either side, a neck of land between them
      water: (u, v) =>
        Math.min(
          bar(u, v, [
            [6 + a, at, a],
            [34, at - 3, a + 3],
            [70, at - 12, a + 6],
          ]),
          bar(u, v, [
            [-30 - b, at, b],
            [-50, at - 2, b + 3],
            [-84, at - 8, b + 6],
          ]),
        ),
    }
  },
  hook: (rng) => {
    const tip = 30 + rng() * 8
    const bend = rng() * 6
    return {
      land: (u, v) =>
        Math.min(
          bar(u, v, [
            [-20, -48, 23],
            [-8, -14, 38],
            [-14, 20, 34],
            [-22, 50, 19],
          ]),
          bar(u, v, [
            [-22, 52, 17],
            [8, 62 - bend, 10],
            [36, 56 - bend, 9],
            [48, tip, 8.5],
          ]),
        ),
      water: (u, v) =>
        bar(u, v, [
          [27, 36 - bend, 9],
          [32, 20, 11],
          [70, 4, 14],
        ]),
    }
  },
  lagoon: (rng) => {
    const r = 14 + rng() * 3
    const stretch = rng() * 7
    const cu = -25 - rng() * 4
    const cv = 27 + rng() * 3
    const turn = Math.atan2(cv, cu + 12) + (rng() - 0.5) * 0.7
    const lagoon = (u: number, v: number) =>
      smin(round(u, v, cu, cv, r), round(u, v, cu + Math.cos(turn + 1.6) * 9, cv + Math.sin(turn + 1.6) * 9, r * 0.66), 5)
    return {
      land: (u, v) => oval(u, v, -13, 0, 58 - stretch, 58 + stretch),
      water: (u, v) => Math.min(lagoon(u, v), fromStretch(u, v, cu, cv, cu + Math.cos(turn) * 70, cv + Math.sin(turn) * 70) - 3.4),
      lagoon,
    }
  },
  islets: (rng) => {
    const count = 1 + Math.floor(rng() * 3)
    const islets: Islet[] = []
    let a = 0.95 + rng() * 0.5
    for (let i = 0; i < count; i++) {
      const r = i ? 9.5 + rng() * 3 : 12 + rng() * 3
      // (off the main island's shore by the strait, along the side one does not land on)
      islets.push([inside(-13 + Math.cos(a) * (45 + r + STRAIT - 2), r), inside(Math.sin(a) * (53 + r + STRAIT - 2), r), r, rng() * Math.PI * 2])
      a += i % 2 ? 0.5 + rng() * 0.2 : (count === 3 ? 3.3 : 0.62) + rng() * 0.4
    }
    return { land: (u, v) => oval(u, v, -13, 0, 46, 54), islets }
  },
}

/** Turned one of four ways and a little more, now and then seen from behind. */
function frameOf(s: Sheet): Frame & { u(x: number, z: number): number; v(x: number, z: number): number } {
  const quarter = Math.floor(s.rng() * 4)
  const angle = quarter * (Math.PI / 2) + (s.rng() - 0.5) * 0.42
  const flip = s.rng() < 0.5 ? -1 : 1
  const c = Math.cos(angle)
  const n = Math.sin(angle)
  const cx = s.sizeX / 2
  const cz = s.sizeZ / 2
  return {
    at: (u, v) => ({ x: Math.floor(cx + (u * c - v * flip * n) * s.k), z: Math.floor(cz + (u * n + v * flip * c) * s.k) }),
    out: { dx: Math.round(Math.cos(quarter * (Math.PI / 2))), dz: Math.round(Math.sin(quarter * (Math.PI / 2))) },
    u: (x, z) => ((x + 0.5 - cx) * c + (z + 0.5 - cz) * n) / s.k,
    v: (x, z) => (((z + 0.5 - cz) * c - (x + 0.5 - cx) * n) * flip) / s.k,
  }
}

/** How far the whole shore may be moved out or in for the island to have the area it should (cells). */
const GIVE = 4.4

export function outline(s: Sheet, cfg: Config, silhouette: Silhouette): Outline {
  const { sizeX, sizeZ, k } = s
  const n = sizeX * sizeZ
  const { size, coastWaves, coastRipples, coastScale, margin, narrowest } = cfg.island
  const frame = frameOf(s)
  const d = DRAWINGS[silhouette](s.rng)
  const waves = s.noise('coast')
  const ripples = s.noise('coast-ripples')
  const bold = 0.8 + s.rng() * 0.6
  const f = new Float32Array(n)
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const u = frame.u(x, z)
      const v = frame.v(x, z)
      const rough =
        waves((x / k) * coastScale, (z / k) * coastScale) * coastWaves * bold + ripples((x / k) * coastScale * 3.1, (z / k) * coastScale * 3.1) * coastRipples
      // a ring of sea always stays inside the world (its line wanders too: no shore runs straight along the edge)
      const edge = margin + Math.max(0, ripples((x / k) * coastScale * 1.7, (z / k) * coastScale * 1.7)) * 4 - Math.min(x, z, sizeX - 1 - x, sizeZ - 1 - z) / k
      let at = Math.max(-smin(-d.land(u, v), -edge - 1, 12) + rough, edge)
      if (d.water && d.water(u, v) + rough * 0.35 < 0) at = Infinity
      for (const one of d.islets ?? []) {
        const far = Math.max(islet(u, v, one) + rough * 0.4, edge)
        if (far < STRAIT) at = far < 0 ? -Infinity : Infinity
      }
      f[x + z * sizeX] = at
    }
  // the shore is moved a little, all of it alike (but not that of a bay or a strait): about the same land for every seed
  const sorted = f.slice().sort()
  const level = clamp(sorted[Math.min(n - 1, Math.floor(size * n))]!, -GIVE, GIVE)
  let land: Uint8Array = new Uint8Array(n)
  for (let i = 0; i < n; i++) if (f[i]! < level) land[i] = 1
  land = calm(land, sizeX, sizeZ, narrowest)
  // one island and its islets: no crumbs, no puddles of sea
  const { label, sizes } = pieces(land, sizeX, sizeZ)
  const least = d.islets ? 90 * k * k : Math.max(...sizes)
  for (let i = 0; i < n; i++) if (land[i] && sizes[label[i]!]! < least) land[i] = 0
  fillEnclosedWater(land, sizeX, sizeZ)

  const lagoon = new Uint8Array(n)
  if (d.lagoon)
    for (let z = 0; z < sizeZ; z++)
      for (let x = 0; x < sizeX; x++) if (!land[x + z * sizeX] && d.lagoon(frame.u(x, z), frame.v(x, z)) < 3) lagoon[x + z * sizeX] = 1
  return { silhouette, land, lagoon, at: frame.at, out: frame.out }
}
