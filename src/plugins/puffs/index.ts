/**
 * Puffs in the air outdoors: breath of everyone walking on the island in the cold, steam rising from wet ground
 * when the sun comes out after rain, smoke from the houses' chimneys when it is cold and at mealtimes, and the spray at the foot of a waterfall (on islands
 * with landmarks). One pool of soft sprites drawn in one call; the wind carries them. Indoors there
 * are none (the room's air is its own), and nothing keeps making puffs once its weather has passed.
 */
import { definePlugin, z, type PluginApi, type Season } from '@sdk'
import { feetOfFalls, FOOT } from './falls'
import { breathAmount, breathed, PuffPool, scatter, steamAmount } from './pool'
import { smokeAmount, smokeRise, turnSpot } from './smoke'

/** The look of each puff (not the island's chances). */
const jitter = scatter()

const color = () => z.string().meta({ color: true })
const Config = z.object({
  /** Puffs at most at once: a full pool makes no new ones. */
  pool: z.number().int().min(16).max(2048).default(448).meta({ step: 16 }),
  /** Walkers further than this from where the camera looks (blocks) don't breathe visibly. */
  near: z.number().min(2).max(60).default(18).meta({ step: 1 }),
  /** How the air carries puffs: the wind's speed at full strength (blocks/s), how fast they slow, how they rise. */
  wind: z.number().min(0).max(4).default(0.9).meta({ step: 0.05 }),
  drag: z.number().min(0).max(8).default(1.6).meta({ step: 0.1 }),
  color: color().default('#f4f6fa'),
  /** Breath: from this °C it starts to show, at this it shows fully; a breath every so many seconds, let out over
   * `out` of them; the mouth, a share of how high the eyes are (`low`: blocks, for a body with no eyes of its own),
   * and this far ahead (blocks); how many puffs, how big, how long they live. Each is faint: they lie over one another
   * right before a face. */
  breath: z
    .object({
      from: z.number().min(-20).max(20).default(5).meta({ label: 'from (°C)', step: 0.5 }),
      full: z.number().min(-30).max(10).default(-3).meta({ label: 'full (°C)', step: 0.5 }),
      every: z.number().min(0.5).max(10).default(3.2).meta({ label: 'every (s)', step: 0.1 }),
      out: z.number().min(0.05).max(2).default(0.5).meta({ label: 'out (s)', step: 0.05 }),
      mouth: z.number().min(0.3).max(1.2).default(0.82).meta({ step: 0.01 }),
      low: z.number().min(0).max(3).default(0.9).meta({ step: 0.05 }),
      ahead: z.number().min(0).max(1).default(0.3).meta({ step: 0.02 }),
      puffs: z.number().int().min(1).max(16).default(7).meta({ step: 1 }),
      size: z.number().min(0.02).max(1).default(0.44).meta({ step: 0.01 }),
      life: z.number().min(0.2).max(5).default(1.3).meta({ label: 'life (s)', step: 0.1 }),
      push: z.number().min(0).max(2).default(0.42).meta({ step: 0.05 }),
      opacity: z.number().min(0).max(1).default(0.13).meta({ step: 0.01 }),
    })
    .prefault({}),
  /** Steam off wet ground in the sun: puffs a second at full steam, over this far round the focus (blocks); size, life, rise, opacity. */
  steam: z
    .object({
      rate: z.number().min(0).max(200).default(26).meta({ step: 1 }),
      across: z.number().min(2).max(60).default(16).meta({ step: 1 }),
      size: z.number().min(0.05).max(2).default(0.5).meta({ step: 0.05 }),
      life: z.number().min(0.5).max(12).default(3.6).meta({ label: 'life (s)', step: 0.1 }),
      rise: z.number().min(0).max(2).default(0.28).meta({ step: 0.02 }),
      opacity: z.number().min(0).max(1).default(0.2).meta({ step: 0.01 }),
      /** The sun warms the ground between these hours (by the sun's clock). */
      from: z.number().min(0).max(24).default(8).meta({ label: 'from (h)', step: 0.25 }),
      to: z.number().min(0).max(24).default(18).meta({ label: 'to (h)', step: 0.25 }),
    })
    .prefault({}),
  /** Smoke from chimneys (`smoke` in a house's model): a stove from `from` °C, burning fully at `full`; by season on the
   * island's own weather; a little at breakfast and supper (hours, each `meal` hours either side) whatever the weather.
   * Puffs a second from a chimney at full smoke, from houses this near the focus (blocks, looked for every `scan` s);
   * how fast it leaves the chimney (`push`, slowing as it goes) and keeps rising (`rise`), how much of the rising a
   * strong wind takes, size, life, opacity, colour. */
  smoke: z
    .object({
      from: z.number().min(-10).max(30).default(14).meta({ label: 'from (°C)', step: 0.5 }),
      full: z.number().min(-30).max(20).default(0).meta({ label: 'full (°C)', step: 0.5 }),
      seasons: z
        .object({ spring: z.number().min(0).max(1), summer: z.number().min(0).max(1), autumn: z.number().min(0).max(1), winter: z.number().min(0).max(1) })
        .default({ spring: 0.35, summer: 0, autumn: 0.55, winter: 1 }),
      cooking: z.number().min(0).max(1).default(0.35).meta({ step: 0.05 }),
      breakfast: z.number().min(0).max(24).default(7.5).meta({ label: 'breakfast (h)', step: 0.25 }),
      supper: z.number().min(0).max(24).default(18.5).meta({ label: 'supper (h)', step: 0.25 }),
      meal: z.number().min(0.25).max(4).default(1.5).meta({ label: 'meal (h)', step: 0.25 }),
      rate: z.number().min(0).max(30).default(3).meta({ step: 0.5 }),
      near: z.number().min(4).max(120).default(40).meta({ step: 1 }),
      scan: z.number().min(0.25).max(10).default(2).meta({ label: 'scan (s)', step: 0.25 }),
      push: z.number().min(0).max(3).default(0.4).meta({ step: 0.05 }),
      rise: z.number().min(0).max(3).default(0.5).meta({ step: 0.05 }),
      bend: z.number().min(0).max(1).default(0.7).meta({ step: 0.05 }),
      size: z.number().min(0.05).max(3).default(1.4).meta({ step: 0.05 }),
      life: z.number().min(0.5).max(20).default(8).meta({ label: 'life (s)', step: 0.25 }),
      opacity: z.number().min(0).max(1).default(0.55).meta({ step: 0.01 }),
      color: color().default('#848b95'),
    })
    .prefault({}),
  /** Spray at the foot of a waterfall: from falls at least `drop` blocks high within `near` of the focus (looked for every
   * `scan` s), puffs a second from each cell of it; how far it is thrown on and up, size, life, opacity. */
  spray: z
    .object({
      near: z.number().int().min(4).max(60).default(22).meta({ step: 1 }),
      scan: z.number().min(0.25).max(10).default(2).meta({ label: 'scan (s)', step: 0.25 }),
      drop: z.number().min(0.5).max(8).default(0.9).meta({ step: 0.1 }),
      rate: z.number().min(0).max(20).default(3.2).meta({ step: 0.2 }),
      push: z.number().min(0).max(3).default(0.7).meta({ step: 0.05 }),
      rise: z.number().min(0).max(2).default(0.2).meta({ step: 0.02 }),
      size: z.number().min(0.05).max(4).default(1.3).meta({ step: 0.05 }),
      life: z.number().min(0.5).max(12).default(3).meta({ label: 'life (s)', step: 0.1 }),
      opacity: z.number().min(0).max(1).default(0.2).meta({ step: 0.01 }),
    })
    .prefault({}),
})
type Config = z.infer<typeof Config>

