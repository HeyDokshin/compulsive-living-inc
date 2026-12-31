/** What the meadow's plants are drawn with: their materials, and their colours through the seasons. */
import type { PluginApi, Season } from '@sdk'
import type { MeadowConfig } from './config'
import { Kind, KINDS } from './kinds'
import { patchShader, PUSHERS } from './shader'

type THREE = PluginApi['render']['three']
export type Material = InstanceType<THREE['MeshLambertMaterial']>
type Shade = InstanceType<THREE['MeshBasicMaterial']>
type Color = InstanceType<THREE['Color']>
type Vec3 = InstanceType<THREE['Vector3']>
type Texture = InstanceType<THREE['Texture']>

export interface KindLook {
  root: Color
  tip: Color
  alt: Color
  /** Four head colours (the same four for most kinds). */
  heads: Color[]
  altAmount: number
  sway: number
  /** How much of its root's colour is the lawn's under it. */
  soil: number
  /** How far it drifts lying on the water (blocks). */
  drift: number
  /** …and rides up and down with it (blocks). */
  bob: number
  /** How far a walker pushes its top aside (blocks). */
  push: number
}

/** Which copy of a shape a material draws: the fine one near the focus, the coarse one everywhere else, or the only one. */
export const enum Copy {
  Coarse = -1,
  Only = 0,
  Fine = 1,
}

interface MaterialOptions {
  hideUnderSnow: boolean
  map?: Texture | null
  weather?: boolean
  turf?: boolean
  /** One of the shapes of this plugin (they say where each blade stands), not a model. */
  own?: boolean
  copy?: Copy
  /** Broad and smooth, not many small blades: grain in a soft shadow on it would show. */
  broad?: boolean
}

export class Paint {
  readonly looks: KindLook[] = []
  readonly weed: KindLook
  /** Uniforms every plant shares. */
  readonly shared
  private seasonNow: Season
  private tone: Color

  constructor(
    private api: PluginApi,
    private cfg: MeadowConfig,
  ) {
    const T = api.render.three
    this.seasonNow = api.time.season
    this.tone = new T.Color()
    this.shared = {
      uGrow: { value: 1 },
      uRise: { value: 1 },
      uPush: { value: new Float32Array(PUSHERS * 4) },
      uTrace: { value: null as Texture | null },
      uTraceAt: { value: new T.Vector3() as Vec3 },
      uClose: { value: new T.Vector3() as Vec3 },
      uSoilSunny: { value: new T.Color() as Color },
      uSoilShady: { value: new T.Color() as Color },
      uTakesShade: { value: new T.Vector2() },
      uDry: { value: new T.Color() as Color },
    }
    for (let k = 0; k < KINDS; k++) this.looks.push(this.look())
    this.weed = this.look()
  }

  look(color = '#ffffff'): KindLook {
    const C = this.api.render.three.Color
    return {
      root: new C(color),
      tip: new C(color),
      alt: new C(color),
      heads: [0, 1, 2, 3].map(() => new C(color)),
      altAmount: 0,
      sway: 0,
      soil: 0,
      drift: 0,
      bob: 0,
      push: this.cfg.push.grass,
    }
  }

