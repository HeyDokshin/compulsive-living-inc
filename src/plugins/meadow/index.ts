/**
 * The living meadow: thick grass tufts on the lawns, clover in clumps, pebbles, shells on the
 * beaches, reeds in the shallows and lily pads on still water — all as instanced geometry, swaying
 * in the weather's wind and parting around whoever walks through. The grass takes the season's
 * colours, hides under the snow, and shrinks into the ground's colour as the camera pulls back.
 *
 * Nothing is saved: the meadow follows from the world (`scatter.ts`, a hash per cell and the seed).
 * Weeds are the weeds plugin's entities; they are drawn here, in the same grass, wind and snow.
 * How much of it is drawn is the quality level's `vegetationDensity`.
 */
import { definePlugin, z, type PluginApi, type Season } from '@sdk'
import { growMeadow, Kind, KINDS, STRIDE, Top, type Meadow, type MeadowGround } from './scatter'
import { bloomShape, bushShape, cloverShape, lilyShape, pebbleShape, reedShape, shellShape, tuftShape, weedShape, type Shape } from './shapes'

const color = () => z.string().meta({ color: true })
const Config = z.object({
  /** Tufts per lawn cell where it is thickest; patches (per block) and how much the thin parts thin out. */
  tufts: z.number().min(0).max(8).default(3).meta({ step: 0.1 }),
  patchScale: z.number().min(0.01).max(1).default(0.12).meta({ label: 'patch scale', step: 0.01 }),
  patchiness: z.number().min(0).max(1).default(0.55).meta({ step: 0.05 }),
  /** How much a cell's tufts gather into a clump (0 = spread evenly), and how much patches of tall grass stand out. */
  clump: z.number().min(0).max(1).default(0.55).meta({ step: 0.05 }),
  tall: z.number().min(0).max(1).default(0.6).meta({ step: 0.05 }),
  /** Chances per cell. */
  clover: z.number().min(0).max(1).default(0.09).meta({ step: 0.01 }),
  pebbles: z.number().min(0).max(1).default(0.055).meta({ step: 0.005 }),
  shells: z.number().min(0).max(1).default(0.07).meta({ step: 0.01 }),
  reeds: z.number().min(0).max(1).default(0.5).meta({ step: 0.05 }),
  lilies: z.number().min(0).max(1).default(0.1).meta({ step: 0.01 }),
  /** Blades per tuft and their height (blocks). */
  blades: z.number().int().min(2).max(12).default(7).meta({ step: 1 }),
  height: z.number().min(0.1).max(1).default(0.27).meta({ step: 0.01 }),
  reedHeight: z.number().min(0.2).max(2).default(0.95).meta({ label: 'reed height', step: 0.05 }),
  /** Sway (blocks at the tip, in a light breeze); how far around a walker the grass parts, and how much. */
  sway: z.number().min(0).max(0.5).default(0.06).meta({ step: 0.01 }),
  pushRadius: z.number().min(0.1).max(3).default(0.65).meta({ label: 'push radius', step: 0.05 }),
  pushStrength: z.number().min(0).max(2).default(1).meta({ label: 'push strength', step: 0.05 }),
  /** Screen pixels per block below which the grass has sunk into the ground, and above which it stands full. */
  fadeOut: z.number().min(0).max(200).default(12).meta({ label: 'fade out (px/block)', step: 1 }),
  fadeIn: z.number().min(0).max(200).default(24).meta({ label: 'fade in (px/block)', step: 1 }),
  /** Grass: root matches the lawn ground so tufts feel velvety, tips catch warm sunlight. */
  grassRoot: color().default('#7bb24a'),
  grassTip: z
    .object({ spring: color().default('#b4d966'), summer: color().default('#a2cc58'), autumn: color().default('#d6b458'), winter: color().default('#98ba56') })
    .prefault({}),
  grassDry: color().default('#d4c36e'),
  dryAmount: z.number().min(0).max(1).default(0.32).meta({ label: 'dry patches', step: 0.05 }),
  cloverColors: z.object({ root: color().default('#5b9a42'), tip: color().default('#92c966') }).prefault({}),
  stone: z.object({ root: color().default('#8c8880'), tip: color().default('#d4cfc4') }).prefault({}),
  shell: z.object({ root: color().default('#e7b9a2'), tip: color().default('#fbefe4') }).prefault({}),
  reed: z.object({ root: color().default('#5e8b46'), tip: color().default('#bfcc7e'), head: color().default('#7a4a2b') }).prefault({}),
  lily: z.object({ root: color().default('#4c944c'), tip: color().default('#8dc870') }).prefault({}),
  /** Bushes: chance per lawn cell at the foot of a terrace, by a tree, rock or house, and in the open (in patches). */
  bushes: z
    .object({
      edge: z.number().min(0).max(1).default(0.2).meta({ step: 0.01 }),
      near: z.number().min(0).max(1).default(0.12).meta({ step: 0.01 }),
      field: z.number().min(0).max(0.2).default(0.012).meta({ step: 0.002 }),
      root: color().default('#508236'),
      tip: color().default('#8fc056'),
      /** Some lean to this (flowering, or yellower). */
      alt: color().default('#b7cf68'),
      sway: z.number().min(0).max(0.3).default(0.025).meta({ step: 0.005 }),
    })
    .prefault({}),
  /** Wildflowers: the share of the lawn in their patches, flowers per cell there, how much a patch mixes colours, their height and colours. */
  blooms: z
    .object({
      share: z.number().min(0).max(1).default(0.32).meta({ step: 0.01 }),
      per: z.number().min(0).max(5).default(2.4).meta({ step: 0.1 }),
      mix: z.number().min(0).max(1).default(0.25).meta({ step: 0.05 }),
      height: z.number().min(0.05).max(0.8).default(0.22).meta({ step: 0.01 }),
      stem: color().default('#6ca444'),
      leaf: color().default('#95ca64'),
      colors: z.array(color()).length(4).default(['#fcf8ee', '#ffd96a', '#f5a8c2', '#bfb0f2']),
    })
    .prefault({}),
  /** Weeds (the `weed` entities of the weeds plugin, drawn here like the rest of the lawn): soft, compact, hidden under snow. */
  weeds: z
    .object({
      height: z.number().min(0.1).max(1.2).default(0.36).meta({ step: 0.01 }),
      stalks: z.number().int().min(0).max(5).default(2).meta({ step: 1 }),
      root: color().default('#6b9d42'),
      tip: color().default('#9dc462'),
      autumn: color().default('#bfa654'),
      head: color().default('#f5f0e2'),
      sway: z.number().min(0).max(0.3).default(0.04).meta({ step: 0.005 }),
    })
    .prefault({}),
  /** Region size (blocks) of the grass/meadow meshes: whole regions off screen are skipped. */
  region: z.number().int().min(8).max(128).default(16).meta({ step: 8 }),
  /** Top blocks that make a lawn, and a beach. */
  lawn: z.string().default('#core:flora_soil'),
  beach: z.string().default('core:sand'),
})
type Config = z.infer<typeof Config>

