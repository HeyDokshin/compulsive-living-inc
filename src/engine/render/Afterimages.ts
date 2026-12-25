import type { ModelSpec } from '../types'
import type { ModelBatches, PartTilt } from './Batches'

/** What is still drawn of something that is gone (a felled tree going over): only a picture, nothing of it is saved. */
export interface Afterimage {
  /** Its lean round x and z of its own frame (radians), how far it is raised (blocks), and what is left of its size. */
  tiltX: number
  tiltZ: number
  rise: number
  size: number
  end(): void
}

interface Shown extends Afterimage {
  spec: ModelSpec
  x: number
  y: number
  z: number
  rotY: number
  tilt: PartTilt
}

/** Pictures of `instanced` things that have left the island, drawn in the same batches as those that stand. */
export class Afterimages {
  private shown = new Set<Shown>()

  constructor(private batches: ModelBatches) {}

  /** `part`: the part of its rig that leans. */
  add(spec: ModelSpec, part: string, at: { x: number; y: number; z: number; rotY: number }): Afterimage {
    const image: Shown = {
      spec,
      ...{ x: at.x, y: at.y, z: at.z, rotY: at.rotY },
      ...{ tiltX: 0, tiltZ: 0, rise: 0, size: 1 },
      tilt: { part, x: 0, z: 0 },
      end: () => void this.shown.delete(image),
    }
    this.shown.add(image)
    return image
  }

  /** Between the batches' `begin` and `end`. */
  place(lift: (x: number, z: number) => number, near: (x: number, z: number) => boolean): void {
    for (const i of this.shown) {
      if (i.size <= 0) continue
      i.tilt.x = i.tiltX
      i.tilt.z = i.tiltZ
      this.batches.place(i.spec, i.x, i.y + i.rise + lift(i.x, i.z), i.z, i.rotY, i.tilt, false, 0, near(i.x, i.z), i.size)
    }
  }

  clear(): void {
    this.shown.clear()
  }
}
