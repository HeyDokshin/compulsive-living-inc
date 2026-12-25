import type { LoopHandle, LoopOptions, NoteOptions, PlayOptions } from '../../audio/Audio'
import type { BurstOptions } from '../../fx/Particles'
import type { ApiContext } from './context'

/** Sounds and particles. */
export interface MediaApi {
  /** Sounds from the `sounds` registry (synthesized or files). `at` makes it quieter far from the camera. */
  audio: {
    play(id: string, opts?: PlayOptions): void
    /** One synthesized note (default bus: music). Generative music schedules these ahead with `at`. */
    note(n: NoteOptions): void
    /** A continuous sound (surf, wind…), silent until `setGain`. Null until the player first clicks/presses a key. */
    loop(o?: LoopOptions): LoopHandle | null
    /** Audio is unlocked (browsers require a first user gesture). */
    readonly ready: boolean
    /** Audio clock in seconds. */
    readonly time: number
  }

  /** Particle bursts from the `particles` registry. */
  fx: {
    burst(id: string, at: { x: number; y: number; z: number }, opts?: BurstOptions): void
  }
}

export function createMediaApi(ctx: ApiContext): MediaApi {
  const { game, track } = ctx
  return {
    audio: {
      play: (id, opts) => game.audio.play(id, opts),
      note: (n) => game.audio.note(n),
      loop: (o) => {
        const h = game.audio.loop(o)
        if (h) h.stop = track(h.stop)
        return h
      },
      get ready() {
        return game.audio.ready
      },
      get time() {
        return game.audio.time
      },
    },
    fx: {
      burst: (id, at, opts) => game.particles.burst(id, at, opts),
    },
  }
}
