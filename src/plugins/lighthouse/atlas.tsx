/** The island atlas: the lighthouse story so far, Efim's pages — a map, the finds and his notes — and the way to the finale. */
import { t, ui, useState, type ComponentChildren, type PluginApi, type RegistryView, type Signal } from '@sdk'
import { PageMap } from './atlasMap'
import type { ChapterDef, FindDef, Opens, PageDef, QuestDef, Reward, Saved } from './defs'
import type { FinaleChapterView, LighthouseFinale } from './finaleSetup'
import { activeQuest, progressOf } from './story'

interface Props {
  api: PluginApi
  cfg: { hintRadius: number }
  state: Signal<Saved>
  order: () => readonly QuestDef[]
  chapters: RegistryView<ChapterDef>
  finds: RegistryView<FindDef>
  pages: RegistryView<PageDef>
  opened: (what: Opens) => boolean
  rewardText: (r: Reward | undefined) => string
  questTitle: (q: QuestDef) => string
  finale: LighthouseFinale
  told: () => boolean
}
type Part = 'story' | 'pages' | 'finale'

const LIGHT_NAMES: Record<string, string> = { star: 'lh.s.c4_end.a_star', home: 'lh.s.c4_end.a_home', island: 'lh.s.c4_end.a_island' }
/** A chapter's picture: what its end opens on the island. */
const OPENS_ICON = { atlas: 'map', hints: 'search', tower: 'lighthouse', light: 'lantern' } as const
const PATH_ICON = { exploration: 'compass', friendship: 'heart', projects: 'hammer' } as const

/** The atlas's window. */
export function atlasWindow(props: Props): void {
  props.api.ui.window({
    id: 'lighthouse:atlas',
    title: 'lh.atlas',
    get sheet() {
      return props.state.value.story.started ? 'full' : 'card'
    },
    component: () => <Atlas {...props} />,
  })
}

export function Atlas(props: Props) {
  const [part, setPart] = useState<Part>('story')
  if (!props.state.value.story.started) return <ui.Empty icon="lighthouse">{t('lh.notStarted')}</ui.Empty>
  const tab = (id: Part, label: string) => (
    <ui.Button tab secondary={part !== id} onClick={() => setPart(id)}>
      {t(label)}
    </ui.Button>
  )
  return (
    <>
      <ui.Head title={t('lh.atlas')}>
        <ui.Tabs>
          {tab('story', 'lh.story')}
          {props.opened('atlas') && tab('pages', 'lh.pages')}
          {tab('finale', 'lh.finale')}
        </ui.Tabs>
      </ui.Head>
      {part === 'story' ? <Story {...props} /> : part === 'pages' ? <Pages {...props} /> : <FinalePanel finale={props.finale} told={props.told()} />}
    </>
  )
}

interface Line extends Pick<ui.RowProps, 'name' | 'note' | 'mark' | 'value' | 'count' | 'dim'> {
  id: string
  icon: ui.IconName
}

/** The chapters (or pages) down the side, and the chosen one beside them. */
function Chosen({ label, lines, start, children }: { label: string; lines: Line[]; start: string | undefined; children: (id: string) => ComponentChildren }) {
  const [picked, setPicked] = useState(start ?? lines[0]?.id)
  return (
    <ui.Columns>
      <ui.Frame>
        <ui.List label={label}>
          {lines.map(({ id, icon, ...line }) => (
            <ui.Row key={id} {...line} icon={<ui.Icon name={icon} size={40} />} chosen={id === picked} onChoose={() => setPicked(id)} />
          ))}
        </ui.List>
      </ui.Frame>
      {picked && children(picked)}
    </ui.Columns>
  )
}

function Story(props: Props) {
  const s = props.state.value.story
  const order = props.order()
  const active = activeQuest(order, s) as QuestDef | null
  const light = s.choices.light && LIGHT_NAMES[s.choices.light]
  const chapters = props.chapters.all().sort((a, b) => a.order - b.order)
  const of = (ch: ChapterDef) => {
    const quests = order.filter((q) => q.chapter === ch.id)
    const done = quests.filter((q) => s.done.includes(q.id)).length
    return { quests, done, over: done === quests.length, shown: done > 0 || active?.chapter === ch.id }
  }
  const nameOf = (ch: ChapterDef) => t('lh.chapter', { n: chapters.indexOf(ch) + 1, title: of(ch).shown ? t(ch.title) : '???' })
  const lines = chapters.map((ch): Line => {
    const { quests, done, over, shown } = of(ch)
    return {
      id: ch.id,
      icon: OPENS_ICON[ch.opens ?? 'atlas'],
      name: nameOf(ch),
      note: !over && shown ? props.questTitle(active!) : undefined,
      mark: over && <ui.Icon name="check" size={22} />,
      value: done / quests.length,
      count: `${done}/${quests.length}`,
      dim: !shown,
    }
  })
  return (
    <Chosen label={t('lh.story')} lines={lines} start={active?.chapter ?? chapters.at(-1)?.id}>
      {(id) => {
        const ch = props.chapters.get(id)!
        const { quests, shown } = of(ch)
        return (
          <ui.Frame sunk grow={1.5}>
            <ui.Reading
              picture={<ui.Icon name={OPENS_ICON[ch.opens ?? 'atlas']} size={72} />}
              name={nameOf(ch)}
              note={ch.reward && t('lh.reward', { what: props.rewardText(ch.reward) })}
            >
              {quests.map((q, i) => {
                const done = s.done.includes(q.id)
                if (!done && q !== active) return <ui.Step key={q.id} state="later" mark={i + 1} name="???" />
                const have = progressOf(q, s)
                const long = !done && q.count > 1
                return (
                  <ui.Step
                    key={q.id}
                    state={done ? 'done' : 'now'}
                    mark={i + 1}
                    name={props.questTitle(q)}
                    value={long ? have / q.count : undefined}
                    count={long ? t('lh.progress', { have, need: q.count }) : undefined}
                  />
                )
              })}
              {shown && ch.opens === 'atlas' && !props.opened('atlas') && <ui.Facts items={[['lock', t('lh.atlas.closed')]]} />}
              {ch.opens === 'light' && light && (
                <ui.Facts items={[['lighthouse', t('lh.light.name', { name: t(light, { island: props.api.session.name }) })]]} />
              )}
              {ch === chapters.at(-1) && !active && <ui.Facts items={[['star', t('lh.allDone')]]} />}
            </ui.Reading>
          </ui.Frame>
        )
      }}
    </Chosen>
  )
}