/** What a puff is: its look in the shader. */
const BREATH = 0
const STEAM = 1
const SMOKE = 2
const SPRAY = 3
/** Cells at the feet of falls that throw up spray at most. */
const MOST_FEET = 32

/** Four kinds in one pool: breath, steam, smoke and spray (`aPuff.z`, 0…3) — each its opacity; smoke its colour too. */
const DECLS = `
attribute vec3 aPuff;
uniform float uPixels;
uniform vec4 uOpacity;
varying float vPuffA;
varying float vSmoke;
varying float vBreath;
`
const BEGIN = `
#include <begin_vertex>
{
  // aPuff: x = age / life (0…1), y = full size (blocks), z = which kind
  float t = aPuff.x;
  vSmoke = step(1.5, aPuff.z) * (1.0 - step(2.5, aPuff.z));
  vBreath = 1.0 - step(0.5, aPuff.z);
  float opacity = aPuff.z < 0.5 ? uOpacity.x : aPuff.z < 1.5 ? uOpacity.y : aPuff.z < 2.5 ? uOpacity.z : uOpacity.w;
  // a puff swells as it goes and fades in quickly, out slowly
  float grow = mix(0.35, 1.0, sqrt(t));
  // (smoke lives long: it shows at once, out of the chimney; breath thickens only as it leaves the face)
  vPuffA = smoothstep(0.0, mix(0.12, 0.02, vSmoke) + 0.3 * vBreath, t) * (1.0 - smoothstep(0.35, 1.0, t)) * opacity;
  gl_PointSize = aPuff.y * grow * uPixels;
}
`

