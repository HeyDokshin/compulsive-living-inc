import type { ModelDef } from './defs'
import type { VoxelModel } from './voxelModel'

/** Places marked on a model (its lamps, its chimney tops), worked out once for each model when it has loaded. */
export class ModelSpots<T> {
  private readonly known = new Map<string, readonly T[]>()

  constructor(
    private readonly has: (def: ModelDef) => boolean,
    private readonly make: (def: ModelDef, model: VoxelModel) => T[],
  ) {}

  /** None while the model loads. */
  of(id: string, def: ModelDef | undefined, model: VoxelModel | null | undefined): readonly T[] {
    const was = this.known.get(id)
    if (was) return was
    if (def && this.has(def) && !model) return []
    const got = def && model && this.has(def) ? this.make(def, model) : []
    this.known.set(id, got)
    return got
  }

  clear(): void {
    this.known.clear()
  }
}
