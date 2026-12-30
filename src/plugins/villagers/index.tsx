/**
 * Villagers: animal neighbours with characters. Who they are, how their day goes and what they say
 * are data (content/villagers/*.json5). They walk the island on the A* grid, sleep at home at night,
 * water flowers through the same interaction matrix the player uses, chat, take gifts, ask for
 * things, become friends (5 hearts → a photo), move in every few days and sometimes think about
 * moving away. Every day they wake up in a mood, maybe in other clothes, and may have a question for
 * the player (day.ts, talk.ts): three answers, one of which fits who they are.
 *
 * Other plugins (the neighbours' stories) join in through `villagers:bond` and the `villagers:*` hooks.
 */
import { knockAnswer } from './knock'
import { definePlugin, phrase, signal, t, z, type Entity, type Signal } from '@sdk'
import { firstNeighbours, nextArrival } from './arrivals'
import { noTourists } from './tourism'
import { setupOffice } from './office'
import { setupTourists } from './tourists'
import { setupBodies } from './bodies'
import { registerCommands } from './commands'
import { Config } from './config'
import { houseOf, setupHomes } from './homes'
import { letterText } from './language'
import { letterGifts } from './letterGifts'
import { setupLetters } from './letters'
import { setupLineup } from './lineup'
import { readyProps } from './ready'
import { defineRegistries } from './registries'
import { giftOf, rollsFor } from './rolls'
import { setupRoutine } from './routine'
import { setupDays } from './days'
import { befriend, endings, hearts } from './talk'
import { Talk } from './talkUi'
import type { Memory, Resident, VillagerDef, VillagerState } from './types'

export type * from './types'
export type { VillagersConfig } from './config'
export type { Answer, Fit } from './talk'

