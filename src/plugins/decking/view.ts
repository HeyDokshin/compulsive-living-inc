/** Boards as they are drawn: a piece of carpentry (`@shared/decking`) as meshes, one per wood that is dyed and one for all that is not. */
import { FinishMaterials, type Finish, type PluginApi } from '@sdk'
import { layDecking, type DeckAt } from '@shared/decking'
import { deckMesh, deckShade, deckSnow, UNIT, type MeshArrays } from '@shared/deckingMesh'
import type { Config } from './config'

type THREE = PluginApi['render']['three']
type Group = InstanceType<THREE['Group']>
type Material = InstanceType<THREE['Material']>
type Mesh = InstanceType<THREE['Mesh']>
type Geometry = NonNullable<ConstructorParameters<THREE['Mesh']>[0]>

/** What boards of a look are made of. */
export interface Wood {
  color: string
  /** Side by side in a cell. */
  boards: number
  finish?: Finish
}
export interface Laid {
  at: DeckAt
  /** The cells to draw, from (x0, z0) up to (x1, z1). */
  x0: number
  z0: number
  x1: number
  z1: number
  wood(look: string): Wood
  /** How high the boards' tops lie over their blocks', and how deep their beams are (by default as on the ground). */
  top?: number
  drop?: number
  /** Do they throw a shade on the ground at this height here? Not given: there is no ground under them. */
  ground?(x: number, z: number, y: number): boolean
}

/** The picture of the grain (texels across two blocks). */
const GRAIN = 512
/** This much over the ground lies the shade on it. */
const OVER = 0.012
/** Snow in the gaps comes up from so far below (blocks), and is there whole at this much of a full cover. */
const RISE = 0.06
const FULL = 0.25

export class DeckingView {
  private readonly T: THREE
  private readonly finishes = new FinishMaterials()
  private readonly wood: InstanceType<THREE['MeshLambertMaterial']>
  private readonly shade: Material
  private readonly snow: Material
  private readonly edge = { value: 0 }
  /** The snow in the gaps of all that is drawn. */
  private readonly sheets = new Set<Mesh>()
  private lies = 0

  constructor(
    private readonly api: PluginApi,
    private readonly cfg: Config,
  ) {
    const T = (this.T = api.render.three)
    const wood = new T.MeshLambertMaterial({ vertexColors: true })
    // swept, but for a rim along the edges with nothing beyond them
    wood.defines = { SNOW_STAYS: 'snowAtEdges()' }
    wood.onBeforeCompile = (shader) => {
      shader.uniforms.uSnowEdge = this.edge
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 rim;\nvarying vec4 vRim;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRim = rim;')
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_pars_fragment>',
        `#include <map_pars_fragment>
        varying vec4 vRim;
        uniform float uSnowEdge;
        float snowAtEdges() {
          float d = min(min(vRim.x, vRim.y), min(vRim.z, vRim.w));
          float torn = 0.6 + 0.4 * sin(vMapUv.x * 23.0 + vMapUv.y * 31.0) * sin(vMapUv.x * 11.0 - vMapUv.y * 47.0);
          return 1.0 - smoothstep(0.35, 1.0, d / max(uSnowEdge * torn, 1e-3));
        }`,
      )
    }
    wood.customProgramCacheKey = () => 'decking'
    this.wood = api.render.stylize(wood, { weather: true })
    this.shade = api.render.stylize(
      new T.MeshBasicMaterial({
        color: '#1c120a',
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    )
    this.snow = api.render.stylize(new T.MeshLambertMaterial({ color: '#d6e4f2' }))
    this.tune()
  }

  /** The settings the materials read. */
  tune(): void {
    this.edge.value = this.cfg.snowEdge
  }

  /** How much snow lies on the island (0…1): it comes up in the gaps. */
  cover(snow: number): void {
    this.lies = snow
    for (const m of this.sheets) this.lay(m)
  }
  private lay(m: Mesh): void {
    m.visible = this.lies > 0
    m.position.y = -RISE * (1 - Math.min(1, this.lies / FULL))
  }

  /** What is laid, as one object; it frees itself (`userData.dispose`). */
  build(d: Laid): Group {
    const { T, cfg } = this
    // (here and not when the plugin starts: its content comes after it)
    this.wood.map = this.api.render.material('decking:grain', GRAIN)
    const group: Group = new T.Group()
    const { x0, z0, x1, z1, at } = d
    const woods = new Map<string, Wood>()
    const wood = (look: string) => {
      let w = woods.get(look)
      if (!w) woods.set(look, (w = d.wood(look)))
      return w
    }
    const colors = new Map<string, [number, number, number]>()
    const color = (look: string) => {
      let c = colors.get(look)
      if (!c) colors.set(look, (c = new T.Color(wood(look).color).multiplyScalar(cfg.bright).toArray() as [number, number, number]))
      return c
    }
    const sizes = { ...cfg, top: d.top ?? cfg.top, drop: d.drop ?? cfg.drop }
    const all = layDecking(at, x0, z0, x1, z1, sizes, (look) => wood(look).boards)
    const looks = new Set([...all.boards, ...all.beams].map((b) => b.look))
    /** Undyed woods are one mesh; of the dyed each its own. */
    const sets = new Map<Material, Set<string>>()
    for (const look of looks) {
      const material = this.finishes.get(this.wood, wood(look).finish)
      sets.set(material, (sets.get(material) ?? new Set()).add(look))
    }
    const geometries: Geometry[] = []
    const put = (geometry: Geometry, material: Material) => {
      geometries.push(geometry)
      const mesh = new T.Mesh(geometry, material)
      mesh.receiveShadow = true
      group.add(mesh)
      return mesh
    }
    for (const [material, mine] of sets) {
      const part = { boards: all.boards.filter((b) => mine.has(b.look)), beams: all.beams.filter((b) => mine.has(b.look)) }
      put(this.geometry(deckMesh(part, x0, z0, sizes, cfg, color)), material)
    }
    if (d.ground && cfg.shade > 0) {
      const s = deckShade(at, x0, z0, x1, z1, x0, z0, cfg.shade, cfg.shadeOut, OVER, d.ground)
      const g: Geometry = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(s.position, 3))
      g.setAttribute('color', new T.Float32BufferAttribute(s.color, 4))
      g.setIndex(s.index)
      put(g, this.shade).receiveShadow = false
    }
    let sheet: Mesh | undefined
    if (d.ground) {
      const s = deckSnow(at, x0, z0, x1, z1, x0, z0, sizes.top - cfg.snowSunk, cfg.gap)
      const g: Geometry = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(s.position, 3))
      g.setAttribute(
        'normal',
        new T.Float32BufferAttribute(
          s.position.map((_, i) => (i % 3 === 1 ? 1 : 0)),
          3,
        ),
      )
      g.setIndex(s.index)
      sheet = put(g, this.snow)
      this.sheets.add(sheet)
    }
    group.position.set(x0, 0, z0)
    for (const m of group.children) m.scale.setScalar(1 / UNIT)
    if (sheet) this.lay(sheet)
    group.userData.dispose = () => {
      if (sheet) this.sheets.delete(sheet)
      for (const g of geometries) g.dispose()
    }
    return group
  }

  private geometry(m: MeshArrays): Geometry {
    const { T } = this
    const g: Geometry = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(m.position, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(m.normal, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(m.color, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(m.uv, 2))
    g.setAttribute('rim', new T.Float32BufferAttribute(m.rim, 4))
    g.setIndex(m.index)
    return g
  }

  dispose(): void {
    this.finishes.clear()
    for (const m of [this.wood, this.shade, this.snow]) m.dispose()
  }
}
