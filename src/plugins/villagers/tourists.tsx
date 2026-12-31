/**
 * Tourists (stage 36): as the island's rating grows, people who don't live here come to look at it,
 * one at a time, and stand near the middle of the island for a day. Talk to one and ask them to stay:
 * that is how neighbours without a story of their own move in. Who comes, how often and whether they
 * may stay is pure (tourism.ts); the numbers are config (`tourists`).
 */
import { registerStrings, signal, t, ui, useState, voiceBlip, z, type Entity, type PluginApi, type RegistryView, type Signal } from '@sdk'
import type { VillagersConfig } from './config'
import { bringUpToDate, modelIn, shadowOf, type dressOf as dress } from './dress'
import { mayInvite, noTourists, touristEvery, tourMorning, type Refusal } from './tourism'
import type { VillagerDef, VillagerState } from './types'

/** Tourists, for those who invite them from elsewhere (the island office). */
export interface Tourists {
  /** The one on the island now. */
  here(): string | null
  /** Who comes next, in order. */
  queue(): readonly string[]
  /** Ask the one who is here to stay: null when they moved in, else why not (`space`: no room for a house). */
  invite(): Refusal | 'space' | 'nobody' | null
}

declare module '@sdk' {
  interface Components {
    /** Someone who came to look at the island (not kept: put back from the villagers' state). */
    tourist?: { id: string }
  }
  interface Services {
    'villagers:tourists': Tourists
  }
  interface GameEvents {
    'villagers:tourist': { id: string; came: boolean }
  }
}

registerStrings('ru', {
  'vt.title': 'Турист',
  'vt.speaker': '{name}, {animal} · в гостях на острове',
  'vt.talk': 'Поговорить: {name}',
  'vt.came': 'На острове гость: {name}. Можно позвать жить!',
  'vt.news.came': 'На острове турист: {name}.',
  'vt.news.left': '{name} продолжает путешествие — уже не на острове.',
  'vt.greet': 'Какой уютный остров! Я {name}, здесь всего на денёк.',
  'vt.ask': 'Позвать жить на острове',
  'vt.bye': 'Хорошего дня!',
  'vt.yes': 'Правда можно? Тогда я за вещами — и сразу сюда!',
  'vt.full': 'Спасибо, но у вас и так полно соседей: на острове живут все, кто помещается.',
  'vt.rating': 'Я подумаю, когда остров станет чуть наряднее.',
  'vt.space': 'Я бы с радостью, да дом поставить негде. Освободите ровное место?',
})
registerStrings('en', {
  'vt.title': 'Tourist',
  'vt.speaker': '{name}, {animal} · visiting the island',
  'vt.talk': 'Talk: {name}',
  'vt.came': '{name} has dropped by the island. You could ask them to stay!',
  'vt.news.came': 'A tourist has dropped by the island: {name}.',
  'vt.news.left': '{name} has travelled on.',
  'vt.greet': 'What a cosy island! I’m {name}, here just for the day.',
  'vt.ask': 'Ask them to live on the island',
  'vt.bye': 'Have a nice day!',
  'vt.yes': 'May I really? Then I’ll fetch my things and come straight back!',
  'vt.full': 'Thank you, but you have plenty of neighbours: everyone the island has room for lives here.',
  'vt.rating': 'I might think about it once the island is a little prettier.',
  'vt.space': 'I would stay, but there is nowhere to put a house. Could you clear some level ground?',
})

interface Deps {
  cfg: VillagersConfig
  defs: RegistryView<VillagerDef>
  state: Signal<VillagerState>
  touch: () => void
  dressOf: (v: VillagerDef, outfitId?: string) => ReturnType<typeof dress>
  /** Those who could come as tourists: not living here, with no story that brings them by itself. */
  waiting: () => string[]
  living: () => number
  moveIn: (v: VillagerDef) => boolean
  voice: (id: string) => { voice: number; speed: number }
}

