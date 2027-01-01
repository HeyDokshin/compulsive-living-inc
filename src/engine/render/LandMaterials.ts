import { BufferAttribute, BufferGeometry, Group, LessDepth, Mesh, type MeshLambertMaterial, type Object3D, type WebGLRenderer } from 'three'
import { draws, forPlain, forSnowAlone, Level, LEVELS, levelNow, withZeros, ZERO } from './ground/kinds'
import { TIGHT } from './ground/snow'
import type { SceneUniforms } from './SceneUniforms'
import { createTerrainMaterial } from './terrainMaterial'

/** Plain land, and all other. */
type Pair = [plain: MeshLambertMaterial, any: MeshLambertMaterial]
/** What a mesh of the land is drawn with, by the `materialIndex` of its groups: the land, and, when there is much snow, whole snow alone. */
type Worn = Pair | [...land: Pair, ...snow: Pair]
/** The groups of a mesh that only whole snow is drawn with come so much later in `Worn` than those of the same land. */
const SNOW_ALONE = 2
/** Let `geo`, whose groups say which of its land is plain, be drawn with whole snow alone too. */
export function addSnowAlone(geo: BufferGeometry): void {
  for (const { start, count, materialIndex } of [...geo.groups]) geo.addGroup(start, count, materialIndex! + SNOW_ALONE)
}
/** Who draws the land. */
export interface LandStage {
  renderer: Pick<WebGLRenderer, 'properties'>
  /** Link the programs of one thing in the background. */
  warmUp(maxWait: number, only: Object3D): Promise<void>
}

const programOf = (stage: LandStage, m: MeshLambertMaterial) => (stage.renderer.properties.get(m) as { currentProgram?: { isReady(): boolean } }).currentProgram

/** How long the programs may take to link (seconds). */
const PATIENCE = 10

/** The land's material for a level of weather, for plain land alone or for all of it; `alone`: for its whole snow and nothing else. */
export function landKind(uniforms: SceneUniforms, level: Level, plain: boolean, alone = false): MeshLambertMaterial {
  const m = createTerrainMaterial(uniforms)
  const whole = m.onBeforeCompile
  const key = m.customProgramCacheKey()
  m.onBeforeCompile = (shader, renderer) => {
    whole.call(m, shader, renderer)
    shader.vertexShader = withZeros(shader.vertexShader, ZERO[level]!)
    shader.fragmentShader = withZeros(shader.fragmentShader, ZERO[level]!)
    if (plain) shader.fragmentShader = forPlain(shader.fragmentShader)
    if (alone) shader.fragmentShader = forSnowAlone(shader.fragmentShader)
  }
  m.customProgramCacheKey = () => `${key}|land:${level}${plain ? 'p' : ''}${alone ? 's' : ''}`
  return m
}

/** Land of no size, with all the land's meshes have: what is drawn with it, the graphics card has ready. */
function speck(material: Worn): Mesh<BufferGeometry, Worn> {
  const geo = new BufferGeometry()
  for (const [name, size] of Object.entries({ position: 3, normal: 3, color: 3, color2: 3, detail: 1, wetness: 2, bank: 1, groundPair: 2 }))
    geo.setAttribute(name, new BufferAttribute(new Float32Array(3 * size), size))
  geo.setIndex(new BufferAttribute(new Uint32Array(6), 1))
  geo.addGroup(0, 3, 0)
  geo.addGroup(3, 3, 1)
  addSnowAlone(geo)
  const mesh = new Mesh(geo, material)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  mesh.visible = false
  return mesh
}

/**
 * The rounded land's materials: one pair for each level of weather (see ground/kinds.ts), and the pair in use. The meshes
 * share `now`, so another pair is put on all of them at once. A pair is taken only when its programs are linked and drawn
 * with: until then a dearer one that is ready does, so neither the first rain nor the first snow waits for a shader. The
 * dearest is made ready first, with the one the weather asks for; then the others.
 *
 * On a winter's day (`Level.Snow`) there is a second pair: whole snow alone, drawn first, and the land only where that left
 * something (its own depth keeps it out elsewhere). At night and in falling snow the whole shader draws it all, as ever.
 */
