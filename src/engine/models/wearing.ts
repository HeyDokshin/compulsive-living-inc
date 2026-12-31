/** Things put on over a skinned body: where each goes, by the fits of the model (`skinned.attachment`). */
import { MathUtils, type Matrix4, type Object3D } from 'three'
import { WEAR, type ModelDef } from './defs'
import { hangingWear, type Hanging } from './softParts'

const { DEG2RAD } = MathUtils
/** Something worn tilts as if its weight hung this far under it (the file's units). */
const REACH = 0.25

type Fit = NonNullable<NonNullable<ModelDef['skinned']>['attachment']>[number]
/** `place`: from where things are on the body the fit is of to where they are on this one. */
export type Placed = Fit & { place?: Matrix4 }

/** Where things go on one with another's head: what is on the `head` (a bone) as on that one's own body, `place`d with it, the rest as on this one. */
export const fitsUnder = (own: readonly Fit[], other: readonly Fit[], head: string | undefined, place: Matrix4): Placed[] => [
  ...own.filter((fit) => fit.bone !== head),
  ...other.filter((fit) => fit.bone === head).map((fit) => ({ ...fit, place })),
]

/** Puts on `body` what there is for each slot (`part`), tells of each, and says which of them tilt. */
export function putOn(
  body: Object3D,
  fits: readonly Placed[],
  part: ((slot: string) => Object3D | undefined) | undefined,
  each: (thing: Object3D) => void,
): Hanging[] {
  const tilting: Hanging[] = []
  for (const fit of fits) {
    const bone = body.getObjectByName(fit.bone)
    const thing = bone && part?.(fit.slot)
    if (!bone || !thing) continue
    thing.position.set(...fit.at)
    thing.rotation.set(fit.turn[0] * DEG2RAD, fit.turn[1] * DEG2RAD, fit.turn[2] * DEG2RAD)
    thing.scale.set(...fit.scale)
    if (fit.place) thing.applyMatrix4(fit.place)
    // Preserve model-space placement while converting to the bone's local axes.
    bone.attach(thing)
    const tilt = fit.tilt ?? WEAR[fit.slot].tilt
    if (tilt) tilting.push(hangingWear(thing, REACH, tilt))
    each(thing)
  }
  return tilting
}
