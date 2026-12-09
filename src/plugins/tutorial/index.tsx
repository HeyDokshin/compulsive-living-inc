/**
 * First-days tutorial: a small card with one step at a time. Steps live in the `tutorial:steps`
 * registry — other plugins add theirs — and belong to an island day: day 1 walks, digs and meets the
 * neighbours, later days add catching, the museum, crafting, trade and the house. They complete on
 * game events or a polled check, in any order, even before their day. Progress is saved per island.
 */
import { definePlugin, signal, ui, type Entity, type GameEvents, type PluginApi, type RegistryEntry, type Signal } from '@sdk'
import { finishedBy, lessonFor } from './days'

export interface TutorialStep extends RegistryEntry {
  order: number
  /** Island day the step appears on (1 = the first, default). */
  day?: number
  text: string
  /** Key caps on the card: input actions (`player:use` — follows the player's bindings) or plain text. */
  keys?: string[]
  /** Said differently on a touch screen (no keys, no mouse), with its own caps (on-screen buttons' icons). */
  touch?: string
  touchKeys?: string[]
  /** Completes when this event fires (and `when` agrees, if given). */
  event?: keyof GameEvents
  when?(payload: never, api: PluginApi): boolean
  /** Or: completes when this returns true (checked a few times per second). */
  check?(api: PluginApi): boolean
}

declare module '@sdk' {
  interface Registries {
    'tutorial:steps': TutorialStep
  }
  interface GameHooks {
    /** Hide the card for now (an introduction teaches its own way): return true. Checked a few times a second. */
    'tutorial:hidden': { value: boolean; ctx: Record<string, never> }
  }
}

interface Progress {
  done: string[]
  skipped: boolean
  /** Day index the island started on (-1 = not known yet). */
  startDay: number
}

const FRESH: Progress = { done: [], skipped: false, startDay: -1 }

export default definePlugin({
  id: 'tutorial',
  version: '0.2.0',
  description: 'Обучение первых дней',
  optionalDependsOn: ['items', 'tools', 'player'],

  setup(api) {
    const steps = api.createRegistry<TutorialStep>('tutorial:steps')
    const progress = signal<Progress>(FRESH)
    api.save.register<Progress>({
      version: 2,
      save: () => progress.value,
      load: (d) => (progress.value = d),
      // v1 knew only the first day and stored `finished`.
      migrate: (old) => {
        const o = old as { done: string[]; skipped: boolean; finished: boolean }
        return { done: o.done, skipped: o.skipped || o.finished, startDay: -1 }
      },
    })
    api.events.on('session:started', () => {
      if (progress.value.startDay < 0) progress.value = { ...progress.value, startDay: api.time.dayIndex }
    })
    // The card also appears on its own when a new day begins.
    const today = signal(1)
    const syncDay = () => (today.value = Math.max(1, api.time.dayIndex - progress.value.startDay + 1))
    api.events.on('session:started', syncDay)
    // going back to an earlier date doesn't take the lessons back a day
    api.events.on('time:day', ({ back }) => (back ? (today.value = Math.max(today.value, api.time.dayIndex - progress.value.startDay + 1)) : syncDay()))

    let start: { x: number; z: number } | null = null
    const player = (): Entity | undefined => {
      for (const e of api.entities.world.with('player', 'transform')) return e
      return undefined
    }
    const heldIs = (tag: string) => {
      const p = player()
      const held = p ? api.interactions.held(p) : null
      return !!held && api.registry('items').isTagged(held, tag)
    }

    const defaults: TutorialStep[] = [
      {
        id: 'tutorial:walk',
        order: 10,
        text: 'Прогуляйтесь по острову — клавишами или кликом мыши по клетке.',
        keys: ['player:up', 'player:left', 'player:down', 'player:right', 'player:click'],
        touch: 'Прогуляйтесь по острову — коснитесь клетки, куда идти.',
        touchKeys: ['player:click'],
        check: () => {
          const t = player()?.transform
          if (!t) return false
          start ??= { x: t.x, z: t.z }
          return Math.hypot(t.x - start.x, t.z - start.z) > 4
        },
      },
      {
        id: 'tutorial:pockets',
        order: 30,
        text: 'Загляните в карманы — там ваши инструменты.',
        keys: ['items:pockets'],
        event: 'ui:opened',
        when: (p: GameEvents['ui:opened']) => p.id === 'items:pockets',
      },
      {
        id: 'tutorial:shovel',
        order: 40,
        text: 'Возьмите в руки лопату.',
        keys: ['items:cycleTool'],
        check: () => heldIs('#core:shovels'),
      },
      {
        id: 'tutorial:dig',
        order: 50,
        text: 'Выкопайте ямку на траве или песке.',
        keys: ['player:use'],
        event: 'interaction:performed',
        when: (p: GameEvents['interaction:performed']) => p.id === 'tools:dig',
      },
      {
        id: 'tutorial:pickup',
        order: 60,
        text: 'Найдите на пляже ракушку и подберите её.',
        keys: ['player:use'],
        event: 'items:picked' as keyof GameEvents,
      },
      {
        id: 'tutorial:menu',
        order: 70,
        text: 'Меню — сохранения и настройки. Игра сохраняется сама. А внешность меняют на C.',
        keys: ['Esc'],
        touch: 'Меню — сохранения и настройки. Игра сохраняется сама.',
        touchKeys: ['engine:menu'],
        event: 'ui:opened',
        when: (p: GameEvents['ui:opened']) => p.id === 'engine:menu',
      },
    ]
    for (const s of defaults) steps.register(s)

    const complete = (id: string) => {
      const p = progress.value
      if (p.skipped || p.done.includes(id)) return
      const done = [...p.done, id]
      progress.value = { ...p, done }
      api.audio.play('ui:pop')
      const pl = player()?.transform
      if (pl) api.fx.burst('core:sparkle', { x: pl.x, y: pl.y + 1.2, z: pl.z }, { amount: 0.6 })
      const finished = finishedBy(steps.all(), done, id)
      if (finished === 'all') api.ui.toast('Обучение пройдено! Хорошей жизни на острове ✿', { ms: 4000 })
      else if (finished === 'day' && !lessonFor(steps.all(), done, today.value)) api.ui.toast('На сегодня всё! Новые советы — завтра ✿', { ms: 4000 })
    }

    // Event-driven steps: one subscription per distinct event, rebuilt when steps are added
    // (other plugins may register theirs after this one).
    let unsubscribe: Array<() => void> = []
    const subscribe = () => {
      unsubscribe.forEach((off) => off())
      const byEvent = new Map<string, TutorialStep[]>()
      for (const s of steps.all()) if (s.event) byEvent.set(s.event, [...(byEvent.get(s.event) ?? []), s])
      unsubscribe = [...byEvent].map(([event, list]) =>
        api.events.on(event as keyof GameEvents, (payload: unknown) => {
          for (const s of list) if (!s.when || s.when(payload as never, api)) complete(s.id)
        }),
      )
    }
    subscribe()
    // The card re-renders when steps are added later by other plugins.
    const stepsVersion = signal(0)
    steps.onChange(() => {
      subscribe()
      stepsVersion.value++
    })
    // Someone else is teaching right now (checked with the polled steps).
    const hidden = signal(false)
    // Polled steps.
    let poll = 0
    api.systems.add({
      id: 'check',
      phase: 'update',
      run: ({ dt }) => {
        if ((poll -= dt) > 0) return
        poll = 0.25
        hidden.value = api.hooks.run('tutorial:hidden', false, {})
        const p = progress.value
        if (p.skipped) return
        for (const s of steps.all()) if (s.check && !p.done.includes(s.id) && s.check(api)) complete(s.id)
      },
    })

    api.ui.slot('hud.topLeft', () => (hidden.value ? null : <Card api={api} progress={progress} today={today} stepsVersion={stepsVersion} />))
    api.commands.register({
      name: 'tutorial',
      description: 'Обучение: tutorial reset — начать заново, skip — пропустить, day <n> — советы этого дня',
      usage: '[reset | skip | day <n>]',
      run: ([a, n]) => {
        if (a === 'reset') progress.value = { ...FRESH, startDay: api.time.dayIndex }
        if (a === 'day') progress.value = { ...progress.value, startDay: api.time.dayIndex - Math.max(1, Number(n) || 1) + 1 }
        if (a === 'skip') progress.value = { ...progress.value, skipped: true }
        syncDay()
        const p = progress.value
        return `день ${today.value}: ${p.done.length}/${steps.all().length}${p.skipped ? ' (пропущено)' : ''}`
      },
    })
  },
})

