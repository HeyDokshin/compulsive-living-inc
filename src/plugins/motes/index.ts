/**
 * Motes in the air: pollen and dust drifting in the light, glinting — thickest in the low sun of
 * morning and evening, a few at midday, none at night (the fireflies are the night plugin's) or in
 * rain and snow. And in summer, all day, seeds on their fluff: a bunch of them at a time, let go in puffs (`puffs.ts`)
 * and carried by the gusts that bend the grass. They live in a box around where the camera looks and wrap around it,
 * so a few hundred points fill the view wherever one goes.
 *
 * After Drei's `Sparkles` (pmndrs), redone for this game: sized for the island's camera (in
 * blocks, see shared/airDots.ts), bent with the world's curve, drifting with the weather's wind.
 */
import { definePlugin, z, type PluginApi } from '@sdk'
import { aimAirDots, sizeAirDots } from '@shared/airDots'
import { inBunch, puff } from './puffs'

const color = () => z.string().meta({ color: true })
const Config = z.object({
  /** Motes at full density (the quality level's vegetation density scales it). */
  count: z.number().int().min(0).max(2000).default(360).meta({ step: 10 }),
  /** The box around the focus they drift in (blocks across and up). */
  across: z.number().min(8).max(120).default(44).meta({ step: 1 }),
  up: z.number().min(1).max(20).default(4.5).meta({ step: 0.5 }),
  /** Size (blocks), at most what share of the picture's height, and brightness (above 1 the glints bloom). */
  size: z.number().min(0.01).max(0.5).default(0.08).meta({ step: 0.005 }),
  most: z.number().min(0.001).max(0.1).default(0.009).meta({ label: 'largest (share of the picture)', step: 0.001 }),
  glow: z.number().min(0).max(8).default(3).meta({ step: 0.1 }),
  /** Drift (blocks per second) and how much they rise and fall. */
  speed: z.number().min(0).max(2).default(0.25).meta({ step: 0.01 }),
  wobble: z.number().min(0).max(2).default(0.35).meta({ step: 0.01 }),
  /** …of that by day: in full light a bright speck against the sky is a snowflake. */
  dayGlow: z.number().min(0).max(1).default(0.3).meta({ label: 'glow by day (share)', step: 0.05 }),
  /** How many show by day (0…1); in the golden hours, around these times (hours), this wide. */
  day: z.number().min(0).max(1).default(0.3).meta({ step: 0.05 }),
  morning: z.number().min(0).max(24).default(7.2).meta({ step: 0.1 }),
  evening: z.number().min(0).max(24).default(17.8).meta({ step: 0.1 }),
  golden: z.number().min(0.2).max(6).default(1.7).meta({ label: 'golden width (h)', step: 0.1 }),
  /** How many of them by season: pollen in spring, hardly any in the cold. */
  seasons: z
    .object({ spring: z.number().min(0).max(2), summer: z.number().min(0).max(2), autumn: z.number().min(0).max(2), winter: z.number().min(0).max(2) })
    .default({ spring: 1.3, summer: 1, autumn: 0.75, winter: 0.3 }),
  dayColor: color().default('#fff3cf'),
  goldenColor: color().default('#ffc777'),
  /** Seeds on their fluff: how many in the strongest puff, their box (blocks across and up), size (and the largest share of the picture), drift, how they rise and fall,
   * how much they shimmer (0…1), how bright; from and to which hour (they fade an hour either side); by season. */
  seeds: z
    .object({
      count: z.number().int().min(0).max(1000).default(60).meta({ step: 5 }),
      across: z.number().min(8).max(120).default(38).meta({ step: 1 }),
      up: z.number().min(1).max(20).default(6).meta({ step: 0.5 }),
      /** They keep together in so many bunches, each this wide (a share of the box, 0…0.5). */
      bunches: z.number().int().min(1).max(40).default(5).meta({ step: 1 }),
      spread: z.number().min(0).max(0.5).default(0.14).meta({ step: 0.01 }),
      /** A puff about every so many seconds, lasting so many; the share of them in the air between puffs. */
      every: z.number().min(1).max(120).default(15).meta({ label: 'puff every (s)', step: 1 }),
      lasts: z.number().min(1).max(60).default(8).meta({ label: 'puff lasts (s)', step: 1 }),
      calm: z.number().min(0).max(1).default(0.12).meta({ step: 0.02 }),
      size: z.number().min(0.02).max(0.8).default(0.2).meta({ step: 0.01 }),
      most: z.number().min(0.001).max(0.2).default(0.022).meta({ label: 'largest (share of the picture)', step: 0.001 }),
      speed: z.number().min(0).max(3).default(0.6).meta({ step: 0.05 }),
      wobble: z.number().min(0).max(2).default(0.55).meta({ step: 0.05 }),
      twinkle: z.number().min(0).max(1).default(0.1).meta({ step: 0.05 }),
      glow: z.number().min(0).max(3).default(1).meta({ step: 0.05 }),
      from: z.number().min(0).max(24).default(8.5).meta({ label: 'from (h)', step: 0.25 }),
      to: z.number().min(0).max(24).default(19).meta({ label: 'to (h)', step: 0.25 }),
      seasons: z
        .object({ spring: z.number().min(0).max(2), summer: z.number().min(0).max(2), autumn: z.number().min(0).max(2), winter: z.number().min(0).max(2) })
        .default({ spring: 0.25, summer: 1, autumn: 0.15, winter: 0 }),
      color: color().default('#fff3dc'),
    })
    .prefault({}),
})
type Config = z.infer<typeof Config>

