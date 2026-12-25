/** The island board: today's tasks, rewards for Pubbles, achievements, the island rating and projects. */
import { type Entity, formatNumber, type PluginApi, type RegistryView, type Services, type Signal, t, ui, useState } from '@sdk'
import type { AchievementDef, ProjectDef, QuestState, QuestsConfig, RewardDef, TaskDef } from './index'
import { tierOf } from './logic'

interface Props {
  api: PluginApi
  cfg: QuestsConfig
  state: Signal<QuestState>
  touch: () => void
  tasks: RegistryView<TaskDef>
  achievements: RegistryView<AchievementDef>
  /** The Pubbles catalogue for today. */
  catalog: () => RewardDef[]
  projects: RegistryView<ProjectDef>
  rating: () => Services['rating:island']
  fund: (p: ProjectDef, actor: Entity) => string | null
  roll: () => void
}

type Tab = 'tasks' | 'rewards' | 'achievements' | 'island'

const bar = (share: number, color = 'var(--ui-accent)') => (
  <span style={{ display: 'block', height: '6px', borderRadius: '3px', background: 'var(--ui-line)', overflow: 'hidden' }}>
    <span style={{ display: 'block', height: '100%', width: `${Math.round(Math.min(1, share) * 100)}%`, background: color }} />
  </span>
)

