/**
 * Puffs in the air outdoors: breath of everyone walking on the island in the cold, and steam rising from wet ground
 * when the sun comes out after rain. One pool of soft sprites drawn in one call; the wind carries them. Indoors there
 * are none (the room's air is its own), and nothing keeps making puffs once its weather has passed.
 */
import { definePlugin, z, type PluginApi, type Season } from '@sdk'
import { breathAmount, PuffPool, steamAmount } from './pool'

const color = () => z.string().meta({ color: true })
const Config = z.object({
  /** Puffs at most at once: a full pool makes no new ones. */
  pool: z.number().int().min(16).max(2048).default(320).meta({ step: 16 }),
  /** Walkers further than this from where the camera looks (blocks) don't breathe visibly. */
  near: z.number().min(2).max(60).default(18).meta({ step: 1 }),
  /** How the air carries puffs: the wind's speed at full strength (blocks/s), how fast they slow, how they rise. */
  wind: z.number().min(0).max(4).default(0.9).meta({ step: 0.05 }),
  drag: z.number().min(0).max(8).default(1.6).meta({ step: 0.1 }),
  color: color().default('#f4f6fa'),
  /** Breath: from this °C it starts to show, at this it shows fully; a breath every so many seconds, out of the
   * mouth this high and this far ahead (blocks); how many puffs, how big, how long they live. */
  breath: z
    .object({
      from: z.number().min(-20).max(20).default(5).meta({ label: 'from (°C)', step: 0.5 }),
      full: z.number().min(-30).max(10).default(-3).meta({ label: 'full (°C)', step: 0.5 }),
      every: z.number().min(0.5).max(10).default(3.2).meta({ label: 'every (s)', step: 0.1 }),
      mouth: z.number().min(0).max(3).default(1.4).meta({ step: 0.05 }),
      ahead: z.number().min(0).max(1).default(0.34).meta({ step: 0.02 }),
      puffs: z.number().int().min(1).max(12).default(4).meta({ step: 1 }),
      size: z.number().min(0.02).max(1).default(0.24).meta({ step: 0.01 }),
      life: z.number().min(0.2).max(5).default(1.3).meta({ label: 'life (s)', step: 0.1 }),
      push: z.number().min(0).max(2).default(0.55).meta({ step: 0.05 }),
      opacity: z.number().min(0).max(1).default(0.55).meta({ step: 0.01 }),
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
})
type Config = z.infer<typeof Config>

/** Two kinds in one pool: the `size` attribute's sign tells which (breath > 0, steam < 0). */
const DECLS = `
attribute vec2 aPuff;
uniform float uPixels;
uniform vec2 uOpacity;
varying float vPuffA;
`
const BEGIN = `
#include <begin_vertex>
{
  // aPuff: x = age / life (0…1), y = full size (blocks; negative for steam)
  float t = aPuff.x;
  float steam = step(aPuff.y, 0.0);
  // a puff swells as it goes and fades in quickly, out slowly
  float grow = mix(0.35, 1.0, sqrt(t));
  vPuffA = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.35, 1.0, t)) * mix(uOpacity.x, uOpacity.y, steam);
  gl_PointSize = abs(aPuff.y) * grow * uPixels;
}
`

export default definePlugin({
  id: 'puffs',
  version: '0.1.0',
  description: 'Пар изо рта на морозе и пар над мокрой землёй, когда после дождя выходит солнце',
  optionalDependsOn: ['weather'],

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
  private clock = 0
  private steamDue = 0
  private outdoors = true

  constructor(
    private api: PluginApi,
    private cfg: Config,
  ) {
    this.T = api.render.three
    this.uniforms = {
      uPixels: { value: 32 },
      uOpacity: { value: new this.T.Vector2(0.4, 0.2) },
    }
    this.walkers = api.entities.query('biped', 'transform')
    this.pool = new PuffPool(cfg.pool)
    this.build()
  }

  build(): void {
    const T = this.T
    this.clearPoints()
    if (this.pool.capacity !== this.cfg.pool) this.pool = new PuffPool(this.cfg.pool)
    const n = this.pool.capacity
    this.pos = new Float32Array(n * 3)
    this.puff = new Float32Array(n * 2)
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage))
    geo.setAttribute('aPuff', new T.BufferAttribute(this.puff, 2).setUsage(T.DynamicDrawUsage))
    geo.setDrawRange(0, 0)
    const mat = new T.PointsMaterial({ color: this.cfg.color, size: 1, sizeAttenuation: false, transparent: true, depthWrite: false })
    const u = this.uniforms
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u)
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + DECLS).replace('#include <begin_vertex>', BEGIN)
      // (after three's own point size, which ours replaces)
      shader.vertexShader = shader.vertexShader.replace('gl_PointSize = size;', '')
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPuffA;').replace(
        '#include <color_fragment>',
        `#include <color_fragment>
          float d = length(gl_PointCoord - 0.5) * 2.0;
          diffuseColor.a *= vPuffA * smoothstep(1.0, 0.2, d);`,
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
    this.points.removeFromParent()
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
        beat = Math.random() * b.every
        this.beat.set(e, beat)
      }
      // once a beat, a breath of a few puffs (fainter breaths are fewer)
      const was = Math.floor((this.clock - dt + beat) / b.every)
      if (Math.floor((this.clock + beat) / b.every) === was) continue
      const fx = Math.sin(t.rotY ?? 0)
      const fz = Math.cos(t.rotY ?? 0)
      const n = Math.max(1, Math.round(b.puffs * amount))
      for (let i = 0; i < n; i++) {
        const j = (i + 1) / n
        this.pool.spawn(
          t.x + fx * b.ahead,
          t.y + b.mouth,
          t.z + fz * b.ahead,
          fx * b.push * (0.6 + 0.6 * j),
          0.08 + 0.1 * Math.random(),
          fz * b.push * (0.6 + 0.6 * j),
          b.life * (0.7 + 0.5 * Math.random()),
          b.size * (0.8 + 0.4 * Math.random()),
        )
      }
    }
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
      const x = focus.x + (Math.random() - 0.5) * s.across
      const z = focus.z + (Math.random() - 0.5) * s.across
      const y = this.api.world.surfaceY(Math.floor(x), Math.floor(z))
      if (
        !this.pool.spawn(
          x,
          y + 0.05,
          z,
          0,
          s.rise * (0.7 + 0.6 * Math.random()),
          0,
          s.life * (0.7 + 0.6 * Math.random()),
          -s.size * (0.7 + 0.6 * Math.random()),
        )
      )
        break
    }
  }

  private upload(pts: NonNullable<Puffs['points']>): void {
    const p = this.pool
    const n = p.alive
    for (let i = 0; i < n; i++) {
      this.pos[i * 3] = p.x[i]!
      this.pos[i * 3 + 1] = p.y[i]!
      this.pos[i * 3 + 2] = p.z[i]!
      this.puff[i * 2] = p.age[i]! / p.life[i]!
      this.puff[i * 2 + 1] = p.size[i]!
    }
    const geo = pts.geometry
    geo.setDrawRange(0, n)
    if (n) {
      geo.getAttribute('position').needsUpdate = true
      geo.getAttribute('aPuff').needsUpdate = true
    }
    this.uniforms.uPixels.value = this.api.render.pixelsPerBlock
    this.uniforms.uOpacity.value.set(this.cfg.breath.opacity, this.cfg.steam.opacity)
  }
}
