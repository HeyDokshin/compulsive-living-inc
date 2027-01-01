/** What a garment is made of: its weave, its finish, its colour, the pattern on it. */
import { t, ui, useState, type Cloth } from '@sdk'
import type { Desk } from './desk'
import { finish, finishOf, type Dyed } from './dress'
import { OwnColor, OwnDab } from './ownColor'

const WEAVES = [
  { id: 'plain', name: 'Гладь' },
  { id: 'rib', name: 'Рубчик' },
  { id: 'twill', name: 'Саржа' },
  { id: 'basket', name: 'Рогожка' },
]

/** How large a pattern is on it. */
const SIZES = [
  { id: 'small', name: 'Мелкий' },
  { id: 'own', name: 'Средний' },
  { id: 'large', name: 'Крупный' },
]

export function Fabric(props: {
  desk: Desk
  /** What is made of it, and the channel whose colours it is offered. */
  of: Dyed
  channel: string
  /** It is of no cloth: no weaves. */
  hard?: boolean
}) {
  const { desk, of } = props
  const [mixing, setMixing] = useState(false)
  const value = finishOf(desk.now, of)
  const now: Cloth = value ?? { quality: 'normal', color: of.own }
  const put = (f?: Cloth, go?: string) => desk.apply(finish(of, f), { go })
  const weave = (id: string) => put({ ...now, weave: id === 'plain' ? undefined : (id as Cloth['weave']) })
  return (
    <>
      {!props.hard && (
        <ui.Modes label={t('Плетение')} items={WEAVES.map((w) => ({ id: w.id, label: t(w.name) }))} value={now.weave ?? 'plain'} onPick={weave} />
      )}
      <ui.FinishPicker
        colors={desk.colorsOf(of, props.channel, now.color)}
        value={now}
        own={desk.api.services.find('patterns:saved')?.saved.value}
        lead={<OwnDab of="swatch" open={mixing} onPress={() => setMixing(!mixing)} />}
        onChange={(next) => put({ ...next, weave: now.weave })}
      />
      {now.quality === 'patterned' && (
        <ui.Modes
          label={t('Размер узора')}
          items={SIZES.map((s) => ({ id: s.id, label: t(s.name) }))}
          value={now.size ?? 'own'}
          onPick={(id) => put({ ...now, size: id === 'own' ? undefined : (id as 'small' | 'large') })}
        />
      )}
      {mixing && <OwnColor value={now.color} onChange={(color, go) => put({ ...now, color }, go)} onMixed={desk.closet.mix} pending={desk.pending} />}
      <div>
        <ui.Button secondary disabled={!value} onClick={() => put()}>
          {t('Как было')}
        </ui.Button>
      </div>
    </>
  )
}