export function Board(props: Props) {
  const { api } = props
  props.roll()
  const s = props.state.value
  const [tab, setTab] = useState<Tab>('tasks')
  const [note, setNote] = useState('')
  const items = api.registry('items')
  const actor = api.entities.player()
  const fmt = formatNumber
  const tabs: Array<[Tab, string]> = [
    ['tasks', t('📋 Задания')],
    ['rewards', t('💠 Каталог')],
    ['achievements', t('⭐ Достижения')],
    ['island', t('🏝 Остров')],
  ]

  let body = null
  if (tab === 'tasks') {
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {s.tasks.map((task) => {
          const def = props.tasks.get(task.id)
          return (
            <div key={task.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', opacity: task.done ? 0.6 : 1 }}>
              <span style={{ width: '20px' }}>{task.done ? '✅' : '▫️'}</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: '14px' }}>{def ? t(def.text, { count: fmt(task.goal) }) : task.id}</div>
                {bar(task.progress / task.goal)}
              </div>
              <span style={{ fontSize: '12px', color: 'var(--ui-text-soft)', width: '64px', textAlign: 'right' }}>
                {fmt(task.progress)}/{fmt(task.goal)}
              </span>
              <span style={{ fontWeight: 800, width: '56px', textAlign: 'right' }}>+{def?.points ?? 0} 💠</span>
            </div>
          )
        })}
        <div style={{ fontSize: '12px', color: 'var(--ui-text-soft)' }}>
          {s.bonus
            ? t('Все задания дня выполнены — бонус получен!')
            : t('Выполните все — и получите бонус +{bonus} 💠. Новые задания — завтра утром.', { bonus: props.cfg.bonus })}
        </div>
      </div>
    )
  } else if (tab === 'rewards') {
    const buy = (r: RewardDef) => {
      if (!actor) return
      if (s.points < r.cost) return setNote(t('Не хватает пабблов.'))
      if (r.bells) {
        if (!api.services.find('economy:wallet')) return
        api.services.find('economy:wallet')?.add(r.bells)
      } else api.services.get('items:inventory').give(actor, r.item, r.count, { quiet: true, fresh: true })
      s.points -= r.cost
      props.touch()
      api.audio.play('economy:coins')
      setNote(t('Получено: {v}', { v: r.bells ? `${fmt(r.bells)} 🪙` : `${t(items.get(r.item)?.name ?? r.item)}${r.count > 1 ? ` ×${r.count}` : ''}` }))
    }
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {props.catalog().map((r) => (
            <div
              key={r.id}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '84px', gap: '2px', opacity: s.points >= r.cost ? 1 : 0.5 }}
            >
              {r.bells ? (
                <button type="button" class="cl-slotbox" style={{ fontSize: '26px' }} onClick={() => buy(r)}>
                  🪙
                </button>
              ) : (
                <ui.ItemSlot icon={api.ui.itemIcon(r.item)} count={r.count} title={t(items.get(r.item)?.name ?? r.item)} onClick={() => buy(r)} />
              )}
              <span style={{ fontSize: '11px', textAlign: 'center', lineHeight: 1.2 }}>
                {r.bells ? t('{bells} свистулек', { bells: fmt(r.bells) }) : t(items.get(r.item)?.name ?? r.item)}
              </span>
              <span style={{ fontSize: '11px', fontWeight: 800 }}>{fmt(r.cost)} 💠</span>
            </div>
          ))}
        </div>
        <div style={{ fontSize: '12px', color: 'var(--ui-text-soft)' }}>
          {note || t('У вас {points} 💠. Особые вещи в каталоге меняются каждый день.', { points: fmt(s.points) })}
        </div>
      </div>
    )
  } else if (tab === 'achievements') {
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: 'calc(50 * var(--ui-vh))', overflowY: 'auto' }}>
        {props.achievements.all().map((a) => {
          const value = s.stats[a.stat] ?? 0
          const tier = tierOf(value, a.tiers)
          const next = a.tiers[tier]
          return (
            <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '22px', width: '28px', textAlign: 'center', filter: tier ? 'none' : 'grayscale(1) opacity(.4)' }}>{a.icon}</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 800, fontSize: '14px' }}>
                  {t(a.name)} <span style={{ color: 'var(--ui-gold)' }}>{'★'.repeat(tier)}</span>
                  <span style={{ color: 'var(--ui-line)' }}>{'★'.repeat(a.tiers.length - tier)}</span>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--ui-text-soft)' }}>
                  {t(a.text, { value: fmt(value) })}
                  {next !== undefined ? t(' · следующая ступень: {next}', { next: fmt(next) }) : t(' · всё собрано!')}
                </div>
                {next !== undefined && bar(value / next, 'var(--ui-gold)')}
              </div>
            </div>
          )
        })}
      </div>
    )
  } else {
    const island = props.rating()
    const r = island.now()
    // (the hint is for the criterion with the most still to give)
    const weakest = r.parts.reduce((a, b) => (b.max - b.points > a.max - a.points ? b : a))
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ fontSize: '24px', color: 'var(--ui-gold)', letterSpacing: '1px' }}>
            {'★'.repeat(r.stars)}
            <span style={{ color: 'var(--ui-line)' }}>{'★'.repeat(10 - r.stars)}</span>
          </div>
          <div style={{ fontSize: '12px', color: 'var(--ui-text-soft)' }}>
            {t('rt.title')} · {t('rt.score', { score: r.score })} · {r.next === null ? t('rt.full') : t('rt.next', { left: r.next - r.score })}
          </div>
          {r.parts.map((p) => (
            <div key={p.id} data-rating-part={p.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                <span>{island.about(p.id).name}</span>
                <span style={{ color: 'var(--ui-text-soft)' }}>
                  {Math.round(p.points)} / {p.max}
                </span>
              </div>
              {bar(p.max ? p.points / p.max : 0, 'var(--ui-gold)')}
            </div>
          ))}
          {r.next !== null && <div style={{ fontSize: '13px' }}>💡 {island.about(weakest.id).tip}</div>}
        </div>
        <div style={{ fontWeight: 800, fontSize: '13px', color: 'var(--ui-text-soft)' }}>{t('Проекты')}</div>
        {props.projects.all().map((p) => {
          const st = s.projects[p.id]
          return (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 800 }}>
                  {t(p.name)} <span style={{ color: 'var(--ui-gold)', fontSize: '12px' }}>{'★'.repeat(p.stars)}</span>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--ui-text-soft)' }}>
                  {t(p.description)} {fmt(p.bells)} 🪙{p.items.map((it) => ` · ${t(items.get(it.item)?.name ?? it.item)} ×${it.count}`).join('')}
                </div>
              </div>
              {st?.state === 'built' ? (
                <span style={{ fontWeight: 800, color: 'var(--ui-accent)' }}>{t('Построено')}</span>
              ) : st?.state === 'funded' ? (
                <span style={{ fontSize: '12px' }}>{t('🏗 К утру')}</span>
              ) : (
                <ui.Button
                  disabled={!actor}
                  onClick={() => actor && setNote(props.fund(p, actor) ?? t('Строители взялись за «{name}» — к утру будет готово!', { name: t(p.name) }))}
                >
                  {t('Начать')}
                </ui.Button>
              )}
            </div>
          )
        })}
        {note && <div style={{ fontSize: '12px' }}>{note}</div>}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: 'min(600px, 90vw)' }}>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {tabs.map(([id, label]) => (
          <ui.Button key={id} tab secondary={tab !== id} onClick={() => (setTab(id), setNote(''))}>
            {label}
          </ui.Button>
        ))}
      </div>
      {body}
    </div>
  )
}
