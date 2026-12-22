/**
 * Boulders along the banks of the sea, rivers and ponds and at the foot of high cliffs: sculpted
 * stones in a handful of shapes, drawn instanced, snow-capped in winter. They
 * stand in the water or against a cliff face, never where one walks.
 *
 * Nothing is saved: the rocks follow from the world itself (`place.ts`, a hash per cell and the
 * seed), so the same island always has the same rocks and edits move only the ones beside them.
 */
import { definePlugin, z, type PluginApi, type WaterObstacle } from '@sdk'
import { placeBoulders, type Ground, type RockSite } from './place'
import { RockClearance } from './clearance'
import { dampness, mossOn } from './moss'
import { rockShape } from './rockShape'
import { waterlineObstacle } from './waterline'
import { STONE_COLOR, STONE_NOISE, STONE_RELIEF } from './stone'

declare module '@sdk' {
  interface Services {
    'boulders:clearance': Pick<RockClearance, 'blocked'>
  }
}

const Config = z.object({
  /** Chance of a rock per bank side: under a raised bank, along a level grassy shore, on a beach. */
  raisedBank: z.number().min(0).max(1).default(0.62).meta({ label: 'raised bank', step: 0.01 }),
  shore: z.number().min(0).max(1).default(0.42).meta({ step: 0.01 }),
  beach: z.number().min(0).max(1).default(0.06).meta({ step: 0.01 }),
  /** Rocky stretches of the beaches: their share, the chance there and the size. */
  rocky: z.number().min(0).max(1).default(0.38).meta({ label: 'rocky beaches', step: 0.02 }),
  rockyChance: z.number().min(0).max(1).default(0.75).meta({ label: 'rocks there', step: 0.05 }),
  rockyScale: z.number().min(0.1).max(2).default(1.05).meta({ label: 'their scale', step: 0.05 }),
  /** At the foot of cliffs at least `cliffHeight` blocks high (too high to climb). */
  cliff: z.number().min(0).max(1).default(0.55).meta({ step: 0.01 }),
  cliffHeight: z.number().int().min(2).max(8).default(2).meta({ label: 'cliff height', step: 1 }),
  /** Blocks across, under a raised bank; level shores and beaches get a share of it. */
  size: z.number().min(0.2).max(3).default(1.15).meta({ step: 0.05 }),
  shoreScale: z.number().min(0.1).max(1).default(0.85).meta({ label: 'shore scale', step: 0.05 }),
  beachScale: z.number().min(0.1).max(1).default(0.4).meta({ label: 'beach scale', step: 0.05 }),
  /** How far a rock may reach over ground one walks on (blocks). */
  overhang: z.number().min(0).max(1).default(0.22).meta({ step: 0.02 }),
  /** How far a rock at the foot of a cliff comes out over the ground below (its bank leans out too). */
  cliffOut: z.number().min(0).max(1).default(0.62).meta({ label: 'cliff out', step: 0.02 }),
  sizeJitter: z.number().min(0).max(1).default(0.45).meta({ label: 'size jitter', step: 0.05 }),
  companion: z.number().min(0).max(1).default(0.5).meta({ step: 0.05 }),
  clusterScale: z.number().min(0.01).max(1).default(0.12).meta({ label: 'cluster scale', step: 0.01 }),
  clustering: z.number().min(0).max(1).default(0.7).meta({ step: 0.05 }),
  /** Stone shapes, and how each is made. */
  shapes: z.number().int().min(1).max(8).default(5).meta({ step: 1 }),
  detail: z.number().int().min(1).max(4).default(2).meta({ step: 1 }),
  /** Rocks smaller than this (blocks across) are made one step simpler: nobody sees the difference. */
  plain: z.number().min(0).max(3).default(0.7).meta({ label: 'plain below', step: 0.05 }),
  lumps: z.number().min(0).max(1).default(0.45).meta({ step: 0.05 }),
  chips: z.number().int().min(0).max(12).default(7).meta({ step: 1 }),
  squat: z.number().min(0.3).max(1.2).default(0.95).meta({ step: 0.02 }),
  /** Colours: stone in dents and in the light, moss on top; how much each rock's shade varies. */
  dark: z.string().default('#5f6266').meta({ color: true }),
  light: z.string().default('#b0b2b1').meta({ color: true }),
  moss: z.string().default('#93a865').meta({ color: true }),
  /** Moss: at most this much of the moss colour, the share a dry rock keeps, how much the midday sun on a side keeps
   * it off, and how far from water (blocks) a rock is still damp. */
  mossAmount: z.number().min(0).max(1).default(0.55).meta({ label: 'moss', step: 0.05 }),
  mossDry: z.number().min(0).max(1).default(0.3).meta({ label: 'moss on dry rock', step: 0.05 }),
  mossLit: z.number().min(0).max(1).default(0.85).meta({ label: 'sun keeps moss off', step: 0.05 }),
  mossReach: z.number().min(0).max(12).default(4).meta({ label: 'damp near water (blocks)', step: 0.5 }),
  toneJitter: z.number().min(0).max(0.5).default(0.12).meta({ label: 'tone jitter', step: 0.01 }),
  /** Top blocks that make a beach. */
  beachBlocks: z.string().default('#core:beach'),
  castShadow: z.boolean().default(true),
  /** Side (blocks) of the pieces the island's rocks are drawn in: those off screen are skipped. */
  region: z.number().int().min(8).max(128).default(24).meta({ step: 8 }),
})
type Config = z.infer<typeof Config>

