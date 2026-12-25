/** The meadow drawn: the plants and weeds handed to the engine to draw, their materials and seasons' colours, the snow over them. */
import type { PluginApi, Season } from '@sdk'
import type { MeadowConfig } from './config'
import { commonKinds, Kind, kindOf, KINDS, STRIDE, type Meadow } from './scatter'
import { patchShader, PUSHERS } from './shader'
import {
  bloomShape,
  bushShape,
  cloverShape,
  lilyShape,
  pebbleShape,
  plumeShape,
  reedShape,
  shellShape,
  tuftShape,
  turfShape,
  weedShape,
  type Shape,
} from './shapes'

import { TraceField } from './trace'
import { nearestWalkers, turfBladesFor, zoomGrowth } from './viewMath'

type THREE = PluginApi['render']['three']
/** Plants of one look, drawn by the engine: those in the picture. */
type Plants = ReturnType<PluginApi['render']['scatter']>
/** Plants the snow can bury, where they stand (their matrices). */
interface Covered {
  plants: Plants
  at: Float32Array
}
/** Plants looked at in one frame after the snow changes. */
const COVERED_A_FRAME = 6000
type Geometry = NonNullable<ConstructorParameters<THREE['Mesh']>[0]>
type Material = InstanceType<THREE['MeshLambertMaterial']>
type Vec3 = InstanceType<THREE['Vector3']>
type Color = InstanceType<THREE['Color']>
type Texture = InstanceType<THREE['Texture']>

/** One way a kind of plant looks: its shape and what it is drawn with. */
interface Variant {
  geo: Geometry
  /** Its light copy, drawn where the camera is not near. */
  far?: Geometry
  mat: Material
}

interface KindLook {
  root: Color
  tip: Color
  alt: Color
  /** Four head colours (the same four for most kinds). */
  heads: Color[]
  altAmount: number
  sway: number
}

export class MeadowView {
  private T: THREE
  private geometries: Geometry[] = []
  private materials: Material[] = []
  private looks: KindLook[] = []
  private plants: Plants[] = []
  /** What the snow covers: those under it are left out, some a frame when the snow changes. */
  private covered: Covered[] = []
  private coveredAt = 0
  private snowSeen = -1
  private visible = true
  private shared = {
    uGrow: { value: 1 },
    uRise: { value: 1 },
    uPush: { value: new Float32Array(PUSHERS * 4) },
    uTrace: { value: null as Texture | null },
    uTraceAt: { value: null as Vec3 | null },
  }
  /** Where walkers pressed the grass down, and the picture of it the shader reads. */
  private trace: TraceField
  private traceMap: InstanceType<THREE['DataTexture']>
  private seasonNow: Season
  private walkers
  private focus: Vec3
  private weedLook: KindLook
  private weedMat: Material
  private weedGeo: Geometry | null = null
  private weedPlants: Plants[] = []
  /** Plants drawn from models (`models` in the config), once they are loaded. */
  private packs = new Map<Kind | 'weed', Variant[]>()
  private packLooks = new Map<Kind | 'weed', KindLook>()
  private packKey = ''
  private weedsDirty = true
  private weeds

