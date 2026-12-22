import type { Query } from 'miniplex'
import type { Dispose } from '../../util/disposables'

/**
 * Entities that have a set of components: a view the engine keeps up to date as entities come, go and change.
 * Iterate it as often as needed (it is safe to despawn what the loop is on); keep it in a variable on hot paths.
 */
export interface EntityQuery<E> extends Iterable<E> {
  readonly size: number
  /** Any one of them (undefined when there are none). */
  readonly first: E | undefined
  /** Called when an entity comes to have all the components. Stops with the plugin, or when the result is called. */
  onAdded(fn: (entity: E) => void): Dispose
  /** Called when an entity is about to stop having them (despawned, or a component taken away). */
  onRemoved(fn: (entity: E) => void): Dispose
}

/** What a query holds: `EntityOf<typeof trees>`. */
export type EntityOf<Q> = Q extends EntityQuery<infer E> ? E : never

/** A plugin's view of an engine query: the same entities, with subscriptions that end with the plugin. */
export class QueryView<E> implements EntityQuery<E> {
  constructor(
    private query: Query<E>,
    private track: <T extends () => void>(fn: T) => T,
  ) {}

  get size(): number {
    return this.query.size
  }
  get first(): E | undefined {
    return this.query.first
  }
  [Symbol.iterator](): Iterator<E> {
    return this.query[Symbol.iterator]()
  }
  onAdded(fn: (entity: E) => void): Dispose {
    return this.track(this.query.onEntityAdded.subscribe(fn))
  }
  onRemoved(fn: (entity: E) => void): Dispose {
    return this.track(this.query.onEntityRemoved.subscribe(fn))
  }
}