export function setupTourists(api: PluginApi, { cfg, defs, state, touch, dressOf, waiting, living, moveIn, voice }: Deps) {
  api.components.define('tourist', z.object({ id: z.string() }))
  const stars = () => api.services.find('rating:island')?.now().stars ?? null
  /** Tourists are how the others move in, once the island has a rating to bring them. */
  const active = () => stars() !== null && cfg.tourists.tiers.length > 0
  const tour = () => (state.value.tourists ??= noTourists())
  const bodies = api.entities.query('tourist', 'transform')
  const name = (v: VillagerDef) => ({ name: t(v.name), animal: t(v.animal) })

  /** The body on the island is the one the state tells of, and no other. */
  const settle = () => {
    const here = active() ? tour().here : null
    for (const e of [...bodies]) {
      if (e.tourist.id === here?.id) continue
      if (talking.value === e && api.ui.openId.value === 'villagers:tourist') api.ui.close()
      api.entities.despawn(e)
    }
    const v = here && defs.get(here.id)
    if (!v) return
    const stays = bodies.first
    if (stays) {
      if (bringUpToDate(stays, v, dressOf(v))) api.render.views.refresh(stays)
      return
    }
    const cx = Math.floor(api.placement.sizeX / 2)
    const cz = Math.floor(api.placement.sizeZ / 2) + cfg.tourists.offset
    const at = api.placement.find({ x: cx, z: cz }, { front: 1, anywhere: true }, 0, cfg.tourists.range)
    if (!at) return
    const dress = dressOf(v)
    api.entities.spawn({
      name: v.name,
      transform: { x: at.x + 0.5, y: at.y, z: at.z + 0.5, rotY: 0 },
      model: modelIn(v, dress),
      biped: { speed: 0 },
      blobShadow: shadowOf(v),
      ...(dress.prop ? { inventory: { slots: [{ id: dress.prop, count: 1 }], equipped: 0 } } : {}),
      blocker: { w: 1, d: 1, h: 2 },
      tourist: { id: v.id },
      ...(dress.prop ? { inventory: { slots: [{ id: dress.prop, count: 1 }], equipped: 0 } } : {}),
    })
  }
  api.events.on('session:started', settle)

  const morning = (day: number) => {
    const n = stars()
    if (n === null) return
    const {
      state: next,
      left,
      came,
    } = tourMorning(tour(), day, {
      every: touristEvery(n, cfg.tourists.tiers),
      stay: cfg.tourists.stay,
      waiting: waiting(),
      size: cfg.tourists.queue,
      random: api.random,
    })
    state.value.tourists = next
    for (const [id, key] of [
      [left, 'vt.news.left'],
      [came, 'vt.news.came'],
    ] as const) {
      const v = id ? defs.get(id) : undefined
      if (!v) continue
      state.value.news = [...state.value.news, t(key, name(v))]
      api.events.emit('villagers:tourist', { id: v.id, came: key === 'vt.news.came' })
      if (key === 'vt.news.came') api.ui.notify(t('vt.came', name(v)), { icon: '🧳' })
    }
    settle()
    touch()
  }

  const invite = (): Refusal | 'space' | 'nobody' | null => {
    const here = tour().here
    const v = here && defs.get(here.id)
    if (!v) return 'nobody'
    const no = mayInvite(living(), cfg.maxResidents, stars() ?? 0, cfg.tourists.inviteFrom)
    if (no) return no
    if (!moveIn(v)) return 'space'
    tour().here = null
    settle()
    touch()
    return null
  }
  api.services.provide('villagers:tourists', { here: () => tour().here?.id ?? null, queue: () => tour().queue, invite })

  const talking = signal<Entity | null>(null)
  api.registry('interactions').register({
    id: 'villagers:tourist',
    entity: 'tourist',
    priority: 70,
    anim: 'none',
    label: (ctx) => {
      const v = defs.get(ctx.target!.tourist!.id)
      return v ? t('vt.talk', name(v)) : ''
    },
    when: (ctx) => !!ctx.actor.player,
    run: (ctx) => {
      talking.value = ctx.target!
      api.ui.open('villagers:tourist')
    },
  })
  api.services.find('cutscene:talk')?.conversation('villagers:tourist', () => talking.value)
  api.ui.window({
    id: 'villagers:tourist',
    get title() {
      return t('vt.title')
    },
    align: 'bottom',
    component: () => <TouristTalk api={api} who={talking} defs={defs} names={name} invite={invite} voice={voice} />,
  })

  api.commands.register({
    name: 'tourist',
    description: 'Туристы: tourist (кто здесь и кто в очереди) · tourist come (следующий приезжает сейчас) · tourist leave · tourist invite',
    usage: '[come | leave | invite]',
    run: ([what]) => {
      const s = tour()
      if (what === 'come' || what === 'leave') {
        if (s.here) s.here.until = api.time.dayIndex
        if (what === 'come') s.next = -1
        const n = stars()
        if (n === null) throw new Error('нет рейтинга острова')
        const step = tourMorning(s, api.time.dayIndex, {
          every: what === 'come' ? (touristEvery(n, cfg.tourists.tiers) ?? 1) : null,
          stay: cfg.tourists.stay,
          waiting: waiting(),
          size: cfg.tourists.queue,
          random: api.random,
        })
        state.value.tourists = step.state
        settle()
        touch()
      }
      if (what === 'invite') return invite() ?? 'переехал'
      const now = tour()
      return `здесь: ${now.here?.id ?? '—'} · очередь: ${now.queue.join(', ') || '—'} · следующий с дня ${now.next}`
    },
  })

  return { morning, active }
}

function TouristTalk({
  api,
  who,
  defs,
  names,
  invite,
  voice,
}: {
  api: PluginApi
  who: Signal<Entity | null>
  defs: RegistryView<VillagerDef>
  names: (v: VillagerDef) => Record<string, string>
  invite: () => Refusal | 'space' | 'nobody' | null
  voice: (id: string) => { voice: number; speed: number }
}) {
  const v = who.value?.tourist ? defs.get(who.value.tourist.id) : undefined
  const [line, setText] = ui.useLine(() => (v ? t('vt.greet', names(v)) : ''))
  const [staying, setStaying] = useState(false)
  if (!v) return null
  const sound = voice(v.id)
  const scene = api.services.find('cutscene:talk')
  const ask = () => {
    const no = invite()
    if (no === 'nobody') return api.ui.close()
    setStaying(no === null)
    setText(t(no === null ? 'vt.yes' : `vt.${no}`, names(v)))
  }
  return (
    <ui.Dialogue
      speaker={t('vt.speaker', names(v))}
      {...line}
      typeSpeed={sound.speed}
      onBlip={(i, s) => (voiceBlip(api, sound.voice, i, s), scene?.letter(i, s))}
      onTyping={(on) => scene?.typing(on)}
      onLine={(l) => scene?.line(l)}
    >
      <ui.Choices
        items={
          staying
            ? [[t('vt.bye'), () => api.ui.close(), 'hand']]
            : [
                [t('vt.ask'), ask, 'house'],
                [t('vt.bye'), () => api.ui.close(), 'hand'],
              ]
        }
      />
    </ui.Dialogue>
  )
}