  constructor(
    private api: PluginApi,
    private cfg: MeadowConfig,
    /** The plants look different now: build them again. */
    private changed: () => void,
  ) {
    this.T = api.render.three
    this.seasonNow = api.time.season
    this.walkers = api.entities.query('biped', 'transform')
    this.focus = new this.T.Vector3()
    this.trace = new TraceField(cfg.trace.cells, cfg.trace.cell)
    this.traceMap = this.traceTexture()
    this.shared.uTraceAt.value = new this.T.Vector3(0, 0, this.trace.size)
    for (let k = 0; k < KINDS; k++) {
      const look: KindLook = {
        root: new this.T.Color(),
        tip: new this.T.Color(),
        alt: new this.T.Color(),
        heads: [0, 1, 2, 3].map(() => new this.T.Color()),
        altAmount: 0,
        sway: 0,
      }
      this.looks.push(look)
      const hideUnderSnow = this.sinks(k)
      this.materials.push(this.material(look, hideUnderSnow, null, k === Kind.Bush, k === Kind.Turf))
    }
    this.weedLook = {
      root: new this.T.Color(),
      tip: new this.T.Color(),
      alt: new this.T.Color(),
      heads: [0, 1, 2, 3].map(() => new this.T.Color()),
      altAmount: 0,
      sway: 0,
    }
    this.weedMat = this.material(this.weedLook, true)
    this.weeds = api.entities.query('weed', 'transform')
    this.weeds.onAdded(() => void (this.weedsDirty = true))
    this.weeds.onRemoved(() => void (this.weedsDirty = true))
    this.reshape()
    api.onDispose(() => {
      this.clear()
      this.clearWeeds()
      for (const g of this.geometries) g.dispose()
      for (const m of this.materials) m.dispose()
      this.clearPacks()
      this.weedGeo?.dispose()
      this.weedMat.dispose()
      this.traceMap.dispose()
    })
  }

  private traceTexture() {
    const T = this.T
    const n = this.trace.cells
    const map = new T.DataTexture(this.trace.data, n, n, T.RGBAFormat, T.UnsignedByteType)
    map.magFilter = map.minFilter = T.LinearFilter
    map.wrapS = map.wrapT = T.ClampToEdgeWrapping
    map.generateMipmaps = false
    map.needsUpdate = true
    this.shared.uTrace.value = map
    return map
  }

  /** Walkers press the grass where they are; what they pressed stands back up. */
  private walkTrace(dt: number): void {
    const c = this.cfg.trace
    if (c.cells !== this.trace.cells || c.cell !== this.trace.cell) {
      // the panel changed the square's size: start it again
      this.traceMap.dispose()
      this.trace = new TraceField(c.cells, c.cell)
      this.traceMap = this.traceTexture()
    }
    const t = this.trace
    t.follow(this.focus.x, this.focus.z)
    t.decay(dt, c.recover)
    for (const e of this.walkers) t.stamp(e.transform.x, e.transform.z, this.cfg.pushRadius, c.depth)
    if (t.pack()) this.traceMap.needsUpdate = true
    this.shared.uTraceAt.value!.set(t.originX, t.originZ, t.size)
  }