  material(look: KindLook, o: MaterialOptions): Material {
    const T = this.api.render.three
    const mat = new T.MeshLambertMaterial({ side: T.DoubleSide, map: o.map ?? null })
    const defines: Record<string, string> = {}
    if (o.own) defines.MEADOW_OWN = ''
    if (o.turf) defines.MEADOW_TURF = ''
    // a bush's leaves look every way: its snow lies on its top (see the engine's surfaceWeather.ts)
    if (o.weather) defines.SNOW_CAP_HEIGHT = 'vMeadowTip'
    mat.defines = { ...mat.defines, ...defines }
    const own = {
      uRoot: { value: look.root },
      uTip: { value: look.tip },
      uAlt: { value: look.alt },
      uHeads: { value: look.heads },
      uCopy: { value: o.copy ?? Copy.Only },
      uAltAmount: {
        get value() {
          return look.altAmount
        },
      },
      uSwayAmp: {
        get value() {
          return look.sway
        },
      },
      uSoilShare: {
        get value() {
          return look.soil
        },
      },
      uPushBy: {
        get value() {
          return look.push
        },
      },
      uDrift: {
        get value() {
          return look.drift
        },
      },
      uBob: {
        get value() {
          return look.bob
        },
      },
    }
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, own, this.shared)
      patchShader(shader)
    }
    mat.customProgramCacheKey = () => (o.hideUnderSnow ? 'meadow-snow' : 'meadow')
    return this.api.render.stylize(mat, {
      hideUnderSnow: o.hideUnderSnow,
      weather: o.weather ?? false,
      rooted: o.turf ?? false,
      lamps: 'vertex',
      roughShade: !o.broad,
    })
  }

  /** The soft shade a lily lays on the water round it: darkest under it, gone at the rim of its square. */
  shade(): Shade {
    const T = this.api.render.three
    const mat = new T.MeshBasicMaterial({ color: this.cfg.lily.shade.color, opacity: this.cfg.lily.shade.dark, transparent: true, depthWrite: false })
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vOut;')
        // (the instance colour is for the shader of the plants)
        .replace('#include <color_vertex>', '')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOut = position.xz;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vOut;')
        .replace('#include <color_fragment>', 'float inner = max(0.0, 1.0 - dot(vOut, vOut));\ndiffuseColor.a *= inner * inner;')
    }
    mat.customProgramCacheKey = () => 'meadow-lily-shade'
    return this.api.render.stylize(mat)
  }

  /** Colours for the season (the grass's tips change). `models`: the looks of plants drawn from models. */
  season(s: Season, models: ReadonlyMap<Kind | 'weed', KindLook>): void {
    this.seasonNow = s
    const c = this.cfg
    const set = (k: Kind, root: string, tip: string, alt = tip, altAmount = 0, sway = 0, head: string | readonly string[] = root) => {
      const l = this.looks[k]!
      l.root.set(root)
      l.tip.set(tip)
      l.alt.set(alt)
      for (let i = 0; i < 4; i++) l.heads[i]!.set(typeof head === 'string' ? head : head[i % head.length]!)
      l.altAmount = altAmount
      l.sway = sway
    }
    set(Kind.Tuft, c.grassRoot, c.grassTip[s], c.grassDry, c.dryAmount, c.sway)
    set(Kind.Turf, c.grassRoot, c.grassTip[s], c.grassDry, c.dryAmount, c.sway * 0.7)
    set(Kind.Plume, c.grassRoot, c.grassDry, c.grassDry, 0, c.sway * 1.3, c.plumes.head)
    set(Kind.Clover, c.cloverColors.root, c.cloverColors.tip, c.cloverColors.tip, 0, c.sway * 0.5, c.cloverColors.heads)
    set(Kind.Pebble, c.stone.root, c.stone.tip)
    set(Kind.Shell, c.shell.root, c.shell.tip)
    set(Kind.Reed, c.reed.root, c.reed.tip, c.grassTip.autumn, s === 'autumn' ? 0.8 : 0.2, c.sway * 1.4, c.reed.head)
    set(Kind.Lily, c.lily.root, c.lily.tip, c.lily.tip, 0, c.sway * 0.15)
    // bushes turn with the year like the grass does, a little
    const b = c.bushes
    set(Kind.Bush, b.root, b.tip, s === 'autumn' ? c.grassTip.autumn : b.alt, s === 'autumn' ? 0.7 : 0.3, b.sway)
    set(Kind.Bloom, c.blooms.stem, c.blooms.leaf, c.blooms.leaf, 0, c.sway * 0.8, c.blooms.colors)
    const { fern, mushrooms, iris, moss, marram } = c.places
    set(Kind.Fern, fern.root, fern.tip, s === 'autumn' || s === 'winter' ? fern.autumn : fern.tip, s === 'autumn' || s === 'winter' ? 0.9 : 0, c.sway * 0.9)
    set(Kind.Mushroom, mushrooms.stem, mushrooms.gills, mushrooms.gills, 0, 0, mushrooms.caps)
    set(Kind.Iris, iris.root, iris.tip, iris.tip, 0, c.sway, iris.petals)
    set(Kind.Marram, marram.root, s === 'spring' || s === 'summer' ? marram.summer : marram.tip, marram.tip, 0.8, c.sway * 1.5)
    set(Kind.Moss, moss.root, moss.tip, moss.tip, 0, 0, moss.stars)
    for (const k of [Kind.Tuft, Kind.Turf, Kind.Plume]) this.looks[k]!.soil = c.soil.share
    this.looks[Kind.Lily]!.drift = c.sway * 0.15
    this.looks[Kind.Lily]!.bob = c.lily.bob
    for (const l of this.looks) l.push = c.push.grass
    this.looks[Kind.Bloom]!.push = c.push.blooms
    this.looks[Kind.Bush]!.push = c.push.bushes
    this.shared.uDry.value.set(c.grassDry)
    this.tone.set(c.soil.tone)
    const w = this.weed
    const wc = c.weeds
    w.root.set(wc.root)
    w.tip.set(s === 'autumn' ? wc.autumn : wc.tip)
    w.alt.copy(w.tip)
    for (const h of w.heads) h.set(wc.head)
    w.sway = wc.sway
    // models have their own colours; in autumn some of the greens turn
    for (const [k, l] of models) {
      l.alt.set(k !== Kind.Bloom && k !== Kind.Lily && s === 'autumn' ? c.grassTip.autumn : '#ffffff')
      l.altAmount = 0.8
      l.sway = k === 'weed' ? wc.sway : k === Kind.Bush ? b.sway : k === Kind.Lily ? c.sway * 0.15 : c.sway * 0.8
      l.drift = k === Kind.Lily ? c.sway * 0.15 : 0
      l.bob = k === Kind.Lily ? c.lily.bob : 0
      l.push = k === Kind.Bush ? c.push.bushes : k === Kind.Bloom ? c.push.blooms : c.push.grass
    }
  }

  /** The same season again, for what came since or for new settings. */
  repaint(models: ReadonlyMap<Kind | 'weed', KindLook>): void {
    this.season(this.seasonNow, models)
  }

  /** Every frame: the lawn's colour as the season has it now, for the roots of what grows in it; and how much of the corners' shade it takes. */
  soil(): void {
    const { soil, shade } = this.cfg
    const { block } = soil
    const { ground, shadeByAlpha } = this.api.render
    this.shared.uTakesShade.value.set(shadeByAlpha ? shade.root : 1, shadeByAlpha ? shade.tip : 1)
    const { uSoilSunny: sunny, uSoilShady: shady } = this.shared
    ground.lawnColor(block, 0, sunny.value).multiply(this.tone)
    ground.lawnColor(block, 1, shady.value).multiply(this.tone)
  }
}
