/** A choice as a picture of the character with it on. */
import { t, ui } from '@sdk'
import type { Desk } from '../desk'
import { changeOf, pictured, wear, worn } from '../dress'
import type { Look, Thing } from '../options'
import type { Shot } from '../pages'

/** Pixels across. */
export const PX = 180

export function Tile({ desk, choice, of }: { desk: Desk; choice: Look | Thing; of: Shot }) {
  const { api, now } = desk
  const taken = worn(now, choice)
  // (what is on already is not put on again: it would take the dyes and things off a body)
  const then = taken ? now : wear(now, changeOf(choice))
  return (
    <ui.Pick
      picture={<ui.AsyncIcon src={api.ui.portrait(pictured(then, of), { px: PX, of })} size={PX} />}
      name={t(choice.name)}
      tall={of === 'whole'}
      taken={taken}
      onTake={() => !taken && desk.apply(changeOf(choice), { big: choice.kind === 'look' })}
    />
  )
}
