/** The ready-made characters; the clothes of one or the head of one, on the character as they are now. */
import { t, ui } from '@sdk'
import type { Desk } from '../desk'
import { changeOf, made, remade, worn } from '../dress'
import type { Look } from '../options'
import type { Section, SectionOf } from '../pages'
import { Tile } from './tile'

export function Looks({ desk, section }: { desk: Desk; section: SectionOf<'looks'> }) {
  const { now, stock } = desk
  const change = made(stock, now)
  const same = (a: object = {}, b: object = {}) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort())
  const asMade = same(now.palette, change.palette) && [now.clothing, now.wear, now.build, now.face, now.marks].every((of) => !Object.keys(of ?? {}).length)
  return (
    <ui.Scroll>
      <ui.Picks label={t(section.name)} width={118}>
        {stock.looks.flatMap((o) =>
          o.of === section.of ? [<Tile key={o.id} desk={desk} name={o.name} change={() => changeOf(o, stock)} taken={worn(now, o)} of="whole" big />] : [],
        )}
      </ui.Picks>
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
