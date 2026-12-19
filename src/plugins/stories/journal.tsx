/** «Истории соседей»: who they are, what happened so far, what there is to do, and the talks again. */
import { t, ui, type Signal } from '@sdk'
import type { ArcDef, ChapterDef, Saved } from './defs'

interface Props {
  state: Signal<Saved>
  picked: Signal<string | null>
  /** Stories the player has heard of. */
  arcs: () => ArcDef[]
  chaptersOf: (a: ArcDef) => ChapterDef[]
  person: (a: ArcDef) => { def: { name: string; animal: string; bio?: string } | undefined; here: boolean; hearts: number }
  progress: (a: ArcDef, way: number) => { have: number; need: number }
  done: (a: ArcDef) => number[]
  rewardText: (a: ArcDef, ch: ChapterDef) => string
  replay: (a: ArcDef, ch: ChapterDef, which: 'open' | 'close') => void
}

const soft = { fontSize: '12px', color: 'var(--ui-text-soft)', lineHeight: 1.4 }
const column = { display: 'flex', flexDirection: 'column', gap: '6px' } as const

export function Journal(props: Props) {
  props.state.value // re-render on changes
  const arcs = props.arcs()
  const a = arcs.find((x) => x.id === props.picked.value) ?? arcs[0]
  if (!a) return <div style={{ fontSize: '14px', width: 'min(460px, 88vw)' }}>{t('st.none')}</div>
  const chapters = props.chaptersOf(a)
  return (
    <div style={{ ...column, gap: '12px', width: 'min(620px, 92vw)' }}>
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {arcs.map((x) => {
          const over = (props.state.value.arcs[x.id]?.done ?? 0) >= props.chaptersOf(x).length
          return (
            <ui.Button key={x.id} tab secondary={x !== a} onClick={() => (props.picked.value = x.id)}>
              {over ? '✓ ' : ''}
              {t(props.person(x).def?.name ?? x.villager)}
            </ui.Button>
          )
        })}
      </div>
      <div style={{ ...column, gap: '14px', maxHeight: '58vh', overflowY: 'auto' }}>
        <Intro {...props} arc={a} />
        {chapters.map((ch, i) => (
          <Chapter key={ch.id} {...props} arc={a} ch={ch} n={i} />
        ))}
      </div>
    </div>
  )
}

function Intro({ arc: a, person, state }: Props & { arc: ArcDef }) {
  const p = person(a)
  const { ending } = state.value.arcs[a.id] ?? {}
  return (
    <div style={column}>
      <div style={{ fontWeight: 800, fontSize: '18px' }}>{t(a.title)}</div>
      <div style={soft}>
        {t(p.def?.name ?? '')}, {t(p.def?.animal ?? '')} · {'♥'.repeat(p.hearts) + '♡'.repeat(5 - p.hearts)}
      </div>
      <div style={{ fontSize: '14px', lineHeight: 1.45 }}>{t(p.def?.bio ?? '')}</div>
      <div style={{ fontSize: '14px', lineHeight: 1.45 }}>{t(a.about)}</div>
      {state.value.spots[a.id] && <div style={soft}>🪑 {t('st.place', { name: t(a.place.name) })}</div>}
      {!p.here && <div style={{ ...soft, fontWeight: 700 }}>{t('st.away')}</div>}
      {ending && (
        <div style={{ ...column, gap: '2px' }}>
          <div style={{ fontWeight: 700, fontSize: '14px' }}>✿ {t('st.ending', { title: t(a.endings[ending].title) })}</div>
          <div style={{ fontSize: '14px', lineHeight: 1.45 }}>{t(a.endings[ending].text)}</div>
        </div>
      )}
    </div>
  )
}

function Chapter(props: Props & { arc: ArcDef; ch: ChapterDef; n: number }) {
  const { arc: a, ch, n } = props
  const s = props.state.value.arcs[a.id]
  const at = s?.done ?? 0
  const done = n < at
  const now = n === at
  const p = props.person(a)
  const title = t('st.chapter', { n: n + 1, title: t(ch.title) })
  if (!done && !now)
    return (
      <div style={{ opacity: 0.5 }}>
        <div style={{ fontWeight: 800 }}>{t('st.chapter', { n: n + 1, title: '???' })}</div>
        <div style={soft}>{t('st.locked')}</div>
      </div>
    )
  const ready = now && s?.started ? props.done(a) : []
  return (
    <div style={column}>
      <div style={{ fontWeight: 800 }}>
        {done ? '✅ ' : '▸ '}
        {title}
      </div>
      {now && !s?.started && <div style={{ fontSize: '14px' }}>{t('st.talk', { name: t(p.def?.name ?? ''), title: t(ch.title) })}</div>}
      {now && s?.started && (
        <>
          <div style={{ fontSize: '14px', fontWeight: 700 }}>{t(ch.task.title)}</div>
          {ch.task.ways.length > 1 && <div style={soft}>{t('st.any')}</div>}
          {ch.task.ways.map((w, i) => {
            if ((w.minHearts ?? 0) > p.hearts) return null
            const goal = props.state.value.goals[a.id]?.[i]
            if (w.do === 'visit' && w.ending && !goal && !s.progress[i]) return null
            const { have, need } = props.progress(a, i)
            return (
              <div key={i} style={{ display: 'flex', gap: '8px', fontSize: '14px' }}>
                <span>{ready.includes(i) ? '✓' : '•'}</span>
                <div style={{ flex: 1 }}>
                  {goal?.fallback ? t('st.alternate', { task: t(w.label) }) : t(w.label)}
                  {w.minHearts ? ` (${t('st.friend')})` : ''}
                  {w.hint && <div style={soft}>{t(w.hint)}</div>}
                </div>
                {need > 1 && (
                  <span style={soft}>
                    {Math.min(have, need)}/{need}
                  </span>
                )}
              </div>
            )
          })}
          {ready.length > 0 && (
            <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--ui-accent-text, inherit)' }}>{t('st.ready', { name: t(p.def?.name ?? '') })}</div>
          )}
        </>
      )}
      <div style={soft}>{t('st.rewards', { what: props.rewardText(a, ch) })}</div>
      {(done || s?.started) && (
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <ui.Button secondary onClick={() => props.replay(a, ch, 'open')}>
            {t('st.again')}
          </ui.Button>
          {done && (
            <ui.Button secondary onClick={() => props.replay(a, ch, 'close')}>
              {t('st.again_end')}
            </ui.Button>
          )}
        </div>
      )}
    </div>
  )
}
