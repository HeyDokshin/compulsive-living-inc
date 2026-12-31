/** The meadow drawn: the plants and weeds handed to the engine to draw, their materials and seasons' colours, the snow over them. */
import type { PluginApi, Season } from '@sdk'
import type { MeadowConfig } from './config'
import { Kind, KINDS } from './kinds'
import { commonKinds, kindOf, STRIDE, type Meadow } from './scatter'
import type { Shape } from './builder'
import { CloseUp, type Places } from './close'
import { plumeShape, tuftShape, turfShape } from './grass'
import { Copy, Paint, type KindLook, type Material } from './paint'
import { withLeaves } from './lilyGroup'
import { packGrowth, PUSHERS } from './shader'
import { bloomShape, bushShape, cloverShape, lilyShape, pebbleShape, reedShape, shellShape, weedShape } from './shapes'
import { fernShape, irisShape, marramShape, mossShape, mushroomShape } from './wildShapes'
import { TraceField } from './trace'
import { Weeds, type Look } from './weeds'
import type { Plots } from './plots'
import { closeRadius, nearestWalkers, turfBladesFor, zoomGrowth } from './viewMath'

/** Kinds with a fine copy near the focus. */
const FINE: ReadonlySet<Kind> = new Set([Kind.Tuft, Kind.Turf, Kind.Clover, Kind.Pebble, Kind.Shell, Kind.Reed, Kind.Plume])

/** Kinds that are broad and smooth: the soft shadows on them keep every sample. */
const BROAD: ReadonlySet<Kind> = new Set([Kind.Lily, Kind.Pebble, Kind.Shell, Kind.Mushroom, Kind.Moss])

type THREE = PluginApi['render']['three']
/** Plants of one look, drawn by the engine: those in the picture. */
type Plants = ReturnType<PluginApi['render']['scatter']>
/** Plants of a plot the snow can bury. */
interface Covered {
  plants: Plants
  part: ReturnType<Plants['put']>
}
/** Room for this many looks of a kind in the numbers the fields go by. */
const LOOKS = 64
/** What lies on the water is drawn after it (see-through as it is). */
const OVER_WATER = 1
/** Plants looked at in one frame after the snow changes. */
const COVERED_A_FRAME = 6000
type Geometry = NonNullable<ConstructorParameters<THREE['Mesh']>[0]>
type Vec3 = InstanceType<THREE['Vector3']>
type Texture = InstanceType<THREE['Texture']>

