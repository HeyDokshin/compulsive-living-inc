/** A mod written when people were put together of voxels: what it still says of them is nothing to the game now, and it is told so. */
import { onOldRig } from '../save/skinnedBody'
import { createLogger } from '../util/log'

const log = createLogger('models')
const told = new Set<string>()

/** Says once of each such model that it has to be written anew (`model`: an entity's, or the options of `models.rig` with its `ref`). */
export function tellOldPerson(model: unknown): void {
  if (!onOldRig(model)) return
  const { skin, ref } = model as { skin?: string; ref?: string }
  const who = skin || ref || 'a character'
  if (told.has(who)) return
  told.add(who)
  log.warn(
    `"${who}" is still written as a person put together of voxels (\`skin\`, \`parts\`): there are none since SDK 5. Write model: { shape: 'skinned', ref: '<a model with skinned>', palette, clothing, wear } — see "SDK version" in docs/en/modding-reference.md`,
  )
}