export default definePlugin({
  id: 'meadow',
  version: '0.1.0',
  description: 'Живой луг: трава, клевер, камешки, ракушки, тростник и кувшинки',
  dependsOn: ['terrain'],
  optionalDependsOn: ['seasons', 'trails', 'items', 'weeds'],

  setup(api) {
    const cfg = api.config.define(Config)
    const view = new MeadowView(api, cfg)
    const blocks = api.registry('blocks')
    const trimmed = new Set<number>()
    const cellKey = (x: number, z: number) => x * 65536 + z
    let meadow: Meadow | undefined
    let ground: MeadowGround | undefined
    let dirty = true
    let density = -1

    api.save.register<{ trimmed: number[] }>({
      version: 1,
      save: () => ({ trimmed: [...trimmed] }),
      load: (d) => {
        trimmed.clear()
        for (const k of d.trimmed ?? []) trimmed.add(k)
        dirty = true
      },
    })

    const rebuild = () => {
      dirty = false
      density = api.render.vegetationDensity
      ground = readGround(api, cfg, trimmed, ground)
      meadow = growMeadow(
        ground,
        api.world.seed,
        {
          ...cfg,
          density,
          bushEdge: cfg.bushes.edge,
          bushNear: cfg.bushes.near,
          bushField: cfg.bushes.field,
          bloomShare: cfg.blooms.share,
          bloomPer: cfg.blooms.per,
          bloomMix: cfg.blooms.mix,
        },
        meadow,
      )
      view.build(meadow)
    }
    api.systems.add({
      id: 'grow',
      outdoors: true, // the island's meadow: worked out when one is on the island
      phase: 'render',
      run: () => {
        if (dirty || density !== api.render.vegetationDensity) rebuild()
        view.frame()
      },
    })
    const soon = () => void (dirty = true)
    api.events.on('world:generated', () => {
      trimmed.clear()
      soon()
    })
    api.events.on('session:started', soon)
    api.events.on('world:blockChanged', soon)
    api.events.on('trails:changed', soon)

    // Pick up grass tufts on lawns as weeds to tidy up the island (empty hand).
    api.registry('interactions').register({
      id: 'meadow:pull_grass',
      tool: null,
      block: '#core:flora_soil',
      priority: 25,
      anim: 'pickup',
      sound: 'weeds:pull',
      particles: 'weeds:pull',
      label: 'Выдернуть траву',
      when: (ctx) => {
        if (api.interiors.current) return false
        if (trimmed.has(cellKey(ctx.x, ctx.z))) return false
        if (api.world.blockerAt(ctx.x, ctx.z)) return false
        if (api.render.groundLift(ctx.x + 0.5, ctx.z + 0.5) > 0.03) return false
        return blocks.isTagged(ctx.block, cfg.lawn)
      },
      run: (ctx) => {
        if (api.services.has('items:inventory')) {
          const inv = api.services.get('items:inventory')
          const itemId = api.registry('items').has('weeds:weeds') ? 'weeds:weeds' : null
          // inv.add() returns the leftover count that did NOT fit (0 = added cleanly)
          if (itemId && inv.add(ctx.actor, itemId, 1) > 0) {
            api.ui.toast('Карманы полны')
            return false
          }
        }
        trimmed.add(cellKey(ctx.x, ctx.z))
        dirty = true
      },
    })
    // Pulling a weed entity also clears any meadow grass tufts on that same cell
    api.events.on('interaction:performed', ({ id, ctx }) => {
      if (id !== 'weeds:pull') return
      trimmed.add(cellKey(ctx.x, ctx.z))
      dirty = true
    })
    api.config.onChange(() => {
      view.reshape()
      soon()
    })
    api.events.on('interior:changed', ({ id }) => view.setVisible(!id))
    api.events.on('seasons:cover', ({ snow }) => view.snow(snow))
    api.events.on('time:season', ({ season }) => view.season(season))

    api.commands.register({
      name: 'meadow',
      description: 'Сколько на лугу пучков травы, клевера, камешков, ракушек, тростника и кувшинок',
      run: () =>
        meadow
          ? `tufts ${meadow.counts[Kind.Tuft]}, clover ${meadow.counts[Kind.Clover]}, pebbles ${meadow.counts[Kind.Pebble]}, shells ${meadow.counts[Kind.Shell]}, reeds ${meadow.counts[Kind.Reed]}, lilies ${meadow.counts[Kind.Lily]}`
          : 'no meadow yet',
    })
  },
})

