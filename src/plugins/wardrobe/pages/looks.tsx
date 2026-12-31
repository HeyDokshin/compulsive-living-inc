/** The ready-made characters; the clothes of one or the head of one, on the character as they are now. */
import { t, ui } from '@sdk'
import type { Desk } from '../desk'
import { changeOf, made, remade, worn } from '../dress'
import type { Kind, Look } from '../options'
import type { Section } from '../pages'
import { Tile } from './tile'

const KINDS: ReadonlyArray<{ id: Kind; name: string }> = [
  { id: 'people', name: 'Люди' },
  { id: 'animals', name: 'Звери' },
]

export function Looks({ desk }: { desk: Desk }) {
  const { now, stock } = desk
  const change = made(stock, now)
  const same = (a: object = {}, b: object = {}) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort())
  const asMade = same(now.palette, change.palette) && [now.clothing, now.wear].every((of) => !Object.keys(of ?? {}).length)
  return (
    <ui.Scroll>
      {KINDS.map(({ id, name }) => {
        const looks = stock.looks.filter((o) => o.of === id)
        return (
          looks.length > 0 && (
            <>
              <h3>{t(name)}</h3>
              <ui.Picks label={t(name)} width={118}>
                {looks.map((o) => (
                  <Tile key={o.id} desk={desk} name={o.name} change={() => changeOf(o, stock)} taken={worn(now, o)} of="whole" big />
                ))}
              </ui.Picks>
            </>
          )
        )
      })}
      <div>
        <ui.Button secondary disabled={asMade} onClick={() => desk.apply(change, { big: true })}>
          {t('Снять всё, вернуть свои цвета')}
        </ui.Button>
      </div>
    </ui.Scroll>
  )
}

/** `of`: heads for the body there is, or clothes for the head there is (one the body does not take gives way to its own: that is in the picture). */
export function Parts({ desk, section, of }: { desk: Desk; section: Section; of: 'head' | 'clothes' }) {
  const { now, stock, body } = desk
  const offered = (o: Look) => (of === 'head' ? stock.headsOf(now.ref ?? '').includes(o.skin) : o.of === body.kind)
  const mine = of === 'head' ? (now.head ?? now.ref) : now.ref
  return (
    <ui.Scroll>
      <ui.Picks label={t(section.name)} width={118}>
        {stock.looks.filter(offered).map((o) => (
          <Tile
            key={o.id}
            desk={desk}
            name={o.name}
            change={() => remade(now, of === 'head' ? { head: o.skin } : { skin: o.skin }, stock)}
            taken={o.skin === mine}
            of={of === 'head' ? 'face' : 'whole'}
          />
        ))}
      </ui.Picks>
    </ui.Scroll>
  )
}
