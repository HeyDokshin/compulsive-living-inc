import type { Entity } from '../types'

interface Offset {
  x: number
  y: number
  z: number
  roll: number
  tall: number
  size: number
  wasX: number
  wasY: number
  wasZ: number
  wasRoll: number
  wasTall: number
  wasSize: number
  /** Set by a frame, not by a tick: already where it should be. */
  live: boolean
  /** Put back by a tick: it still has the way home to be drawn. */
  ending: boolean
}

/** Things drawn away from where they are (a fruit on its way down), turned over or squashed; mixed between ticks like the things themselves. */
export class EntityOffsets {
  private all = new Map<Entity, Offset>()
  private inTick = false
  /** What `read` found. */
  x = 0
  y = 0
  z = 0
  roll = 0
  tall = 1
  size = 1

  /** A tick begins: what was set last is where the way to the next starts. */
  tickBegins(): void {
    this.inTick = true
    for (const [e, o] of this.all) {
      if (o.ending) {
        this.all.delete(e)
        continue
      }
      o.wasX = o.x
      o.wasY = o.y
      o.wasZ = o.z
      o.wasRoll = o.roll
      o.wasTall = o.tall
      o.wasSize = o.size
    }
  }

  tickEnds(): void {
    this.inTick = false
  }

  /** `x` null puts it back. */
  set(e: Entity, x: number | null, y = 0, z = 0, roll = 0, tall = 1, size = 1): void {
    const o = this.all.get(e)
    if (x === null) {
      if (!o) return
      if (!this.inTick || o.live) return void this.all.delete(e)
      o.x = o.y = o.z = o.roll = 0
      o.tall = o.size = 1
      o.ending = true
      return
    }
    const live = !this.inTick
    if (o) {
      o.x = x
      o.y = y
      o.z = z
      o.roll = roll
      o.tall = tall
      o.size = size
      o.live = live
      o.ending = false
    } else this.all.set(e, { x, y, z, roll, tall, size, wasX: 0, wasY: 0, wasZ: 0, wasRoll: 0, wasTall: 1, wasSize: 1, live, ending: false })
  }

  has(e: Entity): boolean {
    return this.all.has(e)
  }

  /** Is it drawn elsewhere now? Then `x`, `y`, `z`, `roll`, `tall` and `size` say how. */
  read(e: Entity, alpha: number): boolean {
    const o = this.all.get(e)
    if (!o) return false
    const a = o.live ? 1 : alpha
    this.x = o.wasX + (o.x - o.wasX) * a
    this.y = o.wasY + (o.y - o.wasY) * a
    this.z = o.wasZ + (o.z - o.wasZ) * a
    this.roll = o.wasRoll + (o.roll - o.wasRoll) * a
    this.tall = o.wasTall + (o.tall - o.wasTall) * a
    this.size = o.wasSize + (o.size - o.wasSize) * a
    return true
  }

  forget(e: Entity): void {
    this.all.delete(e)
  }
}

/** How much wider something gets as it gets this much taller (its bulk stays the same). */
export const widthAt = (tall: number): number => 1 / Math.sqrt(Math.max(0.05, tall))
