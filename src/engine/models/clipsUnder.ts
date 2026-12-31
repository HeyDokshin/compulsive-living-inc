/** The clips of a body that has another's head on it, or a larger one than its file: the hands of its moves come to that head. */
import type { AnimationClip, Matrix4 } from 'three'
import { roomUnder, type Headroom } from './headroom'
import type { Template } from './skinnedTypes'

/** Clips of which a few are made anew, each as it is first asked for: that takes a few milliseconds, and most are never played. */
class Remade extends Map<string, AnimationClip> {
  private readonly left: Set<string>

  constructor(
    own: ReadonlyMap<string, AnimationClip>,
    names: Iterable<string>,
    private readonly make: (name: string) => AnimationClip,
  ) {
    super(own)
    this.left = new Set(names)
  }

  override get(name: string): AnimationClip | undefined {
    if (this.left?.delete(name)) this.set(name, this.make(name))
    return super.get(name)
  }
}

/** The clips `t`'s body has under the head `id` of `from`, `large` times its size (kept with the body's file). `place`: as in `roomUnder`. */
export function clipsUnder(t: Template, id: string, from: Template, place: Matrix4, large: number): Map<string, AnimationClip> {
  const { fitted } = t
  if (!fitted || !from.fitted || (from === t && large === 1)) return t.clips
  const key = `${id}|${large}`
  let clips = fitted.under.get(key)
  if (!clips) {
    const room: Headroom = roomUnder(fitted.room, from.fitted.room, place, large)
    fitted.under.set(key, (clips = new Remade(t.clips, fitted.moves, (name) => fitted.make(name, room))))
  }
  return clips
}
