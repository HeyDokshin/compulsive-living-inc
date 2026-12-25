/** Rain, snow and mist around the camera with their sounds, the drip of trees and eaves after the rain, the ground the crowns shelter. */
import { type LoopHandle, type PluginApi } from '@sdk'
import { dripRate, eaveRate } from './drip'
import { EaveDrops } from './eaveDrops'
import { eavePoints } from './eaves'
import { stampCrown, stampWalls } from './shelter'
import { type WeatherConfig } from './config'
import { GpuField } from './gpuField'
import { CROWNS, Crowns, Field, Mist } from './particles'
import type { Look } from './types'

const SHELTER = 'weather:shelter'

/** The hiss of rain outdoors (Hz, the band its noise is filtered to). */
const RAIN_HISS = 1700

/** Rain or snow, by who moves it: the page or the graphics card. */
interface Fields {
  cpu?: Field
  gpu?: GpuField
}

/** Rain streaks, snow flakes and drifting mist around the camera, with their sounds. */
export class Precipitation {
  /** Rain and snow, by who moves them: made when first asked for (`simulate`), the other kept hidden. */
  private readonly rains: Fields = {}
  private readonly snows: Fields = {}
  private mist: Mist
  private crowns: Crowns
  private rainSound: LoopHandle | null = null
  private windSound: LoopHandle | null = null
  private soundIn = 0
  /** How rain and snow move this frame (reused). */
  private readonly rainMotion = { fall: 15, drift: 0, sway: 0 }
  private readonly snowMotion = { fall: 1.6, drift: 0, sway: 0.6 }
  private splashIn = 0
  private time = 0
  /** Trees near enough to drip (x, z of each; refilled now and then), and the drops they owe. */
  private readonly dripping: number[] = []
  private drippingIn = 0
  private dripOwed = 0
  /** The ground the crowns shelter (see shelter.ts), which trees it was drawn for, and when to look again. */
  private shelter: { sizeX: number; sizeZ: number; data: Uint8Array } | null = null
  private shelterOf = ''
  private shelterIn = 0
  /** Where the roofs drip (x, z and the eave's height of each point; drawn with the shelter), the drops they owe and the drops themselves. */
  private readonly eavesAt: number[] = []
  private readonly eaveXZ: number[] = []
  private eaveOwed = 0
  /** How many of the points are near the camera (counted now and then). */
  private eavesNear = 0
  private eavesNearIn = 0
  private eaveDrops: EaveDrops

  constructor(
    private api: PluginApi,
    private cfg: WeatherConfig,
  ) {
    this.mist = new Mist(api)
    this.crowns = new Crowns(api)
    this.eaveDrops = new EaveDrops(api, (x, z) => this.crowns.at(x, z))
    api.onDispose(() => {
      this.rainSound?.stop()
      this.windSound?.stop()
    })
  }

  /** The field of rain or snow moved the way asked; the one moved the other way, if there is one, is put away. */
  private falling(of: Fields, how: 'cpu' | 'gpu', flakes: boolean): Field | GpuField {
    const other = of[how === 'gpu' ? 'cpu' : 'gpu']
    other?.update(0, 0, this.api.render.camera.target, 1, this.rainMotion)
    return of[how] ?? this.make(of, how, flakes)
  }

  private make(of: Fields, how: 'cpu' | 'gpu', flakes: boolean): Field | GpuField {
    const T = this.api.render.three
    const field = <F>(Kind: new (...a: ConstructorParameters<typeof Field>) => F) =>
      flakes
        ? new Kind(this.api, new T.IcosahedronGeometry(0.5, 0), '#f4f8ff', 0.62, 4000, true)
        : new Kind(this.api, new T.BoxGeometry(1, 1, 1), '#dbe8f4', this.cfg.rainOpacity, 4000)
    return how === 'gpu' ? (of.gpu = field(GpuField)) : (of.cpu = field(Field))
  }

