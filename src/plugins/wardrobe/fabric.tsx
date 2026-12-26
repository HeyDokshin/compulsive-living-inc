/** What a garment is made of: its weave, its finish, the pattern on it. */
import { dyePalette, t, ui, type Finish } from '@sdk'

const WEAVES = [
  { id: 'plain', name: 'Гладь' },
  { id: 'rib', name: 'Рубчик' },
  { id: 'twill', name: 'Саржа' },
  { id: 'basket', name: 'Рогожка' },
]

export function Fabric(props: {
  value: Finish | undefined
  /** The colour it has now. */
  color: string
  own: Parameters<typeof ui.FinishPicker>[0]['own']
  /** Nothing: the cloth it came in. */
  onChange: (f?: Finish) => void
}) {
  const now: Finish = props.value ?? { quality: 'normal', color: props.color }
  const weave = (id: string) => props.onChange({ ...now, weave: id === 'plain' ? undefined : (id as Finish['weave']) })
  return (
    <>
      <ui.Modes label={t('Плетение')} items={WEAVES.map((w) => ({ id: w.id, label: t(w.name) }))} value={now.weave ?? 'plain'} onPick={weave} />
      <ui.FinishPicker colors={dyePalette} value={now} own={props.own} onChange={(next) => props.onChange({ ...next, weave: now.weave })} />
      <div>
        <ui.Button secondary disabled={!props.value} onClick={() => props.onChange()}>
          {t('Исходная ткань')}
        </ui.Button>
      </div>
    </>
  )
}
