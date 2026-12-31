/** How the moves played once share the body with what it does all the time: the whole of it, or its upper part alone while the legs go on. */
import type { AnimationAction, Object3D } from 'three'
import { smooth } from './motion'
import { UpperShot } from './upperMoves'

/** A move asked of a body whose file is still on its way is made if that comes within so many seconds: later it would answer nothing. */
export const WAITS_FOR_BODY = 2.5

/** A clip in the mix: how much of it there is now and how much there should be. */
export interface Track {
  action: AnimationAction
  weight: number
  target: number
  /** Of a move played once, this frame: how much of the legs and how much of the upper body it has. */
  legs: number
  top: number
  /** …and it on the upper body alone, for what the mixer gives that too little of. */
  upper?: UpperShot
}

/**
 * Deals out what the one-shots have of the body (`cover`, of `over` in all) while it walks by `going` (0…1): of the legs an
 * upper one has only what the walk leaves. The mixer gives them so much of the whole body. Returns how much of the legs they have.
 */
export function deal(shots: readonly Track[], uppers: ReadonlySet<string> | undefined, over: number, cover: number, going: number): number {
  let stands = 0
  for (const tr of shots) {
    tr.top = over > 0 ? (smooth(tr.weight) / over) * cover : 0
    tr.legs = uppers?.has(tr.action.getClip().name) ? tr.top * (1 - going) : tr.top
    stands += tr.legs
    // (one that has none of the legs is not in the mix, but its time goes on)
    put(tr.action, tr.legs, tr.target > 0 || tr.weight > 0)
  }
  return stands
}

/** After the mixer: it gave the loops as much of the upper body as of the legs, and the one-shots take there what is theirs. */
export function raise(body: Object3D, shots: readonly Track[]): void {
  let cover = 0
  let stands = 0
  for (const tr of shots) {
    cover += tr.top
    stands += tr.legs
  }
  if (cover - stands < 1e-6) return
  // how much of the mix stays, and what there is with what was laid so far
  const stays = Math.max(0, 1 - cover) / (1 - stands)
  let there = stays
  for (const tr of shots) {
    const lacks = tr.top - stays * tr.legs
    if (lacks < 1e-6) continue
    there += lacks
    tr.upper ??= new UpperShot(body, tr.action.getClip())
    tr.upper.lay(tr.action.time, lacks / there)
  }
}

/** Give an action its share of the mix, starting it when it has any and stopping it when it has none (unless it is `due`). */
export function put(a: AnimationAction, weight: number, due = false): void {
  if (weight > 0 || due) {
    a.setEffectiveWeight(weight)
    if (!a.isScheduled()) a.play()
  } else if (a.isScheduled()) a.stop()
}
