/** The community project's window: what is being built, how far it is and every way to help. */
import { t, ui, type Signal } from '@sdk'
import type { ProjectDef, StageDef } from './defs'
import type { Accept, ProjectState } from './logic'

interface Props {
  /** Read to follow every change. */
  state: Signal<Record<string, ProjectState>>
  project: Signal<ProjectDef | null>
  stagesOf: (p: ProjectDef) => StageDef[]
  /** What the player has of this, in units. */
  available: (a: Accept) => number
  nameOf: (a: Accept) => string
  portions: (p: ProjectDef, a: Accept) => number
  give: (project: string, accept: number) => void
  helpers: (p: ProjectDef) => string[]
  rewardText: (p: ProjectDef) => string
}

const soft = { fontSize: '12px', color: 'var(--ui-text-soft)', lineHeight: 1.4 }
const column = { display: 'flex', flexDirection: 'column', gap: '8px' } as const
const num = (n: number) => n.toLocaleString(t('pr.numLocale'))

export function ProjectWindow(props: Props) {
  const p = props.project.value
  const s = p && props.state.value[p.id]
  if (!p || !s) return null
  const stages = props.stagesOf(p)
  const now = stages[s.stage]
  return (
    <div style={{ ...column, gap: '14px', width: 'min(460px, 88vw)', maxHeight: '68vh', overflowY: 'auto' }}>
      <div style={column}>
        <div style={{ fontWeight: 800, fontSize: '18px' }}>{t(p.title)}</div>
        <div style={{ fontSize: '14px', lineHeight: 1.45 }}>{t(p.about)}</div>
      </div>
      <ol style={{ ...column, gap: '4px', margin: 0, padding: 0, listStyle: 'none', fontSize: '14px' }}>
        {stages.map((x, i) => (
          <li key={x.id} style={{ fontWeight: i === s.stage ? 800 : 400, opacity: i > s.stage ? 0.55 : 1 }}>
            {i < s.stage ? '✓' : i === s.stage ? '▸' : '•'} {t(x.title)}
          </li>
        ))}
      </ol>
      {s.shown < s.stage && <div style={{ fontSize: '14px', fontWeight: 700 }}>{t('pr.soon')}</div>}
      {now ? (
        <Help {...props} def={p} stage={now} given={s.given} />
      ) : (
        s.shown === s.stage && <div style={{ fontSize: '14px', fontWeight: 700 }}>{t('pr.done')}</div>
      )}
      {now && <div style={soft}>{t('pr.reward', { what: props.rewardText(p) })}</div>}
    </div>
  )
}

function Help({ def, stage, given, ...props }: Props & { def: ProjectDef; stage: StageDef; given: number }) {
  const helpers = props.helpers(def)
  return (
    <div style={column}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <div
          role="progressbar"
          aria-label={t(stage.title)}
          aria-valuemin={0}
          aria-valuemax={stage.need}
          aria-valuenow={given}
          style={{ flex: 1, height: '10px', borderRadius: '999px', background: 'var(--ui-line)', overflow: 'hidden' }}
        >
          <div style={{ width: `${(given / stage.need) * 100}%`, height: '100%', borderRadius: '999px', background: 'var(--ui-accent)' }} />
        </div>
        <span style={{ ...soft, fontVariantNumeric: 'tabular-nums' }}>
          {given}/{stage.need}
        </span>
      </div>
      <div style={soft}>{t('pr.any')}</div>
      {stage.accepts.map((a, i) => {
        const n = props.portions(def, a)
        return (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '40px' }}>
            <div style={{ flex: 1, fontSize: '14px' }}>
              {props.nameOf(a)}
              <div style={soft}>
                {a.do === 'talk'
                  ? t('pr.talk.how')
                  : `${t(a.per > 1 ? 'pr.worth' : 'pr.worth.one', { n: a.worth, per: num(a.per) })} · ${t('pr.have', { n: num(props.available(a)) })}`}
              </div>
            </div>
            {a.do !== 'talk' && (
              <ui.Button disabled={!n} onClick={() => props.give(def.id, i)}>
                {t('pr.give', { n: num(n * a.per) })}
              </ui.Button>
            )}
          </div>
        )
      })}
      {helpers.length > 0 && <div style={soft}>{t('pr.helpers', { names: helpers.join(', ') })}</div>}
    </div>
  )
}