/** How much the motes glint (0…1; seeds have theirs in the config). */
const MOTE_TWINKLE = 0.45
/** How unlike their speeds are (0…1): a bunch of seeds keeps together. */
const MOTE_STRAY = 0.4

/** One kind of mote: how they look and move, and how many show at an hour of a season (before the weather). */
interface Layer {
  readonly key: string
  /** Glints add light; seeds are things. */
  readonly additive: boolean
  readonly stray: number
  count(): number
  /** Where mote `i` of `n` starts in the box (0…1), into `out[to…]`. */
  place(i: number, n: number, out: Float32Array, to: number): void
  look(): { across: number; up: number; size: number; most: number; speed: number; wobble: number; twinkle: number }
  amount(hour: number, season: 'spring' | 'summer' | 'autumn' | 'winter'): number
  /** The share of those in the air at `t` seconds of drifting. */
  puff(t: number): number
  /** Their colour at an hour, into `out`. */
  color(hour: number, out: InstanceType<PluginApi['render']['three']['Color']>): void
  /** Read the colours from the config again (once, not every frame). */
  refresh(): void
}

const DECLS = `
attribute vec4 aMote;
uniform vec3 uFocus;
uniform vec3 uBox;
uniform vec3 uWay;
uniform float uStray;
uniform float uWobble;
uniform float uTwinkle;
uniform float uClock;
uniform float uAmount;
varying float vMoteA;
varying float vMoteTurn;
`

/** Where a mote is: its spot in the box, carried by the wind, wrapped round the focus; how bright it is. */
const BEGIN = `
#include <begin_vertex>
{
  // aMote: 0…1 per mote (speed, phase, twinkle rate, which share of the count it is)
  // anchored in the world (they don't follow the camera), wrapped into the box round the focus
  vec3 drift = uWay * (1.0 + uStray * (2.0 * aMote.x - 1.0));
  vec3 local = fract(position + (drift - vec3(uFocus.x, 0.0, uFocus.z)) / uBox + vec3(0.5, 0.0, 0.5)) - vec3(0.5, 0.0, 0.5);
  vec3 p = uFocus + local * uBox;
  p.y = uFocus.y + 0.2 + local.y * uBox.y;
  float ph = aMote.y * 6.2831;
  // (it hangs from its fluff and rocks)
  vMoteTurn = 0.45 * sin(uClock * (0.5 + 0.5 * aMote.z) + ph) + (aMote.x - 0.5) * 0.8;
  p.x += (sin(uClock * 0.7 + ph) * 0.4 + sin(uClock * 0.23 + ph * 2.1)) * uWobble;
  p.y += sin(uClock * 1.1 + ph * 1.7) * uWobble;
  p.z += (cos(uClock * 0.6 + ph * 1.3) * 0.4 + cos(uClock * 0.19 + ph * 1.7)) * uWobble;
  transformed = p;
  // fade at the box's sides, floor and top (they wrap there), twinkle, and only the share the hour wants, come and gone softly
  vec2 e = abs(local.xz) * 2.0;
  float edge = (1.0 - smoothstep(0.7, 1.0, max(e.x, e.y))) * smoothstep(0.0, 0.06, local.y) * (1.0 - smoothstep(0.85, 1.0, local.y));
  float tw = 1.0 - uTwinkle + uTwinkle * sin(uClock * (1.5 + 3.0 * aMote.z) + ph);
  vMoteA = edge * tw * tw * clamp((uAmount * 1.08 - aMote.w) / 0.08, 0.0, 1.0);
}
`

/** A glint: brightest in the middle, gone at the rim. */
const GLINT = `diffuseColor.a *= vMoteA * pow(max(0.0, 1.0 - 2.0 * length(gl_PointCoord - 0.5)), 1.8);`

/**
 * A seed on its fluff: a fan of fine hairs from the top of a stalk, the seed at its foot. The hairs are as thin as the
 * pixels allow; where it is only a few pixels across it is gone: a pale dot is a snowflake.
 */