function Card({ api, progress, today, stepsVersion }: { api: PluginApi; progress: Signal<Progress>; today: Signal<number>; stepsVersion: Signal<number> }) {
  stepsVersion.value
  const p = progress.value
  if (p.skipped || api.ui.modalOpen.value) return null
  const lesson = lessonFor(api.registry('tutorial:steps').all(), p.done, today.value)
  if (!lesson) return null
  const { current, steps: all } = lesson
  const doneToday = all.filter((s) => p.done.includes(s.id)).length
  const touch = api.input.device.value === 'touch'
  const text = (touch && current.touch) || current.text
  const keys = (touch && current.touch ? current.touchKeys : current.keys) ?? []
  return (
    <div
      class="cl-glass cl-task-card"
      style={{
        borderRadius: '22px',
        padding: '13px 16px',
        maxWidth: '296px',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        animation: 'cl-pop .25s cubic-bezier(.3,1.4,.5,1)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
        <span style={{ fontWeight: 800, fontSize: '12px', color: 'var(--ui-text-soft)', letterSpacing: '.01em' }}>
          День {lesson.day} · {doneToday + 1}/{all.length}
        </span>
        <button
          onClick={() => (progress.value = { ...p, skipped: true })}
          style={{ border: 0, background: 'none', color: 'var(--ui-text-soft)', font: '700 12px var(--ui-font)', cursor: 'pointer', textShadow: 'inherit' }}
        >
          Пропустить
        </button>
      </div>
      <div style={{ fontWeight: 700, fontSize: '15px', lineHeight: 1.35 }}>{text}</div>
      {keys.length ? (
        <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
          {keys.map((k) => (
            <ui.Key key={k}>{k.includes(':') ? api.input.keyLabel(k) : k}</ui.Key>
          ))}
        </div>
      ) : null}
      <div style={{ height: '5px', background: 'rgba(255, 255, 255, .24)', borderRadius: '999px', overflow: 'hidden' }}>
        <div style={{ width: `${(doneToday / all.length) * 100}%`, height: '100%', background: 'var(--ui-accent)', transition: 'width .4s' }} />
      </div>
    </div>
  )
}
