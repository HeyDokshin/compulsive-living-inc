/** The meadow drawn: the plants and weeds handed to the engine to draw, their materials and seasons' colours, the snow over them. */
import type { PluginApi, Season } from '@sdk'
import type { MeadowConfig } from './config'
import { commonKinds, Kind, kindOf, KINDS, STRIDE, type Meadow } from './scatter'
import type { Shape } from './builder'
import { CloseUp, type Places } from './close'
import { plumeShape, tuftShape, turfShape } from './grass'
import { Copy, Paint, type KindLook, type Material } from './paint'
import { packGrowth, PUSHERS } from './shader'
import { bloomShape, bushShape, cloverShape, lilyShape, pebbleShape, reedShape, shellShape, weedShape } from './shapes'
import { TraceField } from './trace'
import { Weeds, type Look } from './weeds'
import { closeRadius, nearestWalkers, turfBladesFor, zoomGrowth } from './viewMath'

/** Kinds with a fine copy near the focus. */
const FINE: ReadonlySet<Kind> = new Set([Kind.Tuft, Kind.Turf, Kind.Clover, Kind.Pebble, Kind.Shell, Kind.Reed, Kind.Plume])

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
type Vec3 = InstanceType<THREE['Vector3']>
type Texture = InstanceType<THREE['Texture']>

/** One way a kind of plant looks: its shape and what it is drawn with. */
interface Variant {
  geo: Geometry
  /** Its light copy, drawn where the camera is not near. */
  far?: Geometry
  mat: Material
}

export class MeadowView {
  private T: THREE
  private geometries: Geometry[] = []
  private materials: Material[] = []
  /** The fine copies of the kinds that have one, for the few blocks round the focus. */
  private fine = new Map<Kind, { geometry: Geometry; material: Material }>()
  private close: CloseUp
  private paint: Paint
  private plants: Plants[] = []
  /** What the snow covers: those under it are left out, some a frame when the snow changes. */
  private covered: Covered[] = []
  private coveredAt = 0
  private snowSeen = -1
  private visible = true
  /** Where walkers pressed the grass down, and the picture of it the shader reads. */
  private trace: TraceField
  private traceMap: InstanceType<THREE['DataTexture']>
  private walkers
  private focus: Vec3
  private weedMat: Material
  private weedGeo: Geometry | null = null
  /** Plants drawn from models (`models` in the config), once they are loaded. */
  private packs = new Map<Kind | 'weed', Variant[]>()
  private packLooks = new Map<Kind | 'weed', KindLook>()
  private packKey = ''
  private weeds: Weeds