export default definePlugin({
  id: 'puffs',
  version: '0.1.0',
  description: 'Пар изо рта на морозе, пар над мокрой землёй, дым из труб и водяная пыль у водопадов',
  optionalDependsOn: ['weather', 'terrain'],

  setup(api) {
    const cfg = api.config.define(Config)
    const view = new Puffs(api, cfg)
    api.systems.add({
      id: 'air',
      outdoors: true,
      phase: 'render',
      run: (ctx) => view.frame(ctx.dt),
    })
    api.config.onChange(() => view.build())
    // the room's air is its own: what was outside stays outside
    api.events.on('interior:changed', ({ id }) => view.setOutdoors(!id))
    api.onDispose(() => view.dispose())
  },
})

class Puffs {
  private T: PluginApi['render']['three']
  private pool: PuffPool
  private points: InstanceType<PluginApi['render']['three']['Points']> | null = null
  private pos = new Float32Array(0)
  private puff = new Float32Array(0)
  private readonly uniforms
  private walkers
  /** Each walker breathes on its own beat. */
  private beat = new WeakMap<object, number>()
  /** How high the eyes of a walker's body are, by its view (asked once it breathes and its file is there). */
  private eyes = new WeakMap<object, number>()
  private readonly seeEyes = (slot: { root: object; height: number }) => void this.eyes.set(slot.root, slot.height)
  private clock = 0
  private steamDue = 0
  private smokeDue = 0
  private scanDue = 0
  private models
  /** Houses near the focus with a chimney (refilled every `smoke.scan` seconds). */
  private chimneys: Array<{ model: { ref?: string }; transform: { x: number; y: number; z: number; rotY?: number } }> = []
  private spot = { x: 0, y: 0, z: 0 }
  private feet = new Float32Array(MOST_FEET * FOOT)
  private feetFound = 0
  private feetDue = 0
  private sprayDue = 0
  private readonly waterAt = (x: number, z: number) => this.api.render.water.surfaceAt(x, z)
  private outdoors = true

  constructor(
    private api: PluginApi,
    private cfg: Config,
  ) {
    this.T = api.render.three
    this.uniforms = {
      uPixels: { value: 32 },
      uOpacity: { value: new this.T.Vector4(0.4, 0.2, 0.3, 0.2) },
      uSmoke: { value: new this.T.Color() },
    }
    this.walkers = api.entities.query('biped', 'transform')
    this.models = api.entities.query('model', 'transform')
    this.pool = new PuffPool(cfg.pool)
    this.build()
  }