  /** `out` = 1 outdoors, 0 in a room (nothing falls there, little is heard); `wetShade` — how wet the ground under the crowns still is, `snow` — how much fresh snow lies. */
  update(dt: number, look: Look, out: number, wetShade: number, snow: number): void {
    this.time += dt
    const c = this.api.render.camera.target
    const r = this.cfg.radius
    // (the island's gust passing over the camera: rain and snow slant with it)
    const gust = look.wind * this.api.render.weather.gust(c.x, c.z)
    const how = this.cfg.simulate
    const drops = this.falling(this.rains, how, false)
    const flakes = this.falling(this.snows, how, true)
    drops.shape(this.cfg.rainWidth, this.cfg.rainLength, this.cfg.rainOpacity)
    this.rainMotion.drift = 0.5 + gust * 5
    drops.update(dt, Math.round(this.cfg.rainDrops * look.rain * out), c, r, this.rainMotion)
    flakes.sizes(this.cfg.flakeSmall, this.cfg.flakeLarge)
    this.snowMotion.drift = 0.15 + gust * 2.4
    flakes.update(dt, Math.round(this.cfg.snowFlakes * look.snow * out), c, r, this.snowMotion)
    this.mist.update(dt, look.mist * (this.api.render.weather.drawsMist ? this.cfg.mistWisps : this.cfg.mist) * out, c, 0.25 + gust * 1.5)

    if (this.api.audio.ready && (this.soundIn -= dt) <= 0) {
      this.soundIn = 0.2
      const heard = out ? 1 : 0.3
      this.rainSound ??= this.api.audio.loop({ wave: 'noise', filter: { type: 'bandpass', freq: RAIN_HISS, q: 0.45 } })
      // inside, the rain drums on the roof: duller, a little quieter
      this.rainSound?.setGain(this.cfg.rainVolume * Math.min(1.6, look.rain) * (out ? 1 : this.cfg.rainIndoors), 1.2)
      this.rainSound?.setFilter(out ? RAIN_HISS : this.cfg.rainMuffle, 1.2)
      this.windSound ??= this.api.audio.loop({ wave: 'noise', filter: { type: 'bandpass', freq: 420, q: 1.1 } })
      this.windSound?.setGain(this.cfg.windVolume * Math.max(0, look.wind - 0.35) * heard * (0.7 + 0.3 * Math.sin(this.time * 0.9)), 1)
      this.windSound?.setFilter(340 + 260 * gust, 1)
    }
    // drops burst on the ground all round, a few kick up more
    this.crowns.update(dt, look.rain * out * this.cfg.crowns, c, r * 0.7)
    if ((this.shelterIn -= dt) <= 0) this.shade()
    this.eave(dt, eaveRate(wetShade, look.rain, out, this.cfg.eaves.perPoint, snow), c)
    this.drip(dt, dripRate(wetShade, look.rain, out, this.cfg.drip.perTree, snow), c)
    const rain = look.rain * out
    if (rain > 0.2 && (this.splashIn -= dt) <= 0) {
      this.splashIn = 0.06 / rain
      const x = c.x + (Math.random() * 2 - 1) * r * 0.6
      const z = c.z + (Math.random() * 2 - 1) * r * 0.6
      const y = this.api.world.surfaceY(x, z)
      if (y > 0) this.api.fx.burst('core:splash', { x, y: y - 0.1, z }, { amount: 0.25, scale: 0.6 })
    }
  }

  /** Draw the shelter of the crowns again if trees came, went or the island changed (looked at now and then). */
  private shade(): void {
    this.shelterIn = SHELTER_EVERY
    // (the map is the island's: in a room or on an islet it is kept as it was)
    if (this.api.interiors.current !== null) return
    const { sizeX, sizeZ } = this.api.world
    if (!sizeX || !sizeZ) return
    let count = 0
    let sum = 0
    for (const e of this.api.entities.query(...DRIPPERS)) {
      if (e.tree.stage < GROWN) continue
      count++
      sum += e.transform.x * 31 + e.transform.z * 17
    }
    const ev = this.cfg.eaves
    for (const e of this.api.entities.query(...ROOFED)) {
      if (!this.roofed(e.blocker)) continue
      count++
      sum += e.transform.x * 13 + e.transform.z * 7 + (e.blocker.w ?? 1) * 3 + (e.blocker.d ?? 1)
    }
    const of = `${sizeX} ${sizeZ} ${count} ${sum} ${this.cfg.drip.shade} ${ev.step} ${ev.over} ${ev.height} ${ev.building} ${ev.tall}`
    if (of === this.shelterOf) return
    this.shelterOf = of
    if (!this.shelter || this.shelter.sizeX !== sizeX || this.shelter.sizeZ !== sizeZ) this.shelter = { sizeX, sizeZ, data: new Uint8Array(sizeX * sizeZ) }
    else this.shelter.data.fill(0)
    for (const e of this.api.entities.query(...DRIPPERS))
      if (e.tree.stage >= GROWN) stampCrown(this.shelter.data, sizeX, sizeZ, e.transform.x, e.transform.z, this.cfg.drip.shade)
    // buildings: a damp seam at the foot of their walls, and the points their eaves drip at
    this.eavesAt.length = 0
    for (const e of this.api.entities.query(...ROOFED)) {
      if (!this.roofed(e.blocker)) continue
      const w = e.blocker.w ?? 1
      const d = e.blocker.d ?? 1
      const x0 = Math.floor(e.transform.x - w / 2 + 0.001)
      const z0 = Math.floor(e.transform.z - d / 2 + 0.001)
      stampWalls(this.shelter.data, sizeX, sizeZ, x0, z0, w, d)
      this.eaveXZ.length = 0
      eavePoints(x0, z0, w, d, ev.step, ev.over, this.eaveXZ)
      for (let i = 0; i < this.eaveXZ.length; i += 2) this.eavesAt.push(this.eaveXZ[i]!, this.eaveXZ[i + 1]!, e.transform.y + (e.blocker.h ?? 1) * ev.height)
    }
    this.showShelter()
    this.api.render.ground.layerChanged(SHELTER)
  }