const SEED = `{
  float c = cos(vMoteTurn);
  float s = sin(vMoteTurn);
  vec2 p = mat2(c, -s, s, c) * (gl_PointCoord - 0.5) * vec2(2.0, -2.0);
  float px = fwidth(gl_PointCoord.x) * 2.0;
  vec2 q = p - vec2(0.0, -0.12);
  float r = length(q);
  float a = atan(q.x, q.y);
  // eleven hairs over the upper side, each to its own length
  float hair = clamp(floor(a / 0.26 + 0.5), -5.0, 5.0);
  float reach = 0.86 - 0.05 * abs(hair) + 0.05 * sin(hair * 5.1);
  float off = abs(sin(a - hair * 0.26)) * r;
  float thin = max(px * 0.55, 0.018);
  float fluff = (1.0 - smoothstep(thin * 0.4, thin * 1.5, off)) * step(0.0, cos(a - hair * 0.26)) * (1.0 - smoothstep(reach - 0.12, reach, r));
  float haze = 0.22 * (1.0 - smoothstep(0.2, 0.85, r)) * smoothstep(-0.25, 0.15, q.y);
  float stalk = (1.0 - smoothstep(thin * 0.4, thin * 1.4, abs(p.x))) * step(-0.72, p.y) * step(p.y, -0.1) * 0.8;
  float grain = 1.0 - smoothstep(0.7, 1.0, length((p - vec2(0.0, -0.76)) / vec2(0.05 + px * 0.4, 0.13)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.12, 0.06), grain);
  float seen = smoothstep(4.5, 8.0, 2.0 / px);
  diffuseColor.a *= vMoteA * seen * max(max(fluff * 0.85, haze), max(stalk, grain));
}`

export default definePlugin({
  id: 'motes',
  version: '0.1.0',
  description: 'Пыльца и пылинки в лучах солнца — гуще всего утром и вечером',
  optionalDependsOn: ['weather'],

  setup(api) {
    const cfg = api.config.define(Config)
    const T = api.render.three
    const dayColor = new T.Color()
    const goldenColor = new T.Color()
    const seedColor = new T.Color()
    /** (one object, refilled: read every frame) */
    const moteLook = { across: 0, up: 0, size: 0, most: 0, speed: 0, wobble: 0, twinkle: MOTE_TWINKLE }
    const golden = (h: number) => Math.max(bump(h, cfg.morning, cfg.golden), bump(h, cfg.evening, cfg.golden))
    const motes: Layer = {
      key: 'motes',
      additive: true,
      stray: MOTE_STRAY,
      count: () => cfg.count,
      // (evenly: golden-ratio sequences)
      place: (i, _n, out, to) => {
        out[to] = (i * 0.618034) % 1
        out[to + 1] = (i * 0.7548777) % 1
        out[to + 2] = (i * 0.5698403) % 1
      },
      look: () => {
        moteLook.across = cfg.across
        moteLook.up = cfg.up
        moteLook.size = cfg.size
        moteLook.most = cfg.most
        moteLook.speed = cfg.speed
        moteLook.wobble = cfg.wobble
        return moteLook
      },
      amount: (h, season) => {
        const daylight = h > cfg.morning && h < cfg.evening ? cfg.day : 0
        return Math.max(golden(h), daylight) * cfg.seasons[season]
      },
      puff: () => 1,
      color: (h, out) => {
        const low = golden(h)
        out
          .copy(dayColor)
          .lerp(goldenColor, low)
          .multiplyScalar(cfg.glow * (cfg.dayGlow + (1 - cfg.dayGlow) * low))
      },
      refresh: () => {
        dayColor.set(cfg.dayColor)
        goldenColor.set(cfg.goldenColor)
      },
    }
    const seeds: Layer = {
      key: 'motes:seeds',
      additive: false,
      stray: 0,
      count: () => cfg.seeds.count,
      place: (i, n, out, to) => inBunch(i, n, cfg.seeds.bunches, cfg.seeds.spread, out, to),
      look: () => cfg.seeds,
      // all day, fading in and out an hour either side of `from` and `to`
      amount: (h, season) => {
        const s = cfg.seeds
        return Math.min(1, Math.max(0, h - s.from + 1), Math.max(0, s.to + 1 - h)) * s.seasons[season]
      },
      puff: (t) => puff(t, cfg.seeds),
      color: (_h, out) => void out.copy(seedColor).multiplyScalar(cfg.seeds.glow),
      refresh: () => void seedColor.set(cfg.seeds.color),
    }
    const views = [new Motes(api, motes), new Motes(api, seeds)]
    api.systems.add({
      id: 'drift',
      outdoors: true,
      phase: 'render',
      run: (ctx) => {
        for (const v of views) v.frame(ctx.dt)
      },
    })
    api.config.onChange(() => {
      for (const v of views) v.build()
    })
    api.events.on('interior:changed', ({ id }) => {
      for (const v of views) v.setVisible(!id)
    })
  },
})

