/** The small turns laid over what a character's clips do (`Overlay`), on the bones of one body. */
import { Quaternion, type Object3D } from 'three'
import type { Overlay } from './moves'

/** An overlay on one character's bone. */
export interface Laid {
  bone: Object3D
  turn: Quaternion
}

export const lay = (body: Object3D, list: readonly Overlay[]): Laid[] =>
  list.flatMap(({ bone, turn }) => {
    const o = body.getObjectByName(bone)
    return o ? [{ bone: o, turn }] : []
  })
const NONE = new Quaternion()
const part = new Quaternion()
/** Lay a `share` of each overlay over its bone (a small turn may go either way: −1…1). */
export function layOver(list: readonly Laid[], share: number): void {
  for (const l of list) {
    part.slerpQuaternions(NONE, l.turn, Math.abs(share))
    if (share < 0) part.invert()
    l.bone.quaternion.multiply(part)
  }
}
