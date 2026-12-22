import { mulberry32 } from './random'

/** A plugin's chances on the island: a number in [0, 1) when called, and the usual ways of asking. */
export interface IslandRandom {
  (): number
  /** One of the list (undefined of an empty one). */
  pick<T>(list: readonly T[]): T | undefined
  /** True `p` of the time. */
  chance(p: number): boolean
  /** A number from `min` up to (not including) `max`. */
  range(min: number, max: number): number
  /** A whole number from 0 up to (not including) `n`. */
  int(n: number): number
}

/** The usual ways of asking, over a row of numbers in [0, 1). */
export function islandRandom(next: () => number): IslandRandom {
  return Object.assign(() => next(), {
    pick: <T>(list: readonly T[]): T | undefined => (list.length ? list[Math.floor(next() * list.length)] : undefined),
    chance: (p: number) => next() < p,
    range: (min: number, max: number) => min + next() * (max - min),
    int: (n: number) => Math.floor(next() * n),
  })
}

/** What a save keeps of the streams: where each one has got to. */
export interface SavedRandom {
  streams: Record<string, number>
}

function seedOf(seed: number, name: string): number {
  let h = seed >>> 0
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193) >>> 0
  // (one turn of a well-mixed row, so that near seeds and near names start far apart)
  return Math.floor(mulberry32(h)() * 4294967296) >>> 0
}

/**
 * What happens by chance on an island: each plugin has a row of numbers of its own, begun from the island's seed and
 * the plugin's name, and saved with the island. The same island lived the same way goes the same way, in a test
 * as in the game; one plugin asking more often does not move another's row. What only decorates a frame (sparks,
 * a bird's turn) is not this: it would wear the row by how fast the screen is.
 */
export class RandomStreams {
  private seed = 0
  private readonly at = new Map<string, number>()
  private readonly made = new Map<string, IslandRandom>()

  /** A new island: every row starts again from its seed. */
  reset(seed: number): void {
    this.seed = seed >>> 0
    this.at.clear()
  }

  /** The row of `name` (a plugin's id): the same object every time. */
  stream(name: string): IslandRandom {
    let r = this.made.get(name)
    if (r) return r
    const next = (): number => {
      // (the row of `seededRandom`, kept here so that it can be saved)
      const s = (Math.imul(this.at.get(name) ?? seedOf(this.seed, name), 1664525) + 1013904223) >>> 0
      this.at.set(name, s)
      return s / 4294967296
    }
    r = islandRandom(next)
    this.made.set(name, r)
    return r
  }

  save(): SavedRandom {
    return { streams: Object.fromEntries(this.at) }
  }

  load(d: SavedRandom): void {
    this.at.clear()
    for (const [name, s] of Object.entries(d?.streams ?? {})) if (Number.isFinite(s)) this.at.set(name, s >>> 0)
  }
}

/** The rows as a part of every save. */
export const randomSaver = (streams: RandomStreams) => ({
  version: 1,
  save: () => streams.save(),
  load: (d: unknown) => streams.load(d as SavedRandom),
})
