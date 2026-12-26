/**
 * A conversation with a villager: chat, their question of the day (three answers), gifts, requests,
 * the talk about moving away, and whatever other plugins add (`villagers:choices`: their story).
 */
import {
  type Entity,
  formatNumber,
  hash01,
  pickDaily,
  type PluginApi,
  type RegistryEntry,
  type RegistryView,
  type Signal,
  t,
  ui,
  useState,
  voiceBlip,
} from '@sdk'
import type { PersonalityDef, QuestionDef, RequestDef, Resident, VillagerDef, VillagersConfig, VillagerState } from './index'
import { askedToLeave } from './office'
import { Errand, Gifts } from './talkParts'
import { befriend, endings, fill, giftTaste, hearts, MAX_POINTS, pickLine, questionsFor, type Answer as Reply, type LineDef, type Situation } from './talk'

interface Props {
  api: PluginApi
  cfg: VillagersConfig
  who: Signal<Entity | null>
  state: Signal<VillagerState>
  touch: () => void
  defs: RegistryView<VillagerDef>
  personalities: RegistryView<PersonalityDef>
  situation: (v: VillagerDef, r: Resident) => Situation
  raining: () => boolean
  lines: RegistryView<LineDef & RegistryEntry>
  /** What they said lately (the latest last), and one more line of it. */
  said: (id: string) => readonly string[]
  remember: (id: string, line: string) => void
  questions: RegistryView<QuestionDef>
  requests: RegistryView<RequestDef>
  photoId: (v: VillagerDef) => string
}