/** The island's columns as the meadow reads them (reusing `out`'s arrays when the size matches). */
function readGround(api: PluginApi, cfg: Config, trimmed: ReadonlySet<number>, out?: MeadowGround): MeadowGround {
  const w = api.world
  const { sizeX, sizeZ } = w
  const n = sizeX * sizeZ
  const g: MeadowGround =
    out && out.sizeX === sizeX && out.sizeZ === sizeZ
      ? out
      : { sizeX, sizeZ, land: new Int16Array(n), top: new Uint8Array(n), surface: new Int16Array(n), blocked: new Uint8Array(n), worn: new Uint8Array(n) }
  const trails = api.services.has('trails:wear') ? api.services.get('trails:wear') : null
  const blocks = api.registry('blocks')
  const liquid = new Set(blocks.resolve('#core:liquid').map((b) => b.id))
  const lawn = new Set(blocks.resolve(cfg.lawn).map((b) => b.id))
  const beach = new Set(blocks.resolve(cfg.beach).map((b) => b.id))
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      const y = w.surfaceY(x, z)
      g.land[i] = y
      g.surface[i] = 0
      g.blocked![i] = w.blockerAt(x, z) ? 1 : trimmed.has(x * 65536 + z) ? 2 : 0
      g.worn![i] = trails ? Math.round(trails.at(x, z) * 255) : 0
      let top = y
      while (top < w.height && liquid.has(w.getBlock(x, top, z))) top++
      if (top > y) {
        g.top[i] = Top.Water
        g.surface[i] = top
        continue
      }
      const id = y > 0 ? w.getBlock(x, y - 1, z) : ''
      g.top[i] = lawn.has(id) ? Top.Lawn : beach.has(id) ? Top.Sand : Top.None
    }
  return g
}

