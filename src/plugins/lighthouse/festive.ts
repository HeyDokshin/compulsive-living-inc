/**
 * The garland on the tower: little flags and bulbs on two cords, one in swags round the gallery, one winding down the
 * tower to over its door. It is hung for the night of the lighthouse, and from that night on it shines every evening. Drawn
 * over the tower, whose model knows nothing of it: the cords, flags and bulbs in one draw, their light in another.
 */
import { z, type PluginApi } from '@sdk'
import { aimAirDots, GLOWING, sizeAirDots } from '@shared/airDots'
import type { Cell } from './defs'

/** Where it hangs, in blocks from the middle of the tower's foot (fitted to the model `lighthouse:tower`). */
export const Festive = z
  .object({
    /** The swags: how high they are tied under the gallery, how far out, how many and how deep they hang. */
    top: z.number().min(0).max(12).default(5.12).meta({ step: 0.02 }),
    out: z.number().min(0.5).max(4).default(1.55).meta({ step: 0.02 }),
    /** The gallery is not over the middle of the foot, which has the door's steps: this much behind it. */
    back: z.number().min(-2).max(2).default(0.18).meta({ step: 0.02 }),
    swags: z.number().int().min(1).max(24).default(8),
    sag: z.number().min(0).max(2).default(0.42).meta({ step: 0.02 }),
    /** The winding one: from where to where it goes down, how far out it is there, how many times round. */
    from: z.number().min(0).max(12).default(4.45).meta({ step: 0.02 }),
    fromOut: z.number().min(0.5).max(4).default(1.2).meta({ step: 0.02 }),
    to: z.number().min(0).max(12).default(2.5).meta({ step: 0.02 }),
    toOut: z.number().min(0.5).max(4).default(1.5).meta({ step: 0.02 }),
    turns: z.number().min(0.25).max(6).default(1.75).meta({ step: 0.05 }),
    /** Flags on each of the two (and as many bulbs between them), and how long a flag is. */
    flags: z.number().int().min(1).max(120).default(32),
    flag: z.number().min(0.05).max(1).default(0.36).meta({ step: 0.01 }),
    /** The bulbs' light: its colour, how wide each glows (blocks; at most this share of the picture's height), how slowly it breathes. */
    color: z.string().default('#ffc46a').meta({ format: 'color' }),
    size: z.number().min(0.05).max(3).default(1).meta({ step: 0.01 }),
    most: z.number().min(0.005).max(0.2).default(0.05).meta({ step: 0.005 }),
    breath: z.number().min(0).max(6).default(0.9).meta({ step: 0.1 }),
    /** The light it throws on the ground before the door: how strong, and how far. */
    lamp: z.number().min(0).max(10).default(1.6).meta({ step: 0.1 }),
    reach: z.number().min(1).max(20).default(6).meta({ step: 0.5 }),
  })
  .prefault({})
export type FestiveCfg = z.infer<typeof Festive>

interface Point {
  x: number
  y: number
  z: number
}

const FLAGS = ['#e46a5c', '#f7e6bd', '#4f8fa8', '#ecb64e', '#7fae72']
const CORD = '#6b5844'
const BULB = '#ffe9b8'
/** Pieces of cord between two things on it. */
const FINE = 2
/** The bulbs' light is drawn this much before them (blocks): neither the bulb nor the wall behind it cuts it. */
const BEFORE = 'gl_Position = projectionMatrix * vec4(mvPosition.xyz - 0.35 * normalize(mvPosition.xyz), 1.0);'
const CORD_WIDE = 0.018
const BULB_WIDE = 0.055
/** A flag's half width, as a share of its length. */
const HALF = 0.36

/** The two cords, as points evenly along them (pure): the things on them hang at every `FINE`-th. */
export function strings(c: FestiveCfg): Point[][] {
  const n = c.flags * 2 * FINE
  const swags: Point[] = []
  const wound: Point[] = []
  for (let i = 0; i <= n; i++) {
    const u = i / n
    const a = u * Math.PI * 2
    const f = (u * c.swags) % 1
    swags.push({ x: Math.sin(a) * c.out, y: c.top - c.sag * 4 * f * (1 - f), z: Math.cos(a) * c.out - c.back })
    const b = a * c.turns
    const r = c.fromOut + (c.toOut - c.fromOut) * u
    wound.push({ x: Math.sin(b) * r, y: c.from + (c.to - c.from) * u, z: Math.cos(b) * r })
  }
  return [swags, wound]
}