export default definePlugin({
  id: 'boulders',
  version: '0.1.0',
  description: 'Валуны по берегам и у обрывов',
  dependsOn: ['terrain'],
  optionalDependsOn: ['seasons'],

  setup(api) {
    const cfg = api.config.define(Config)
    const view = new BouldersView(api, cfg)
    api.services.provide('boulders:clearance', view.clearance)
    let rocks: RockSite[] = []
    let dirty = true
    let rebuildDelay = 0
    const rebuild = () => {
      dirty = false
      rebuildDelay = 0
      const g = readGround(api, cfg)
      rocks = placeBoulders(g, api.world.seed, cfg, rocks)
      view.build(rocks, g)
    }
    api.systems.add({
      id: 'rebuild',
      outdoors: true, // the island's rocks: worked out when one is on the island
      phase: 'render',
      run: ({ dt }) => {
        view.showFoam()
        if (api.interiors.current || !dirty) return
        if (rebuildDelay > 0 && (rebuildDelay -= dt) > 0) return
        rebuild()
      },
    })
    const soon = () => {
      dirty = true
      rebuildDelay = 0
    }
    const blockSoon = () => {
      dirty = true
      if (rebuildDelay <= 0) rebuildDelay = 0.2
    }
    api.events.on('world:generated', soon)
    api.events.on('session:started', soon)
    api.events.on('world:blockChanged', blockSoon)
    api.config.onChange(() => {
      view.reshape()
      soon()
    })
    api.events.on('interior:changed', ({ id }) => view.setVisible(!id))
    api.events.on('seasons:cover', ({ snow }) => view.snow(snow))

    api.commands.register({
      name: 'boulders',
      description: 'Сколько валунов на острове',
      run: () => `boulders ${rocks.length}`,
    })
  },
})

/** The island's columns as the placement reads them. */
function readGround(api: PluginApi, cfg: Config): Ground {
  const w = api.world
  const { sizeX, sizeZ } = w
  const n = sizeX * sizeZ
  const g: Ground = { sizeX, sizeZ, land: new Int16Array(n), water: new Int16Array(n), sand: new Uint8Array(n), blocked: new Uint8Array(n) }
  const blocks = api.registry('blocks')
  const liquid = new Set(blocks.resolve('#core:liquid').map((b) => b.id))
  const beach = new Set(blocks.resolve(cfg.beachBlocks).map((b) => b.id))
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      const y = w.surfaceY(x, z)
      g.land[i] = y
      if (y > 0 && beach.has(w.getBlock(x, y - 1, z))) g.sand[i] = 1
      let top = y
      while (top < w.height && liquid.has(w.getBlock(x, top, z))) top++
      if (top > y) g.water[i] = top
      if (w.blockerAt(x, z)) g.blocked![i] = 1
    }
  return g
}

type THREE = PluginApi['render']['three']
type InstancedMesh = InstanceType<THREE['InstancedMesh']>
type Mesh = InstanceType<THREE['Mesh']>
type Geometry = NonNullable<ConstructorParameters<THREE['InstancedMesh']>[0]>

/** The water lies this far under its block's top. */
const WATER_SINK = 0.12
/** Rocks on dry land: well over any water. */
const DRY = 9
const FOAM_NOISE = `
float fHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float fNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fHash(i), fHash(i + vec2(1.0, 0.0)), f.x), mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`

class BouldersView {
  readonly clearance = new RockClearance(65536)
  private meshes: Mesh[] = []
  private foamMesh: InstancedMesh | null = null
  private foamGeo: Geometry
  private foamMat: InstanceType<THREE['MeshBasicMaterial']>
  private geometries: Geometry[] = []
  private material: InstanceType<THREE['MeshLambertMaterial']>
  private uniforms = { uRockSnow: { value: 0 } }
  private T: THREE