type THREE = PluginApi['render']['three']
type InstancedMesh = InstanceType<THREE['InstancedMesh']>
type Geometry = NonNullable<ConstructorParameters<THREE['InstancedMesh']>[0]>
type Material = InstanceType<THREE['MeshLambertMaterial']>
type Vec3 = InstanceType<THREE['Vector3']>
type Color = InstanceType<THREE['Color']>

/** Walkers the grass parts around (the nearest to the camera's focus). */
const PUSHERS = 8

const VERTEX_DECLS = `
attribute float bend;
attribute float shade;
uniform vec3 uRoot;
uniform vec3 uTip;
uniform vec3 uAlt;
uniform vec3 uHeads[4];
uniform float uAltAmount;
uniform float uSwayAmp;
uniform float uGrow;
uniform float uBuried;
uniform vec4 uPush[${PUSHERS}];
`

const VERTEX_BODY = `
{
  // per instance: r = tint (dry/lush, light/dark), g = a steady random number
  vec3 inst = vec3(0.5, 0.5, 0.0);
  #ifdef USE_INSTANCING_COLOR
    inst = instanceColor.rgb;
  #endif
  vec3 base = instanceMatrix[3].xyz;
  // far view sinks grass into the ground; snow hiding is handled spatially by stylize({ hideUnderSnow })
  float grow = uGrow;
  transformed.y *= grow;
  transformed.xz *= mix(1.0, grow, 0.5);
  vec3 off = vec3(0.0);
  float b2 = bend * bend;
  // wind: a sway and slow gusts rolling across
  float ph = uTime * 1.9 + base.x * 0.45 + base.z * 0.31;
  float gust = 0.55 + 0.45 * sin(uTime * 0.6 + base.x * 0.11 - base.z * 0.08);
  float w = uWind * uSwayAmp * b2 * gust * grow;
  off.x += (sin(ph) * 0.6 + 0.45) * w;
  off.z += cos(ph * 0.83) * 0.45 * w;
  // walkers part the grass and press it down
  float press = 0.0;
  for (int i = 0; i < ${PUSHERS}; i++) {
    vec4 pu = uPush[i];
    if (pu.w <= 0.0) continue;
    vec2 d = base.xz - pu.xy;
    float dist = length(d);
    float k = (1.0 - smoothstep(pu.z * 0.25, pu.z, dist)) * pu.w;
    off.xz += (dist > 1e-3 ? d / dist : vec2(0.0)) * k * 0.22 * bend;
    press = max(press, k);
  }
  transformed.y *= 1.0 - 0.55 * press * bend;
  // into the instance's own frame (it is only turned and scaled evenly)
  mat3 im = mat3(instanceMatrix);
  transformed += transpose(im) * off / dot(im[0], im[0]);
  // colour: root matches lawn, tip leans warm sunlit or dry
  vec3 tip = mix(uTip, uAlt, smoothstep(0.55, 0.9, inst.r) * uAltAmount);
  // heads (petals, seed heads): one of four colours by the tint
  vMeadowColor = shade < 0.0 ? uHeads[int(clamp(inst.r, 0.0, 0.999) * 4.0)] : mix(uRoot, tip, shade) * (0.94 + 0.12 * inst.r);
  vMeadowTip = max(0.0, shade);
}
`

