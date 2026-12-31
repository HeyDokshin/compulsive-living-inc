/**
 * A character of a save from when everybody was a rig of voxels, most with a skinned model drawn in its place (`skin`):
 * the skinned model alone. Pure.
 */

interface OldBody {
  shape?: string
  ref?: string
  skin?: string
  scale?: number
  parts?: Record<string, string>
  palette?: unknown
  clothing?: unknown
  wear?: unknown
  face?: unknown
}

/** The rig every person was put together on, and its voxels: a skinned character was as tall as its model says at so much to one. */
const PERSON = 'core:chibi'
const VOXELS = 12

/** Whoever has no model (nobody who made them knows them any more): by their head (`villagers:head_fox`), the model nearest to them. */
const BY_HEAD: Record<string, string> = {
  badger: 'events:bruno',
  bear: 'museum:mira',
  capybara: 'onboarding:kapa',
  cat: 'villagers:iriska',
  deer: 'villagers:klever',
  duck: 'villagers:klyaksa',
  fox: 'villagers:iriska',
  frog: 'villagers:kuvshinka',
  goat: 'events:myata',
  hedgehog: 'villagers:kolyuchka',
  koala: 'villagers:ponchik',
  moose: 'events:koritsa',
  mouse: 'villagers:bublik',
  otter: 'onboarding:osya',
  owl: 'workshops:iya',
  penguin: 'events:pip',
  pig: 'villagers:gvozdik',
  rabbit: 'villagers:zefirka',
  raccoon: 'villagers:khlyastik',
  sheep: 'villagers:pugovka',
  squirrel: 'events:bruno',
  walrus: 'workshops:lukyan',
}
const ANYBODY = 'player:boy'

/** Is a model written for that rig still? A `skin` over it, the rig itself, or `parts` for a character that has none. */
export function onOldRig(model: unknown): boolean {
  const { shape, ref, skin, parts } = model as OldBody
  return skin !== undefined || ref === PERSON || (shape === 'skinned' && parts !== undefined)
}

export function skinnedBody(old: unknown): unknown {
  const { skin, parts, ...model } = old as OldBody
  if (model.shape !== 'rig' || (!skin && model.ref !== PERSON)) return old
  // (rounded: a twelfth and back again is not quite the same number)
  const scale = model.scale === undefined ? {} : { scale: Math.round(model.scale * VOXELS * 1e4) / 1e4 }
  if (skin) return { ...model, shape: 'skinned', ref: skin, ...scale }
  // (their colours were for voxels: the model has its own)
  const { palette: _palette, clothing: _clothing, wear: _wear, face: _face, ...body } = model
  return { ...body, shape: 'skinned', ref: BY_HEAD[/:head_(\w+)$/.exec(parts?.head ?? '')?.[1] ?? ''] ?? ANYBODY, ...scale }
}
