/** The festival journal: each festival's three parts, their steps with progress, and the evening's activities. */
import { t, type Signal } from '@sdk'
import { PARTS, activeStep, tracked, type ArcState } from './arc'
import { titleKey, type ArcDef, type ArcStatus, type FestStepDef, type Saved } from './defs'

interface Props {
  state: Signal<Saved>
  arcs: () => readonly ArcDef[]
  order: (arc: string) => readonly FestStepDef[]
  status: (def: ArcDef) => ArcStatus
  year: (def: ArcDef) => number
  activities: (def: ArcDef, s: ArcState) => readonly FestStepDef[]
}

const soft = { fontSize: '12px', color: 'var(--ui-text-soft)' }
const bar = (share: number) => (
  <span style={{ display: 'block', height: '6px', borderRadius: '3px', background: 'var(--ui-line)', overflow: 'hidden' }}>
    <span style={{ display: 'block', height: '100%', width: `${Math.round(Math.min(1, share) * 100)}%`, background: 'var(--ui-accent)' }} />
  </span>
)

export function Journal(props: Props) {
  const saved = props.state.value
  const arcs = props.arcs()
  if (!arcs.length) return <div style={{ fontSize: '14px' }}>{t('fest.journal.empty')}</div>
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', width: 'min(560px, 92vw)', maxHeight: 'calc(64 * var(--ui-vh))', overflowY: 'auto' }}>
      {arcs.map((def) => (
        <Arc key={def.id} {...props} def={def} s={saved.arcs[def.id]} />
      ))}
    </div>
  )
}

function Arc({ def, s, ...props }: Props & { def: ArcDef; s: ArcState | undefined }) {
  const status = props.status(def)
  const order = props.order(def.id)
  const played = s && (status === 'live' || status === 'memory' || status === 'finished') ? s : null
  const active = played && status !== 'finished' ? activeStep(order, played) : null
  const open = played && status !== 'finished' ? props.activities(def, played) : []
  const row = (step: FestStepDef, st: ArcState) => {
    const done = st.done.includes(step.id)
    const need = tracked(step, st).count
    const have = done ? need : (st.progress[step.id] ?? 0)
    return (
      <div key={step.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', opacity: done ? 0.6 : 1 }}>
        <span style={{ width: '20px' }}>{done ? '✅' : step.optional ? '✨' : '▸'}</span>
        <div style={{ flex: 1, fontSize: '14px', fontWeight: done ? 500 : 700 }}>
          {t(titleKey(step, st), { count: need })}
          {!done && need > 1 && bar(have / need)}
        </div>
        {!done && need > 1 && <span style={soft}>{t('fest.progress', { have, need })}</span>}
      </div>
    )
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ fontWeight: 800, fontSize: '16px' }}>
        🏮 {t(def.name)} <span style={soft}>{t(`fest.state.${status}`, { year: props.year(def) })}</span>
      </div>
      {played?.owed.length ? <div style={soft}>{t('fest.reward.owed')}</div> : null}
      {played &&
        PARTS.map((part) => {
          // what was done, what is being done, and the activities one may do now
          const shown = order.filter((x) => x.part === part && (played.done.includes(x.id) || x === active || open.includes(x)))
          if (!shown.length) return null
          return (
            <div key={part} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ fontWeight: 700, fontSize: '13px' }}>{t(def.parts[part].title)}</div>
              {shown.map((x) => row(x, played))}
            </div>
          )
        })}
      {!played && <div style={{ fontSize: '14px' }}>{t(status === 'never' ? 'fest.journal.never' : 'fest.journal.missed')}</div>}
    </div>
  )
}
