/**
 * The island at night: stars show in the open water (fewer under clouds), and on warm nights
 * fireflies drift low over the grass around you, blinking on and off. Purely for the look: the
 * fireflies you can catch are the bugs plugin's; these are the ones that just glow.
 */
import { definePlugin, z, type PluginApi } from '@sdk'
import { aimAirDots, sizeAirDots } from '@shared/airDots'

const Config = z.object({
  /** How bright the stars in the water are on a clear night. */
  stars: z.number().min(0).max(1).default(0.9).meta({ step: 0.05 }),
  /** Fireflies: the months they are out (1–12, the south turns them round) and from when to when at night. */
  fireflyMonths: z.array(z.number().int().min(1).max(12)).default([6, 7, 8]),
  fireflyHours: z.tuple([z.number(), z.number()]).default([20, 3]),
  /** How many around you, how far out, how big their glow (blocks; at most what share of the picture's height), its color. */
  fireflies: z.number().int().min(0).max(200).default(36).meta({ step: 1 }),
  radius: z.number().min(3).max(30).default(11).meta({ step: 1 }),
  size: z.number().min(0.05).max(2).default(0.32).meta({ step: 0.01 }),
  most: z.number().min(0.001).max(0.2).default(0.06).meta({ label: 'largest (share of the picture)', step: 0.005 }),
  color: z.string().default('#e8ff7a').meta({ color: true }),
})
type Config = z.infer<typeof Config>

export default definePlugin({
  id: 'night',
  version: '0.1.0',
  description: 'Ночь: звёзды в воде, светлячки летом',
  optionalDependsOn: ['weather'],

  setup(api) {
    const cfg = api.config.define(Config)
    const flies = new Fireflies(api, cfg)
    let check = 0
    let want = 0
    api.systems.add({
      id: 'night',
      phase: 'render',
      run: ({ dt }) => {
        if ((check -= dt) <= 0) {
          check = 0.5
          const h = api.time.sunHour
          // dark from dusk to dawn, soft at both ends
          const dark = Math.min(1, Math.max(0, (Math.abs(h - 12.5) - 6.5) / 1.2))
          const w = api.services.find('weather:forecast')?.current()
          const clear = w ? Math.max(0, Math.min(1, w.light.sun)) : 1
          const inside = !api.interiors.outdoors
          api.render.weather.set({ stars: inside ? 0 : dark * clear * cfg.stars })
          const month = api.time.now().month + 1
          const south = api.engineConfig.time.hemisphere === 'south'
          const m = south ? ((month + 5) % 12) + 1 : month
          const [from, to] = cfg.fireflyHours
          const hours = from <= to ? h >= from && h < to : h >= from || h < to
          const dry = !w || w.precipitation === 'none'
          want = !inside && dry && hours && cfg.fireflyMonths.includes(m) ? cfg.fireflies : 0
        }
        flies.update(dt, want)
      },
    })
  },
})

/** A small bright lantern, nearly white in the middle, in a wide faint glow of its own colour. */
const LANTERN = `{
  float d = 2.0 * length(gl_PointCoord - 0.5);
  float core = 1.0 - smoothstep(0.06, 0.22, d);
  float halo = pow(max(0.0, 1.0 - d), 2.6);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.1) * max(diffuseColor.r, diffuseColor.g), 0.55 * core);
  diffuseColor.a *= min(1.0, core + 0.3 * halo);
}`

/** Glowing points drifting over the grass, each blinking in its own rhythm: one draw, nothing made per frame. */
class Fireflies {
  private points: InstanceType<PluginApi['render']['three']['Points']>
  private pos: Float32Array
  private col: Float32Array
  /** Per firefly: home x, z, phase, blink speed, height. */
  private s: Float32Array
  private shown = 0
  private fade = 0
  private time = 0
  private base: InstanceType<PluginApi['render']['three']['Color']>
  private readonly dots

  constructor(
    private api: PluginApi,
    private cfg: Config,
  ) {
    const T = api.render.three
    const max = Math.max(1, cfg.fireflies)
    this.pos = new Float32Array(max * 3)
    this.col = new Float32Array(max * 3)
    this.s = new Float32Array(max * 5)
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(this.pos, 3))
    geo.setAttribute('color', new T.BufferAttribute(this.col, 3))
    const glow = new T.PointsMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      sizeAttenuation: false,
    })
    const dots = (this.dots = { uAirDot: { value: new T.Vector4() } })
    glow.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + LANTERN)
      sizeAirDots(shader, dots)
    }
    glow.customProgramCacheKey = () => 'night:fireflies'
    const mat = api.render.stylize(glow)
    this.points = new T.Points(geo, mat)
    this.points.name = 'night:fireflies'
    this.points.frustumCulled = false
    this.points.visible = false
    api.render.add(this.points)
    api.onDispose(() => {
      geo.dispose()
      mat.dispose()
    })
    this.base = new T.Color()
  }

  update(dt: number, want: number): void {
    this.time += dt
    // they come out (and go) slowly
    this.fade = Math.max(0, Math.min(1, this.fade + (want > 0 ? dt : -dt) * 0.4))
    const n = Math.min(this.s.length / 5, want > 0 ? want : this.shown)
    for (let i = this.shown; i < n; i++) this.spawn(i)
    this.shown = n
    this.points.visible = this.fade > 0 && n > 0
    if (!this.points.visible) {
      if (this.fade === 0) this.shown = 0
      return
    }
    this.base.set(this.cfg.color)
    aimAirDots(this.dots, this.api.render, this.cfg.size, this.cfg.most)
    const t = this.api.render.camera.target
    const r = this.cfg.radius
    for (let i = 0; i < n; i++) {
      const o = i * 5
      // wander round their spot; a firefly left behind as you walk on comes round in front of you
      if (Math.abs(this.s[o]! - t.x) > r || Math.abs(this.s[o + 1]! - t.z) > r) this.spawn(i)
      const ph = this.s[o + 2]!
      const x = this.s[o]! + Math.sin(this.time * 0.4 + ph) * 1.2
      const z = this.s[o + 1]! + Math.cos(this.time * 0.33 + ph * 1.3) * 1.2
      this.pos[i * 3] = x
      this.pos[i * 3 + 1] = this.s[o + 4]! + Math.sin(this.time * 0.9 + ph * 2) * 0.25
      this.pos[i * 3 + 2] = z
      // blink: a faint glow, lighting up now and then
      const b = (0.18 + 1.4 * Math.max(0, Math.sin(this.time * this.s[o + 3]! + ph)) ** 4) * this.fade
      this.col[i * 3] = this.base.r * b
      this.col[i * 3 + 1] = this.base.g * b
      this.col[i * 3 + 2] = this.base.b * b
    }
    const geo = this.points.geometry
    geo.setDrawRange(0, n)
    geo.getAttribute('position').needsUpdate = true
    geo.getAttribute('color').needsUpdate = true
  }

  private spawn(i: number): void {
    const t = this.api.render.camera.target
    const r = this.cfg.radius
    const x = t.x + (Math.random() * 2 - 1) * r * 0.9
    const z = t.z + (Math.random() * 2 - 1) * r * 0.9
    const o = i * 5
    this.s[o] = x
    this.s[o + 1] = z
    this.s[o + 2] = Math.random() * 20
    this.s[o + 3] = 0.8 + Math.random() * 1.6
    this.s[o + 4] = this.api.world.surfaceY(Math.floor(x), Math.floor(z)) + 0.4 + Math.random() * 1.2
  }
}
