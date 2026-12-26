/** «Истории соседей»: who they are, what happened so far, what there is to do, and the talks again. */
import { t, ui, type PluginApi, type Signal } from '@sdk'
import { isArc, type ChapterDef, type Saved, type Tale } from './defs'

export interface JournalProps {
  state: Signal<Saved>
  picked: Signal<string | null>
  /** Stories the player has heard of. */
  arcs: () => Tale[]
  chaptersOf: (a: Tale) => ChapterDef[]
  person: (a: Tale) => { def: Who | undefined; guest?: Who; here: boolean; hearts: number }
  /** Nobody who tells it is on the island: it is read and answered by letter. */
  byLetter: (a: Tale) => boolean
  read: (a: Tale) => void
  answer: (a: Tale, way: number) => void
  progress: (a: Tale, way: number) => { have: number; need: number }
  done: (a: Tale) => number[]
  rewardText: (a: Tale, ch: ChapterDef) => string
  portrait: (villager: string, px?: number) => Promise<string>
  replay: (a: Tale, ch: ChapterDef, which: 'open' | 'close') => void
}

type Who = { name: string; animal: string; bio?: string }

/** The journal's window: the whole screen once there is a story to tell, a small card before that. */
export function journalWindow(api: PluginApi, props: JournalProps): void {
  api.ui.window({
    id: 'stories:journal',
    get title() {
      return t('st.title')
    },
    get sheet() {
      return props.state.value && props.arcs().length ? 'full' : 'card'
    },
    component: () => <Journal {...props} />,
  })
}

/** What there is to do in the chapter under way, for the actions under the sheet. */
function answers({ byLetter, chaptersOf, state, done, read, answer }: JournalProps, a: Tale): Array<{ label: string; run: () => void }> {
  const s = state.value.arcs[a.id]
  const ch = chaptersOf(a)[s?.done ?? 0]
  if (!ch || !byLetter(a)) return []
  if (!s?.started) return [{ label: t('st.read_letter'), run: () => read(a) }]
  return done(a).map((i) => ({ label: t(ch.task.ways[i]!.hand), run: () => answer(a, i) }))
}

export function Journal(props: JournalProps) {
  const { state, picked, chaptersOf, person, portrait } = props
  state.value // re-render on changes
  const arcs = props.arcs()
  const a = arcs.find((x) => x.id === picked.value) ?? arcs[0]
  const [first, second] = a ? answers(props, a) : []
  ui.useActions([first && { button: 'go', label: first.label }, second && { button: 'y', label: second.label, key: 'KeyR', run: second.run }])
  if (!a) return <ui.Empty icon="book">{t('st.none')}</ui.Empty>
  return (
    <>
      <ui.Head title={t('st.title')} />
      <ui.Columns>
        <ui.Frame>
          <ui.List label={t('st.title')}>
            {arcs.map((x) => {
              const p = person(x)
              const all = chaptersOf(x).length
              const at = Math.min(state.value.arcs[x.id]?.done ?? 0, all)
              const waits = at < all && answers(props, x).length > 0
              return (
                <ui.Row
                  key={x.id}
                  icon={<ui.Face src={portrait(x.villager)} />}
                  name={isArc(x) ? t(p.def?.name ?? x.villager) : `${t(p.def?.name ?? x.villager)} + ${t(p.guest?.name ?? x.guest)}`}
                  note={t(x.title)}
                  mark={at === all ? <ui.Icon name="check" size={22} /> : waits && <ui.Icon name="letter" size={24} label={t('st.read_letter')} />}
                  value={at / all}
                  count={`${at}/${all}`}
                  chosen={x === a}
                  onChoose={() => (picked.value = x.id)}
                  onUse={first?.run}
                />
              )
            })}
          </ui.List>
        </ui.Frame>
        <ui.Frame sunk grow={1.7}>
          <Story key={a.id} {...props} arc={a} />
        </ui.Frame>
      </ui.Columns>
    </>
  )
}

