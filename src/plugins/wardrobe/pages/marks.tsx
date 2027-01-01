/** What is drawn on the face: a blush, freckles, a heart; on which cheek, of what colour, how strong. */
import { MOST_MARKS, t, ui, useState } from '@sdk'
import type { Desk } from '../desk'
import { wear } from '../dress'
import type { Mark } from '../own'
import { OwnColor, OwnDab } from '../ownColor'
import { Slide } from '../slide'
import { Portrait } from './tile'

const SIDES = [
  { id: 'left', name: 'Слева' },
  { id: 'right', name: 'Справа' },
  { id: 'both', name: 'С обеих сторон' },
] as const
/** (weaker than this nobody sees it) */
const FAINT = 0.1

export function Marks({ desk }: { desk: Desk }) {
  /** The one that is changed, and whether that is what is seen in place of all; it is over when all of the character changes at once. */
  const [at, setAt] = useState<string>()
  const [opened, setOpened] = useState<number | null>(null)
  const [mixing, setMixing] = useState(false)
  const all = desk.body.marks
  const on = desk.now.marks ?? []
  const nameOf = (id: string) => t(all.find((m) => m.id === id)?.name ?? '')
  const mark = on.find((m) => m.id === at) ?? on.at(-1)
  const def = mark && all.find((m) => m.id === mark.id)
  const open = !!def && opened === desk.whole
  const toggled = (id: string): Mark[] => (on.some((m) => m.id === id) ? on.filter((m) => m.id !== id) : [...on, { id }])
  const press = (id: string) => {
    if (!on.some((m) => m.id === id)) {
      if (on.length >= MOST_MARKS) return desk.api.ui.toast(t('Больше на одном лице не поместится: убери что-нибудь.'))
      setAt(id)
    }
    desk.apply({ marks: toggled(id) })
  }
  const put = (change: Partial<Mark>, go?: string) => mark && desk.apply({ marks: on.map((m) => (m.id === mark.id ? { ...m, ...change } : m)) }, { go })
  const colored = def && def.color !== 'skin' ? def.color : null
  return (
    <>
      <ui.Scroll key={open ? 'one' : 'all'}>
        {open && mark && def ? (
          <>
            {on.length > 1 && (
              <ui.Modes
                label={t('Рисунки')}
                items={on.map(({ id }) => ({ id, label: nameOf(id) }))}
                value={mark.id}
                onPick={(id) => (setAt(id), setMixing(false))}
              />
            )}
            {def.on === 'cheek' && (
              <ui.Modes
                label={t('На какой щеке')}
                items={SIDES.map((s) => ({ id: s.id, label: t(s.name) }))}
                value={mark.side ?? 'left'}
                onPick={(id) => put({ side: id === 'left' ? undefined : (id as Mark['side']) })}
              />
            )}
            {colored && (
              <ui.Dabs
                label={t('Цвет')}
                colors={desk.colorsOf({ own: colored }, 'mark', mark.color).map((color) => ({ color, name: color }))}
                value={mark.color ?? colored}
                lead={<OwnDab of="dab" open={mixing} onPress={() => setMixing(!mixing)} />}
                onTake={(color) => put({ color: color === colored ? undefined : color })}
              />
            )}
            {colored && mixing && (
              <OwnColor
                key={mark.id}
                value={mark.color ?? colored}
                onChange={(color, go) => put({ color }, go)}
                onMixed={desk.closet.mix}
                pending={desk.pending}
              />
            )}
            <div class="cl-own" role="group" aria-label={nameOf(mark.id)}>
              <Slide
                key={mark.id}
                name="Яркость"
                least={FAINT}
                most={1}
                step={0.05}
                value={mark.strength ?? def.strength}
                pending={desk.pending}
                onChange={(strength, go) => put({ strength }, go)}
              />
            </div>
            <div class="cl-atelier-line">
              <ui.Button
                secondary
                disabled={!mark.color && !mark.side && mark.strength === undefined}
                onClick={() => put({ color: undefined, side: undefined, strength: undefined })}
              >
                {t('Как было')}
              </ui.Button>
              <ui.Button secondary onClick={() => (desk.apply({ marks: toggled(mark.id) }), setOpened(null))}>
                {t('Убрать рисунок')}
              </ui.Button>
            </div>
          </>
        ) : (
          <ui.Picks label={t('Рисунки')}>
            {all.map((m) => (
              <ui.Pick
                key={m.id}
                picture={
                  <Portrait desk={desk} model={on.some((one) => one.id === m.id) ? desk.now : wear(desk.now, { marks: [...on, { id: m.id }] })} of="features" />
                }
                name={nameOf(m.id)}
                taken={on.some((one) => one.id === m.id)}
                onTake={() => press(m.id)}
              />
            ))}
          </ui.Picks>
        )}
      </ui.Scroll>
      {mark && (
        <div class={`cl-atelier-foot ${open ? 'cl-mark-open' : ''}`}>
          <b>{open ? t('Рисунки') : nameOf(mark.id)}</b>
          <ui.Button secondary={!open} onClick={() => setOpened(open ? null : desk.whole)}>
            <ui.Icon name="brush" size={20} />
            {open ? t('Готово') : t('Настроить')}
          </ui.Button>
        </div>
      )}
    </>
  )
}