  /** The shelter as a layer of the ground: rain does not reach it, the snow lies thinner (again when the config changes). */
  showShelter(): void {
    if (this.shelter) this.api.render.ground.layer(SHELTER, { map: this.shelter, dry: true, snow: { thin: this.cfg.ground.snowShade } })
  }

  /** Is this a building with a roof to drip from? */
  private roofed(b: { w?: number; d?: number; h?: number; loose?: boolean }): boolean {
    return !b.loose && (b.w ?? 1) * (b.d ?? 1) >= this.cfg.eaves.building && (b.h ?? 1) >= this.cfg.eaves.tall
  }

  /** The eaves near the camera drip, each point into its own spot: `rate` drops a second from each. */
  private eave(dt: number, rate: number, c: { x: number; z: number }): void {
    this.eaveDrops.update(dt)
    const points = this.eavesAt.length / 3
    if (rate <= 0 || !points || this.api.render.weather.detail < 2 || this.api.interiors.current !== null) {
      this.eaveOwed = 0
      return
    }
    const ev = this.cfg.eaves
    if ((this.eavesNearIn -= dt) <= 0) {
      this.eavesNearIn = 1
      this.eavesNear = 0
      for (let i = 0; i < this.eavesAt.length; i += 3)
        if (Math.abs(this.eavesAt[i]! - c.x) <= ev.range && Math.abs(this.eavesAt[i + 1]! - c.z) <= ev.range) this.eavesNear++
    }
    if (!this.eavesNear) return
    this.eaveOwed = Math.min(EAVE_BURST, this.eaveOwed + Math.min(ev.most, rate * this.eavesNear) * dt)
    for (; this.eaveOwed >= 1; this.eaveOwed--) {
      // (one of those in sight: a few tries find it, or this drop is let go)
      for (let n = 0; n < EAVE_TRIES; n++) {
        const i = Math.floor(Math.random() * points) * 3
        const x = this.eavesAt[i]!
        const z = this.eavesAt[i + 1]!
        if (Math.abs(x - c.x) > ev.range || Math.abs(z - c.z) > ev.range) continue
        const y = this.api.world.surfaceY(x, z)
        if (y > 0) this.eaveDrops.spawn(x, this.eavesAt[i + 2]!, z, y + this.api.render.ground.lift(x, z), ev.gravity)
        break
      }
    }
  }

  /** Crowns near the camera keep dripping: `rate` drops a second from each. */
  private drip(dt: number, rate: number, c: { x: number; z: number }): void {
    if (rate <= 0 || this.api.render.weather.detail < 2) {
      this.dripOwed = 0
      return
    }
    const d = this.cfg.drip
    if ((this.drippingIn -= dt) <= 0) {
      this.drippingIn = 1
      this.dripping.length = 0
      for (const e of this.api.entities.query(...DRIPPERS)) {
        const t = e.transform
        if (e.tree.stage >= GROWN && Math.abs(t.x - c.x) <= d.range && Math.abs(t.z - c.z) <= d.range) this.dripping.push(t.x, t.z)
      }
    }
    const trees = this.dripping.length / 2
    if (!trees) return
    this.dripOwed = Math.min(CROWNS, this.dripOwed + Math.min(d.most, rate * trees) * dt)
    for (; this.dripOwed >= 1; this.dripOwed--) {
      const i = Math.floor(Math.random() * trees) * 2
      const a = Math.random() * Math.PI * 2
      const far = Math.sqrt(Math.random()) * d.reach
      this.crowns.at(this.dripping[i]! + Math.cos(a) * far, this.dripping[i + 1]! + Math.sin(a) * far)
    }
  }
}

/** The growth stage from which a tree has a crown (younger ones neither shelter nor drip). */
const GROWN = 2

/** Seconds between looks at whether the trees changed. */
const SHELTER_EVERY = 2

/** Component names of what may have a roof. */
const ROOFED = ['blocker', 'transform'] as const

/** The most eave drops owed at once, and tries at finding a drip point near the camera for one. */
const EAVE_BURST = 8
const EAVE_TRIES = 6

/** Component names of what drips after the rain. */
const DRIPPERS = ['tree', 'transform'] as const