  constructor(
    private api: PluginApi,
    private cfg: MeadowConfig,
    /** The plants look different now: build them again. */
    private changed: () => void,
  ) {
    this.T = api.render.three
    this.paint = new Paint(api, cfg)
    this.close = new CloseUp(api)
    this.weeds = new Weeds(api, this.show)
    this.walkers = api.entities.query('biped', 'transform')
    this.focus = new this.T.Vector3()
    this.trace = new TraceField(cfg.trace.cells, cfg.trace.cell)
    this.traceMap = this.traceTexture()
    for (let k = 0; k < KINDS; k++)
      this.materials.push(
        this.paint.material(this.paint.looks[k]!, {
          hideUnderSnow: this.sinks(k),
          weather: k === Kind.Bush,
          turf: k === Kind.Turf,
          own: true,
          copy: FINE.has(k) ? Copy.Coarse : Copy.Only,
        }),
      )
    this.weedMat = this.paint.material(this.paint.weed, { hideUnderSnow: true, own: true })
    this.reshape()
    api.onDispose(() => {
      this.clear()
      this.weeds.clear()
      for (const g of this.geometries) g.dispose()
      for (const f of this.fine.values()) {
        f.geometry.dispose()
        f.material.dispose()
      }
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
    this.paint.shared.uTrace.value = map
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
    this.paint.shared.uTraceAt.value.set(t.originX, t.originZ, t.size)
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
      this.lightTuft(),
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
    this.refine()
    this.weeds.again()
    this.paint.repaint(this.packLooks)
    this.loadPacks()
  }

  /** Is there no fine copy of the grass at this quality? The light one then stands for all of it. */
  private alone = false
  private lightTuft(): Shape {
    const { blades, height, close } = this.cfg
    return this.alone ? tuftShape(blades, height * close.alone.height, this.voxel(), false, close.alone.width) : tuftShape(blades, height, this.voxel())
  }

  /** The fine copies' shapes. */
  private refine(): void {
    this.close.clear()
    const c = this.cfg
    const shapes: Array<[Kind, Shape]> = [
      [Kind.Tuft, tuftShape(c.blades, c.height, this.voxel(), true)],
      [Kind.Turf, turfShape(Math.max(1, this.turfBlades), c.turf.height, this.voxel(), true)],
      [Kind.Clover, cloverShape(true)],
      [Kind.Pebble, pebbleShape(true)],
      [Kind.Shell, shellShape(true)],
      [Kind.Reed, reedShape(c.reedHeight, true)],
      [Kind.Plume, plumeShape(c.plumes.height, true)],
    ]
    for (const [k, shape] of shapes) {
      const was = this.fine.get(k)
      was?.geometry.dispose()
      const look = this.paint.looks[k]!
      const material = was?.material ?? this.paint.material(look, { hideUnderSnow: this.sinks(k), turf: k === Kind.Turf, own: true, copy: Copy.Fine })
      this.fine.set(k, { geometry: this.geometry(shape), material })
    }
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
        this.weeds.clear()
        this.clearPacks()
        for (const [k, parts] of all) {
          const look = this.paint.look()
          this.packLooks.set(k, look)
          const variants: Variant[] = []
          // the things of a pack share a picture: one material for them
          const mats = new Map<Texture | null, Material>()
          for (const p of parts) {
            if (!p) continue
            let mat = mats.get(p.map)
            if (!mat) mats.set(p.map, (mat = this.paint.material(look, { hideUnderSnow: k === 'weed' || this.sinks(k), map: p.map, weather: k === Kind.Bush })))
            variants.push({ geo: this.plant(p.geometry), far: p.far ? this.plant(p.far) : undefined, mat })
          }
          if (variants.length) this.packs.set(k, variants)
        }
        this.paint.repaint(this.packLooks)
        this.weeds.again()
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
    g.setAttribute('foot', new this.T.BufferAttribute(s.foot ?? new Float32Array(s.position.length), 3))
    if (s.root) g.setAttribute('root', new this.T.BufferAttribute(s.root, 2))
    g.setIndex(new this.T.BufferAttribute(s.index, 1))
    return g
  }

  /** Colours for the season. */
  season(s: Season): void {
    this.paint.season(s, this.packLooks)
  }

  /** Blades of turf per cell. */
  turfBlades = 0
  /** The grass for that much vegetation and that much grass over it (the quality level's): its turf, and tufts to be seen by themselves where there is no fine copy. */
  turf(density: number, grass = 1): void {
    const alone = density < this.cfg.close.least
    if (alone !== this.alone) {
      this.alone = alone
      this.geometries[Kind.Tuft]!.dispose()
      this.geometries[Kind.Tuft] = this.geometry(this.lightTuft())
    }
    const n = turfBladesFor(density, this.cfg.turf, grass)
    if (n === this.turfBlades) return
    this.turfBlades = n
    this.geometries[Kind.Turf]!.dispose()
    this.geometries[Kind.Turf] = this.geometry(turfShape(Math.max(1, n), this.cfg.turf.height, this.voxel()))
    this.refine()
  }

  /** A new day: what grew overnight starts to rise. */
  morning(): void {
    this.paint.shared.uRise.value = 0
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
    const { ground } = this.api.render
    const close: Parameters<CloseUp['set']>[0][number][] = []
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
      const near = this.fine.get(k)
      // (they come row by row: the order `CloseUp` looks them up in)
      const places: Places | null = near ? { at: new Float32Array(n * 16), tint: new Float32Array(n * 3), count: n } : null
      if (near && places) close.push({ ...near, places })
      for (let i = 0; i < n; i++) {
        const o = i * STRIDE
        const v = which(i)
        const to = per[v]!++
        q.setFromAxisAngle(up, a[o + 3]!)
        // (on the land's soft swells; what the snow adds is not its ground)
        const rise = k === Kind.Reed || k === Kind.Lily ? 0 : ground.lift(a[o]!, a[o + 2]!) - ground.snowDepth(a[o]!, a[o + 2]!)
        mat.compose(p.set(a[o]!, a[o + 1]! + rise, a[o + 2]!), q, s.setScalar(k === Kind.Turf ? 1 : a[o + 4]!)).toArray(at[v]!, to * 16)
        // r: tint, g: a steady random number (which ones the snow hides first)
        const r = (Math.sin(a[o]! * 12.9898 + a[o + 2]! * 78.233) * 43758.5453) % 1
        // (of turf: how tall it is); b: the lawn's shade under it and how much of it is this morning's growth
        const rose = k === Kind.Tuft || k === Kind.Turf ? (fresh.get(Math.floor(a[o]!) * 65536 + Math.floor(a[o + 2]!)) ?? 0) : 0
        const tint = [a[o + 5]!, k === Kind.Turf ? a[o + 4]! : Math.abs(r), packGrowth(ground.lawnShade(a[o]!, a[o + 2]!), rose)]
        tints[v]!.set(tint, to * 3)
        if (places) {
          mat.toArray(places.at, i * 16)
          places.tint.set(tint, i * 3)
        }
      }
      for (let v = 0; v < nv; v++) {
        if (!per[v]) continue
        // bushes are few and big enough to cast a shadow
        const plants = this.show(variants[v]!, at[v]!, tints[v]!, k === Kind.Bush)
        this.plants.push(plants)
        if (this.sinks(k)) this.covered.push({ plants, at: at[v]! })
      }
    }
    this.close.set(close)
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
  private readonly show = (look: Look, at: Float32Array, tints: Float32Array, casts: boolean): Plants => {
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

  private readonly weedLooks = (): Look[] => this.packs.get('weed') ?? (this.weedGeo ? [{ geo: this.weedGeo, mat: this.weedMat }] : [])

  /** Every frame: walkers near the focus, how tall the grass stands at this zoom. */
  frame(dt: number): void {
    const on = this.visible && !this.api.interiors.current
    this.weeds.update(this.weedLooks)
    this.underSnow()
    this.paint.soil()
    const { uRise: rise, uGrow, uClose, uPush } = this.paint.shared
    if (rise.value < 1) rise.value = this.cfg.growth.rise > 0 ? Math.min(1, rise.value + dt / this.cfg.growth.rise) : 1
    const c = this.cfg
    const ppb = this.api.render.pixelsPerBlock
    uGrow.value = zoomGrowth(ppb, c.fadeOut, c.fadeIn)
    const cam = this.api.render.camera
    this.focus.copy(cam.target)
    const radius = closeRadius(ppb, this.api.render.vegetationDensity, c.close)
    // (in a shot, round what the shot looks at)
    const looks = cam.viewTarget
    uClose.value.set(looks.x, looks.z, radius)
    this.close.show(on, looks.x, looks.z, radius > 0 ? c.close.distance * Math.min(1, this.api.render.vegetationDensity) : 0)
    // the nearest few to where the camera looks
    nearestWalkers(uPush.value, this.dist, this.walkers, this.focus.x, this.focus.z, c.pushRadius, c.pushStrength)
    this.walkTrace(dt)
  }
  private dist = new Float64Array(PUSHERS)

  setVisible(v: boolean): void {
    this.visible = v
    for (const p of this.plants) p.visible = v
    this.weeds.setVisible(v)
    if (!v) this.close.show(false, 0, 0, 0)
  }

  private clear(): void {
    for (const p of this.plants) p.dispose()
    this.plants.length = 0
    this.close.clear()
    this.covered.length = 0
  }
}