interface KindLook {
  root: Color
  tip: Color
  alt: Color
  /** Four head colours (the same four for most kinds). */
  heads: Color[]
  altAmount: number
  sway: number
}

class MeadowView {
  private T: THREE
  private geometries: Geometry[] = []
  private materials: Material[] = []
  private looks: KindLook[] = []
  private meshes: InstancedMesh[] = []
  private visible = true
  private shared = {
    uGrow: { value: 1 },
    uBuried: { value: 0 },
    uPush: { value: new Float32Array(PUSHERS * 4) },
  }
  private seasonNow: Season
  private walkers
  private focus: Vec3
  private weedLook: KindLook
  private weedMat: Material
  private weedGeo: Geometry | null = null
  private weedMesh: InstancedMesh | null = null
  private weedsDirty = true
  private weeds

  constructor(
    private api: PluginApi,
    private cfg: Config,
  ) {
    this.T = api.render.three
    this.seasonNow = api.time.season
    this.walkers = api.entities.world.with('biped', 'transform')
    this.focus = new this.T.Vector3()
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
      // land plants vanish cleanly under snow slabs; water/beach plants (reeds, lilies, shells) stay
      const hideUnderSnow = k !== Kind.Reed && k !== Kind.Lily && k !== Kind.Shell
      this.materials.push(this.material(look, hideUnderSnow))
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
    this.weeds = api.entities.world.with('weed', 'transform')
    const offAdd = this.weeds.onEntityAdded.subscribe(() => void (this.weedsDirty = true))
    const offRemove = this.weeds.onEntityRemoved.subscribe(() => void (this.weedsDirty = true))
    this.reshape()
    api.onDispose(() => {
      offAdd()
      offRemove()
      this.clear()
      this.clearWeeds()
      for (const g of this.geometries) g.dispose()
      for (const m of this.materials) m.dispose()
      this.weedGeo?.dispose()
      this.weedMat.dispose()
    })
  }