/** 1 at hour `at`, falling to 0 `width` hours either side (round midnight too). */
function bump(h: number, at: number, width: number): number {
  const d = Math.min(Math.abs(h - at), 24 - Math.abs(h - at)) / width
  return Math.max(0, 1 - d * d)
}

class Motes {
  private T: PluginApi['render']['three']
  private points: InstanceType<PluginApi['render']['three']['Points']> | null = null
  private readonly uniforms
  private clock = 0
  private visible = true

  constructor(
    private api: PluginApi,
    private layer: Layer,
  ) {
    this.T = api.render.three
    const T = this.T
    this.uniforms = {
      uFocus: { value: new T.Vector3() },
      uBox: { value: new T.Vector3(1, 1, 1) },
      uWay: { value: new T.Vector3() },
      uStray: { value: this.layer.stray },
      uWobble: { value: 0.35 },
      uTwinkle: { value: 0.45 },
      uAirDot: { value: new T.Vector4() },
      uClock: { value: 0 },
      uAmount: { value: 0 },
    }
    this.build()
  }

  build(): void {
    const T = this.T
    if (this.points) {
      this.api.render.remove(this.points)
      this.points.geometry.dispose()
      ;(this.points.material as InstanceType<typeof T.Material>).dispose()
      this.points = null
    }
    this.layer.refresh()
    const n = this.layer.count()
    if (!n) return
    const pos = new Float32Array(n * 3)
    const mote = new Float32Array(n * 4)
    // a steady spread (the same motes every time)
    for (let i = 0; i < n; i++) {
      this.layer.place(i, n, pos, i * 3)
      mote[i * 4] = (i * 0.381966 + 0.1) % 1
      mote[i * 4 + 1] = (i * 0.2451223 + 0.3) % 1
      mote[i * 4 + 2] = (i * 0.4301597 + 0.7) % 1
      mote[i * 4 + 3] = (i + 0.5) / n
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(pos, 3))
    geo.setAttribute('aMote', new T.BufferAttribute(mote, 4))
    const blending = this.layer.additive ? T.AdditiveBlending : T.NormalBlending
    const mat = new T.PointsMaterial({ color: 0xffffff, sizeAttenuation: false, transparent: true, depthWrite: false, blending })
    const u = this.uniforms
    const shape = this.layer.additive ? GLINT : SEED
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u)
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + DECLS).replace('#include <begin_vertex>', BEGIN)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vMoteA;\nvarying float vMoteTurn;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + shape)
      sizeAirDots(shader, u)
    }
    const key = this.layer.key
    mat.customProgramCacheKey = () => key
    const pts = new T.Points(geo, this.api.render.stylize(mat))
    pts.frustumCulled = false
    pts.renderOrder = 10
    pts.visible = this.visible
    this.points = this.api.render.add(pts)
  }

  setVisible(v: boolean): void {
    this.visible = v
    if (this.points) this.points.visible = v
  }

  frame(dt: number): void {
    const p = this.points
    if (!p) return
    const c = this.layer.look()
    const u = this.uniforms
    this.clock += dt
    u.uClock.value = this.clock
    u.uFocus.value.copy(this.api.render.camera.target)
    u.uBox.value.set(c.across, c.up, c.across)
    u.uWobble.value = c.wobble
    u.uTwinkle.value = c.twinkle
    // how many, by the hour and the weather
    const h = this.api.time.sunHour
    let amount = this.layer.amount(h, this.api.time.season)
    const forecast = this.api.services.find('weather:forecast') ?? null
    const w = forecast?.current()
    if (w) amount *= w.precipitation === 'none' ? Math.min(1, w.light.sun) : 0
    // carried on by the wind, faster as a gust passes
    const { weather } = this.api.render
    const focus = u.uFocus.value
    const way = c.speed * dt
    const blown = way * (0.65 + 2.1 * (forecast ? forecast.wind() : 0.3)) * weather.gust(focus.x, focus.z)
    u.uWay.value.x += weather.direction[0] * blown
    u.uWay.value.y += 0.06 * way
    u.uWay.value.z += weather.direction[1] * blown
    u.uAmount.value = amount * this.layer.puff(this.clock) * Math.min(1, this.api.render.vegetationDensity)
    // none to show (seeds in winter, motes at night): not drawn at all
    p.visible = this.visible && u.uAmount.value > 0
    aimAirDots(u, this.api.render, c.size, c.most)
    this.layer.color(h, (p.material as InstanceType<typeof this.T.PointsMaterial>).color)
  }
}
