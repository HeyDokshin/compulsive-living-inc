/** The island board: today's tasks, the catalogue of rewards for Pubbles, and the island itself — its rating and its projects. */
import { type Entity, formatNumber, type PluginApi, type RegistryView, type Services, type Signal, t, ui, useState } from '@sdk'
import type { ProjectDef, QuestState, QuestsConfig, RewardDef, TaskDef } from './index'
import { Island } from './boardIsland'
import { toMilestones } from './milestones'

export interface BoardProps {
  api: PluginApi
  cfg: QuestsConfig
  state: Signal<QuestState>
  touch: () => void
  tasks: RegistryView<TaskDef>
  /** The Pubbles catalogue for today. */
  catalog: () => RewardDef[]
  projects: RegistryView<ProjectDef>
  rating: () => Services['rating:island']
  fund: (p: ProjectDef, actor: Entity) => string | null
  roll: () => void
}

const TABS = { tasks: Tasks, rewards: Catalogue, island: Island }
type Tab = keyof typeof TABS
const NAMES: Record<Tab, string> = { tasks: 'qb.tasks', rewards: 'qb.catalog', island: 'qb.island' }

/** How large the chosen thing is drawn (px). */
const LARGE = 340
const PAPER = 230

export function Board(props: BoardProps) {
  props.roll()
  const [tab, setTab] = useState<Tab>('tasks')
  const Open = TABS[tab]
  return (
    <>
      <ui.Heading
        end={
          <>
            <ui.Tabs label={t('Доска острова')}>
              {(Object.keys(TABS) as Tab[]).map((id) => (
                <ui.Button key={id} tab secondary={tab !== id} onClick={() => setTab(id)}>
                  {t(NAMES[id])}
                </ui.Button>
              ))}
            </ui.Tabs>
            <Leaves n={props.state.value.points} />
          </>
        }
      >
        {t('Доска острова')}
      </ui.Heading>
      <ui.Columns>
        <Open key={tab} {...props} />
      </ui.Columns>
    </>
  )
}

/** So many Pubbles, as whistles are shown. */
function Leaves({ n, size = 24 }: { n: number; size?: number }) {
  return (
    <span class="cl-coins">
      {formatNumber(n)}
      <ui.Icon name="leaf" size={size} />
    </span>
  )
}

function Tasks({ api, cfg, state, tasks }: BoardProps) {
  const s = state.value
  const [id, setId] = useState((s.tasks.find((x) => !x.done) ?? s.tasks[0])?.id)
  const now = s.tasks.find((x) => x.id === id) ?? s.tasks[0]
  ui.useActions([toMilestones(api)])
  const said = (task: QuestState['tasks'][number]) => {
    const def = tasks.get(task.id)
    return def ? t(def.text, { count: formatNumber(task.goal) }) : task.id
  }
  const paper = (task: QuestState['tasks'][number], width: number) => <ui.Drawing api={api} id={tasks.get(task.id)?.note ?? ''} width={width} />
  const done = s.tasks.filter((x) => x.done).length
  return (
    <>
      <ui.Frame grow={1.6}>
        <ui.List label={t('qb.tasks')}>
          {s.tasks.map((task) => (
            <ui.Row
              key={task.id}
              icon={paper(task, 54)}
              name={said(task)}
              value={task.progress / task.goal}
              count={task.done ? <ui.Icon name="check" size={20} /> : `${formatNumber(task.progress)}/${formatNumber(task.goal)}`}
              chosen={task === now}
              onChoose={() => setId(task.id)}
              end={
                <span class="num">
                  <Leaves n={tasks.get(task.id)?.points ?? 0} size={20} />
                </span>
              }
            />
          ))}
        </ui.List>
      </ui.Frame>
      {now && (
        <ui.Frame sunk>
          <ui.Look
            picture={paper(now, PAPER)}
            name={said(now)}
            text={now.done ? t('qb.task.done') : t('qb.task.more', { left: formatNumber(now.goal - now.progress) })}
          />
          <ui.Progress
            name={t(s.bonus ? 'qb.bonus.done' : 'qb.bonus', { bonus: cfg.bonus })}
            count={`${done}/${s.tasks.length}`}
            value={done / s.tasks.length}
          />
        </ui.Frame>
      )}
    </>
  )
}

function Catalogue({ api, state, touch, catalog }: BoardProps) {
  const s = state.value
  const items = api.registry('items')
  const goods = catalog()
  const [id, setId] = useState(goods[0]?.id)
  const now = goods.find((r) => r.id === id) ?? goods[0]
  const actor = api.entities.player()
  const nameOf = (r: RewardDef) => (r.bells ? t('qb.bells', { bells: formatNumber(r.bells) }) : t(items.get(r.item)?.name ?? r.item))
  const short = now ? now.cost - s.points : 0
  const take = (r: RewardDef) => {
    if (!actor) return
    const icon = r.bells ? 'coin' : api.ui.itemIcon(r.item)
    const say = (text: string) => void Promise.resolve(icon).then((i) => api.ui.toast(text, { icon: i }))
    if (s.points < r.cost) return say(t('qb.poor', { n: formatNumber(r.cost - s.points) }))
    if (r.bells) {
      const wallet = api.services.find('economy:wallet')
      if (!wallet) return
      wallet.add(r.bells)
    } else api.services.get('items:inventory').give(actor, r.item, r.count, { quiet: true, fresh: true })
    s.points -= r.cost
    touch()
    api.audio.play('economy:coins')
    say(t('qb.got', { name: `${nameOf(r)}${r.count > 1 ? ` ×${r.count}` : ''}` }))
  }
  ui.useActions([!!now && short <= 0 && { button: 'go', label: t('qb.take') }, toMilestones(api)])
  const picture = (r: RewardDef, size: number) => <ui.Picture api={api} item={r.item} icon="coin" color="#d79a1f" size={size} />
  const row = (r: RewardDef) => (
    <ui.Row
      key={r.id}
      icon={picture(r, 44)}
      name={nameOf(r)}
      mark={r.count > 1 && <ui.Badge>×{r.count}</ui.Badge>}
      chosen={r === now}
      dim={s.points < r.cost}
      onChoose={() => setId(r.id)}
      onUse={s.points < r.cost ? undefined : () => take(r)}
      end={
        <span class="num" data-short={s.points < r.cost || undefined}>
          <Leaves n={r.cost} size={20} />
        </span>
      }
    />
  )
  const special = goods.filter((r) => r.tag)
  return (
    <>
      <ui.Frame grow={1.6}>
        <ui.List label={t('qb.catalog')}>
          {special.length > 0 && [<h3 key="special">{t('qb.special')}</h3>, ...special.map(row)]}
          <h3>{t('qb.always')}</h3>
          {goods.filter((r) => !r.tag).map(row)}
        </ui.List>
      </ui.Frame>
      {now && (
        <ui.Frame sunk>
          <ui.Look picture={picture(now, LARGE)} name={nameOf(now)} text={t(items.get(now.item)?.description ?? '')}>
            {short > 0 && (
              <p>
                <ui.Words>{t('qb.poor', { n: formatNumber(short) })}</ui.Words>
              </p>
            )}
          </ui.Look>
        </ui.Frame>
      )}
    </>
  )
}