export class LandMaterials {
  private readonly pairs: Pair[]
  private readonly snow: Pair
  private readonly specks: Mesh<BufferGeometry, Worn>[]
  private readonly asked = LEVELS.map(() => false)
  private readonly ready = LEVELS.map(() => false)
  /** Has its speck been in a picture since it was shown? */
  private readonly drawn = LEVELS.map(() => false)
  /** The program each pair was last drawn with: another one there means other lights, shadows or another picture. */
  private readonly programs: unknown[] = []
  /** In the scene with the land: what is being made ready. */
  readonly rehearsal = new Group()
  /** What the land is drawn with now: always this one array. */
  readonly now: Worn
  private level: Level = Level.Full

  constructor(private readonly uniforms: SceneUniforms) {
    // (made before the others: of what is drawn in one go three takes first what was made first)
    this.snow = [landKind(uniforms, Level.Snow, true, true), landKind(uniforms, Level.Snow, false, true)]
    this.pairs = LEVELS.map((level) => [landKind(uniforms, level, true), landKind(uniforms, level, false)])
    for (const m of this.pairs[Level.Snow]!) m.depthFunc = LessDepth
    this.now = [...this.pairs[Level.Full]!]
    this.specks = this.pairs.map((pair, level) => speck(level === Level.Snow ? [...pair, ...this.snow] : pair))
    this.specks.forEach((s, level) => (s.onAfterRender = () => void (this.drawn[level] = true)))
    this.rehearsal.name = 'land-rehearsal'
  }

  /** Before a frame, when the weather and the lamps are set. */
  choose(stage: LandStage): void {
    const need = levelNow(this.uniforms.terrain, this.uniforms.weather)
    const drawn = programOf(stage, this.now[1])
    // (a room has land of the same materials, but the island and what is made ready with it are not drawn there)
    const shown = !!this.rehearsal.parent?.visible
    if (drawn && drawn !== this.programs[this.level]) {
      this.programs[this.level] = drawn
      this.asked.fill(false)
      this.ready.fill(false)
    } else if (drawn && shown) {
      this.ask(stage, need)
      this.ask(stage, Level.Full)
      // (nobody waits for the others: they come next, while the title is still up)
      if (this.ready[need] && this.ready[Level.Full]) for (const level of LEVELS) this.ask(stage, level)
    }
    if (shown) this.rehearse(stage)
    const level = this.best(need) ?? (draws(this.level, need) ? this.level : Level.Full)
    this.use(level, level === Level.Snow && this.uniforms.snow.uSnow.value > TIGHT)
  }

  private ask(stage: LandStage, level: Level): void {
    if (this.asked[level]) return
    this.asked[level] = true
    const speck = this.specks[level]!
    this.rehearsal.add(speck)
    void stage.warmUp(PATIENCE, speck)
  }

  /** The cheapest that will do, of those that are ready. */
  private best(need: Level): Level | null {
    for (const level of LEVELS) if (draws(level, need) && this.ready[level]) return level
    return null
  }

  private linked(stage: LandStage, m: MeshLambertMaterial): boolean {
    return !!programOf(stage, m)?.isReady()
  }

  /** Draw with what has been linked: one of them a frame. */
  private rehearse(stage: LandStage): void {
    let turn = true
    for (const level of LEVELS) {
      const speck = this.specks[level]!
      if (!this.asked[level] || this.ready[level]) {
        speck.visible = false
        continue
      }
      const [, any] = this.pairs[level]!
      // (a frame may be held back and draw nothing: it stays till it has been in a picture)
      if (speck.visible && this.drawn[level]) {
        speck.visible = false
        this.ready[level] = true
        this.programs[level] = programOf(stage, any)
      } else {
        speck.visible = turn && speck.material.every((m) => this.linked(stage, m))
        this.drawn[level] = false
        if (speck.visible) turn = false
      }
    }
  }

  /** `twice`: whole snow alone first. (Groups that ask for a material the list does not have are not drawn.) */
  private use(level: Level, twice: boolean): void {
    if (level === this.level && twice === this.now.length > SNOW_ALONE) return
    this.level = level
    const { now, snow } = this
    now[0] = this.pairs[level]![0]
    now[1] = this.pairs[level]![1]
    now.length = SNOW_ALONE
    if (twice) (now as MeshLambertMaterial[]).push(snow[0], snow[1])
  }

  dispose(): void {
    this.rehearsal.removeFromParent()
    for (const s of this.specks) s.geometry.dispose()
    for (const m of [...this.pairs.flat(), ...this.snow]) m.dispose()
  }
}