export function Talk(props: Props) {
  const { api, cfg } = props
  const npc = props.who.value
  props.state.value // re-render on changes
  const v = npc?.villager ? props.defs.get(npc.villager.id) : undefined
  const r = v ? props.state.value.residents[v.id] : undefined
  const actor = api.entities.player()
  const inv = api.services.get('items:inventory')
  inv.version.value
  const items = api.registry('items')
  const pers = v ? props.personalities.get(v.personality) : undefined
  const today = api.time.dayIndex

  const say = (topic: string, extra: Record<string, string | number> = {}) => {
    if (!v || !r) return '…'
    const others = Object.keys(props.state.value.residents).filter((id) => id !== v.id)
    const other = props.defs.get(others[Math.floor(api.random() * others.length)] ?? '')?.name ?? 'кто-то'
    const line = pickLine(props.lines.all(), topic, { ...props.situation(v, r), raining: props.raining() }, api.random, undefined, props.said(v.id))
    if (line) props.remember(v.id, line)
    return tell(line ?? '…', { other, ...extra })
  }
  /** Their words with the names filled in. */
  const tell = (line: string, extra: Record<string, string | number> = {}) => {
    if (!v || !r) return '…'
    return fill(t(line), {
      name: t(v.name),
      phrase: t(v.phrase),
      animal: t(v.animal),
      player: api.session.player || t(cfg.playerName),
      ...endings(v.she),
      hearts: hearts(r.points),
      ...Object.fromEntries(Object.entries(extra).map(([key, value]) => [key, typeof value === 'string' ? t(value) : value])),
    })
  }
  const add = (n: number) => {
    if (!r) return
    r.points = befriend(r.points, n)
    props.touch()
  }

  const [line, setText] = ui.useLine(() => {
    if (!r) return '…'
    let first = say(r.met ? 'greet' : 'hello')
    r.met = true
    if (r.talkDay !== today) {
      r.talkDay = today
      r.points = Math.min(MAX_POINTS, r.points + cfg.talkPoints)
    }
    if (r.leaving >= 0) first = `${first} ${say('leaving')}`
    props.touch()
    return first
  })
  const [mode, setMode] = useState<'talk' | 'gift'>('talk')
  /** The request they are speaking of now. */
  const [about, setAbout] = useState<string | null>(null)
  /** The question they are waiting for an answer to. */
  const [question, setQuestion] = useState<QuestionDef | null>(null)
  ui.useActions(mode === 'gift' ? [{ button: 'back', label: t('Назад'), run: () => setMode('talk') }] : [])
  if (!npc || !v || !r || !actor) return null
  const h = hearts(r.points)

  const req = r.request
  const wanted = req?.id ? props.requests.get(req.id) : undefined
  /** What they give for what they asked: said before, so it's clear what it's for. */
  const rewardText = (q: RequestDef) =>
    [
      q.reward.item && `${t(items.get(q.reward.item)?.name ?? q.reward.item)}${(q.reward.count ?? 1) > 1 ? ` ×${q.reward.count}` : ''}`,
      q.reward.bells && `${formatNumber(q.reward.bells)} 🪙`,
    ]
      .filter(Boolean)
      .join(', ')
  const bring = () => {
    if (!wanted || inv.count(actor, wanted.item) < wanted.count) return
    inv.remove(actor, wanted.item, wanted.count)
    r.request = null
    r.helped = wanted.item
    add(cfg.requestPoints)
    if (wanted.reward.bells) api.services.find('economy:wallet')?.add(wanted.reward.bells)
    if (wanted.reward.item) {
      const left = inv.add(actor, wanted.reward.item, wanted.reward.count ?? 1, { quiet: true })
      if (left && actor.transform) inv.spawnDrop(wanted.reward.item, left, actor.transform.x, actor.transform.y, actor.transform.z)
    }
    api.events.emit('villagers:helped', { id: v.id, item: wanted.item })
    api.deeds.did('help', { id: v.id, facts: { item: wanted.item } })
    setText(`${say('request_thanks', { item: items.get(wanted.item)?.name ?? wanted.item })} (+${rewardText(wanted)})`)
    setMode('talk')
  }
  const reward = () => {
    const [lo, hi] = cfg.requestBells
    const bells = Math.round((lo + api.random() * (hi - lo)) / 10) * 10
    api.services.find('economy:wallet')?.add(bells)
    return bells
  }
  const give = (id: string, index: number) => {
    const name = items.get(id)?.name ?? id
    if (wanted?.item === id) {
      // what they asked for is not a gift: all of it at once
      if (inv.count(actor, id) >= wanted.count) return bring()
      return setText(say('request_waiting', { request: wanted.label }))
    }
    const asked = !!req?.tag && items.isTagged(id, req.tag)
    if (!asked && r.giftDay === today && r.gifts >= cfg.giftsPerDay) return setText(say('gift_full'))
    if (inv.of(actor)?.slots[index]?.id !== id || !inv.take(actor, index, 1)) return
    if (asked) {
      r.request = null
      r.helped = id // a thank-you letter tomorrow
      add(cfg.requestPoints)
      api.events.emit('villagers:helped', { id: v.id, item: id })
      api.deeds.did('help', { id: v.id, facts: { item: id } })
      const bells = reward()
      setText(`${say('request_thanks', { item: name })} (+${formatNumber(bells)} 🪙)`)
      setMode('talk')
      return
    }
    r.gifts = (r.giftDay === today ? r.gifts : 0) + 1
    r.giftDay = today
    const taste = giftTaste(
      id,
      (t) => items.isTagged(id, t),
      { likes: pers?.likes ?? [], dislikes: pers?.dislikes ?? [], favourite: v.favourite?.of, hated: v.hated?.of },
      items.get(id)?.price ?? 0,
    )
    add(cfg.giftPoints[taste])
    if (taste === 'favourite' || taste === 'love') r.thanks = id // they'll write about it
    api.events.emit('villagers:gifted', { id: v.id, item: id, taste })
    api.deeds.did('gift', { id: v.id, facts: { item: id, taste } })
    api.services
      .find('emotes:show')
      ?.show(npc, taste === 'love' || taste === 'favourite' ? 'emotes:love' : taste === 'dislike' || taste === 'hated' ? 'emotes:question' : 'emotes:gift')
    let reply = say(`gift_${taste}`, { item: name })
    // a best friend's photo, once
    const decor = api.services.find('decor:pieces')
    if (hearts(r.points) >= 5 && !r.photo && decor) {
      const photo = decor.itemId(props.photoId(v), 'default')
      if (inv.add(actor, photo, 1, { quiet: true }) === 0) {
        r.photo = true
        reply = `${reply} ${say('photo')}`
      }
    } else if ((taste === 'love' || taste === 'favourite') && h >= cfg.giftBackFrom && api.random() < cfg.giftBackChance && decor) {
      // something back: a piece of furniture
      const pieces = decor.all().filter((p) => p.price > 0 && !p.unique && !p.given)
      const p = pieces[Math.floor(api.random() * pieces.length)]
      const variants = p?.variants.filter((v) => !v.combo) ?? []
      const variant = variants[Math.floor(api.random() * variants.length)]
      if (p && variant) {
        const back = decor.itemId(p.id, variant.id)
        inv.give(actor, back, 1, { quiet: true, fresh: true })
        reply = `${reply} ${say('gift_back', { item: items.get(back)?.name ?? back })}`
      }
    }
    props.touch()
    setText(reply)
    setMode('talk')
  }
  // a chat; now and then they let slip what they adore or can't stand (once they know you a little)
  const chat = () => {
    setAbout(null)
    // once a day, when there is something they'd like to ask
    if (r.askDay !== today && hash01(api.world.seed, today, `${v.id}:ask`, 0) < cfg.questionChance) {
      const q = pickDaily(questionsFor(props.questions.all(), v, r.answers ?? {}), 1, api.world.seed, today, `${v.id}:question`)[0]
      if (q) {
        setQuestion(q)
        return setText(tell(q.text))
      }
    }
    const fancy = api.random() < 0.5 ? v.favourite : v.hated
    if (fancy && h >= 1 && api.random() < cfg.hintChance) return setText(say(fancy === v.favourite ? 'hint_favourite' : 'hint_hated', { fancy: fancy.label }))
    setText(say('chat'))
  }
  const reply = (q: QuestionDef, a: Reply) => {
    r.askDay = today
    r.answers = { ...r.answers, [q.id]: a.fit }
    add(cfg.answerPoints[a.fit])
    setQuestion(null)
    setText(tell(a.reply))
  }
  const ask = () => {
    if (req) {
      setAbout(req.id ?? null)
      return setText(say('request_waiting', { request: req.label }))
    }
    const wish = pickDaily(
      props.requests.all().filter((q) => items.has(q.item) && (!q.villager || q.villager === v.id) && (!q.personality || q.personality === v.personality)),
      1,
      api.world.seed,
      today,
      `${v.id}:request`,
    )[0]
    // the same all day: asking again changes nothing
    if (!wish || r.requestDay === today || hash01(api.world.seed, today, `${v.id}:wish`, 0) > cfg.requestChance) {
      r.requestDay = today
      props.touch()
      return setText(say('request_none'))
    }
    r.request = { id: wish.id, label: wish.label }
    r.requestDay = today
    props.touch()
    setAbout(wish.id)
    setText(tell(wish.text))
  }

  const gifts = [
    ...(inv.of(actor)?.slots ?? []).flatMap((s, index) =>
      s && (items.get(s.id)?.price ?? 0) > 0 && !items.isTagged(s.id, '#core:tools') ? [{ ...s, index }] : [],
    ),
  ]
  const leaving = r.leaving >= 0
  const scene = api.services.find('cutscene:talk')
  return (
    <div>
      <ui.Dialogue
        speaker={t(v.name)}
        about={
          <>
            <ui.Hearts value={h} label={t('Дружба: {n} из 5', { n: h })} />
            <small>{t(cfg.levels[h] ?? '')}</small>
          </>
        }
        {...line}
        typeSpeed={pers?.speed ?? 0.028}
        onBlip={(i, s) => (voiceBlip(api, pers?.voice ?? 320, i, s), scene?.letter(i, s))}
        onTyping={(on) => scene?.typing(on)}
        onLine={(t) => scene?.line(t)}
      >
        {mode === 'gift' && <Gifts api={api} things={gifts} onGive={give} />}
        {mode === 'talk' && !question && !leaving && wanted && about === wanted.id && <Errand api={api} wish={wanted} have={inv.count(actor, wanted.item)} />}
        <ui.Choices
          even={!!question || leaving}
          items={
            question
              ? pickDaily(question.answers, question.answers.length, api.world.seed, today, question.id).map((a): [string, () => void] => [
                  tell(a.text),
                  () => reply(question, a),
                ])
              : leaving
                ? [
                    [
                      t('Оставайся!'),
                      () => {
                        const theirIdea = !api.time.claimed(askedToLeave(v.id, r.leaving))
                        r.leaving = -1
                        add(theirIdea ? cfg.stayPoints : 0)
                        setText(say('stay'))
                      },
                    ],
                    [t('Решать тебе, я пойму'), () => setText(say('leaving_think'))],
                    [
                      t('Удачи на новом месте'),
                      () => {
                        r.leaving = today + 1
                        props.touch()
                        setText(say('farewell'))
                      },
                    ],
                  ]
                : [
                    mode === 'gift' ? [t('Назад'), () => setMode('talk'), 'left'] : [t('Поболтать'), chat, 'speech'],
                    ...(mode === 'talk'
                      ? api.hooks.run('villagers:choices', [], { id: v.id, npc }).map(([label, run]): ui.Answer => [label, run, 'book'])
                      : []),
                    mode === 'talk' && !!wanted && inv.count(actor, wanted.item) >= wanted.count && [`${t('Отдать')} ${t(wanted.label)}`, bring, 'check'],
                    mode === 'talk' && gifts.length > 0 && [t('Подарить'), () => setMode('gift'), 'gift'],
                    mode === 'talk' && [req ? t('Что принести?') : t('Помочь чем-нибудь?'), ask, 'basket'],
                    [t('Пока!'), () => api.ui.close(), 'hand'],
                  ]
          }
        />
      </ui.Dialogue>
    </div>
  )
}
