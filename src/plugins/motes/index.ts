/**
 * Motes in the air: pollen and dust drifting in the light, glinting — thickest in the low sun of
 * morning and evening, a few at midday, none at night (the fireflies are the night plugin's) or in
 * rain and snow. They live in a box around where the camera looks and wrap around it, so a few
 * hundred points fill the view wherever one goes.
 *
 * After Drei's `Sparkles` (pmndrs), redone for this game: sized for the island's camera (in
 * blocks, by the zoom), bent with the world's curve, drifting with the weather's wind.
 */
import { definePlugin, z, type PluginApi } from '@sdk'

const color = () => z.string().meta({ color: true })
const Config = z.object({
  /** Motes at full density (the quality level's vegetation density scales it). */
  count: z.number().int().min(0).max(2000).default(360).meta({ step: 10 }),
  /** The box around the focus they drift in (blocks across and up). */
  across: z.number().min(8).max(120).default(44).meta({ step: 1 }),
  up: z.number().min(1).max(20).default(4.5).meta({ step: 0.5 }),
  /** Size (blocks) and brightness (above 1 the glints bloom). */
  size: z.number().min(0.01).max(0.5).default(0.11).meta({ step: 0.005 }),
  glow: z.number().min(0).max(8).default(3).meta({ step: 0.1 }),
  /** Drift (blocks per second) and how much they rise and fall. */
  speed: z.number().min(0).max(2).default(0.25).meta({ step: 0.01 }),
  wobble: z.number().min(0).max(2).default(0.35).meta({ step: 0.01 }),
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
})
type Config = z.infer<typeof Config>

const DECLS = `
attribute vec4 aMote;
uniform vec3 uFocus;
uniform vec3 uBox;
uniform vec2 uDrift;
uniform float uSpeed;
uniform float uWobble;
uniform float uClock;
uniform float uAmount;
varying float vMoteA;
`

/** Where a mote is: its spot in the box, carried by the wind, wrapped round the focus; how bright it is. */
const BEGIN = `
#include <begin_vertex>
{
  // aMote: 0…1 per mote (speed, phase, twinkle rate, which share of the count it is)
  // anchored in the world (they don't follow the camera), wrapped into the box round the focus
  vec3 drift = vec3(uDrift.x, 0.06, uDrift.y) * uSpeed * (0.6 + 0.8 * aMote.x) * uClock;
  vec3 local = fract(position + (drift - vec3(uFocus.x, 0.0, uFocus.z)) / uBox + vec3(0.5, 0.0, 0.5)) - vec3(0.5, 0.0, 0.5);
  vec3 p = uFocus + local * uBox;
  p.y = uFocus.y + 0.2 + local.y * uBox.y;
  float ph = aMote.y * 6.2831;
  p.x += sin(uClock * 0.7 + ph) * uWobble * 0.4;
  p.y += sin(uClock * 1.1 + ph * 1.7) * uWobble;
  p.z += cos(uClock * 0.6 + ph * 1.3) * uWobble * 0.4;
  transformed = p;
  // fade at the box's sides (they wrap there), twinkle, and only the share the hour wants
  vec2 e = abs(local.xz) * 2.0;
  float edge = 1.0 - smoothstep(0.7, 1.0, max(e.x, e.y));
  float tw = 0.55 + 0.45 * sin(uClock * (1.5 + 3.0 * aMote.z) + ph);
  vMoteA = edge * tw * tw * step(aMote.w, uAmount);
}
`

