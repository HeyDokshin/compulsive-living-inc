/**
 * What a room will be drawn with, made ready while one is still outside. How many lamps shine is part of every lit
 * material's program: on the island there are none, in a room as many as `render.lamps.lights`, so all a room shows
 * needs programs of its own, and at the first visit they were linked behind the curtain. Here they are asked for one
 * at a time, some frames apart, as if the lamps were on; the driver links them by itself meanwhile, and they stay.
 * While an island loads there is nobody to disturb: then all at once, and each thing is drawn once as well, of no size: a
 * linked program is not all, the graphics card makes its own out of it at the first draw.
 */
import {
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  SkinnedMesh,
  type Camera,
  type Material,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from 'three'
import type { ModelSpec } from '../types'
import { createLogger } from '../util/log'
import { keepPrograms } from './programs'

const log = createLogger('rehearsal')

/** The layer what is drawn beforehand is on, alone with the lights. */
export const REHEARSED = 29
/** Pictures between two of them. */
const APART = 5

export interface Stage {
  renderer: WebGLRenderer
  scene: Scene
  camera(): Camera
  /** Runs `draw` with the lamps of a room on, and with what the scene is drawn into set. */
  indoors(draw: () => void): void
  /** Draws these and nothing else. */
  draw(things: readonly Object3D[]): void
  /** One is on the island and it is being drawn: else there is no time for it. */
  idle(): boolean
  /** The meshes a thing of this look is drawn by among its likes (they join as they load). */
  batched(spec: ModelSpec): Object3D[]
  /** All models asked for have loaded. */
  loaded(): Promise<void>
}

const NOWHERE = new Matrix4().makeScale(0, 0, 0)

/** The same thing to draw, of no size. */
export function nothingOf(o: Mesh): Mesh {
  let m: Mesh
  if (o instanceof InstancedMesh) {
    const one = new InstancedMesh(o.geometry as Mesh['geometry'], o.material as Material, 1)
    one.setMatrixAt(0, NOWHERE)
    if (o.instanceColor) one.instanceColor = new InstancedBufferAttribute(new Float32Array(3), 3)
    m = one
  } else if (o instanceof SkinnedMesh) {
    const skinned = new SkinnedMesh(o.geometry as Mesh['geometry'], o.material as Material)
    skinned.bind(o.skeleton, o.bindMatrix)
    m = skinned
  } else m = new Mesh(o.geometry, o.material)
  m.scale.setScalar(0)
  m.frustumCulled = false
  m.castShadow = o.castShadow
  m.receiveShadow = o.receiveShadow
  m.customDepthMaterial = o.customDepthMaterial
  return m
}

/** One mesh of each kind of drawing there is among these: a material, on one thing or on many at once. */
export function kindsOf(roots: readonly Object3D[]): Mesh[] {
  const seen = new Set<string>()
  const out: Mesh[] = []
  for (const root of roots)
    root.traverse((o) => {
      if (!(o as Mesh).isMesh && !(o as { isSprite?: boolean }).isSprite && !(o as { isPoints?: boolean }).isPoints) return
      const m = o as Mesh<Mesh['geometry'], Material | Material[]>
      const key = `${o.type}|${[m.material].flat().map((x) => x.uuid)}|${o instanceof InstancedMesh}|${m.receiveShadow}|${Object.keys(m.geometry.attributes).sort()}`
      if (seen.has(key)) return
      seen.add(key)
      out.push(m)
    })
  return out
}

export class Rehearsal {
  /** Which rehearsal is on: a new one ends the one before. */
  private turn = 0
  /** The one that is on, or the last. */
  private latest: Promise<unknown> = Promise.resolve()
  /** An island is loading: no picture to spoil. */
  private hurry = false

  constructor(private stage: Stage) {}

  /** `roots`: what the room is made of, not in the scene; `specs`: what will stand in it. Done when all are asked for; false: it was broken off. */
  run(roots: readonly Object3D[], specs: readonly ModelSpec[]): Promise<boolean> {
    const run = this.play(roots, specs)
    this.latest = run
    return run
  }

  /** The end of loading: what has been asked for is done with now; at most so many seconds. */
  async finish(maxWait: number): Promise<void> {
    this.hurry = true
    await Promise.race([this.latest, new Promise((done) => setTimeout(done, maxWait * 1000))]).catch((e: unknown) => log.warn('at the end of loading:', e))
    this.hurry = false
  }

  private async play(roots: readonly Object3D[], specs: readonly ModelSpec[]): Promise<boolean> {
    const turn = ++this.turn
    const s = this.stage
    for (const spec of specs) s.batched(spec)
    await s.loaded()
    // (with what is there in any place: sparks, soft shadows, the colours behind a room)
    const everywhere = s.scene.children.filter((o) => o.userData.everywhere)
    const kinds = kindsOf([...everywhere, ...roots, ...specs.flatMap((spec) => s.batched(spec))])
    for (const mesh of kinds) {
      do {
        for (let n = 0; n < APART && !this.hurry; n++) await picture()
        if (turn !== this.turn) return false
      } while (!s.idle() && !this.hurry)
      // (its children have their own turn)
      const alone = { traverse: (fn: (o: Object3D) => void) => fn(mesh), traverseVisible: () => {} } as unknown as Object3D
      try {
        s.indoors(() => s.renderer.compile(alone, s.camera(), s.scene))
        keepPrograms(s.renderer)
      } catch (e) {
        log.warn('a room:', e) // (it is compiled when first drawn then)
      }
    }
    if (this.hurry) await this.draw(kinds)
    return turn === this.turn
  }

  private async draw(kinds: readonly Mesh[]): Promise<void> {
    const s = this.stage
    const linked = (m: Mesh) => {
      const { currentProgram } = s.renderer.properties.get(m.material) as { currentProgram?: { isReady(): boolean } }
      return !currentProgram || currentProgram.isReady()
    }
    while (this.hurry && !kinds.every(linked)) await picture()
    const things = kinds.filter((m) => m.isMesh && !Array.isArray(m.material)).map(nothingOf)
    try {
      s.indoors(() => s.draw(things))
    } catch (e) {
      log.warn('a room drawn beforehand:', e)
    }
    for (const m of things) if (m instanceof InstancedMesh) m.dispose()
  }
}

const picture = () => new Promise((done) => requestAnimationFrame(done))
