/** A patch on the clothes, before and behind: its pattern (ready-made, or one's own) and its colour. */
import { dyePalette, t, ui, useEffect, useState, type Cloth, type Patch } from '@sdk'
import type { Desk } from '../desk'
import { sew } from '../dress'
import { OwnColor, OwnDab } from '../ownColor'

const PLACES: Readonly<Record<Patch, string>> = { chestPatch: 'На груди', backPatch: 'На спине' }

/** `onBehind`: the one behind is being chosen, or not any more. */
export function SewnOn({ desk, onBehind }: { desk: Desk; onBehind: (on: boolean) => void }) {
  const { patches } = desk.body
  const [place, setPlace] = useState<Patch>('chestPatch')
  const [mixing, setMixing] = useState(false)
  // (the clothes may have changed under it)
  const at = patches.includes(place) ? place : patches[0]!
  useEffect(() => {
    onBehind(at === 'backPatch')
    return () => onBehind(false)
  }, [at])
  const own = desk.api.services.find('patterns:saved')?.saved.value ?? []
  const colors = desk.stock.options.flatMap((o) => (o.kind === 'color' && o.channel === 'patch' ? [o.color] : []))
  const on = desk.now.clothing?.[at]
  /** …or what it begins with: the first pattern of one's own, if there is one. */
  const value: Cloth = on ?? { quality: 'patterned', color: colors[0] ?? dyePalette[0]!, pattern: own[0]?.id ?? 'hearts' }
  const put = (cloth?: Cloth, go?: string) => desk.apply(sew(at, cloth), { go })
  return (
    <ui.Scroll>
      {patches.length > 1 && (
        <ui.Modes label={t('Нашивка')} items={patches.map((id) => ({ id, label: t(PLACES[id]) }))} value={at} onPick={(id) => setPlace(id as Patch)} />
      )}
      <ui.FinishPicker
        only="patterned"
        none={!on}
        colors={desk.colorsOf({ own: colors[0] ?? value.color }, 'patch', on?.color)}
        value={value}
        own={own}
        lead={<OwnDab of="swatch" open={mixing} onPress={() => setMixing(!mixing)} />}
        onChange={put}
      />
      {mixing && (
        <OwnColor key={at} value={value.color} onChange={(color, go) => put({ ...value, color }, go)} onMixed={desk.closet.mix} pending={desk.pending} />
      )}
      <div>
        <ui.Button secondary disabled={!on} onClick={() => put()}>
          {t('Без нашивки')}
        </ui.Button>
      </div>
    </ui.Scroll>
  )
}