export default definePlugin({
  id: 'motes',
  version: '0.1.0',
  description: 'Пыльца и пылинки в лучах солнца — гуще всего утром и вечером',
  optionalDependsOn: ['weather'],

  setup(api) {
    const cfg = api.config.define(Config)
    const view = new Motes(api, cfg)
    api.systems.add({
      id: 'drift',
      outdoors: true,
      phase: 'render',
      run: (ctx) => view.frame(ctx.dt),
    })
    api.config.onChange(() => view.build())
    api.events.on('interior:changed', ({ id }) => view.setVisible(!id))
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
  private dayColor
  private goldenColor
  private clock = 0
  private visible = true

  constructor(
    private api: PluginApi,
    private cfg: Config,
  ) {
    this.T = api.render.three
    const T = this.T
    this.uniforms = {
      uFocus: { value: new T.Vector3() },
      uBox: { value: new T.Vector3(1, 1, 1) },
      uDrift: { value: new T.Vector2(1, 0.3) },
      uSpeed: { value: 0.25 },
      uWobble: { value: 0.35 },
      uClock: { value: 0 },
      uAmount: { value: 0 },
    }
    this.dayColor = new T.Color()
    this.goldenColor = new T.Color()
    this.build()
  }

  build(): void {
    const T = this.T
    if (this.points) {
      this.points.removeFromParent()
      this.points.geometry.dispose()
      ;(this.points.material as InstanceType<typeof T.Material>).dispose()
      this.points = null
    }
    const n = this.cfg.count
    if (!n) return
    const pos = new Float32Array(n * 3)
    const mote = new Float32Array(n * 4)
    // a steady spread (the same motes every time): golden-ratio sequences
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (i * 0.618034) % 1
      pos[i * 3 + 1] = (i * 0.7548777) % 1
      pos[i * 3 + 2] = (i * 0.5698403) % 1
      mote[i * 4] = (i * 0.381966 + 0.1) % 1
      mote[i * 4 + 1] = (i * 0.2451223 + 0.3) % 1
      mote[i * 4 + 2] = (i * 0.4301597 + 0.7) % 1
      mote[i * 4 + 3] = (i + 0.5) / n
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(pos, 3))
    geo.setAttribute('aMote', new T.BufferAttribute(mote, 4))
    const mat = new T.PointsMaterial({ color: 0xffffff, size: 4, sizeAttenuation: false, transparent: true, depthWrite: false, blending: T.AdditiveBlending })
    const u = this.uniforms
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u)
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + DECLS).replace('#include <begin_vertex>', BEGIN)
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vMoteA;').replace(
        '#include <color_fragment>',
        `#include <color_fragment>
          float d = length(gl_PointCoord - 0.5) * 2.0;
          diffuseColor.a *= vMoteA * pow(max(0.0, 1.0 - d), 1.8);`,
      )
    }
    mat.customProgramCacheKey = () => 'motes'
    const pts = new T.Points(geo, this.api.render.stylize(mat))
    pts.frustumCulled = false
    pts.renderOrder = 10
    pts.visible = this.visible
    this.points = this.api.render.add(pts)
    this.dayColor.set(this.cfg.dayColor)
    this.goldenColor.set(this.cfg.goldenColor)
  }

  setVisible(v: boolean): void {
    this.visible = v
    if (this.points) this.points.visible = v
  }

  frame(dt: number): void {
    const p = this.points
    if (!p) return
    const c = this.cfg
    const u = this.uniforms
    this.clock += dt
    u.uClock.value = this.clock
    u.uFocus.value.copy(this.api.render.camera.target)
    u.uBox.value.set(c.across, c.up, c.across)
    u.uSpeed.value = c.speed
    u.uWobble.value = c.wobble
    // how many, by the hour and the weather
    const h = this.api.time.hour
    const golden = Math.max(bump(h, c.morning, c.golden), bump(h, c.evening, c.golden))
    const daylight = h > c.morning && h < c.evening ? c.day : 0
    let amount = Math.max(golden, daylight) * c.seasons[this.api.time.season]
    const forecast = this.api.services.has('weather:forecast') ? this.api.services.get('weather:forecast') : null
    const w = forecast?.current()
    if (w) amount *= w.precipitation === 'none' ? Math.min(1, w.light.sun) : 0
    const wind = forecast ? forecast.wind() : 0.3
    u.uDrift.value.set(0.6 + wind * 2, 0.25 + wind * 0.6)
    u.uAmount.value = amount * Math.min(1, this.api.render.vegetationDensity)
    // in blocks on screen, whatever the zoom
    const m = p.material as InstanceType<typeof this.T.PointsMaterial>
    m.size = Math.max(1.5, c.size * this.api.render.pixelsPerBlock)
    m.color.copy(this.dayColor).lerp(this.goldenColor, golden).multiplyScalar(c.glow)
  }
}
