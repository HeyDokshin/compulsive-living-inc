/** The festivals of the year, the nearest first: when, how far its story has come; and one of them opened, step by step. */
import { sayDay, t, ui, useState, type PluginApi, type Signal } from '@sdk'
import { PARTS, activeStep, tracked, type ArcState } from './arc'
import { titleKey, type ArcDef, type ArcStatus, type FestStepDef, type Saved } from './defs'

export interface Fair {
  /** Its event in the calendar. */
  id: string
  name: string
  note: string
  icon: string
  color: string
  /** Its days, going on or the next ones, and whether its guest is here to prepare it. */
  from: number
  to: number
  preparing: boolean
  /** The story it has. */
  arc?: ArcDef
}

interface Props {
  api: PluginApi
  state: Signal<Saved>
  /** The festival looked at step by step (null: the list). */
  opened: Signal<string | null>
  fairs: () => Fair[]
  order: (arc: string) => readonly FestStepDef[]
  status: (def: ArcDef) => ArcStatus
  year: (def: ArcDef) => number
  activities: (def: ArcDef, s: ArcState) => readonly FestStepDef[]
}

/** How large the picture of an opened festival is (px). */
const LARGE = 200

/** What it leaves one with is its picture; one without a story has its sign. */
const Shown = ({ api, of, size }: { api: PluginApi; of: Fair; size: number }) => (
  <ui.Picture api={api} item={of.arc?.parts.evening.reward?.items?.[0]?.item} icon={of.icon} color={of.color} size={size} />
)

/** The story as it stands: null when it is not begun this year. */
function playedBy({ state, status }: Props, def: ArcDef): ArcState | null {
  const st = status(def)
  return st === 'live' || st === 'memory' || st === 'finished' ? (state.value.arcs[def.id] ?? null) : null
}

export function Journal(props: Props) {
  const { api, opened } = props
  const fairs = props.fairs()
  const today = api.time.dayIndex
  const [id, setId] = useState(opened.peek() ?? fairs[0]?.id)
  const now = fairs.find((f) => f.id === id) ?? fairs[0]
  const show = api.services.find('calendar:show')
  const open = fairs.find((f) => f.id === opened.value)
  const toCalendar = now && show && (() => show(now.from))
  ui.useActions([
    toCalendar && { button: 'go', label: t('fest.to.calendar'), key: 'Enter', run: toCalendar },
    open && { button: 'back', label: t('fest.back') },
    !open && now?.arc && { button: 'y', label: t('fest.steps'), key: 'KeyR', run: () => void (opened.value = now.id) },
  ])
  if (open?.arc) return <Story {...props} fair={open} def={open.arc} onUse={toCalendar} />
  const when = (f: Fair) => {
    if (f.from <= today) return t('fest.on', { day: sayDay(f.to) })
    return f.preparing ? t('fest.soon', { day: sayDay(f.from) }) : sayDay(f.from)
  }
  return (
    <>
      <ui.Heading>{t('fest.journal')}</ui.Heading>
      {!now ? (
        <ui.Empty icon="lantern">{t('fest.journal.empty')}</ui.Empty>
      ) : (
        <ui.List label={t('fest.journal')}>
          {fairs.map((f) => {
            const story = f.arc && far(props, f.arc)
            return [
              <h3 key={`${f.id}:when`}>{when(f)}</h3>,
              <ui.Row
                key={f.id}
                icon={<Shown api={api} of={f} size={story ? 56 : 44} />}
                name={f.name}
                note={story ? story.note : f.note}
                value={story?.value}
                count={story && `${story.done}/${story.all}`}
                chosen={f === now}
                onChoose={() => setId(f.id)}
                onUse={toCalendar}
              />,
            ]
          })}
        </ui.List>
      )}
    </>
  )
}

/** How far a festival's story has come, and what is to be done now. */
function far(props: Props, def: ArcDef) {
  const played = playedBy(props, def)
  const status = props.status(def)
  const needed = props.order(def.id).filter((x) => !x.optional)
  const done = played ? needed.filter((x) => played.done.includes(x.id)).length : 0
  const step = played && status !== 'finished' ? activeStep(needed, played) : null
  const note = step && played ? t(titleKey(step, played), { count: tracked(step, played).count }) : t(`fest.state.${status}`, { year: props.year(def) })
  return { done, all: needed.length, value: done / Math.max(1, needed.length), note }
}

/** One festival: its picture, and its three parts with what was done, what is to be done and the evening's activities. */
function Story({ fair, def, onUse, ...props }: Props & { fair: Fair; def: ArcDef; onUse?: () => void }) {
  const played = playedBy(props, def)
  const status = props.status(def)
  const order = props.order(def.id)
  const active = played && status !== 'finished' ? activeStep(order, played) : null
  const open = played && status !== 'finished' ? props.activities(def, played) : []
  // what was done, what is being done, and the activities one may do now
  const shown = played ? order.filter((x) => played.done.includes(x.id) || x === active || open.includes(x)) : []
  const [id, setId] = useState((active ?? shown[0])?.id)
  const chosen = shown.find((x) => x.id === id) ?? shown[0]
  const about = played?.owed.length
    ? t('fest.reward.owed')
    : played
      ? t(`fest.state.${status}`, { year: props.year(def) })
      : t(status === 'never' ? 'fest.journal.never' : 'fest.journal.missed')
  const row = (step: FestStepDef, st: ArcState) => {
    const done = st.done.includes(step.id)
    const need = tracked(step, st).count
    const have = done ? need : (st.progress[step.id] ?? 0)
    return (
      <ui.Row
        key={step.id}
        icon={<ui.Icon name={done ? 'check' : step.optional ? 'spark' : 'lantern'} size={34} />}
        name={t(titleKey(step, st), { count: need })}
        value={!done && need > 1 ? have / need : undefined}
        count={!done && need > 1 ? t('fest.progress', { have, need }) : undefined}
        dim={done}
        chosen={step === chosen}
        onChoose={() => setId(step.id)}
        onUse={onUse}
      />
    )
  }
  return (
    <>
      <ui.Heading>{fair.name}</ui.Heading>
      <ui.Frame sunk>
        <ui.Look beside picture={<Shown api={props.api} of={fair} size={LARGE} />} name={sayDay(fair.from)} text={about} />
      </ui.Frame>
      {played && (
        <ui.Frame>
          <ui.List label={fair.name}>
            {PARTS.map((part) => {
              const steps = shown.filter((x) => x.part === part)
              return steps.length > 0 && [<h3 key={part}>{t(def.parts[part].title)}</h3>, ...steps.map((x) => row(x, played))]
            })}
          </ui.List>
        </ui.Frame>
      )}
    </>
  )
}