/** One way a kind of plant looks: its shape and what it is drawn with. */
interface Variant {
  /** The model's id. */
  id?: string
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
  /** By kind and look (kind · LOOKS + look). */
  private plants = new Map<number, Plants>()
  /** What the snow covers, by plot: those under it are left out, some a frame when the snow changes. */
  private covered: Array<Covered[] | undefined> = []
  private coveredAt = 0
  private snowSeen = -1
  private visible = true
  /** Snow lies about: of the lilies only leaves are left. */
  private withered = false
  /** Its places say which flowers and bushes grow where: their tint is one of all looks. */
  private placed = false
  /** The side of a plot (blocks). */
  private side = 1
  private readonly scratch
  private readonly shadeGeo: Geometry
  private readonly shadeMat: Look['mat']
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
  private packTurn = 0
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
    this.scratch = { mat: new this.T.Matrix4(), q: new this.T.Quaternion(), up: new this.T.Vector3(0, 1, 0), p: new this.T.Vector3(), s: new this.T.Vector3() }
    this.shadeGeo = new this.T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    this.shadeMat = this.paint.shade()
    this.trace = new TraceField(cfg.trace.cells, cfg.trace.cell)
    this.traceMap = this.traceTexture()
    for (let k = 0; k < KINDS; k++)
      this.materials.push(
        this.paint.material(this.paint.looks[k]!, {
          hideUnderSnow: this.sinks(k),
          weather: k === Kind.Bush,
          turf: k === Kind.Turf,
          broad: BROAD.has(k),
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
      this.shadeGeo.dispose()
      this.shadeMat.dispose()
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
      fernShape(c.places.fern.height),
      mushroomShape(c.places.mushrooms.height),
      irisShape(c.places.iris.height),
      marramShape(c.places.marram.height),
      mossShape(),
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
      const material =
        was?.material ?? this.paint.material(look, { hideUnderSnow: this.sinks(k), turf: k === Kind.Turf, broad: BROAD.has(k), own: true, copy: Copy.Fine })
      this.fine.set(k, { geometry: this.geometry(shape), material })
    }
  }

  /** The models plants look like, if the config's lists changed or the content with them came (it loads after the plugins start); `anew`: the models themselves are others now. */
  loadPacks(anew = false): void {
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
    const { single, mates, mate, half } = c.lily
    const key = JSON.stringify([light, lists, single, mates, mate, half])
    if (key === this.packKey && !anew) return
    this.packKey = key
    const turn = ++this.packTurn
    const load = async (k: Kind | 'weed', id: string) => {
      const parts = await this.api.render.models.meshParts(id, light)
      if (!parts || k !== Kind.Lily || !single.includes(id) || !models.has(mate)) return parts
      const leaf = await this.api.render.models.meshParts(mate, light)
      return leaf ? { ...parts, geometry: withLeaves(this.T, parts.geometry, leaf.geometry, mates, half) } : parts
    }
    void Promise.all(lists.map(async ([k, ids]) => [k, await Promise.all(ids.map((id) => load(k, id)))] as const)).then((all) => {
      if (turn !== this.packTurn) return
      this.clear()
      this.weeds.clear()
      this.clearPacks()
      for (const [k, parts] of all) {
        const look = this.paint.look()
        this.packLooks.set(k, look)
        const variants: Variant[] = []
        // the things of a pack share a picture: one material for them
        const mats = new Map<Texture | null, Material>()
        for (const [i, p] of parts.entries()) {
          if (!p) continue
          let mat = mats.get(p.map)
          if (!mat)
            mats.set(
              p.map,
              (mat = this.paint.material(look, {
                hideUnderSnow: k === 'weed' || this.sinks(k),
                map: p.map,
                weather: k === Kind.Bush,
                broad: k !== 'weed' && BROAD.has(k),
              })),
            )
          variants.push({ id: lists.find((l) => l[0] === k)![1][i], geo: this.plant(p.geometry), far: p.far ? this.plant(p.far) : undefined, mat })
        }
        if (variants.length) this.packs.set(k, variants)
      }
      this.paint.repaint(this.packLooks)
      this.weeds.again()
      this.changed()
    })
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
    const all = this.packs.get(k)
    if (!all) return [{ geo: this.geometries[k]!, mat: this.materials[k]! }]
    const { leaves } = this.cfg.lily
    return k === Kind.Lily && this.withered ? all.filter((v) => leaves.includes(v.id!)) : all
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

  /** Begin anew: nothing stands anywhere (`lay` puts it there, plot by plot). */
  begin(plots: Pick<Plots, 'side' | 'cols' | 'rows'>, withered: boolean, placed: boolean): void {
    this.clear()
    this.placed = placed
    this.withered = withered
    this.side = plots.side
    this.close.set(this.fine, plots)
  }

  /** What grows in a plot, in place of what stood there. `fresh`: cells (as `cellKey`) whose grass grew overnight, and what share of its height is new. */
  lay(plot: number, m: Meadow, fresh: ReadonlyMap<number, number>): void {
    const { mat, q, up, p, s } = this.scratch
    const { ground } = this.api.render
    const covered: Covered[] = (this.covered[plot] = [])
    for (let k = 0; k < KINDS; k++) {
      const variants = this.variants(k)
      const nv = variants.length
      const n = nv ? m.counts[k]! : 0
      const a = m.items[k]!
      const which = this.kindsOf(k, a, n, nv)
      const per = new Int32Array(nv)
      for (let i = 0; i < n; i++) per[which(i)]!++
      const at = variants.map((_, v) => new Float32Array(per[v]! * 16))
      const tints = variants.map((_, v) => new Float32Array(per[v]! * 3))
      per.fill(0)
      // (they come row by row: the order `CloseUp` looks them up in)
      const places: Places | undefined = n && this.fine.has(k) ? { at: new Float32Array(n * 16), tint: new Float32Array(n * 3), count: n } : undefined
      if (this.fine.has(k)) this.close.put(k, plot, places)
      for (let i = 0; i < n; i++) {
        const o = i * STRIDE
        const v = which(i)
        const to = per[v]!++
        q.setFromAxisAngle(up, a[o + 3]!)
        // (on the land's soft swells; what the snow adds is not its ground)
        const rise = k === Kind.Lily ? this.cfg.lily.over : k === Kind.Reed ? 0 : ground.lift(a[o]!, a[o + 2]!) - ground.snowDepth(a[o]!, a[o + 2]!)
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
        // bushes are few and big enough to cast a shadow
        const plants = this.field(k * LOOKS + v, per[v]!, () => this.show(variants[v]!, k === Kind.Bush))
        const part = plants?.put(plot, at[v]!, tints[v]!)
        if (plants && part && per[v] && this.sinks(k)) covered.push({ plants, part })
      }
      if (k === Kind.Lily) this.shadeWater(plot, variants, at)
    }
    this.bury(covered)
  }

  /** Plants of one look all over the island: made with the first of them. */
  private field(key: number, needed: number, make: () => Plants): Plants | undefined {
    let plants = this.plants.get(key)
    if (!plants && needed) this.plants.set(key, (plants = make()))
    return plants
  }

  /** The soft shade under each lily of a plot (`at`: their matrices, by how they look). */
  private shadeWater(plot: number, variants: readonly Variant[], at: readonly Float32Array[]): void {
    const { over, shade } = this.cfg.lily
    const all = new Float32Array(at.reduce((n, list) => n + list.length, 0))
    let to = 0
    at.forEach((list, v) => {
      const { geo } = variants[v]!
      if (!geo.boundingSphere) geo.computeBoundingSphere()
      const half = geo.boundingSphere!.radius * shade.wide
      for (let i = 0; i < list.length; i += 16, to += 16) {
        for (let j = 0; j < 16; j++) all[to + j] = list[i + j]! * (j < 12 ? half : 1)
        // (just over the water, under the leaves)
        all[to + 13]! -= over * 0.7
      }
    })
    const field = this.field(KINDS * LOOKS, all.length, () => this.show({ geo: this.shadeGeo, mat: this.shadeMat }, false, OVER_WATER))
    field?.put(plot, all, new Float32Array((all.length / 16) * 3))
  }

  /** Which of the kind's `nv` looks each of a plot's plants (`a`, `n` of them) has: only a few of them in a region, each place its own. */
  private kindsOf(k: Kind, a: Float32Array, n: number, nv: number): (i: number) => number {
    if (nv <= 1 || !n) return () => 0
    if (this.placed && (k === Kind.Bloom || k === Kind.Bush)) return (i) => kindOf(a[i * STRIDE + 5]!, nv, nv, 0, 0)
    const region = k === Kind.Bush ? this.cfg.bushes.region : this.cfg.region
    const rx = Math.ceil(this.api.world.sizeX / region)
    const rz = Math.ceil(this.api.world.sizeZ / region)
    const cx = (i: number) => Math.min(rx - 1, Math.floor(a[i * STRIDE]! / region))
    const cz = (i: number) => Math.min(rz - 1, Math.floor(a[i * STRIDE + 2]! / region))
    // (flowers: the commonest of the region, so a patch runs on over its edge; a plot holds whole regions)
    if (k === Kind.Bloom && this.cfg.blooms.kinds < nv) {
      const across = this.side / region
      const place = (i: number) => (cx(i) % across) + (cz(i) % across) * across
      const per = new Int32Array(across * across * nv)
      for (let i = 0; i < n; i++) per[place(i) * nv + kindOf(a[i * STRIDE + 5]!, nv, nv, 0, 0)]!++
      const common = commonKinds(per, nv, this.cfg.blooms.kinds)
      return (i) => common[place(i) * nv + kindOf(a[i * STRIDE + 5]!, nv, nv, 0, 0)]!
    }
    // which model: by the tint (a flower patch is mostly of one kind)
    const few = k === Kind.Bush ? this.cfg.bushes.kinds : k === Kind.Lily ? this.cfg.lily.kinds : nv
    return (i) => kindOf(a[i * STRIDE + 5]!, nv, few, cx(i) + cz(i) * rx, this.api.world.seed)
  }

  /** Plants of one look, handed to the engine to draw (their places: `put`). */
  private readonly show = (look: Look, casts: boolean, order?: number): Plants => {
    const plants = this.api.render.scatter({ geometry: look.geo, far: look.far, full: this.cfg.fullPixels, material: look.mat, casts, order })
    plants.visible = this.visible && !this.api.interiors.current
    return plants
  }

  /** Does this kind vanish under the snow? Water and beach plants (reeds, lilies, shells, beach grass) stay, bushes stand in it and wear it. */
  private sinks(k: Kind): boolean {
    return k !== Kind.Bush && k !== Kind.Reed && k !== Kind.Lily && k !== Kind.Shell && k !== Kind.Marram
  }

  /** Leave out the plants the snow has buried: they are drawn at no size, but at full cost. */
  private underSnow(): void {
    if (this.coveredAt >= this.covered.length) {
      const now = this.api.render.ground.snowVersion
      if (now === this.snowSeen) return
      this.snowSeen = now
      this.coveredAt = 0
    }
    for (let looked = 0; looked < COVERED_A_FRAME && this.coveredAt < this.covered.length; this.coveredAt++) looked += this.bury(this.covered[this.coveredAt])
  }

  /** …those of one plot; returns how many it looked at. */
  private bury(covered: readonly Covered[] | undefined): number {
    let looked = 0
    if (covered)
      for (let c = 0; c < covered.length; c++) {
        const { plants, part } = covered[c]!
        const { hidden, matrices: at } = part
        looked += hidden.length
        let changed = false
        for (let i = 0; i < hidden.length; i++) {
          const under = this.api.render.ground.snowBuries(at[i * 16 + 12]!, at[i * 16 + 14]!) ? 1 : 0
          if (hidden[i] !== under) changed = true
          hidden[i] = under
        }
        if (changed) plants.changed()
      }
    return looked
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
    for (const p of this.plants.values()) p.visible = v
    this.weeds.setVisible(v)
    if (!v) this.close.show(false, 0, 0, 0)
  }

  private clear(): void {
    for (const p of this.plants.values()) p.dispose()
    this.plants.clear()
    this.close.clear()
    this.covered.length = 0
  }
}