  constructor(
    private api: PluginApi,
    private cfg: Config,
  ) {
    this.T = api.render.three
    const mat = new this.T.MeshLambertMaterial({ vertexColors: true })
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 local;\nattribute float above;\nvarying vec3 vRockPos;\nvarying float vAbove;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vRockPos = local;
          vAbove = above;`,
        )
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRockPos;\nvarying float vAbove;\n' + STONE_NOISE)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        {
          ${STONE_COLOR}
          // lichen in round spots
          float spot = smoothstep(0.7, 0.76, rNoise(vRockPos * 6.0 + 31.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.47, 0.33), spot * 0.35);
          // a dark wet band over the waterline, weed at its foot
          float wetBand = 1.0 - smoothstep(0.06, 0.2, vAbove + (cloud - 0.5) * 0.12);
          diffuseColor.rgb *= 1.0 - 0.42 * wetBand;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.13, 0.05), 0.5 * (1.0 - smoothstep(-0.02, 0.08, vAbove + (grain - 0.5) * 0.1)));
        }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
        ${STONE_RELIEF}`,
        )
    }
    mat.customProgramCacheKey = () => 'boulders'
    this.material = api.render.stylize(mat, { weather: true })
    // Lacy animated shoreline foam collar around water-standing boulders (Stage 22, 1 batched draw call)
    this.foamGeo = new this.T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    const fmat = new this.T.MeshBasicMaterial({ color: '#f6fcff', transparent: true, depthWrite: false, side: this.T.DoubleSide })
    fmat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vFoamUv;\nvarying float vFoamPhase;\nvarying float vFoamSize;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vFoamUv = uv;
          #ifdef USE_INSTANCING
            vFoamPhase = instanceMatrix[3][0] * 1.7 + instanceMatrix[3][2] * 2.3;
          #else
            vFoamPhase = 0.0;
          #endif
          vFoamSize = 1.0;
          #ifdef USE_INSTANCING
            vFoamSize = length(instanceMatrix[0].xyz);
          #endif`,
        )
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec2 vFoamUv;\nvarying float vFoamPhase;\nvarying float vFoamSize;\nuniform float uRockSnow;\nuniform float uTime;\n' +
            FOAM_NOISE,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            vec2 p = vFoamUv - 0.5;
            float r = length(p);
            // froth: bubbles of two drifting noises, thick against the stone and thinning outwards
            vec2 f = p * vFoamSize + vFoamPhase;
            vec2 warp = vec2(fNoise(f * 1.7 + uTime * 0.2), fNoise(f * 1.7 - uTime * 0.17 + 7.0)) - 0.5;
            float froth = fNoise((f + warp * 0.35) * 4.5 + vec2(uTime * 0.15, -uTime * 0.11)) * 0.6 + fNoise((f + warp * 0.35) * 10.0 - uTime * 0.2) * 0.4;
            float breathe = sin(uTime * 1.1 + vFoamPhase) * 0.015;
            float out1 = smoothstep(0.22, 0.46, r + breathe + warp.x * 0.07);
            // a collar of torn threads, closing up only right at the stone
            float threads = 1.0 - smoothstep(0.02, 0.09, abs(froth - 0.5));
            float alpha = max(threads * 0.8 * (1.0 - out1), smoothstep(0.0, 0.22, froth - mix(0.42, 1.2, smoothstep(0.2, 0.36, r + warp.x * 0.07))) * 0.7) * (1.0 - smoothstep(0.4, 0.5, r)) * (1.0 - smoothstep(0.8, 1.0, uRockSnow));
            if (alpha < 0.02) discard;
            diffuseColor.a *= alpha;
          }`,
        )
    }
    fmat.customProgramCacheKey = () => 'boulder-foam'
    this.foamMat = api.render.stylize(fmat)
    this.reshape()
    api.onDispose(() => {
      this.clear()
      api.services.find('terrain:water')?.setObstacles?.('boulders', [])
      for (const g of this.geometries) g.dispose()
      this.material.dispose()
      this.foamGeo.dispose()
      this.foamMat.dispose()
    })
  }

  /** Make the stone shapes again (their settings changed). */
  reshape(): void {
    for (const g of this.geometries) g.dispose()
    const T = this.T
    const dark = new T.Color(this.cfg.dark)
    const light = new T.Color(this.cfg.light)
    const c = new T.Color()
    this.geometries = []
    // each shape twice: as it is, then simpler (for small rocks)
    for (let i = 0; i < this.cfg.shapes * 2; i++) {
      const s = i % this.cfg.shapes
      const detail = i < this.cfg.shapes ? this.cfg.detail : Math.max(1, this.cfg.detail - 1)
      const m = rockShape(s, { detail, lumps: this.cfg.lumps, chips: this.cfg.chips, squat: this.cfg.squat })
      const color = new Float32Array(m.shade.length * 3)
      // where moss would grow in patches (how much depends on where the rock stands and which way a face looks: build)
      const patches = new Float32Array(m.shade.length)
      for (let v = 0; v < m.shade.length; v++) {
        c.copy(dark).lerp(light, m.shade[v]!)
        patches[v] = Math.sin(m.position[v * 3]! * 9.1 + s) * Math.sin(m.position[v * 3 + 2]! * 7.3 - s) * 0.5 + 0.5
        color[v * 3] = c.r
        color[v * 3 + 1] = c.g
        color[v * 3 + 2] = c.b
      }
      const g: Geometry = new T.BufferGeometry()
      g.setAttribute('position', new T.BufferAttribute(m.position, 3))
      g.setAttribute('normal', new T.BufferAttribute(m.normal, 3))
      g.setAttribute('color', new T.BufferAttribute(color, 3))
      g.setAttribute('moss', new T.BufferAttribute(patches, 1))
      g.setIndex(new T.BufferAttribute(m.index, 1))
      this.geometries.push(g)
    }
  }

  /** The stone a rock is made from. */
  private stone(r: RockSite): Geometry | undefined {
    return this.geometries[r.shape + (r.size < this.cfg.plain ? this.cfg.shapes : 0)]
  }

  build(rocks: RockSite[], ground: Ground): void {
    this.clear()
    const T = this.T
    const obstacles: WaterObstacle[] = []
    const m = new T.Matrix4()
    const q = new T.Quaternion()
    const e = new T.Euler()
    const p = new T.Vector3()
    const sc = new T.Vector3()
    // the rocks of one piece of the island make one mesh, whatever their shapes: few draw calls, and what is
    // out of the picture (or of the sun's) is skipped
    const pieces = new Map<number, RockSite[]>()
    for (const r of rocks) {
      if (!this.stone(r)) continue
      const key = Math.floor(r.x / this.cfg.region) + Math.floor(r.z / this.cfg.region) * 4096
      const list = pieces.get(key)
      if (list) list.push(r)
      else pieces.set(key, [r])
    }
    const v = new T.Vector3()
    const moss = new T.Color(this.cfg.moss)
    const stone = new T.Color()
    const noon = this.api.render.weather.noon
    const rules = { amount: this.cfg.mossAmount, dry: this.cfg.mossDry, lit: this.cfg.mossLit, reach: this.cfg.mossReach }
    const waterAt = (x: number, z: number) => (x < 0 || z < 0 || x >= ground.sizeX || z >= ground.sizeZ ? 0 : (ground.water[x + z * ground.sizeX] ?? 0))
    for (const mine of pieces.values()) {
      let nv = 0
      let ni = 0
      for (const r of mine) {
        const g = this.stone(r)!
        nv += g.getAttribute('position').count
        ni += g.index!.count
      }
      const position = new Float32Array(nv * 3)
      const normal = new Float32Array(nv * 3)
      const color = new Float32Array(nv * 3)
      const local = new Float32Array(nv * 3)
      // how far over the water round it (far, on dry land)
      const above = new Float32Array(nv)
      const index = new Uint32Array(ni)
      let at = 0
      let ai = 0
      for (const r of mine) {
        const g = this.stone(r)!
        const gp = g.getAttribute('position')
        const gn = g.getAttribute('normal')
        const gc = g.getAttribute('color')
        const gm = g.getAttribute('moss')
        const damp = dampness(r.x, r.z, waterAt, rules.reach)
        const water = ground.water[Math.floor(r.x) + Math.floor(r.z) * ground.sizeX] ?? 0
        const ry = water > 0 ? r.y : r.y + this.api.render.ground.lift(r.x, r.z) - this.api.render.ground.snowDepth(r.x, r.z)
        q.setFromEuler(e.set(r.tiltX, r.rotY, r.tiltZ))
        m.compose(p.set(r.x, ry, r.z), q, sc.setScalar(r.size))
        const k = 1 + (r.tone - 0.5) * 2 * this.cfg.toneJitter
        let radiusSq = 0,
          low = Infinity,
          high = -Infinity
        for (let i = 0; i < gp.count; i++) {
          const o = (at + i) * 3
          v.fromBufferAttribute(gp, i).toArray(local, o)
          v.applyMatrix4(m).toArray(position, o)
          radiusSq = Math.max(radiusSq, (v.x - r.x) ** 2 + (v.z - r.z) ** 2)
          low = Math.min(low, v.y)
          high = Math.max(high, v.y)
          above[at + i] = water > 0 ? v.y - water + WATER_SINK : DRY
          v.fromBufferAttribute(gn, i).applyQuaternion(q).toArray(normal, o)
          // moss by where the face looks and how damp the rock's place is
          stone.setRGB(gc.getX(i) * k, gc.getY(i) * k, gc.getZ(i) * k).lerp(moss, mossOn(v.x, v.y, v.z, noon, damp, gm.getX(i), rules))
          color[o] = stone.r
          color[o + 1] = stone.g
          color[o + 2] = stone.b
        }
        for (let i = 0; i < g.index!.count; i++) index[ai++] = g.index!.getX(i) + at
        const radius = Math.sqrt(radiusSq)
        this.clearance.add(r.x, r.z, radius, low, high)
        const levels = new Set<number>()
        for (let z = Math.max(0, Math.floor(r.z - radius)); z <= Math.min(ground.sizeZ - 1, Math.floor(r.z + radius)); z++)
          for (let x = Math.max(0, Math.floor(r.x - radius)); x <= Math.min(ground.sizeX - 1, Math.floor(r.x + radius)); x++) {
            const y = ground.water[x + z * ground.sizeX]!
            if (y > 0 && y - 0.125 > low && y - 0.125 < high) levels.add(y - 0.125)
          }
        for (const y of levels) {
          const section = waterlineObstacle(position, g.index!.array, at, y)
          if (section) obstacles.push(section)
        }
        at += gp.count
      }
      const geo: Geometry = new T.BufferGeometry()
      geo.setAttribute('position', new T.BufferAttribute(position, 3))
      geo.setAttribute('normal', new T.BufferAttribute(normal, 3))
      geo.setAttribute('color', new T.BufferAttribute(color, 3))
      geo.setAttribute('local', new T.BufferAttribute(local, 3))
      geo.setAttribute('above', new T.BufferAttribute(above, 1))
      geo.setIndex(new T.BufferAttribute(index, 1))
      geo.computeBoundingSphere()
      geo.boundingSphere!.radius += 2 // (the world's curve)
      const mesh = new T.Mesh(geo, this.material)
      mesh.castShadow = this.cfg.castShadow
      mesh.receiveShadow = true
      mesh.visible = !this.api.interiors.current
      this.api.render.add(mesh)
      this.meshes.push(mesh)
    }
    this.api.services.get('terrain:water').setObstacles?.('boulders', obstacles)
    // Compatibility foam for the simple block-water renderer. Rounded water draws
    // its own contact slope and broken foam from this same geometry field.
    const wet: Array<{ x: number; y: number; z: number; size: number }> = []
    for (const r of rocks) {
      const gx = Math.floor(r.x)
      const gz = Math.floor(r.z)
      if (gx < 0 || gz < 0 || gx >= ground.sizeX || gz >= ground.sizeZ) continue
      const wy = ground.water[gx + gz * ground.sizeX] ?? 0
      if (wy > 0 && r.size >= 0.42) wet.push({ x: r.x, y: wy - WATER_SINK, z: r.z, size: r.size * 1.55 })
    }
    if (wet.length) {
      const fm = new T.InstancedMesh(this.foamGeo, this.foamMat, wet.length)
      q.identity()
      wet.forEach((w, i) => {
        m.compose(p.set(w.x, w.y, w.z), q, sc.setScalar(w.size))
        fm.setMatrixAt(i, m)
      })
      fm.renderOrder = 2
      fm.frustumCulled = false
      fm.visible = !this.api.interiors.current
      this.api.render.add(fm)
      this.foamMesh = fm
      this.showFoam()
    }
  }

  showFoam(): void {
    if (this.foamMesh) this.foamMesh.visible = !this.api.interiors.current && this.api.engineConfig.render.terrain.style !== 'round'
  }

  snow(amount: number): void {
    this.uniforms.uRockSnow.value = amount
  }

  setVisible(v: boolean): void {
    for (const m of this.meshes) m.visible = v
    this.showFoam()
  }

  private clear(): void {
    this.clearance.clear()
    for (const m of this.meshes) {
      m.removeFromParent()
      m.geometry.dispose()
    }
    this.meshes = []
    if (this.foamMesh) {
      this.foamMesh.removeFromParent()
      this.foamMesh.dispose()
      this.foamMesh = null
    }
  }
}