export default definePlugin({
  id: 'villagers',
  version: '0.1.0',
  description: 'Жители: характеры, распорядок, диалоги, дружба, подарки, просьбы, переезды',
  dependsOn: ['items', 'characters'],
  // homes go up after the big buildings; photos are decor pieces
  optionalDependsOn: [
    'decor',
    'museum',
    'shop',
    'house',
    'economy',
    'garden',
    'terrain',
    'weather',
    'daily',
    'emotes',
    'cutscene',
    'mail',
    'minimap',
    'doors',
    'rating',
    'calendar',
  ],

  setup(api) {
    const cfg = api.config.define(Config)
    const { personalities, outfits, defs, lines, moods, questions, requests, activities } = defineRegistries(api)
    readyProps(api, { defs, outfits })
    api.components.define('villager', z.object({ id: z.string() }))
    api.components.define('villagerHome', z.object({ id: z.string() }))

    const fresh = (): VillagerState => ({ residents: {}, nextArrival: -1, news: [], past: {}, tourists: noTourists() })
    const state: Signal<VillagerState> = signal(fresh())
    const touch = () => (state.value = { ...state.value })
    api.save.register<VillagerState>({
      version: 5,
      save: () => state.value,
      // v1 had no days of their own and no memory of those who left: both start empty; v2 knew no tourists;
      // v3 knew no tents: whoever lived on the island then has a house; v4 did not remember the houses of those
      // who left: they come back to a tent
      migrations: {
        1: (d) => ({ ...fresh(), ...(d as Partial<VillagerState>) }),
        2: (d) => ({ ...(d as VillagerState), tourists: noTourists() }),
        3: (d) => {
          const old = d as VillagerState
          return { ...old, residents: Object.fromEntries(Object.entries(old.residents ?? {}).map(([id, r]) => [id, { ...r, tent: false }])) }
        },
        4: (d) => {
          const old = d as VillagerState
          return { ...old, past: Object.fromEntries(Object.entries(old.past ?? {}).map(([id, m]) => [id, { ...m, house: false }])) }
        },
      },
      load: (d) => {
        // friendships from before letters: already known, no letter about them
        for (const r of Object.values(d.residents ?? {})) r.level ??= hearts(r.points)
        state.value = { ...fresh(), ...d }
      },
    })
    const resident = (id: string) => state.value.residents[id]

    // Photos: a decor piece per villager (given at 5 hearts).
    const photoId = (v: VillagerDef) => `villagers:photo_${v.id.split(':').pop()}`
    const registerPhotos = () => {
      const pieces = api.findRegistry('decor:pieces')
      if (!pieces) return
      for (const v of defs.all()) {
        if (pieces.has(photoId(v))) continue
        pieces.register({
          id: photoId(v),
          name: phrase(() => t('Фото: {name}', { name: t(v.name) })),
          description: phrase(() => t('{name} подарил{a} на память.', { name: t(v.name), ...endings(v.she) })),
          model: 'villagers:photo',
          price: 0,
          stack: 1,
          blocker: false,
          unique: false,
          given: true,
          layer: 'top',
          surface: 0,
          indoor: false,
          variants: [{ id: 'default', name: '', palette: { s: v.colors.s ?? '#c99a70', b: v.house.q ?? '#a6d8f0' } }],
        })
      }
    }
    api.events.on('content:loaded', registerPhotos)
    registerPhotos()

    // --- homes and bodies ------------------------------------------------------------------------
    const npcs = api.entities.query('villager', 'transform')
    const homes = api.entities.query('villagerHome', 'transform')
    const npcOf = (id: string) => {
      for (const e of npcs) if (e.villager.id === id) return e
      return undefined
    }
    const homeOf = (id: string) => {
      for (const e of homes) if (e.villagerHome.id === id) return e
      return undefined
    }
    api.findRegistry('minimap:marks')?.register({
      id: 'villagers:homes',
      color: '#7fa86a',
      icon: '🏡',
      get label() {
        return t('Дом соседа')
      },
      order: 30,
      minor: true,
      of: 'villagerHome',
      named: true,
    })
    const { door, site, placeHome, drawHome, growHome, wornBy, dressOf, applyOutfit, wakeUp, moodDefOf, wearMood, modelOf, spawnBody } = setupBodies(api, {
      cfg,
      defs,
      outfits,
      personalities,
      moods,
      homes,
      resident,
      npcOf,
    })
    // their homes inside: a visit while they are in
    const visits = setupHomes(api, {
      defs,
      walls: cfg.homeWalls,
      body: npcOf,
      sendBack: (id) => {
        const npc = npcOf(id)
        const home = homeOf(id)
        if (npc?.transform && home?.transform) Object.assign(npc.transform, { x: home.transform.x, y: home.transform.y, z: home.transform.z })
      },
      inTent: (id) => !!resident(id)?.tent,
      // (nobody lives there any more: nothing to set up, and nowhere to keep that it was)
      furnished: (id) => resident(id)?.furnished ?? !resident(id),
      setFurnished: (id) => {
        const r = resident(id)
        if (r) r.furnished = true
        touch()
      },
    })
    const moveIn = (v: VillagerDef, quiet = false) => {
      // whoever comes pitches a tent first; one whose house was built before comes back to a house
      const { house, ...known }: Partial<Memory> = state.value.past[v.id] ?? {}
      // (on the island already, but not in the records, which could not be read: their home and body are taken up again)
      const standing = homeOf(v.id)
      const tent = standing ? standing.model?.ref === cfg.tent : !house
      const home = standing ?? placeHome(v, tent)
      if (!home) return false
      if (!npcOf(v.id)) spawnBody(v, home)
      const day = api.time.dayIndex
      state.value.residents[v.id] = {
        points: 0,
        met: false,
        talkDay: -1,
        giftDay: -1,
        gifts: 0,
        request: null,
        requestDay: -1,
        photo: false,
        since: day,
        leaving: -1,
        // back again: the friendship goes on from where it was
        ...known,
        tent,
      }
      delete state.value.past[v.id]
      wakeUp(v.id)
      if (!quiet) {
        state.value.news = [
          ...state.value.news,
          phrase(() => t('К нам переехал{a} {name} ({animal})! Загляните познакомиться.', { name: t(v.name), animal: t(v.animal), ...endings(v.she) })),
        ]
        api.ui.notify(t('На остров переехал{a} {name}!', { ...endings(v.she), name: t(v.name) }), { icon: '🏡' })
      }
      touch()
      api.events.emit('villagers:movedIn', { id: v.id })
      return true
    }
    // --- letters ------------------------------------------------------------------------------------
    const situation = (v: VillagerDef, r: Resident) => ({
      personality: v.personality,
      hour: api.time.hour,
      raining: false,
      hearts: hearts(r.points),
      season: api.time.season,
      villager: v.id,
      mood: r.today?.mood,
      flags: api.hooks.run('villagers:flags', [], { id: v.id }),
    })
    const { write, morningPost } = setupLetters(api, { cfg, defs, personalities, lines, state, situation })

    const moveOut = (id: string) => {
      const v = defs.get(id)
      // a goodbye in the post for those who knew them
      const gone = resident(id)
      if (v && gone?.met && hearts(gone.points) >= 1) write(v, gone, 'letter_farewell', hearts(gone.points) >= cfg.levelGiftFrom)
      const npc = npcOf(id)
      const home = homeOf(id)
      // (midnight in the middle of a talk: there is nobody to talk to)
      if (npc && talking.value === npc && api.ui.openId.value === 'villagers:talk') api.ui.close()
      if (npc) api.entities.despawn(npc)
      if (home) api.render.views.setLit(home, null)
      if (home) api.entities.despawn(home)
      visits.clear(id)
      if (gone) state.value.past[id] = { points: gone.points, met: gone.met, photo: gone.photo, level: gone.level, answers: gone.answers, house: !gone.tent }
      // the place stays free for a while: time to ask a tourist to stay
      if (state.value.nextArrival >= 0) state.value.nextArrival = Math.max(state.value.nextArrival, api.time.dayIndex + cfg.vacancyDays)
      delete state.value.residents[id]
      if (v)
        state.value.news = [...state.value.news, phrase(() => t('{name} переехал{a} на другой остров. Будем скучать!', { name: t(v.name), ...endings(v.she) }))]
      touch()
      api.events.emit('villagers:movedOut', { id })
    }
    const newcomers = () => defs.all().filter((v) => !resident(v.id))
    /** Those who move in before the others and aren't here yet. */
    const firstOnes = () => {
      const ids = api.hooks.run('villagers:first', [], NO_CTX)
      return newcomers().filter((v) => ids.includes(v.id))
    }

    api.events.on('session:started', () => {
      // a new island (or a save from before villagers): the first neighbours
      if (!Object.keys(state.value.residents).length && !api.save.hasData) {
        const first = api.hooks.run('villagers:first', [], NO_CTX)
        const here = defs.all().filter((v) => homeOf(v.id))
        for (const v of here.length ? here : firstNeighbours(defs.all(), api.world.seed, first, cfg.startResidents, true)) moveIn(v, true)
      }
      // Older saves may contain residents but no scheduled arrival. Preserve a valid date.
      if (state.value.nextArrival < 0) {
        state.value.nextArrival = api.time.dayIndex + cfg.arrivalEvery
        touch()
      }
      for (const home of [...homes]) growHome(home)
      // a house built when another building was among the houses: the one its neighbour gets now; a tent of its neighbour's colours
      for (const home of homes) {
        const id = home.villagerHome.id
        const tent = state.value.residents[id]?.tent
        const ref = tent ? cfg.tent : houseOf(cfg.houses, id, defs.get(id)?.building)
        // (tents were all of one cloth once)
        if (!home.model || !state.value.residents[id] || (home.model.ref === ref && (!tent || home.model.palette))) continue
        drawHome(home, ref)
      }
      // bodies or homes lost (content changed): put them back
      for (const id of Object.keys(state.value.residents)) {
        const v = defs.get(id)
        if (!v) continue
        wakeUp(id)
        const home = homeOf(id) ?? placeHome(v, !!state.value.residents[id]!.tent)
        const npc = npcOf(id)
        if (home && !npc) spawnBody(v, home)
        // a body from a save made before they had a skinned model (or after it is gone)
        else if (npc?.model) {
          const { skin } = dressOf(v, wornBy(id))
          if (npc.model.skin !== skin) {
            npc.model = { ...npc.model, skin }
            api.render.views.refresh(npc)
          }
        }
      }
      brains.clear()
    })

    /** Those one of whom moves in when the day for it comes. */
    const nextOnes = () => {
      const living = Object.keys(state.value.residents)
      const first = firstOnes()
      const firstIds = api.hooks.run('villagers:first', [], NO_CTX)
      const others = newcomers().filter((v) => !firstIds.includes(v.id))
      const firstHere = living.filter((id) => firstIds.includes(id)).length
      const turn = nextArrival({
        firstHere,
        othersHere: living.length - firstHere,
        firstWaiting: first.length,
        // (with tourists about, the others move in when asked to)
        othersWaiting: tourists.active() ? 0 : others.length,
        room: living.length < cfg.maxResidents,
        firstOverLimit: cfg.firstOverLimit && living.length < cfg.mostResidents,
      })
      return turn === 'first' ? first : turn === 'other' ? others : []
    }

    // Days go by: newcomers, leavers.
    api.events.on('time:day', ({ dayIndex, catchUp }) => {
      const st = state.value
      // (plans made while the date was set far ahead: no further off than they can be from today)
      const today = api.time.dayIndex
      st.nextArrival = Math.min(st.nextArrival, today + Math.max(cfg.arrivalEvery, cfg.vacancyDays))
      for (const [id, r] of Object.entries(st.residents)) {
        r.leaving = Math.min(r.leaving, today + cfg.leaveNoticeDays)
        if (r.leaving >= 0 && dayIndex >= r.leaving) moveOut(id)
        if (!catchUp) wakeUp(id)
      }
      // the post, arrivals and departures happen once per date: going back to a day changes no one's plans
      if (!api.time.claim(`villagers:morning:${dayIndex}`)) return touch()
      morningPost()
      const living = Object.entries(st.residents)
      if (state.value.nextArrival >= 0 && dayIndex >= state.value.nextArrival) {
        const all = nextOnes()
        const skinned = all.filter((v) => v.skin)
        const from = skinned.length ? skinned : all
        const v = from[Math.floor(api.random() * from.length)]
        if (v) moveIn(v)
        // (moving in and out replace the state: write to the one that is there now)
        state.value.nextArrival = dayIndex + cfg.arrivalEvery
      }
      tourists.morning(dayIndex)
      // someone who never really made friends may think about moving (one at a time)
      if (!living.some(([, r]) => r.leaving >= 0) && living.length > cfg.startResidents && api.random() < cfg.leaveChance) {
        const lonely = living.filter(
          ([id, r]) => hearts(r.points) <= cfg.leaveMaxHearts && dayIndex - r.since >= cfg.leaveAfterDays && api.hooks.run('villagers:mayLeave', true, { id }),
        )
        const pick = lonely[Math.floor(api.random() * lonely.length)]
        // (counted from today, also for a day the player was away: there is always time to ask them to stay)
        if (pick) pick[1].leaving = api.time.dayIndex + cfg.leaveNoticeDays
      }
      touch()
    })

    const { brains, held, player, raining, silenceHail, talkWith } = setupRoutine(api, {
      cfg,
      defs,
      personalities,
      lines,
      activities,
      npcs,
      homeOf,
      door,
      resident,
      situation,
      moodDefOf,
      wearMood,
    })

    // --- talking -------------------------------------------------------------------------------------
    const talking = signal<Entity | null>(null)
    const interactions = api.registry('interactions')
    /** The day's rolls, on the first talk of the date: kept by the date, so nothing is rolled or given twice. */
    const lucky = (id: string, actor: Entity | undefined) => {
      const v = defs.get(id)
      if (!v || !actor) return
      const day = api.time.dayIndex
      const seed = api.world.seed | 0
      const rolls = rollsFor(seed, day, id, { item: cfg.talkGiftChance, recipe: cfg.talkRecipeChance })
      const name = t(v.name)
      if (rolls.item && api.time.claim(`villagers:lucky:${id}:${day}`)) {
        const pool = letterGifts(api.registry('items'), personalities.get(v.personality)?.gives ?? [], cfg.letterSkip)
        const item = giftOf(pool, seed, day, id)
        if (item) {
          api.services.get('items:inventory').give(actor, item.id, 1, { quiet: true, fresh: true })
          api.ui.notify(t('{name} дарит вам: {item}', { name, item: t(item.name) }), { icon: '🎁' })
          api.events.emit('villagers:lucky', { id, item: item.id })
        }
      }
      if (rolls.recipe && api.time.claim(`villagers:told:${id}:${day}`)) {
        const recipe = api.hooks.run('villagers:recipe', null, { id })
        if (recipe) api.events.emit('villagers:lucky', { id, recipe })
      }
    }
    const talkTo = (npc: Entity) => {
      wakeUp(npc.villager!.id)
      wearMood(npc)
      silenceHail()
      talking.value = npc
      talkWith(npc)
      api.ui.open('villagers:talk')
      api.events.emit('villagers:talked', { id: npc.villager!.id })
      api.deeds.did('talk', { id: npc.villager!.id })
      lucky(npc.villager!.id, api.entities.player())
    }
    interactions.register({
      id: 'villagers:talk',
      entity: 'villager',
      priority: 70,
      anim: 'none',
      label: (ctx) => `${t('Поговорить')}: ${t(defs.get(ctx.target!.villager!.id)?.name ?? '')}`,
      when: (ctx) => !!ctx.actor.player && !brains.get(ctx.target!)?.asleep && !held.has(ctx.target!.villager!.id),
      run: (ctx) => talkTo(ctx.target!),
    })
    interactions.register({
      id: 'villagers:knock',
      entity: 'villagerHome',
      priority: 50,
      anim: 'none',
      sound: 'core:dig',
      label: () => t('Постучать'),
      run: (ctx) => {
        const id = ctx.target!.villagerHome!.id
        const v = defs.get(id)
        const npc = npcOf(id)
        const b = npc ? brains.get(npc) : undefined
        const answer = knockAnswer({
          home: !!b?.home,
          asleep: !!b?.asleep,
          // something on their mind: they come out even at night
          mayWake: !!npc?.transform && api.hooks.run('villagers:mayWake', false, { id }),
        })
        if (answer === 'enter') {
          api.audio.play('ui:open')
          visits.enter(ctx.actor, id)
          return
        }
        if (answer === 'wake' && npc?.transform && b) {
          const d = door(ctx.target!)
          Object.assign(npc.transform, { x: d.x + 0.5, y: api.world.surfaceY(d.x, d.z), z: d.z + 0.5 })
          Object.assign(b, { asleep: false, up: cfg.upSeconds, activity: 'up', path: [] })
          if (!api.services.find('doors:way')?.pass(ctx.target!)) api.audio.play('ui:open')
          talkTo(npc)
          return
        }
        api.ui.toast(
          answer === 'asleep'
            ? t('Тишина… {name} спит. Zzz', { name: t(v?.name ?? 'Кто-то') })
            : t('{name} сейчас гуляет где-то на острове.', { name: t(v?.name ?? 'Хозяин') }),
        )
      },
    })
    api.events.on('ui:closed', ({ id }) => {
      if (id !== 'villagers:talk') return
      talking.value = null
      talkWith(null)
    })
    /** What each said lately (only until the page closes). */
    const said = new Map<string, string[]>()
    // a conversation is a close-up of the two of you
    api.services.find('cutscene:talk')?.conversation('villagers:talk', () => talking.value)
    api.ui.window({
      id: 'villagers:talk',
      get title() {
        return t('Разговор')
      },
      align: 'bottom',
      component: () => (
        <Talk
          api={api}
          cfg={cfg}
          who={talking}
          state={state}
          touch={touch}
          defs={defs}
          personalities={personalities}
          situation={situation}
          raining={raining}
          lines={lines}
          said={(id) => said.get(id) ?? []}
          remember={(id, line) => void said.set(id, [...(said.get(id) ?? []).filter((l) => l !== line), line].slice(-cfg.recentLines))}
          questions={questions}
          requests={requests}
          photoId={photoId}
        />
      ),
    })

    /** How a neighbour's lines sound, by their character. */
    const voice = (id: string) => {
      const p = personalities.get(defs.get(id)?.personality ?? '')
      return { voice: p?.voice ?? 320, speed: p?.speed ?? 0.028 }
    }
    api.services.provide('villagers:bond', {
      get: (id) => {
        const r = resident(id)
        return r ? { hearts: hearts(r.points), met: r.met, since: r.since } : null
      },
      def: (id) => defs.get(id),
      letterText,
      voice,
      ids: () => Object.keys(state.value.residents),
      face: (id, px) => {
        const v = defs.get(id)
        return v ? api.ui.portrait(modelOf(v), { px }) : Promise.resolve('')
      },
      body: npcOf,
      respond: (id, fit) => {
        const r = resident(id)
        if (!r) return
        r.points = befriend(r.points, cfg.answerPoints[fit])
        touch()
      },
      hold: (id, on) => void (on ? held.add(id) : held.delete(id)),
      invite: (id) => {
        const v = defs.get(id)
        return !!v && !resident(id) && Object.keys(state.value.residents).length < (cfg.firstOverLimit ? cfg.mostResidents : cfg.maxResidents) && moveIn(v)
      },
    })
    api.events.on('session:started', () => held.clear())

    // --- notes, commands ---------------------------------------------------------------------------
    api.findRegistry('daily:sections')?.register({
      id: 'villagers:news',
      order: 25,
      line: () => {
        const st = state.value
        const news = st.news
        st.news = []
        if (news.length) return { icon: '🏡', text: news.map((x) => t(x)).join(' '), today: true }
        const asks = Object.entries(st.residents)
          .filter(([, r]) => r.request)
          .map(([id]) => t(defs.get(id)?.name ?? id))
        return asks.length ? { icon: '📝', text: `${t('Ждут вашей помощи')}: ${asks.join(', ')}.` } : null
      },
    })

    registerCommands(api, {
      cfg,
      defs,
      outfits,
      state,
      touch,
      resident,
      npcOf,
      homeOf,
      player,
      brains,
      visits,
      moveIn,
      newcomers,
      moodDefOf,
      wornBy,
      applyOutfit,
      morningPost,
    })
    setupLineup(api, { defs, dressOf, wornBy, player })
    setupOffice(api, {
      cfg,
      emptied: (id) => {
        visits.clear(id)
        delete resident(id)?.furnished
      },
      resident,
      touch,
      homes,
      homeOf,
      npcOf,
      door,
      drawHome,
      site,
      houseFor: (id) => houseOf(cfg.houses, id, defs.get(id)?.building),
      outside: (npc) => {
        const b = brains.get(npc)
        if (b) Object.assign(b, { home: false, asleep: false, path: [] })
      },
    })
    const tourists = setupTourists(api, {
      cfg,
      defs,
      state,
      touch,
      dressOf,
      waiting: () => {
        const first = api.hooks.run('villagers:first', [], NO_CTX)
        return newcomers()
          .filter((v) => !first.includes(v.id))
          .map((v) => v.id)
      },
      living: () => Object.keys(state.value.residents).length,
      moveIn,
      voice,
    })
    setupDays(api, { defs, state, expected: () => nextOnes().length > 0, tourists: tourists.active, stay: cfg.tourists.stay })
  },
})

/** For hooks with nothing to tell (one object, not one per call). */
const NO_CTX = {}
