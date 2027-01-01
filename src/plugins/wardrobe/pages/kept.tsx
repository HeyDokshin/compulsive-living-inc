/** The outfits kept: a press puts one on, writes the present one over it or throws it away; the last can always be taken back. */
import { t, ui, useState } from '@sdk'
import { drop, NAME_LENGTH, put, rename, type Kept as Outfit } from '../closet'
import { encode } from '../code'
import type { Desk } from '../desk'
import { wear } from '../dress'
import { mend, outfitOf } from '../outfit'
import { Portrait } from './tile'

const MODES = [
  { id: 'wear', name: 'Надеть' },
  { id: 'over', name: 'Сменить', hint: 'Какой образ заменить нынешним? «Отменить» вернёт прежний.' },
  { id: 'drop', name: 'Удалить', hint: 'Какой образ удалить? «Отменить» вернёт его.' },
] as const

export const nameOf = (k: Outfit) => k.name.trim() || t('Образ {n}', { n: k.id })

export function Kept({ desk }: { desk: Desk }) {
  const { api, closet, stock, now } = desk
  const list = closet.outfits.value
  // (checked before it is kept: a list with something odd in it would not be read from the save)
  const outfit = mend(outfitOf(now), stock)?.outfit
  const mine = outfit && encode(outfit)
  const [mode, setMode] = useState<(typeof MODES)[number]['id']>('wear')
  /** The one last pressed: it can be named. */
  const [at, setAt] = useState(() => list.find((k) => encode(k.outfit) === mine)?.id)
  const chosen = list.find((k) => k.id === at)
  const keep = (over?: number) => {
    if (!outfit) return
    const next = put(list, outfit, closet.max, over)
    desk.file(next)
    setAt(over ?? next.at(-1)?.id)
    setMode('wear')
  }
  const press = (k: Outfit) => {
    if (mode === 'over') return keep(k.id)
    if (mode === 'drop') {
      desk.file(drop(list, k.id))
      return setMode('wear')
    }
    const got = mend(k.outfit, stock)
    if (!got) return
    setAt(k.id)
    desk.apply(got.outfit, { big: true })
    if (!got.whole) api.ui.toast(t('Кое-чего из этого образа здесь больше нет, остальное надето.'))
  }
  const hint = MODES.find((m) => m.id === mode && 'hint' in m)
  return (
    <>
      <ui.Scroll>
        {list.length > 0 && (
          <ui.Modes
            label={t('Что сделать с образом')}
            items={MODES.map((m) => ({ id: m.id, label: t(m.name) }))}
            value={mode}
            onPick={(id) => setMode(id as typeof mode)}
          />
        )}
        {/* (one line for whatever is to be said: the buttons stay under the finger that pressed them) */}
        <p class="cl-aside">
          {hint && 'hint' in hint
            ? t(hint.hint)
            : list.length < closet.max
              ? t('Сохранено образов: {n} из {max}', { n: list.length, max: closet.max })
              : t('Все места заняты: новый образ можно записать поверх старого.')}
        </p>
        <ui.Picks label={t('Сохранённые')} width={118}>
          {list.map((k) => {
            const seen = mend(k.outfit, stock)
            return (
              <ui.Pick
                key={k.id}
                picture={seen && <Portrait desk={desk} model={wear(now, seen.outfit)} of="whole" />}
                name={nameOf(k)}
                tall
                taken={encode(k.outfit) === mine}
                onTake={() => press(k)}
              />
            )
          })}
          {list.length < closet.max && (
            <span class="cl-kept-new" data-away={mode !== 'wear' || undefined}>
              <ui.Pick picture={<ui.Icon name="plus" size={44} />} name={t('Сохранить нынешний')} tall taken={false} onTake={() => keep()} />
            </span>
          )}
        </ui.Picks>
      </ui.Scroll>
      {chosen && (
        <label class="cl-atelier-foot cl-kept-name">
          <b>{t('Имя образа')}</b>
          <input
            class="cl-input"
            maxLength={NAME_LENGTH}
            value={chosen.name}
            placeholder={nameOf({ ...chosen, name: '' })}
            onInput={(e) => desk.file(rename(list, chosen.id, e.currentTarget.value), `name:${chosen.id}`)}
          />
        </label>
      )}
    </>
  )
}
