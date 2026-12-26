/** The community project's window: what will stand there, how far it has come and every way to help. */
import { t, ui, useState, type PluginApi, type Signal } from '@sdk'
import type { ProjectDef, StageDef } from './defs'
import type { Accept, ProjectState } from './logic'

interface Props {
  api: PluginApi
  /** Read to follow every change. */
  state: Signal<Record<string, ProjectState>>
  choices: ProjectDef[]
  select: (p: ProjectDef) => void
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

/** How wide the picture of what is being built is (px). */
const LARGE = 360
const num = (n: number) => n.toLocaleString(t('pr.numLocale'))

export function ProjectWindow(props: Props) {
  const p = props.project.value
  const s = p && props.state.value[p.id]
  if (!p || !s) return null
  const stages = props.stagesOf(p)
  const now = stages[s.stage]
  return (
    <>
      <ui.Heading
        end={
          <ui.Tabs label={t('pr.title')}>
            {props.choices.map((choice) => {
              const count = props.stagesOf(choice).length
              const done = props.state.value[choice.id]?.shown ?? 0
              return (
                <ui.Button key={choice.id} tab secondary={choice.id !== p.id} onClick={() => props.select(choice)}>
                  {t(choice.title)} {done === count && <ui.Icon name="check" size={18} />}
                </ui.Button>
              )
            })}
          </ui.Tabs>
        }
      >
        {t('pr.title')}
      </ui.Heading>
      <ui.Columns>
        <ui.Frame sunk grow={1.15}>
          <ui.Look key={p.id} picture={<ui.Drawing api={props.api} id={p.picture ?? ''} width={LARGE} />} name={t(p.title)} text={t(p.about)} />
          <ui.Steps label={t(p.title)} of={stages.map((x, i) => ({ label: t(x.title), state: i < s.stage ? 'done' : i === s.stage ? 'now' : undefined }))} />
        </ui.Frame>
        <ui.Frame>
          {s.blocked && (
            <ui.Note icon="warning" alert>
              {t(p.site?.kind === 'house' ? 'pr.greenhouse.space' : 'pr.space')}
            </ui.Note>
          )}
          {!s.blocked && s.shown < s.stage && <ui.Note icon="spark">{t('pr.soon')}</ui.Note>}
          {now ? <Help key={now.id} {...props} def={p} stage={now} given={s.given} /> : <Over {...props} def={p} ready={!s.blocked && s.shown === s.stage} />}
        </ui.Frame>
      </ui.Columns>
    </>
  )
}

/** Nothing more to give: who built it. */
function Over({ def, ready, ...props }: Props & { def: ProjectDef; ready: boolean }) {
  const helpers = props.helpers(def)
  ui.useActions([])
  if (!ready) return null
  return (
    <ui.Empty icon="flag">
      {t('pr.done')} {helpers.length > 0 && t('pr.helpers', { names: helpers.join(', ') })}
    </ui.Empty>
  )
}

function Help({ def, stage, given, ...props }: Props & { def: ProjectDef; stage: StageDef; given: number }) {
  const { api, portions, give } = props
  const helpers = props.helpers(def)
  const [at, setAt] = useState(() =>
    Math.max(
      0,
      stage.accepts.findIndex((a) => portions(def, a) > 0),
    ),
  )
  const chosen = stage.accepts[at]
  const n = chosen && chosen.do !== 'talk' ? portions(def, chosen) : 0
  ui.useActions([n > 0 && { button: 'go', label: t('pr.give', { n: num(n * chosen!.per) }) }])
  /** A tag is shown by one of what has it. */
  const thing = (a: Accept) => (a.item?.startsWith('#') ? api.registry('items').tagged(a.item)[0]?.id : a.item)
  return (
    <>
      <ui.Progress name={t(stage.title)} count={`${given}/${stage.need}`} value={given / stage.need} note={t('pr.any')} />
      <ui.List label={t(stage.title)}>
        {stage.accepts.map((a, i) => (
          <ui.Row
            key={i}
            icon={<ui.Picture api={api} item={a.do === 'item' ? thing(a) : undefined} icon={a.do === 'talk' ? 'people' : 'coin'} color="#d79a1f" size={44} />}
            name={props.nameOf(a)}
            note={a.do === 'talk' ? t('pr.talk.how') : t(a.per > 1 ? 'pr.worth' : 'pr.worth.one', { n: a.worth, per: num(a.per) })}
            count={a.do === 'talk' ? undefined : t('pr.have', { n: num(props.available(a)) })}
            dim={a.do !== 'talk' && !portions(def, a)}
            chosen={i === at}
            onChoose={() => setAt(i)}
            onUse={a.do !== 'talk' && portions(def, a) ? () => give(def.id, i) : undefined}
          />
        ))}
      </ui.List>
      {helpers.length > 0 && <ui.Note icon="heart">{t('pr.helpers', { names: helpers.join(', ') })}</ui.Note>}
      <ui.Note icon="gift">{t('pr.reward', { what: props.rewardText(def) })}</ui.Note>
    </>
  )
}
