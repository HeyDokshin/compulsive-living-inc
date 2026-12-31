/** The clips of a body that has another's head on it: the hands of its moves come to that head, wider or higher than its own. */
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

/** The clips `t`'s body has under the head `id` of `from` (kept with the body's file). `place`: as in `roomUnder`. */
export function clipsUnder(t: Template, id: string, from: Template, place: Matrix4): Map<string, AnimationClip> {
  const { fitted } = t
  if (!fitted || !from.fitted) return t.clips
  let clips = fitted.under.get(id)
  if (!clips) {
    const room: Headroom = roomUnder(fitted.room, from.fitted.room, place)
    fitted.under.set(id, (clips = new Remade(t.clips, fitted.moves, (name) => fitted.make(name, room))))
  }
  return clips
}