function Pages(props: Props) {
  const saved = props.state.value.story
  const pages = props.pages.all().sort((a, b) => a.order - b.order)
  const findsOf = (id: string) => props.finds.all().filter((f) => f.page === id)
  const gotOf = (id: string) => findsOf(id).filter((f) => saved.finds.includes(f.id)).length
  const lines = pages.map((p): Line => ({
    id: p.id,
    icon: p.icon,
    name: t(p.title),
    mark: saved.pages.includes(p.id) && <ui.Icon name="check" size={22} />,
    value: gotOf(p.id) / Math.max(1, findsOf(p.id).length),
    count: `${gotOf(p.id)}/${findsOf(p.id).length}`,
  }))
  return (
    <Chosen label={t('lh.pages')} lines={lines} start={pages.find((p) => !saved.pages.includes(p.id))?.id}>
      {(id) => {
        const page = props.pages.get(id)!
        const here = findsOf(id)
        const got = gotOf(id)
        return (
          <>
            <ui.Frame flush grow={1.35}>
              <PageMap {...props} here={here} />
            </ui.Frame>
            <ui.Frame sunk grow={1.2}>
              <ui.Reading picture={<ui.Icon name={page.icon} size={56} />} name={t(page.title)} note={t(page.text)}>
                {here.map((f, i) =>
                  saved.finds.includes(f.id) ? (
                    <ui.Step key={f.id} state="done" name={t(f.title)} note={t(f.note)} />
                  ) : (
                    <ui.Step key={f.id} state="later" mark={i + 1} name="???" />
                  ),
                )}
                {!got && <small>{t('lh.page.unknown')}</small>}
                {props.opened('hints') && got < here.length && <small>{t('lh.page.hint')}</small>}
                {page.reward && <ui.Facts items={[[saved.pages.includes(id) ? 'check' : 'gift', t('lh.reward', { what: props.rewardText(page.reward) })]]} />}
              </ui.Reading>
            </ui.Frame>
          </>
        )
      }}
    </Chosen>
  )
}

/** The chapters of the finale and the steps to each. Steps of the chapters after the next one are not shown yet. */
export function FinalePanel({ finale, told }: { finale: LighthouseFinale; told: boolean }) {
  const chapters = finale.chapters()
  const next = chapters.findIndex((c) => !c.open)
  const progress = ({ state: { steps, optional } }: FinaleChapterView) => {
    const must = steps.filter((s) => !s.optional)
    return { have: must.filter((s) => s.done).length + Math.min(optional.done, optional.need), need: must.length + optional.need }
  }
  const lines = chapters.map((c, i): Line => {
    const { have, need } = progress(c)
    return {
      id: c.id,
      icon: 'lighthouse',
      name: t('lh.chapter', { n: i + 1, title: t(c.title) }),
      mark: c.open && <ui.Icon name="check" size={22} />,
      value: c.open ? 1 : have / need,
      count: c.open ? undefined : `${have}/${need}`,
      dim: !c.open && i > next,
    }
  })
  return (
    <Chosen label={t('lh.finale')} lines={lines} start={chapters[next]?.id}>
      {(id) => {
        const c = chapters.find((x) => x.id === id)!
        const step = (s: (typeof c.state.steps)[number]) => (
          <ui.Step
            key={`${s.metric}${s.optional ? '?' : ''}`}
            state={s.done ? 'done' : 'now'}
            mark={<ui.Icon name={PATH_ICON[s.path]} size={20} />}
            name={t(s.text, { count: s.count })}
            value={s.done || s.count < 2 ? undefined : s.have / s.count}
            count={s.done ? undefined : t('lh.finale.have', { have: s.have })}
          />
        )
        const steps = () => (
          <>
            {c.state.steps.filter((s) => !s.optional).map(step)}
            {c.state.optional.need > 0 && <b>{t('lh.finale.choice', { need: c.state.optional.need })}</b>}
            {c.state.steps.filter((s) => s.optional).map(step)}
            {c.state.ready && <ui.Facts items={[['star', t('lh.finale.ready')]]} />}
          </>
        )
        const shown = next < 0 || chapters.indexOf(c) <= next
        return (
          <ui.Frame sunk grow={1.5}>
            <ui.Reading picture={<ui.Icon name="lighthouse" size={72} />} name={t(c.title)} note={t(told ? 'lh.finale.about' : 'lh.finale.later')}>
              {c.open ? <ui.Facts items={[['check', t('lh.finale.open')]]} /> : shown ? steps() : <ui.Facts items={[['lock', t('lh.finale.after')]]} />}
            </ui.Reading>
          </ui.Frame>
        )
      }}
    </Chosen>
  )
}
