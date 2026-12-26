/**
 * What a room will be drawn with, made ready while one is still outside. How many lamps shine is part of every lit
 * material's program: on the island there are none, in a room as many as `render.lamps.lights`, so all a room shows
 * needs programs of its own, and at the first visit they were linked behind the curtain. Here they are asked for one
 * at a time, some frames apart, as if the lamps were on; the driver links them by itself meanwhile, and they stay.
 */
import { InstancedMesh, type Camera, type Material, type Mesh, type Object3D, type Scene, type WebGLRenderer } from 'three'
import type { ModelSpec } from '../types'
import { createLogger } from '../util/log'
import { Parade } from './Parade'
import { keepPrograms } from './programs'

const log = createLogger('rehearsal')

/** Pictures between two of them. */
const APART = 5

export interface Stage {
  renderer: WebGLRenderer
  scene: Scene
  camera(): Camera
  /** Runs `draw` with the lamps of a room on, and with what the scene is drawn into set. */
  indoors(draw: () => void): void
  /** One is on the island and it is being drawn: else there is no time for it. */
  idle(): boolean
  /** The meshes a thing of this look is drawn by among its likes (they join as they load). */
  batched(spec: ModelSpec): Object3D[]
  /** All models asked for have loaded. */
  loaded(): Promise<void>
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
  /** What stands on the island is drawn once before it is come to. */
  readonly parade: Parade

  constructor(private stage: Stage) {
    this.parade = new Parade(stage.renderer, stage.scene)
  }

  /** `roots`: what the room is made of, not in the scene; `specs`: what will stand in it. Done when all are asked for; false: it was broken off. */
  async run(roots: readonly Object3D[], specs: readonly ModelSpec[]): Promise<boolean> {
    const turn = ++this.turn
    const s = this.stage
    for (const spec of specs) s.batched(spec)
    await s.loaded()
    // (with what is there in any place: sparks, soft shadows, the colours behind a room)
    const everywhere = s.scene.children.filter((o) => o.userData.everywhere)
    const kinds = kindsOf([...everywhere, ...roots, ...specs.flatMap((spec) => s.batched(spec))])
    for (const mesh of kinds) {
      do {
        for (let n = 0; n < APART; n++) await new Promise((done) => requestAnimationFrame(done))
        if (turn !== this.turn) return false
      } while (!s.idle())
      // (its children have their own turn)
      const alone = { traverse: (fn: (o: Object3D) => void) => fn(mesh), traverseVisible: () => {} } as unknown as Object3D
      try {
        s.indoors(() => s.renderer.compile(alone, s.camera(), s.scene))
        keepPrograms(s.renderer)
      } catch (e) {
        log.warn('a room:', e) // (it is compiled when first drawn then)
      }
    }
    return true
  }
}