  private material(look: KindLook, hideUnderSnow: boolean, map: Texture | null = null, weather = false, turf = false): Material {
    const T = this.T
    const mat = new T.MeshLambertMaterial({ side: T.DoubleSide, map })
    if (turf) mat.defines = { ...mat.defines, MEADOW_TURF: '' }
    // a bush's leaves look every way: its snow lies on its top (see the engine's surfaceWeather.ts)
    if (weather) mat.defines = { ...mat.defines, SNOW_CAP_HEIGHT: 'vMeadowTip' }
    const own = {
      uRoot: { value: look.root },
      uTip: { value: look.tip },
      uAlt: { value: look.alt },
      uHeads: { value: look.heads },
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
    }
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, own, this.shared)
      patchShader(shader)
    }
    mat.customProgramCacheKey = () => (hideUnderSnow ? 'meadow-snow' : 'meadow')
    return this.api.render.stylize(mat, { hideUnderSnow, weather, rooted: turf })
  }

  /** A grass voxel's size in blocks, or 0 for the soft grass. */
  private voxel(): number {
    return this.cfg.grass === 'voxel' ? 1 / this.cfg.grassVoxels : 0
  }

  /** Make the shapes and colours again (their settings changed). */
  reshape(): void {
    for (const g of this.geometries) g.dispose()
    const c = this.cfg
    const shapes: Shape[] = [
      tuftShape(c.blades, c.height, this.voxel()),
      cloverShape(),
      pebbleShape(),
      shellShape(),
      reedShape(c.reedHeight),
      lilyShape(),
      bushShape(),
      bloomShape(c.blooms.height),
      turfShape(Math.max(1, this.turfBlades), c.turf.height, this.voxel()),
      plumeShape(c.plumes.height),
    ]
    this.geometries = shapes.map((s) => this.geometry(s))
    this.weedGeo?.dispose()
    this.weedGeo = this.geometry(weedShape(c.weeds.height, c.weeds.stalks))
    this.weedsDirty = true
    this.season(this.seasonNow)
    this.loadPacks()
  }

  /** The models plants look like, if the config's lists changed or the content with them came (it loads after the plugins start). */
  loadPacks(): void {
    const c = this.cfg
    const lists: Array<[Kind | 'weed', string[]]> = [
      [Kind.Bush, c.bushes.models],
      [Kind.Bloom, c.blooms.models],
      [Kind.Lily, c.lily.models],
      ['weed', c.weeds.models],
    ]
    const models = this.api.registry('models')
    for (const list of lists) list[1] = list[1].filter((id) => models.has(id))
    const light = this.api.render.vegetationDensity < c.lightBelow
    const key = JSON.stringify([light, lists])
    if (key === this.packKey) return
    this.packKey = key
    void Promise.all(lists.map(async ([k, ids]) => [k, await Promise.all(ids.map((id) => this.api.render.models.meshParts(id, light)))] as const)).then(
      (all) => {
        if (key !== this.packKey) return
        this.clear()
        this.clearWeeds()
        this.clearPacks()
        for (const [k, parts] of all) {
          const look = {
            root: new this.T.Color(1, 1, 1),
            tip: new this.T.Color(1, 1, 1),
            alt: new this.T.Color(1, 1, 1),
            heads: [],
            altAmount: 0,
            sway: 0,
          } as KindLook
          for (let i = 0; i < 4; i++) look.heads.push(new this.T.Color(1, 1, 1))
          this.packLooks.set(k, look)
          const variants: Variant[] = []
          // the things of a pack share a picture: one material for them
          const mats = new Map<Texture | null, Material>()
          for (const p of parts) {
            if (!p) continue
            let mat = mats.get(p.map)
            if (!mat) mats.set(p.map, (mat = this.material(look, k === 'weed' || this.sinks(k), p.map, k === Kind.Bush)))
            variants.push({ geo: this.plant(p.geometry), far: p.far ? this.plant(p.far) : undefined, mat })
          }
          if (variants.length) this.packs.set(k, variants)
        }
        this.season(this.seasonNow)
        this.weedsDirty = true
        this.changed()
      },
    )
  }

  /** A model as a plant: the higher a point, the more it sways. */
  private plant(g: Geometry): Geometry {
    g.computeBoundingBox()
    const top = Math.max(0.01, g.boundingBox!.max.y)
    const at = g.getAttribute('position')
    const up = g.getAttribute('normal')
    const bend = new Float32Array(at.count)
    for (let i = 0; i < at.count; i++) {
      bend[i] = Math.max(0, at.getY(i) / top)
      // lean the normals up: leaves are lit softly, as the rest of the lawn
      if (up) up.setY(i, up.getY(i) + 0.8)
    }
    if (up) g.normalizeNormals()
    g.setAttribute('bend', new this.T.BufferAttribute(bend, 1))
    g.setAttribute('shade', new this.T.BufferAttribute(bend, 1))
    return g
  }

  private clearPacks(): void {
    for (const list of this.packs.values())
      for (const v of list) {
        v.geo.dispose()
        v.far?.dispose()
        v.mat.dispose()
      }
    this.packs.clear()
    this.packLooks.clear()
  }

  private variants(k: Kind): Variant[] {
    return this.packs.get(k) ?? [{ geo: this.geometries[k]!, mat: this.materials[k]! }]
  }

  private geometry(s: Shape): Geometry {
    const g: Geometry = new this.T.BufferGeometry()
    g.setAttribute('position', new this.T.BufferAttribute(s.position, 3))
    g.setAttribute('normal', new this.T.BufferAttribute(s.normal, 3))
    g.setAttribute('bend', new this.T.BufferAttribute(s.bend, 1))
    g.setAttribute('shade', new this.T.BufferAttribute(s.shade, 1))
    if (s.root) g.setAttribute('root', new this.T.BufferAttribute(s.root, 2))
    g.setIndex(new this.T.BufferAttribute(s.index, 1))
    return g
  }

  /** Colours for the season (the grass's tips change). */
  season(s: Season): void {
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
    set(Kind.Turf, c.grassRoot, c.grassTip[s], c.grassDry, c.dryAmount, c.sway * 0.5)
    set(Kind.Plume, c.grassRoot, c.grassDry, c.grassDry, 0, c.sway * 1.3, c.plumes.head)
    set(Kind.Clover, c.cloverColors.root, c.cloverColors.tip, c.cloverColors.tip, 0, c.sway * 0.5)
    set(Kind.Pebble, c.stone.root, c.stone.tip)
    set(Kind.Shell, c.shell.root, c.shell.tip)
    set(Kind.Reed, c.reed.root, c.reed.tip, c.grassTip.autumn, s === 'autumn' ? 0.8 : 0.2, c.sway * 1.4, c.reed.head)
    set(Kind.Lily, c.lily.root, c.lily.tip, c.lily.tip, 0, c.sway * 0.15)
    // bushes turn with the year like the grass does, a little
    const b = c.bushes
    set(Kind.Bush, b.root, b.tip, s === 'autumn' ? c.grassTip.autumn : b.alt, s === 'autumn' ? 0.7 : 0.3, b.sway)
    set(Kind.Bloom, c.blooms.stem, c.blooms.leaf, c.blooms.leaf, 0, c.sway * 0.8, c.blooms.colors)
    const w = this.weedLook
    const wc = c.weeds
    w.root.set(wc.root)
    w.tip.set(s === 'autumn' ? wc.autumn : wc.tip)
    w.alt.copy(w.tip)
    for (const h of w.heads) h.set(wc.head)
    w.sway = wc.sway
    // models have their own colours; in autumn some of the greens turn
    for (const [k, l] of this.packLooks) {
      l.alt.set(k !== Kind.Bloom && k !== Kind.Lily && s === 'autumn' ? c.grassTip.autumn : '#ffffff')
      l.altAmount = 0.8
      l.sway = k === 'weed' ? wc.sway : k === Kind.Bush ? b.sway : k === Kind.Lily ? c.sway * 0.15 : c.sway * 0.8
    }
  }

  /** Blades of turf per cell. */
  turfBlades = 0
  /** Turf for that much vegetation and that much grass over it (the quality level's). */
  turf(density: number, grass = 1): void {
    const n = turfBladesFor(density, this.cfg.turf, grass)
    if (n === this.turfBlades) return
    this.turfBlades = n
    this.geometries[Kind.Turf]!.dispose()
    this.geometries[Kind.Turf] = this.geometry(turfShape(Math.max(1, n), this.cfg.turf.height, this.voxel()))
  }

  /** A new day: what grew overnight starts to rise. */
  morning(): void {
    this.shared.uRise.value = 0
  }

  /** `fresh`: cells (as `cellKey`) whose grass grew overnight, and what share of its height is new. */
  build(m: Meadow, fresh: ReadonlyMap<number, number>): void {
    this.clear()
    const T = this.T
    const mat = new T.Matrix4()
    const q = new T.Quaternion()
    const up = new T.Vector3(0, 1, 0)
    const p = new T.Vector3()
    const s = new T.Vector3()
    for (let k = 0; k < KINDS; k++) {
      const n = m.counts[k]!
      if (!n) continue
      const variants = this.variants(k)
      const nv = variants.length
      const a = m.items[k]!
      const which = this.kindsOf(k, a, n, nv)
      const per = new Int32Array(nv)
      for (let i = 0; i < n; i++) per[which(i)]!++
      const at = variants.map((_, v) => new Float32Array(per[v]! * 16))
      const tints = variants.map((_, v) => new Float32Array(per[v]! * 3))
      per.fill(0)
      for (let i = 0; i < n; i++) {
        const o = i * STRIDE
        const v = which(i)
        const to = per[v]!++
        q.setFromAxisAngle(up, a[o + 3]!)
        // (on the land's soft swells; what the snow adds is not its ground)
        const rise = k === Kind.Reed || k === Kind.Lily ? 0 : this.api.render.ground.lift(a[o]!, a[o + 2]!) - this.api.render.ground.snowDepth(a[o]!, a[o + 2]!)
        mat.compose(p.set(a[o]!, a[o + 1]! + rise, a[o + 2]!), q, s.setScalar(k === Kind.Turf ? 1 : a[o + 4]!)).toArray(at[v]!, to * 16)
        // r: tint, g: a steady random number (which ones the snow hides first)
        const r = (Math.sin(a[o]! * 12.9898 + a[o + 2]! * 78.233) * 43758.5453) % 1
        // (of turf: how tall it is); b: how much of it is this morning's growth
        const rose = k === Kind.Tuft || k === Kind.Turf ? (fresh.get(Math.floor(a[o]!) * 65536 + Math.floor(a[o + 2]!)) ?? 0) : 0
        tints[v]!.set([a[o + 5]!, k === Kind.Turf ? a[o + 4]! : Math.abs(r), rose], to * 3)
      }
      for (let v = 0; v < nv; v++) {
        if (!per[v]) continue
        // bushes are few and big enough to cast a shadow
        const plants = this.show(variants[v]!, at[v]!, tints[v]!, k === Kind.Bush)
        this.plants.push(plants)
        if (this.sinks(k)) this.covered.push({ plants, at: at[v]! })
      }
    }
    this.coveredAt = this.covered.length
    this.snowSeen = -1
    this.underSnow(Infinity)
  }

  /** Which of the kind's `nv` looks each of its plants (`a`, `n` of them) has: only a few of them in a region, each place its own. */
  private kindsOf(k: Kind, a: Float32Array, n: number, nv: number): (i: number) => number {
    if (nv === 1) return () => 0
    const region = k === Kind.Bush ? this.cfg.bushes.region : this.cfg.region
    const rx = Math.ceil(this.api.world.sizeX / region)
    const rz = Math.ceil(this.api.world.sizeZ / region)
    const place = (i: number) => Math.min(rx - 1, Math.floor(a[i * STRIDE]! / region)) + Math.min(rz - 1, Math.floor(a[i * STRIDE + 2]! / region)) * rx
    // (flowers: the commonest of the region, so a patch runs on over its edge)
    if (k === Kind.Bloom && this.cfg.blooms.kinds < nv) {
      const per = new Int32Array(rx * rz * nv)
      for (let i = 0; i < n; i++) per[place(i) * nv + kindOf(a[i * STRIDE + 5]!, nv, nv, 0, 0)]!++
      const common = commonKinds(per, nv, this.cfg.blooms.kinds)
      return (i) => common[place(i) * nv + kindOf(a[i * STRIDE + 5]!, nv, nv, 0, 0)]!
    }
    // which model: by the tint (a flower patch is mostly of one kind)
    const few = k === Kind.Bush ? this.cfg.bushes.kinds : k === Kind.Lily ? this.cfg.lily.kinds : nv
    return (i) => kindOf(a[i * STRIDE + 5]!, nv, few, place(i), this.api.world.seed)
  }

  /** Plants of one look at their places (`at`: matrices, `tints`: for the shader), handed to the engine to draw. */
  private show(look: Variant, at: Float32Array, tints: Float32Array, casts: boolean): Plants {
    const plants = this.api.render.scatter({
      geometry: look.geo,
      far: look.far,
      full: this.cfg.fullPixels,
      material: look.mat,
      matrices: at,
      tints,
      casts,
    })
    plants.visible = this.visible && !this.api.interiors.current
    return plants
  }

  /** Does this kind vanish under the snow? Water and beach plants (reeds, lilies, shells) stay, bushes stand in it and wear it. */
  private sinks(k: Kind): boolean {
    return k !== Kind.Bush && k !== Kind.Reed && k !== Kind.Lily && k !== Kind.Shell
  }

  /** Leave out the plants the snow has buried: they are drawn at no size, but at full cost. */
  private underSnow(most = COVERED_A_FRAME): void {
    if (this.coveredAt >= this.covered.length) {
      const now = this.api.render.ground.snowVersion
      if (now === this.snowSeen) return
      this.snowSeen = now
      this.coveredAt = 0
    }
    for (let looked = 0; looked < most && this.coveredAt < this.covered.length; this.coveredAt++) {
      const { plants, at } = this.covered[this.coveredAt]!
      const hidden = plants.hidden
      looked += hidden.length
      let changed = false
      for (let i = 0; i < hidden.length; i++) {
        const under = this.api.render.ground.snowBuries(at[i * 16 + 12]!, at[i * 16 + 14]!) ? 1 : 0
        if (hidden[i] !== under) changed = true
        hidden[i] = under
      }
      if (changed) plants.changed()
    }
  }

  /** The weeds as they are now: made again when one comes up or is pulled (a few times a day). */
  private buildWeeds(): void {
    this.weedsDirty = false
    this.clearWeeds()
    if (!this.weeds.size || !this.weedGeo) return
    const T = this.T
    const variants = this.packs.get('weed') ?? [{ geo: this.weedGeo, mat: this.weedMat }]
    const at = variants.map((): number[] => [])
    const tints = variants.map((): number[] => [])
    const mat = new T.Matrix4()
    const q = new T.Quaternion()
    const up = new T.Vector3(0, 1, 0)
    const p = new T.Vector3()
    const s = new T.Vector3(1, 1, 1)
    for (const e of this.weeds) {
      const t = e.transform
      q.setFromAxisAngle(up, t.rotY)
      const r = Math.abs((Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453) % 1)
      const v = Math.min(variants.length - 1, Math.floor(r * variants.length))
      mat
        .compose(p.set(t.x, t.y + this.api.render.ground.lift(t.x, t.z) - this.api.render.ground.snowDepth(t.x, t.z), t.z), q, s)
        .toArray(at[v]!, at[v]!.length)
      tints[v]!.push(0.3 + r * 0.4, r, 0)
    }
    variants.forEach((look, v) => {
      if (at[v]!.length) this.weedPlants.push(this.show(look, new Float32Array(at[v]!), new Float32Array(tints[v]!), true))
    })
  }

  private clearWeeds(): void {
    for (const w of this.weedPlants) w.dispose()
    this.weedPlants.length = 0
  }

  /** Every frame: walkers near the focus, how tall the grass stands at this zoom. */
  frame(dt: number): void {
    if (this.weedsDirty) this.buildWeeds()
    this.underSnow()
    const rise = this.shared.uRise
    if (rise.value < 1) rise.value = this.cfg.growth.rise > 0 ? Math.min(1, rise.value + dt / this.cfg.growth.rise) : 1
    const c = this.cfg
    const ppb = this.api.render.pixelsPerBlock
    this.shared.uGrow.value = zoomGrowth(ppb, c.fadeOut, c.fadeIn)
    const cam = this.api.render.camera
    this.focus.copy(cam.target)
    // the nearest few to where the camera looks
    nearestWalkers(this.shared.uPush.value, this.dist, this.walkers, this.focus.x, this.focus.z, c.pushRadius, c.pushStrength)
    this.walkTrace(dt)
  }
  private dist = new Float64Array(PUSHERS)

  setVisible(v: boolean): void {
    this.visible = v
    for (const p of this.plants) p.visible = v
    for (const w of this.weedPlants) w.visible = v
  }

  private clear(): void {
    for (const p of this.plants) p.dispose()
    this.plants.length = 0
    this.covered.length = 0
  }
}
