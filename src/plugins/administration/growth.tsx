/** The office's page of its own growth: five steps, what each opens, and what is brought towards the next. */
import { formatNumber, type PluginApi, t, ui, useState } from '@sdk'
import type { Desk } from './index'
import { left } from './logic'

const BELLS = 'bells'
const STEPS = [1, 2, 3, 4, 5]

export function Growth({ api, desk, say }: { api: PluginApi; desk: Desk; say: (text: string) => void }) {
  const { level, fund } = desk.state.value
  const def = desk.next()
  const [step, setStep] = useState(def?.level ?? level)
  const [chosen, setChosen] = useState(BELLS)
  const actor = api.entities.player()
  const items = api.registry('items')
  const bells = api.services.find('economy:wallet')?.bells.value ?? 0
  const want = def && left(def, fund)
  const wants =
    def && want && step === def.level
      ? [
          { id: BELLS, name: t('ad.whistles'), need: def.bells, left: want.bells, have: bells },
          ...def.items.map((it) => ({
            id: it.item,
            name: t(items.get(it.item)?.name ?? it.item),
            need: it.count,
            left: want.items.find((x) => x.item === it.item)?.count ?? 0,
            have: actor ? api.services.get('items:inventory').count(actor, it.item) : 0,
          })),
        ]
      : []
  const can = (w: (typeof wants)[number]) => !def?.soon && w.left > 0 && w.have > 0
  const now = wants.find((w) => w.id === chosen)
  const bring = (w: (typeof wants)[number]) => {
    if (!can(w)) return
    desk.bring(w.id === BELLS ? { bells: w.left } : { item: w.id, count: w.left })
    const next = desk.next()
    if (next !== def) setStep(next?.level ?? desk.state.value.level)
    say('')
  }
  ui.useActions([!!now && can(now) && { button: 'go', label: t('ad.growth.give') }])
  return (
    <ui.Frame>
      <div class="cl-ad-steps" role="group" aria-label={t('ad.tab.growth')}>
        {STEPS.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={n === step}
            data-done={n <= level || undefined}
            aria-label={t('ad.level', { level: n })}
            onClick={() => setStep(n)}
          >
            {n <= level ? <ui.Icon name="check" size={24} /> : n}
          </button>
        ))}
      </div>
      <div class="cl-ad-opens" key={step} data-next-level={step === def?.level ? step : undefined}>
        <h2>{t('ad.growth.next', { level: step })}</h2>
        <p>{t(`ad.opens.${step}`)}</p>
        {step === def?.level && def.soon && <p>{t('ad.growth.soon')}</p>}
        {!def && step === level && <p>{t('ad.growth.done')}</p>}
      </div>
      {wants.length > 0 && (
        <ui.List label={t('ad.growth.next', { level: step })}>
          {wants.map((w) => (
            <ui.Row
              key={w.id}
              icon={w.id === BELLS ? <ui.Icon name="coin" size={42} /> : <ui.AsyncIcon src={api.ui.itemIcon(w.id)} size={56} />}
              name={w.name}
              value={(w.need - w.left) / w.need}
              note={w.left > 0 && t('ad.growth.have', { n: formatNumber(w.have) })}
              count={`${formatNumber(w.need - w.left)} / ${formatNumber(w.need)}`}
              mark={w.left === 0 && <ui.Icon name="check" size={22} />}
              chosen={w.id === chosen}
              onChoose={() => setChosen(w.id)}
              onUse={can(w) ? () => bring(w) : undefined}
            />
          ))}
        </ui.List>
      )}
    </ui.Frame>
  )
}