/** The story itself: about whom, what it is, how it ended, and its chapters. */
function Story(props: JournalProps & { arc: Tale }) {
  const { arc: a, person, state, portrait } = props
  const p = person(a)
  const ending = isArc(a) ? state.value.arcs[a.id]?.ending : undefined
  const at = state.value.arcs[a.id]?.done ?? 0
  const about = isArc(a) ? [t(p.def?.bio ?? ''), t(a.about)] : [t('st.with', { name: t(p.guest?.name ?? '') }), t(a.about)]
  return (
    <ui.Reading
      picture={
        <>
          <ui.Face src={portrait(a.villager, 256)} size={104} />
          {!isArc(a) && <ui.Face src={portrait(a.guest, 256)} size={104} />}
        </>
      }
      name={t(a.title)}
      note={`${t(p.def?.name ?? '')}, ${t(p.def?.animal ?? '')} · ${'♥'.repeat(p.hearts)}${'♡'.repeat(5 - p.hearts)}`}
      text={about.filter(Boolean).join('\n')}
    >
      {isArc(a) && state.value.spots[a.id] && <ui.Facts items={[['pin', t('st.place', { name: t(a.place.name) })]]} />}
      {!p.here && <ui.Facts items={[['boat', t(props.byLetter(a) ? 'st.by_letter' : 'st.away', { name: t(p.def?.name ?? '') })]]} />}
      {isArc(a) && ending && (
        <ui.Step
          state="now"
          mark={<ui.Icon name="flower" size={20} />}
          name={t('st.ending', { title: t(a.endings[ending].title) })}
          note={t(a.endings[ending].text)}
        />
      )}
      {props.chaptersOf(a).map((ch, n) => (
        <Chapter
          key={ch.id}
          {...props}
          ch={ch}
          n={n}
          state={n < at ? 'done' : n === at ? 'now' : 'later'}
          saved={state.value}
          offers={n === at ? answers(props, a) : []}
        />
      ))}
    </ui.Reading>
  )
}

function Chapter(
  props: Omit<JournalProps, 'state'> & {
    arc: Tale
    ch: ChapterDef
    n: number
    state: 'done' | 'now' | 'later'
    saved: Saved
    offers: ReturnType<typeof answers>
  },
) {
  const { arc: a, ch, n, state } = props
  if (state === 'later') return <ui.Step state="later" mark={n + 1} name={t('st.chapter', { n: n + 1, title: '???' })} note={t('st.locked')} />
  const s = props.saved.arcs[a.id]
  const p = props.person(a)
  const name = t(p.def?.name ?? '')
  const begun = state === 'now' && !!s?.started
  const ready = begun ? props.done(a) : []
  const letter = props.byLetter(a)
  const say = () => {
    if (state === 'done') return undefined
    if (!begun) return letter ? undefined : t('st.talk', { name, title: t(ch.title) })
    if (ready.length && !letter) return t('st.ready', { name })
    return `${t(ch.task.title)}${ch.task.ways.length > 1 ? ` ${t('st.any')}` : ''}`
  }
  return (
    <ui.Step state={state} mark={n + 1} name={t('st.chapter', { n: n + 1, title: t(ch.title) })} note={say()}>
      {begun &&
        ch.task.ways.map((w, i) => {
          if ((w.minHearts ?? 0) > p.hearts) return null
          const goal = props.saved.goals[a.id]?.[i]
          if (w.do === 'visit' && w.ending && !goal && !s!.progress[i]) return null
          const { have, need } = props.progress(a, i)
          return (
            <ui.Step
              key={i}
              state={ready.includes(i) ? 'done' : 'now'}
              name={`${goal?.fallback ? t('st.alternate', { task: t(w.label) }) : t(w.label)}${w.minHearts ? ` (${t('st.friend')})` : ''}`}
              note={w.hint && t(w.hint)}
              count={need > 1 ? `${Math.min(have, need)}/${need}` : undefined}
            />
          )
        })}
      <small>
        <ui.Words>{t('st.rewards', { what: props.rewardText(a, ch) })}</ui.Words>
      </small>
      {(state === 'done' || begun || props.offers.length > 0) && (
        <div class="cl-line">
          {props.offers.map((o) => (
            <ui.Button key={o.label} onClick={o.run}>
              {o.label}
            </ui.Button>
          ))}
          {(state === 'done' || begun) && (
            <ui.Button secondary onClick={() => props.replay(a, ch, 'open')}>
              {t('st.again')}
            </ui.Button>
          )}
          {state === 'done' && (
            <ui.Button secondary onClick={() => props.replay(a, ch, 'close')}>
              {t('st.again_end')}
            </ui.Button>
          )}
        </div>
      )}
    </ui.Step>
  )
}