  private material(look: KindLook, hideUnderSnow: boolean): Material {
    const T = this.T
    const mat = new T.MeshLambertMaterial({ side: T.DoubleSide })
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
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + VERTEX_DECLS + 'varying vec3 vMeadowColor;\nvarying float vMeadowTip;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERTEX_BODY)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uFrost;\nvarying vec3 vMeadowColor;\nvarying float vMeadowTip;')
        // the instance colour holds data (tint, a random number), not a colour: only our own colour applies
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(vMeadowColor, vec3(0.9, 0.94, 1.0), uFrost * smoothstep(0.1, 0.9, vMeadowTip) * 0.75);')
        // both sides of a blade lit alike: keep the upward-leaning normal instead of flipping it on the back
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\n#endif')
        // warm backlit translucency on sunlit tips so grass & flowers read velvety, never dark spiky silhouettes
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
            vec3 mView = normalize(vViewPosition);
            float mBack = pow(clamp(dot(-mView, directLight.direction), 0.0, 1.0), 2.0);
            reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color * (0.08 + 0.24 * mBack) * vMeadowTip;
          #endif`,
        )
    }
    mat.customProgramCacheKey = () => (hideUnderSnow ? 'meadow-snow' : 'meadow')
    return this.api.render.stylize(mat, { hideUnderSnow })
  }

  /** Make the shapes and colours again (their settings changed). */
  reshape(): void {
    for (const g of this.geometries) g.dispose()
    const c = this.cfg
    const shapes: Shape[] = [
      tuftShape(c.blades, c.height),
      cloverShape(),
      pebbleShape(),
      shellShape(),
      reedShape(c.reedHeight),
      lilyShape(),
      bushShape(),
      bloomShape(c.blooms.height),
    ]
    this.geometries = shapes.map((s) => this.geometry(s))
    this.weedGeo?.dispose()
    this.weedGeo = this.geometry(weedShape(c.weeds.height, c.weeds.stalks))
    this.weedsDirty = true
    this.season(this.seasonNow)
  }

  private geometry(s: Shape): Geometry {
    const g: Geometry = new this.T.BufferGeometry()
    g.setAttribute('position', new this.T.BufferAttribute(s.position, 3))
    g.setAttribute('normal', new this.T.BufferAttribute(s.normal, 3))
    g.setAttribute('bend', new this.T.BufferAttribute(s.bend, 1))
    g.setAttribute('shade', new this.T.BufferAttribute(s.shade, 1))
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
  }

  /** Snow on the ground (0…1): that share of the plants is under it. */
  snow(amount: number): void {
    this.shared.uBuried.value = Math.min(1, amount * 1.3)
  }

  build(m: Meadow): void {
    this.clear()
    const T = this.T
    const mat = new T.Matrix4()
    const q = new T.Quaternion()
    const up = new T.Vector3(0, 1, 0)
    const p = new T.Vector3()
    const s = new T.Vector3()
    const tint = new T.Color()
    const region = this.cfg.region
    const rx = Math.ceil(this.api.world.sizeX / region)
    const rz = Math.ceil(this.api.world.sizeZ / region)
    for (let k = 0; k < KINDS; k++) {
      const n = m.counts[k]!
      if (!n) continue
      const a = m.items[k]!
      // split dense meadow layers into 16×16 culled regions so off-screen flora is skipped completely
      const split = k === Kind.Tuft || k === Kind.Bloom || k === Kind.Clover || k === Kind.Bush || k === Kind.Reed
      const buckets = split ? rx * rz : 1
      const per = new Int32Array(buckets)
      const which = (i: number) =>
        split ? Math.min(rx - 1, Math.floor(a[i * STRIDE]! / region)) + Math.min(rz - 1, Math.floor(a[i * STRIDE + 2]! / region)) * rx : 0
      for (let i = 0; i < n; i++) per[which(i)]!++
      const meshes: InstancedMesh[] = []
      for (let b = 0; b < buckets; b++)
        meshes.push(per[b]! ? new T.InstancedMesh(this.geometries[k]!, this.materials[k]!, per[b]!) : (null as unknown as InstancedMesh))
      per.fill(0)
      for (let i = 0; i < n; i++) {
        const o = i * STRIDE
        const b = which(i)
        const mesh = meshes[b]!
        q.setFromAxisAngle(up, a[o + 3]!)
        mat.compose(p.set(a[o]!, a[o + 1]!, a[o + 2]!), q, s.setScalar(a[o + 4]!))
        mesh.setMatrixAt(per[b]!, mat)
        // r: tint, g: a steady random number (which ones the snow hides first)
        const r = (Math.sin(a[o]! * 12.9898 + a[o + 2]! * 78.233) * 43758.5453) % 1
        mesh.setColorAt(per[b]!, tint.setRGB(a[o + 5]!, Math.abs(r), 0))
        per[b]!++
      }
      for (const mesh of meshes) {
        if (!mesh) continue
        mesh.computeBoundingSphere()
        if (mesh.boundingSphere) mesh.boundingSphere.radius += 2 // sway, and the world's curve
        mesh.frustumCulled = split
        // bushes are few and big enough to cast a shadow
        mesh.castShadow = k === Kind.Bush
        mesh.receiveShadow = true
        mesh.visible = this.visible && !this.api.interiors.current
        this.api.render.add(mesh)
        this.meshes.push(mesh)
      }
    }
  }

  /** The weeds as they are now: one mesh, made again when one comes up or is pulled (a few times a day). */
  private buildWeeds(): void {
    this.weedsDirty = false
    this.clearWeeds()
    const n = this.weeds.entities.length
    if (!n || !this.weedGeo) return
    const T = this.T
    const mesh = new T.InstancedMesh(this.weedGeo, this.weedMat, n)
    const mat = new T.Matrix4()
    const q = new T.Quaternion()
    const up = new T.Vector3(0, 1, 0)
    const p = new T.Vector3()
    const s = new T.Vector3(1, 1, 1)
    const tint = new T.Color()
    let i = 0
    for (const e of this.weeds) {
      const t = e.transform
      q.setFromAxisAngle(up, t.rotY)
      mesh.setMatrixAt(i, mat.compose(p.set(t.x, t.y, t.z), q, s))
      const r = Math.abs((Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453) % 1)
      mesh.setColorAt(i++, tint.setRGB(0.3 + r * 0.4, r, 0))
    }
    mesh.computeBoundingSphere()
    if (mesh.boundingSphere) mesh.boundingSphere.radius += 2 // sway, and the world's curve
    mesh.frustumCulled = false
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.visible = this.visible && !this.api.interiors.current
    this.api.render.add(mesh)
    this.weedMesh = mesh
  }

  private clearWeeds(): void {
    this.weedMesh?.removeFromParent()
    this.weedMesh?.dispose()
    this.weedMesh = null
  }

  /** Every frame: walkers near the focus, how tall the grass stands at this zoom. */
  frame(): void {
    if (this.weedsDirty) this.buildWeeds()
    const c = this.cfg
    const ppb = this.api.render.pixelsPerBlock
    this.shared.uGrow.value = c.fadeIn > c.fadeOut ? Math.min(1, Math.max(0, (ppb - c.fadeOut) / (c.fadeIn - c.fadeOut))) : 1
    const push = this.shared.uPush.value
    push.fill(0)
    const cam = this.api.render.camera
    this.focus.copy(cam.target)
    // the nearest few to where the camera looks: a small insertion into a fixed list (no allocation)
    let n = 0
    for (const e of this.walkers) {
      const t = e.transform
      const d = (t.x - this.focus.x) ** 2 + (t.z - this.focus.z) ** 2
      let at = n
      if (n < PUSHERS) n++
      else if (d >= this.dist[PUSHERS - 1]!) continue
      else at = PUSHERS - 1
      while (at > 0 && this.dist[at - 1]! > d) {
        this.dist[at] = this.dist[at - 1]!
        push.copyWithin(at * 4, (at - 1) * 4, at * 4)
        at--
      }
      this.dist[at] = d
      push[at * 4] = t.x
      push[at * 4 + 1] = t.z
      push[at * 4 + 2] = c.pushRadius
      push[at * 4 + 3] = c.pushStrength
    }
  }
  private dist = new Float64Array(PUSHERS)

  setVisible(v: boolean): void {
    this.visible = v
    for (const m of this.meshes) m.visible = v
    if (this.weedMesh) this.weedMesh.visible = v
  }

  private clear(): void {
    for (const m of this.meshes) {
      m.removeFromParent()
      m.dispose()
    }
    this.meshes = []
  }
}