/** The triangles of it all with their colours (`#rrggbb` read by `rgb`), and where each bulb is (pure). */
export function garland(c: FestiveCfg, rgb: (hex: string) => readonly [number, number, number] = plain) {
  const position: number[] = []
  const color: number[] = []
  const bulbs: number[] = []
  const face = (hex: string, ...points: Point[]) => {
    const [r, g, b] = rgb(hex)
    for (const p of points) {
      position.push(p.x, p.y, p.z)
      color.push(r, g, b)
    }
  }
  const by = (p: Point, x: number, y: number, z: number): Point => ({ x: p.x + x, y: p.y + y, z: p.z + z })
  for (const cord of strings(c)) {
    for (let i = 0; i + 1 < cord.length; i++) {
      const [p, q] = [cord[i]!, cord[i + 1]!]
      const l = Math.hypot(p.x, p.z)
      const [ox, oz] = [(p.x / l) * CORD_WIDE, (p.z / l) * CORD_WIDE]
      // three sides: over, under, and out from the wall
      const ring = (at: Point) => [by(at, 0, CORD_WIDE, 0), by(at, ox, -CORD_WIDE, oz), by(at, -ox, -CORD_WIDE, -oz)]
      const [a, b] = [ring(p), ring(q)]
      for (let k = 0; k < 3; k++) {
        const m = (k + 1) % 3
        face(CORD, a[k]!, b[k]!, b[m]!, a[k]!, b[m]!, a[m]!)
      }
      if (i % FINE) continue
      const nth = i / FINE
      if (nth % 2) {
        const at = by(p, ox * 2, -CORD_WIDE - BULB_WIDE, oz * 2)
        bulbs.push(at.x, at.y, at.z)
        const w = BULB_WIDE
        const round = [by(at, w, 0, 0), by(at, 0, 0, w), by(at, -w, 0, 0), by(at, 0, 0, -w)]
        for (let k = 0; k < 4; k++) {
          const [e, f] = [round[k]!, round[(k + 1) % 4]!]
          face(BULB, by(at, 0, w * 1.3, 0), f, e, by(at, 0, -w * 1.3, 0), e, f)
        }
      } else {
        // a flag along the cord, its tip a little out from the wall
        const len = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) || 1
        const k = (c.flag * HALF) / len
        const [dx, dy, dz] = [(q.x - p.x) * k, (q.y - p.y) * k, (q.z - p.z) * k]
        face(FLAGS[(nth / 2) % FLAGS.length]!, by(p, -dx, -dy, -dz), by(p, dx, dy, dz), by(p, ox * 3, -c.flag, oz * 3))
      }
    }
  }
  return { position, color, bulbs }
}

function plain(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

/** `where`: the tower it hangs on (`null`: it does not); `lit`: does it shine now. */
export function hangFestive(api: PluginApi, cfg: FestiveCfg, on: { where: () => Cell | null; lit: () => boolean }): void {
  const T = api.render.three
  let hung: InstanceType<typeof T.Mesh> | null = null
  let shine: InstanceType<typeof T.Points> | null = null
  const dots = { uAirDot: { value: new T.Vector4() } }
  const color = new T.Color()
  let fade = 0
  let time = 0
  const drop = () => {
    for (const o of [hung, shine]) {
      if (!o) continue
      api.render.remove(o)
      o.geometry.dispose()
      ;(o.material as { dispose(): void }).dispose()
    }
    hung = shine = null
  }
  const build = () => {
    color.set(cfg.color)
    const linear = new T.Color()
    const shape = garland(cfg, (hex) => (linear.set(hex), [linear.r, linear.g, linear.b]))
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(shape.position, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(shape.color, 3))
    geo.computeVertexNormals()
    hung = new T.Mesh(geo, api.render.stylize(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: T.DoubleSide })))
    hung.name = 'lighthouse:garland'
    hung.receiveShadow = true
    const points = new T.BufferGeometry()
    points.setAttribute('position', new T.Float32BufferAttribute(shape.bulbs, 3))
    points.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(shape.bulbs.length), 3))
    const glow = new T.PointsMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, sizeAttenuation: false })
    glow.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + GLOWING)
      // (they hang where they hang: seen from below, near the door, they are no specks before the lens)
      sizeAirDots(shader, dots, false)
      shader.vertexShader = shader.vertexShader.replace('#include <logdepthbuf_vertex>', BEFORE + '\n#include <logdepthbuf_vertex>')
    }
    glow.customProgramCacheKey = () => 'lighthouse:bulbs'
    shine = new T.Points(points, api.render.stylize(glow))
    shine.name = 'lighthouse:bulbs'
    for (const o of [hung, shine]) {
      // (three would look for them on the flat world: `inView` is asked instead)
      o.frustumCulled = false
      api.render.add(o)
    }
  }
  api.config.onChange(drop)
  api.onDispose(drop)
  api.systems.add({
    id: 'festive',
    phase: 'render',
    run: ({ dt }) => {
      const c = on.where()
      const here = c && !api.interiors.current && api.render.inView(c.x + 0.5, c.y + cfg.top * 0.7, c.z + 0.5, cfg.top * 0.5)
      if (c && on.lit()) fade = Math.min(1, fade + dt * 0.6)
      else fade = Math.max(0, fade - dt * 0.6)
      if (!c || !here) {
        if (hung) hung.visible = shine!.visible = false
        return
      }
      if (!hung) build()
      hung!.visible = true
      hung!.position.set(c.x + 0.5, c.y, c.z + 0.5)
      shine!.visible = fade > 0
      if (!fade) return
      shine!.position.copy(hung!.position)
      time += dt
      aimAirDots(dots, api.render, cfg.size, cfg.most)
      const col = shine!.geometry.getAttribute('color') as InstanceType<typeof T.BufferAttribute>
      for (let i = 0; i < col.count; i++) {
        const b = fade * (0.8 + 0.2 * Math.sin(time * cfg.breath + i * 2.4))
        col.setXYZ(i, color.r * b, color.g * b, color.b * b)
      }
      col.needsUpdate = true
      api.render.lights.add(c.x + 0.5, c.y + cfg.to, c.z + 0.5 + cfg.toOut + 0.6, color, fade * cfg.lamp, cfg.reach)
    },
  })
}
