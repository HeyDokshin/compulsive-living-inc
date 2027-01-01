/** Things put on by pictures; under them the colours of the one that is on, and its cloth. */
import { t, ui, useState } from '@sdk'
import type { Desk } from '../desk'
import { changeOf, finish, finishOf, slotDyed, worn } from '../dress'
import { Fabric } from '../fabric'
import { OwnColor, OwnDab } from '../ownColor'
import type { SectionOf } from '../pages'
import { Tile } from './tile'

export function Things({ desk, section }: { desk: Desk; section: SectionOf<'things'> }) {
  /** What is chosen of the thing that is on, in place of the things; it is over when all of the character changes at once. */
  const [open, setOpen] = useState<{ what: 'cloth' | 'color'; whole: number } | null>(null)
  const slot = section.slots.find((one) => desk.now.wear?.[one])
  const own = slot && desk.api.registry('models').get(desk.now.wear![slot]!)?.palette?.[slotDyed(slot, '').color]
  const thing = slot && own ? slotDyed(slot, own) : null
  const what = thing && open?.whole === desk.whole ? open.what : null
  const toggle = (one: 'cloth' | 'color') => setOpen(what === one ? null : { what: one, whole: desk.whole })
  const value = thing && finishOf(desk.now, thing)
  const color = value?.color ?? thing?.own ?? ''
  const put = (next: string, go?: string) => thing && desk.apply(finish(thing, { ...(value ?? { quality: 'normal' }), color: next }), { go })
  return (
    <>
      <ui.Scroll key={what}>
        {what === 'cloth' && thing ? (
          <Fabric desk={desk} of={thing} channel="a" hard={section.hard} />
        ) : what === 'color' && thing ? (
          <OwnColor value={color} onChange={put} onMixed={desk.closet.mix} pending={desk.pending} />
        ) : (
          <ui.Picks label={t(section.name)}>
            {desk.stock.options.flatMap((o) =>
              o.kind === 'thing' && section.slots.includes(o.slot) && (!o.model || desk.stock.wears(desk.body, o))
                ? [<Tile key={o.id} desk={desk} name={o.name} change={() => changeOf(o, desk.stock)} taken={worn(desk.now, o)} of={section.of} />]
                : [],
            )}
          </ui.Picks>
        )}
      </ui.Scroll>
      {thing && (
        <div class="cl-atelier-foot">
          {what === 'cloth' ? (
            <b>{t(section.name)}</b>
          ) : (
            <ui.Dabs
              label={t(section.name)}
              colors={desk.colorsOf(thing, 'a', color).map((one) => ({ color: one, name: one }))}
              value={color}
              lead={<OwnDab of="dab" open={what === 'color'} onPress={() => toggle('color')} />}
              onTake={put}
            />
          )}
          <ui.Button secondary={what !== 'cloth'} onClick={() => toggle('cloth')}>
            <ui.Icon name="thread" size={20} />
            {t('Ткань')}
          </ui.Button>
        </div>
      )}
    </>
  )
}
