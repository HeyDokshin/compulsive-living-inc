/** What a garment is made of: its weave, its finish, its colour, the pattern on it. */
import { t, ui, type Finish } from '@sdk'

const WEAVES = [
  { id: 'plain', name: 'Гладь' },
  { id: 'rib', name: 'Рубчик' },
  { id: 'twill', name: 'Саржа' },
  { id: 'basket', name: 'Рогожка' },
]

export function Fabric(props: {
  value: Finish | undefined
  /** The colours it can have: its own is the first. */
  colors: readonly string[]
  /** It is of no cloth: no weaves. */
  hard?: boolean
  own: Parameters<typeof ui.FinishPicker>[0]['own']
  /** Nothing: as it was made. */
  onChange: (f?: Finish) => void
}) {
  const now: Finish = props.value ?? { quality: 'normal', color: props.colors[0]! }
  const weave = (id: string) => props.onChange({ ...now, weave: id === 'plain' ? undefined : (id as Finish['weave']) })
  return (
    <>
      {!props.hard && (
        <ui.Modes label={t('Плетение')} items={WEAVES.map((w) => ({ id: w.id, label: t(w.name) }))} value={now.weave ?? 'plain'} onPick={weave} />
      )}
      <ui.FinishPicker colors={props.colors} value={now} own={props.own} onChange={(next) => props.onChange({ ...next, weave: now.weave })} />
      <div>
        <ui.Button secondary disabled={!props.value} onClick={() => props.onChange()}>
          {t('Как было')}
        </ui.Button>
      </div>
    </>
  )
}
