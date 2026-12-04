/**
 * Boulders along the banks of the sea, rivers and ponds and at the foot of high cliffs: sculpted
 * stones in a handful of shapes, drawn instanced, snow-capped in winter. Purely cosmetic — they
 * stand in the water or against a cliff face, never where one walks.
 *
 * Nothing is saved: the rocks follow from the world itself (`place.ts`, a hash per cell and the
 * seed), so the same island always has the same rocks and edits move only the ones beside them.
 */
import { definePlugin, z, type PluginApi } from '@sdk'
import { placeBoulders, type Ground, type RockSite } from './place'
import { rockShape } from './rockShape'

const Config = z.object({
  /** Chance of a rock per bank side: under a raised bank, along a level grassy shore, on a beach. */
  raisedBank: z.number().min(0).max(1).default(0.62).meta({ label: 'raised bank', step: 0.01 }),
  shore: z.number().min(0).max(1).default(0.42).meta({ step: 0.01 }),
  beach: z.number().min(0).max(1).default(0.06).meta({ step: 0.01 }),
  /** At the foot of cliffs at least `cliffHeight` blocks high (too high to climb). */
  cliff: z.number().min(0).max(1).default(0.55).meta({ step: 0.01 }),
  cliffHeight: z.number().int().min(2).max(8).default(2).meta({ label: 'cliff height', step: 1 }),
  /** Blocks across, under a raised bank; level shores and beaches get a share of it. */
  size: z.number().min(0.2).max(3).default(1.15).meta({ step: 0.05 }),
  shoreScale: z.number().min(0.1).max(1).default(0.85).meta({ label: 'shore scale', step: 0.05 }),
  beachScale: z.number().min(0.1).max(1).default(0.4).meta({ label: 'beach scale', step: 0.05 }),
  sizeJitter: z.number().min(0).max(1).default(0.3).meta({ label: 'size jitter', step: 0.05 }),
  companion: z.number().min(0).max(1).default(0.35).meta({ step: 0.05 }),
  clusterScale: z.number().min(0.01).max(1).default(0.12).meta({ label: 'cluster scale', step: 0.01 }),
  clustering: z.number().min(0).max(1).default(0.7).meta({ step: 0.05 }),
  /** Stone shapes, and how each is made. */
  shapes: z.number().int().min(1).max(8).default(5).meta({ step: 1 }),
  detail: z.number().int().min(1).max(4).default(2).meta({ step: 1 }),
  lumps: z.number().min(0).max(1).default(0.45).meta({ step: 0.05 }),
  chips: z.number().int().min(0).max(12).default(7).meta({ step: 1 }),
  squat: z.number().min(0.3).max(1.2).default(0.95).meta({ step: 0.02 }),
  /** Colours: stone in dents and in the light, moss on top; how much each rock's shade varies. */
  dark: z.string().default('#5f6266').meta({ color: true }),
  light: z.string().default('#b0b2b1').meta({ color: true }),
  moss: z.string().default('#93a865').meta({ color: true }),
  mossAmount: z.number().min(0).max(1).default(0.35).meta({ label: 'moss', step: 0.05 }),
  toneJitter: z.number().min(0).max(0.5).default(0.12).meta({ label: 'tone jitter', step: 0.01 }),
  /** Top blocks that make a beach. */
  beachBlocks: z.string().default('core:sand'),
  castShadow: z.boolean().default(true),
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
    let rocks: RockSite[] = []
    let dirty = true
    const rebuild = () => {
      dirty = false
      rocks = placeBoulders(readGround(api, cfg), api.world.seed, cfg, rocks)
      view.build(rocks)
    }
    api.systems.add({
      id: 'rebuild',
      outdoors: true, // the island's rocks: worked out when one is on the island
      phase: 'render',
      run: () => {
        if (dirty) rebuild()
      },
    })
    const soon = () => void (dirty = true)
    api.events.on('world:generated', soon)
    api.events.on('session:started', soon)
    api.events.on('world:blockChanged', soon)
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
type Geometry = NonNullable<ConstructorParameters<THREE['InstancedMesh']>[0]>

class BouldersView {
  private meshes: InstancedMesh[] = []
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
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRockUp;\nvarying vec3 vRockPos;').replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
          vRockPos = position;
          {
            vec3 wn = normal;
            #ifdef USE_INSTANCING
              wn = mat3(instanceMatrix) * wn;
            #endif
            vRockUp = normalize(mat3(modelMatrix) * wn).y;
          }`,
      )
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vRockUp;\nvarying vec3 vRockPos;\nuniform float uRockSnow;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        {
          // grain: specks and pits of the stone, larger and smaller
          vec3 q = floor(vRockPos * 28.0);
          float g = fract(sin(dot(q, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          vec3 q2 = floor(vRockPos * 9.0);
          float g2 = fract(sin(dot(q2, vec3(39.346, 11.135, 83.155))) * 43758.5453);
          diffuseColor.rgb *= 0.9 + 0.12 * g + 0.08 * g2;
        }
        if (uRockSnow > 0.0) {
          // a cap of snow on what faces up, growing down the sides as it deepens
          float cap = smoothstep(0.75 - uRockSnow * 0.45, 0.95 - uRockSnow * 0.45, vRockUp);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 1.0), cap);
        }`,
        )
    }
    mat.customProgramCacheKey = () => 'boulders'
    this.material = api.render.stylize(mat)
    this.reshape()
    api.onDispose(() => {
      this.clear()
      for (const g of this.geometries) g.dispose()
      this.material.dispose()
    })
  }

  /** Make the stone shapes again (their settings changed). */
  reshape(): void {
    for (const g of this.geometries) g.dispose()
    const T = this.T
    const dark = new T.Color(this.cfg.dark)
    const light = new T.Color(this.cfg.light)
    const moss = new T.Color(this.cfg.moss)
    const c = new T.Color()
    this.geometries = []
    for (let s = 0; s < this.cfg.shapes; s++) {
      const m = rockShape(s, { detail: this.cfg.detail, lumps: this.cfg.lumps, chips: this.cfg.chips, squat: this.cfg.squat })
      const color = new Float32Array(m.shade.length * 3)
      for (let v = 0; v < m.shade.length; v++) {
        c.copy(dark).lerp(light, m.shade[v]!)
        // moss on the tops, in patches
        const up = m.normal[v * 3 + 1]!
        const patchy = Math.sin(m.position[v * 3]! * 9.1 + s) * Math.sin(m.position[v * 3 + 2]! * 7.3 - s) * 0.5 + 0.5
        const k = Math.max(0, (up - 0.55) / 0.45) * patchy * this.cfg.mossAmount
        c.lerp(moss, k)
        color[v * 3] = c.r
        color[v * 3 + 1] = c.g
        color[v * 3 + 2] = c.b
      }
      const g: Geometry = new T.BufferGeometry()
      g.setAttribute('position', new T.BufferAttribute(m.position, 3))
      g.setAttribute('normal', new T.BufferAttribute(m.normal, 3))
      g.setAttribute('color', new T.BufferAttribute(color, 3))
      g.setIndex(new T.BufferAttribute(m.index, 1))
      this.geometries.push(g)
    }
  }

  build(rocks: RockSite[]): void {
    this.clear()
    const T = this.T
    const m = new T.Matrix4()
    const q = new T.Quaternion()
    const e = new T.Euler()
    const p = new T.Vector3()
    const sc = new T.Vector3()
    const tone = new T.Color()
    for (let s = 0; s < this.geometries.length; s++) {
      const mine = rocks.filter((r) => r.shape === s)
      if (!mine.length) continue
      const mesh = new T.InstancedMesh(this.geometries[s]!, this.material, mine.length)
      mine.forEach((r, i) => {
        q.setFromEuler(e.set(r.tiltX, r.rotY, r.tiltZ))
        m.compose(p.set(r.x, r.y, r.z), q, sc.setScalar(r.size))
        mesh.setMatrixAt(i, m)
        const k = 1 + (r.tone - 0.5) * 2 * this.cfg.toneJitter
        mesh.setColorAt(i, tone.setRGB(k, k, k))
      })
      mesh.castShadow = this.cfg.castShadow
      mesh.receiveShadow = true
      mesh.frustumCulled = false
      mesh.visible = !this.api.interiors.current
      this.api.render.add(mesh)
      this.meshes.push(mesh)
    }
  }

  snow(amount: number): void {
    this.uniforms.uRockSnow.value = amount
  }

  setVisible(v: boolean): void {
    for (const m of this.meshes) m.visible = v
  }

  private clear(): void {
    for (const m of this.meshes) {
      m.removeFromParent()
      m.dispose()
    }
    this.meshes = []
  }
}