  build(): void {
    const T = this.T
    this.clearPoints()
    if (this.pool.capacity !== this.cfg.pool) this.pool = new PuffPool(this.cfg.pool)
    const n = this.pool.capacity
    this.pos = new Float32Array(n * 3)
    this.puff = new Float32Array(n * 3)
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage))
    geo.setAttribute('aPuff', new T.BufferAttribute(this.puff, 3).setUsage(T.DynamicDrawUsage))
    geo.setDrawRange(0, 0)
    const mat = new T.PointsMaterial({ color: this.cfg.color, size: 1, sizeAttenuation: false, transparent: true, depthWrite: false })
    const u = this.uniforms
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u)
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + DECLS).replace('#include <begin_vertex>', BEGIN)
      // (after three's own point size, which ours replaces)
      shader.vertexShader = shader.vertexShader.replace('gl_PointSize = size;', '')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vPuffA;\nvarying float vSmoke;\nvarying float vBreath;\nuniform vec3 uSmoke;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float d = length(gl_PointCoord - 0.5) * 2.0;
          diffuseColor.rgb = mix(diffuseColor.rgb, uSmoke, vSmoke);
          // (breath has no edge at all: a few of them make one wisp, not a ball)
          float wisp = max(0.0, 1.0 - d * d);
          diffuseColor.a *= vPuffA * mix(smoothstep(1.0, 0.2, d), wisp * wisp, vBreath);`,
        )
    }
    mat.customProgramCacheKey = () => 'puffs'
    const pts = new T.Points(geo, this.api.render.stylize(mat))
    pts.frustumCulled = false
    pts.renderOrder = 11
    pts.visible = this.outdoors
    this.points = this.api.render.add(pts)
  }

  setOutdoors(v: boolean): void {
    this.outdoors = v
    this.pool.clear()
    if (this.points) {
      this.points.visible = v
      this.points.geometry.setDrawRange(0, 0)
    }
  }

  dispose(): void {
    this.clearPoints()
  }

  private clearPoints(): void {
    if (!this.points) return
    this.api.render.remove(this.points)
    this.points.geometry.dispose()
    ;(this.points.material as InstanceType<PluginApi['render']['three']['Material']>).dispose()
    this.points = null
  }

  frame(dt: number): void {
    const pts = this.points
    if (!pts || !this.outdoors) return
    const c = this.cfg
    this.clock += dt
    const forecast = this.api.services.find('weather:forecast') ?? null
    const now = forecast?.current()
    const ground = forecast?.ground()
    const strength = forecast ? forecast.wind() : 0.3
    const [dx, dz] = this.api.render.weather.direction
    const focus = this.api.render.camera.target
    this.breathe(dt, breathAmount(forecast?.temperature() ?? null, this.api.time.season as Season, ground?.frost ?? 0, c.breath.from, c.breath.full), focus)
    const h = this.api.time.sunHour
    const sun = h >= c.steam.from && h <= c.steam.to ? (now ? now.light.sun : 1) : 0
    this.steam(dt, steamAmount(ground?.wet ?? 0, sun, now?.precipitation === 'rain'), focus)
    this.smoke(dt, smokeAmount(forecast?.temperature() ?? null, this.api.time.season as Season, h, c.smoke), strength, focus)
    this.spray(dt, focus)
    const w = c.wind * strength
    this.pool.step(dt, dx * w, dz * w, c.drag, 0)
    this.upload(pts)
  }

  private breathe(dt: number, amount: number, focus: { x: number; z: number }): void {
    if (amount <= 0) return
    const b = this.cfg.breath
    const near = this.cfg.near * this.cfg.near
    for (const e of this.walkers) {
      const t = e.transform
      if ((t.x - focus.x) ** 2 + (t.z - focus.z) ** 2 > near) continue
      let beat = this.beat.get(e)
      if (beat === undefined) {
        beat = jitter() * b.every
        this.beat.set(e, beat)
      }
      // once a beat a breath, let out little by little (fainter breaths are fewer puffs)
      const at = (this.clock + beat) % b.every
      const n = Math.max(1, Math.round(b.puffs * amount))
      const from = breathed(at - dt, b.out, n)
      const to = breathed(at, b.out, n)
      if (to <= from) continue
      // out of the mouth as it is drawn: raised by the snow underfoot, and as tall as this body is
      const view = e.view
      if (view && !view.visible) continue
      const x = view ? view.position.x : t.x
      const z = view ? view.position.z : t.z
      const y = (view ? view.position.y : t.y + this.api.render.ground.lift(t.x, t.z)) + this.mouthOf(view)
      const yaw = view ? view.rotation.y : (t.rotY ?? 0)
      const fx = Math.sin(yaw)
      const fz = Math.cos(yaw)
      for (let i = from; i < to; i++) {
        // the last of it leaves slower and stays nearer
        const push = b.push * (1.2 - 0.6 * (i / n))
        const aside = (jitter() - 0.5) * b.push
        this.pool.spawn(
          x + fx * b.ahead,
          y,
          z + fz * b.ahead,
          fx * push + fz * aside,
          0.02 + 0.16 * jitter(),
          fz * push - fx * aside,
          b.life * (0.7 + 0.5 * jitter()),
          b.size * (0.7 + 0.6 * jitter()),
          BREATH,
        )
      }
    }
  }

  /** How high over the feet a walker's mouth is (blocks). */
  private mouthOf(view: object | undefined): number {
    const b = this.cfg.breath
    if (!view) return b.low
    if (!this.eyes.has(view)) this.api.render.models.eachEyes(this.seeEyes)
    const eyes = this.eyes.get(view)
    return eyes === undefined ? b.low : eyes * b.mouth
  }

  private steam(dt: number, amount: number, focus: { x: number; y: number; z: number }): void {
    if (amount <= 0) {
      this.steamDue = 0
      return
    }
    const s = this.cfg.steam
    this.steamDue += s.rate * amount * dt
    while (this.steamDue >= 1) {
      this.steamDue--
      const x = focus.x + (jitter() - 0.5) * s.across
      const z = focus.z + (jitter() - 0.5) * s.across
      const y = this.api.world.surfaceY(Math.floor(x), Math.floor(z))
      if (!this.pool.spawn(x, y + 0.05, z, 0, s.rise * (0.7 + 0.6 * jitter()), 0, s.life * (0.7 + 0.6 * jitter()), s.size * (0.7 + 0.6 * jitter()), STEAM))
        break
    }
  }

  /** Houses near the focus with a chimney, looked for now and then (not every frame: there are many models). */
  private findChimneys(focus: { x: number; z: number }): void {
    const near = this.cfg.smoke.near * this.cfg.smoke.near
    this.chimneys.length = 0
    for (const e of this.models) {
      const ref = e.model.ref
      if (!ref || (e.transform.x - focus.x) ** 2 + (e.transform.z - focus.z) ** 2 > near) continue
      if (this.api.render.models.chimneys(ref).length) this.chimneys.push(e)
    }
  }

  private smoke(dt: number, amount: number, wind: number, focus: { x: number; z: number }): void {
    const s = this.cfg.smoke
    this.scanDue -= dt
    if (this.scanDue <= 0) {
      this.scanDue = s.scan
      this.findChimneys(focus)
    }
    if (amount <= 0 || !this.chimneys.length) {
      this.smokeDue = 0
      return
    }
    this.smokeDue += s.rate * amount * dt
    const rise = smokeRise(s.rise, wind, s.bend)
    const spot = this.spot
    while (this.smokeDue >= 1) {
      this.smokeDue--
      for (const e of this.chimneys) {
        const t = e.transform
        for (const at of this.api.render.models.chimneys(e.model.ref!)) {
          turnSpot(at, t.rotY ?? 0, spot)
          const x = t.x + spot.x + (jitter() - 0.5) * 0.2
          const z = t.z + spot.z + (jitter() - 0.5) * 0.2
          const life = s.life * (0.7 + 0.6 * jitter())
          const size = s.size * (0.7 + 0.6 * jitter())
          const sx = (jitter() - 0.5) * s.push
          const sz = (jitter() - 0.5) * s.push
          if (!this.pool.spawn(x, t.y + spot.y, z, sx, s.push, sz, life, size, SMOKE, rise * (0.8 + 0.4 * jitter()))) return
        }
      }
    }
  }

  /** Water dust hangs over the foot of a fall, drifting on the way the water came. */
  private spray(dt: number, focus: { x: number; z: number }): void {
    const s = this.cfg.spray
    this.feetDue -= dt
    if (this.feetDue <= 0) {
      this.feetDue = s.scan
      // (an island from before there were landmarks is left as it was)
      const known = this.api.services.find('terrain:zones')?.landmarks().length
      this.feetFound = known ? feetOfFalls(this.waterAt, focus.x, focus.z, s.near, s.drop, this.feet) : 0
    }
    if (!this.feetFound) {
      this.sprayDue = 0
      return
    }
    this.sprayDue += s.rate * this.feetFound * dt
    const f = this.feet
    while (this.sprayDue >= 1) {
      this.sprayDue--
      const o = Math.floor(jitter() * this.feetFound) * FOOT
      const [dx, dz] = [f[o + 4]!, f[o + 5]!]
      const across = jitter()
      const x = f[o]! + (dx ? (dx > 0 ? 0.15 : 0.85) : across)
      const z = f[o + 1]! + (dz ? (dz > 0 ? 0.15 : 0.85) : across)
      const out = s.push * (0.3 + jitter())
      // (a higher fall throws more of it up)
      const up = 0.3 * Math.min(3, f[o + 3]! - f[o + 2]!) * jitter()
      const size = s.size * (0.6 + 0.7 * jitter())
      if (!this.pool.spawn(x, f[o + 2]! + 0.15, z, dx * out, up, dz * out, s.life * (0.6 + 0.7 * jitter()), size, SPRAY, s.rise * (0.6 + 0.8 * jitter())))
        return
    }
  }

  private upload(pts: NonNullable<Puffs['points']>): void {
    const p = this.pool
    const n = p.alive
    for (let i = 0; i < n; i++) {
      this.pos[i * 3] = p.x[i]!
      this.pos[i * 3 + 1] = p.y[i]!
      this.pos[i * 3 + 2] = p.z[i]!
      this.puff[i * 3] = p.age[i]! / p.life[i]!
      this.puff[i * 3 + 1] = p.size[i]!
      this.puff[i * 3 + 2] = p.kind[i]!
    }
    const geo = pts.geometry
    geo.setDrawRange(0, n)
    if (n) {
      geo.getAttribute('position').needsUpdate = true
      geo.getAttribute('aPuff').needsUpdate = true
    }
    this.uniforms.uPixels.value = this.api.render.pixelsPerBlock
    this.uniforms.uOpacity.value.set(this.cfg.breath.opacity, this.cfg.steam.opacity, this.cfg.smoke.opacity, this.cfg.spray.opacity)
    this.uniforms.uSmoke.value.set(this.cfg.smoke.color)
  }
}
