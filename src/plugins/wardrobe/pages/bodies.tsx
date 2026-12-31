/** The ready-made bodies. */
import { t, ui } from '@sdk'
import type { Desk } from '../desk'
import type { Section } from '../pages'
import { Tile } from './tile'

export function Bodies({ desk, section }: { desk: Desk; section: Section }) {
  const { ref: skin, palette, clothing, wear } = desk.now
  const made = [palette, clothing, wear].every((of) => !Object.keys(of ?? {}).length)
  return (
    <ui.Scroll>
      <ui.Picks label={t(section.name)} width={150}>
        {desk.stock.options.flatMap((o) => (o.kind === 'look' ? [<Tile key={o.id} desk={desk} choice={o} of="whole" />] : []))}
      </ui.Picks>
      <div>
        <ui.Button secondary disabled={made} onClick={() => desk.apply({ skin }, { big: true })}>
          {t('Снять всё, вернуть свои цвета')}
        </ui.Button>
      </div>
    </ui.Scroll>
  )
}
