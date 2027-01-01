/**
 * The villagers' day outdoors: where each goes for what they do at this hour (on the A* grid), how
 * they walk there, come up to say hello, water flowers and answer the player's emotes.
 */
import { t, voiceLine, type Cell, type Entity, type PluginApi } from '@sdk'
import { coast, stroll, turnBy } from '@shared/stroll'
import type { VillagersConfig } from './config'
import type { VillagerRegistries } from './registries'
import { activityAt, endings, fill, pickLine, type Situation } from './talk'
import type { ActivityContext, Brain, Home, MoodDef, Npc, Resident, VillagerDef } from './types'
import { windowLight } from './windows'

/** The four cells beside one. */
const SIDES: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]

/** What shows over a neighbour's head on an ordinary day (a note twice as often). */
const IDLE_EMOTES = ['emotes:note', 'emotes:joy', 'emotes:idea', 'emotes:note']

/** What they do inside their house. */
const INDOORS: ReadonlySet<string> = new Set(['home', 'sleep'])

/** Where the watering can is in their pockets (`bodies.ts`). */
const CAN = 0

/** Speed (blocks/s) their walk clip is made for. */
const PACE = 3.1

interface Deps extends Pick<VillagerRegistries, 'defs' | 'personalities' | 'lines' | 'activities'> {
  cfg: VillagersConfig
  npcs: Iterable<Npc>
  homeOf: (id: string) => Home | undefined
  door: (home: Entity) => Cell
  resident: (id: string) => Resident | undefined
  situation: (v: VillagerDef, r: Resident) => Situation
  moodDefOf: (id: string) => MoodDef | undefined
  wearMood: (npc: Entity) => void
}

export function setupRoutine(
  api: PluginApi,
  { cfg, defs, personalities, lines, activities, npcs, homeOf, door, resident, situation, moodDefOf, wearMood }: Deps,
) {
  const brains = new Map<Entity, Brain>()
  const blocks = api.registry('blocks')
  /** Not out at the rim of the world, nor into a room. */
  const off = (x: number, zz: number) => x < 1 || zz < 1 || x >= api.world.sizeX - 1 || zz >= api.world.sizeZ - 1 || !!api.interiors.roomAt(x + 0.5, zz + 0.5)
  const standY = (x: number, zz: number): number | null => (off(x, zz) ? null : api.walk.stand(x, zz))
  let searchesThisTick = 0
  const pathTo = (from: Entity, goal: Cell, near = false): Cell[] | null => {
    if (searchesThisTick++ > 0) return null // one search per tick across all villagers
    const start = { x: Math.floor(from.transform!.x), z: Math.floor(from.transform!.z) }
    const adjacent = (x: number, zz: number) => Math.abs(x - goal.x) <= 1 && Math.abs(zz - goal.z) <= 1 && (x !== goal.x || zz !== goal.z)
    return api.walk.path(start, { to: goal, goal: near ? adjacent : undefined, avoid: off, maxNodes: cfg.pathNodes })
  }
  const randomNear = (cx: number, cz: number, r: number): Cell | null => {
    for (let i = 0; i < 12; i++) {
      const x = Math.floor(cx + (api.random() * 2 - 1) * r)
      const zz = Math.floor(cz + (api.random() * 2 - 1) * r)
      if (standY(x, zz) !== null) return { x, z: zz }
    }
    return null
  }
  const activityOf = (name: string) => activities.get(name.includes(':') ? name : `villagers:${name}`)
  /** What an activity is told: one object, filled anew for whoever takes one up. */
  const doing: ActivityContext = {
    id: '',
    entity: null as unknown as Entity,
    home: null as unknown as Entity,
    door: { x: 0, z: 0 },
    near: (x, zz, r) => randomNear(x, zz, r),
  }
  const landmarks = () => [...api.entities.query('blocker', 'transform')].filter((e) => (e.blocker.w ?? 1) > 1 && !e.villagerHome)
  // --- what the game's own neighbours do out of doors (a mod adds its own to `villagers:activities`) ---------
  activities.register({
    id: 'villagers:own',
    // a place of their own, if a story gave them one
    place: ({ id }) => {
      const spot = api.hooks.run('villagers:spot', null, { id })
      return spot && { to: { x: Math.floor(spot.x), z: Math.floor(spot.z) }, face: spot.face }
    },
  })
  activities.register({
    id: 'villagers:plaza',
    place: ({ near }) => {
      const c = near(api.placement.sizeX / 2, api.placement.sizeZ / 2 + 6, 6)
      return c && { to: c }
    },
  })
  activities.register({
    id: 'villagers:visit',
    // before something big that stands on the island, looking at it
    place: ({ near }) => {
      const all = landmarks()
      const lm = all[Math.floor(api.random() * all.length)]
      if (!lm) return null
      const front = { x: Math.floor(lm.transform!.x), z: Math.floor(lm.transform!.z + (lm.blocker!.d ?? 1) / 2 + 1) }
      return { to: near(front.x + 0.5, front.z + 0.5, 1.5) ?? front, face: { x: lm.transform!.x, z: lm.transform!.z } }
    },
  })
  activities.register({
    id: 'villagers:shore',
    // at the water's edge, looking out
    place: ({ entity, near }) => {
      const water = api.services.find('terrain:water') ?? null
      const at = entity.transform!
      if (!water) return null
      for (let i = 0; i < 20; i++) {
        const c = near(at.x, at.z, 14)
        const wet = c && SIDES.find(([dx, dz]) => water.kindAt(c.x + dx, c.z + dz))
        if (c && wet) return { to: c, face: { x: c.x + wet[0] + 0.5, z: c.z + wet[1] + 0.5 } }
      }
      return null
    },
  })

  /** Their door opens: how long that takes (0: nobody sees it, or a tent). */
  const open = (home: Entity) => api.services.find('doors:way')?.pass(home) ?? 0
  const inside = (b: Brain) => b.asleep || !!b.home
  /** One in their house stands in the middle of it, on the ground: through its open door only their head would be seen, sunk in the floor. */
  const show = (npc: Entity, b: Brain, on: boolean) => {
    if (on === !b.unseen) return
    b.unseen = !on
    if (on) api.render.views.offset(npc, null)
    else api.render.views.offset(npc, 0, 0, 0, 0, 1, 0)
  }
  /** The can stays in hand while they pour. That over, or `stop`ped short, what they carried is back in it. */
  const pour = (npc: Entity, b: Brain, stop: boolean) => {
    const inv = npc.inventory
    if (!b.pouring || !inv) return
    const act = npc.biped?.action?.name === 'water' ? npc.biped.action : null
    if (act && !stop) {
      // (given back for a save, or dressed anew: what is in hand now is what they go back to)
      if (inv.equipped !== CAN) b.pouring.before = inv.equipped
      inv.equipped = CAN
      return
    }
    if (inv.equipped === CAN) inv.equipped = b.pouring.before
    b.pouring = undefined
    // the move ends with the next frame, by itself: the body leaves its pose only then (one not begun is just dropped)
    if (act?.t) act.duration = act.t
    else if (act) npc.biped!.action = null
  }
  /** In every hand what is carried, not the can. */
  const putCansAway = () =>
    brains.forEach((b, { inventory }) => {
      if (b.pouring && inventory?.equipped === CAN) inventory.equipped = b.pouring.before
    })
  const goOnPouring = () => brains.forEach((b, npc) => pour(npc, b, false))
  /** For a save, which is put together at one go: once it is, and before a frame is drawn, who is still pouring has the can again. */
  const giveBack = () => {
    putCansAway()
    queueMicrotask(goOnPouring)
  }
  // (reloaded in the middle of it, the plugin knows nothing any more of what they carried)
  api.onDispose(() => {
    putCansAway()
    brains.clear()
  })
  // (at home with a visitor they are seen; this day outdoors waits meanwhile)
  api.events.on('interior:changed', () =>
    brains.forEach((b, npc) => {
      show(npc, b, true)
      pour(npc, b, true)
    }),
  )

  const planNext = (npc: Entity, b: Brain, home: Entity) => {
    const t = npc.transform!
    b.water = undefined
    b.face = undefined
    const d = door(home)
    switch (b.activity) {
      case 'home':
      case 'sleep': {
        if (Math.floor(t.x) === d.x && Math.floor(t.z) === d.z) {
          const opens = b.enters ? 0 : open(home)
          if ((b.enters = opens > 0)) {
            b.look = Math.atan2(home.transform!.x - t.x, home.transform!.z - t.z)
            b.wait = opens
            return
          }
          // inside the house: hidden by its walls (asleep, or in and glad of a visit)
          if (b.activity === 'sleep') b.asleep = true
          else b.home = true
          t.x = home.transform!.x
          t.z = home.transform!.z
          return
        }
        b.path = pathTo(npc, d) ?? []
        return
      }
      case 'up':
        return // woken by a knock: at the door
      case 'garden': {
        let best: Entity | null = null
        let bestD = 14
        for (const f of api.entities.query('flower', 'transform')) {
          const dd = Math.hypot(f.transform.x - t.x, f.transform.z - t.z) + (f.flower.watered === api.time.dayIndex ? 8 : 0)
          if (dd < bestD) ((best = f), (bestD = dd))
        }
        if (best) {
          const fc = { x: Math.floor(best.transform!.x), z: Math.floor(best.transform!.z) }
          const p = pathTo(npc, fc, true)
          if (p) {
            b.path = p
            b.water = fc
            return
          }
        }
        break
      }
      default: {
        // whatever else a schedule names: the game's own by their short names, a mod's by its id
        doing.id = npc.villager!.id
        doing.entity = npc
        doing.home = home
        doing.door = d
        const place = activityOf(b.activity)?.place(doing)
        if (!place) break
        const to = place.to
        if (to && (place.beside || Math.floor(t.x) !== to.x || Math.floor(t.z) !== to.z)) {
          const path = pathTo(npc, to, place.beside)
          // no way, or not their turn to look for one: not there yet, so they think again in a while
          if (!path) return
          b.path = path
        }
        b.face = place.face
        return
      }
    }
    const c = randomNear(d.x + 0.5, d.z + 2.5, 6)
    if (c) b.path = pathTo(npc, c) ?? []
  }

  let stopHail: (() => void) | undefined
  const silenceHail = () => {
    stopHail?.()
    stopHail = undefined
  }
  api.onDispose(silenceHail)
  api.events.on('session:started', silenceHail)
  let talkingTo: Entity | null = null
  /** Those in a scene: they stay where they are, and what they look at (null: the player). */
  const held = new Map<string, { x: number; z: number } | null>()
  const activityCtx = { id: '', hour: 0 }
  let hailIn = 4
  const emotes = () => api.services.find('emotes:show') ?? null
  const raining = () => api.services.find('weather:forecast')?.current()?.precipitation === 'rain'
  /** A line for a moment outside a conversation. */
  const line = (v: VillagerDef, r: Resident, topic: string) => {
    const text = pickLine(lines.all(), topic, { ...situation(v, r), raining: raining() }, api.random)
    return fill(t(text ?? ''), {
      name: t(v.name),
      phrase: t(v.phrase),
      animal: t(v.animal),
      player: api.session.player || t(cfg.playerName),
      ...endings(v.she),
    })
  }
  const moodOf = (id: string, b: Brain): string => {
    if (raining() && api.random() < cfg.emoteChance.rain) return 'emotes:rain'
    if (api.time.season === 'winter' && api.random() < cfg.emoteChance.cold) return 'emotes:cold'
    if (b.activity === 'garden') return 'emotes:flower'
    const at = activityOf(b.activity)?.emote
    if (at && api.random() < cfg.emoteChance.mood) return at
    const own = moodDefOf(id)?.emotes
    if (own?.length && api.random() < cfg.emoteChance.mood) return own[Math.floor(api.random() * own.length)]!
    return IDLE_EMOTES[Math.floor(api.random() * IDLE_EMOTES.length)]!
  }
  // Neighbours who see the player's emote turn and answer a moment later.
  const answers: Array<{ npc: Entity; id: string; in: number }> = []
  api.events.on('emotes:shown', ({ entity, id }) => {
    const reply = entity.player && api.services.find('emotes:show') ? api.findRegistry('emotes:emotes')?.get(id)?.reply : undefined
    if (!reply?.length) return
    const inRoom = api.interiors.current !== null
    for (const npc of npcs) {
      const b = brains.get(npc)
      // (from outside nobody is seen through their walls; in a room only its host is near, and they are up)
      if (!inRoom && (!b || b.asleep || b.home)) continue
      if (Math.hypot(npc.transform.x - entity.transform!.x, npc.transform.z - entity.transform!.z) > cfg.emoteRadius) continue
      const look = Math.atan2(entity.transform!.x - npc.transform.x, entity.transform!.z - npc.transform.z)
      if (b) Object.assign(b, { path: [], wait: 2.5, hail: false, look })
      else npc.transform.rotY = look
      answers.push({ npc, id: reply[Math.floor(api.random() * reply.length)]!, in: 0.5 + api.random() * 0.7 })
    }
  })
  // nobody answers through the door one has just gone through
  api.events.on('interior:changed', () => void (answers.length = 0))
  api.systems.add({
    id: 'answers',
    phase: 'update',
    run: ({ dt }) => {
      for (let i = answers.length - 1; i >= 0; i--) {
        const a = answers[i]!
        if ((a.in -= dt) > 0) continue
        answers.splice(i, 1)
        if (api.entities.has(a.npc)) emotes()?.show(a.npc, a.id)
      }
    },
  })
  const player = () => api.entities.player()
  const pace = { speed: 0, gather: 0, turn: 0, corner: 0, arrive: 0 }
  /** Standing: the last of the walk runs out, and they turn to what they look at. */
  const stand = (npc: Npc, b: Brain, dt: number) => {
    const t = npc.transform
    if (b.v > 0) b.v = coast(t, b.v, pace, dt)
    else if (b.look !== undefined) {
      t.rotY = turnBy(t.rotY, b.look, cfg.lookRate * dt)
      if (t.rotY === b.look) b.look = undefined
    }
    npc.biped!.speed = b.v / PACE
  }
  api.systems.add({
    id: 'brains',
    outdoors: true, // the island waits while you're in a room
    phase: 'update',
    run: ({ dt }) => {
      searchesThisTick = 0
      pace.speed = cfg.walkSpeed
      pace.gather = cfg.gather
      pace.turn = cfg.turnRate
      pace.corner = cfg.corner
      pace.arrive = cfg.arrive
      hailIn -= dt
      const pl = player()
      const engaged = !api.control.free
      const hour = api.time.hour
      for (const npc of npcs) {
        const v = defs.get(npc.villager.id)
        const home = homeOf(npc.villager.id)
        if (!v || !home) continue
        const pers = personalities.get(v.personality)
        let b = brains.get(npc)
        const t = npc.transform
        if (!b) {
          // in the house (a save made at night): asleep there until the morning wakes them
          const asleep = Math.abs(t.x - home.transform.x) < 1.5 && Math.abs(t.z - home.transform.z) < 1.5
          brains.set(
            npc,
            (b = { path: [], v: 0, wait: api.random() * 2, activity: asleep ? 'sleep' : '', asleep, emoteIn: api.random() * cfg.emoteEvery, steps: 0 }),
          )
        }
        show(npc, b, !inside(b))
        const busy = talkingTo === npc || held.has(npc.villager.id)
        pour(npc, b, busy)
        if (b.up && !busy) b.up = Math.max(0, b.up - dt)
        const lit = windowLight(b, cfg.windows)
        if (lit !== b.lit) api.render.views.setLit(home, (b.lit = lit))
        activityCtx.id = npc.villager.id
        activityCtx.hour = hour
        let activity = b.up ? 'up' : api.hooks.run('villagers:activity', activityAt(pers?.schedule ?? [], hour), activityCtx)
        // out by the door once it is open
        if (inside(b) && !INDOORS.has(activity)) {
          b.leaves = (b.leaves ?? open(home)) - dt
          if (b.leaves > 0) activity = b.activity
          else b.leaves = undefined
        }
        if (activity !== b.activity) {
          b.activity = activity
          b.path = []
          b.wait = 0
          b.enters = false
          if (inside(b) && INDOORS.has(activity)) {
            // from one indoor time to the other (home → bed, awake in the morning): they stay in
            b.asleep = activity === 'sleep'
            b.home = activity === 'home'
          } else if (inside(b)) {
            // wake up, or time to go out: step out of the door
            const d = door(home)
            t.x = d.x + 0.5
            t.z = d.z + 0.5
            t.y = api.world.surfaceY(d.x, d.z)
            b.asleep = false
            b.home = false
          }
        }
        if (b.home || b.asleep) {
          b.v = 0
          b.look = undefined
        }
        if (b.home) {
          npc.biped!.speed = 0
          continue
        }
        if (b.asleep) {
          npc.biped!.speed = 0
          if ((b.emoteIn -= dt) <= 0) {
            b.emoteIn = cfg.emoteEvery * 0.3
            emotes()?.show(home, 'emotes:sleepy', { height: 3.4, silent: true })
          }
          continue
        }
        if ((b.emoteIn -= dt) <= 0) {
          b.emoteIn = cfg.emoteEvery * (0.5 + api.random())
          wearMood(npc)
          if (!b.hail && !busy) emotes()?.show(npc, moodOf(npc.villager.id, b), { silent: !pl || Math.hypot(pl.transform.x - t.x, pl.transform.z - t.z) > 8 })
        }
        // a neighbour nearby who hasn't said hello today comes up
        if (pl && !b.hail && !busy && !engaged && hailIn <= 0 && emotes() && !api.interiors.current) {
          const r = resident(npc.villager.id)
          const far = Math.hypot(pl.transform.x - t.x, pl.transform.z - t.z)
          if (r && r.hailDay !== api.time.dayIndex && far < cfg.hailRadius) {
            const p = far < 1.8 ? [] : pathTo(npc, { x: Math.floor(pl.transform.x), z: Math.floor(pl.transform.z) }, true)
            hailIn = p ? cfg.hailEvery : 2 // no way there: don't search again every tick
            if (p) {
              b.hail = true
              b.path = p
              b.wait = 0
              b.water = undefined
              emotes()?.show(npc, 'emotes:surprise', { silent: true, seconds: 0.9 })
            }
          }
        }
        // in a scene, something else to look at
        const sight = talkingTo === npc ? null : held.get(npc.villager.id)
        if (sight) {
          b.look = Math.atan2(sight.x - t.x, sight.z - t.z)
          stand(npc, b, dt)
          continue
        }
        // in a conversation: stand and look at the player
        if (busy && pl) {
          const face = Math.atan2(pl.transform.x - t.x, pl.transform.z - t.z)
          b.look = api.services.find('cutscene:talk')?.cheat(face) ?? face
          stand(npc, b, dt)
          continue
        }
        const next = b.path[0]
        if (!next) {
          stand(npc, b, dt)
          if (b.hail) {
            b.hail = false
            b.wait = 4
            const r = resident(npc.villager.id)
            if (pl && r && Math.hypot(pl.transform.x - t.x, pl.transform.z - t.z) < 4) {
              b.look = Math.atan2(pl.transform.x - t.x, pl.transform.z - t.z)
              r.hailDay = api.time.dayIndex
              const greeting = line(v, r, 'hail')
              emotes()?.say(npc, greeting)
              npc.biped!.action = { name: 'wave', t: 0 }
              silenceHail()
              stopHail = voiceLine(api, pers?.voice ?? 320, pers?.speed ?? 0.028, greeting)
            }
            continue
          }
          if ((b.wait -= dt) > 0) continue
          if (b.water) {
            // water the flower through the interaction matrix, the watering can in hand till the move is over
            b.look = Math.atan2(b.water.x + 0.5 - t.x, b.water.z + 0.5 - t.z)
            const before = b.pouring ? b.pouring.before : (npc.inventory?.equipped ?? null)
            if (npc.inventory) npc.inventory.equipped = CAN
            const ctx = api.interactions.at(npc, b.water.x, b.water.z)
            // (someone may have stepped in between: one doesn't water the neighbours)
            const def = ctx.target?.biped ? null : api.interactions.perform(ctx)
            b.pouring = { before }
            if (def && npc.biped) npc.biped.action = { name: 'water', t: 0 }
            else pour(npc, b, true)
            b.water = undefined
            b.wait = 2 + api.random() * 3
            continue
          }
          if (b.face) {
            b.look = Math.atan2(b.face.x - t.x, b.face.z - t.z)
            b.face = undefined
            b.wait = 4 + api.random() * 8
            continue
          }
          planNext(npc, b, home)
          if (!b.path.length && !b.asleep && !b.enters) b.wait = 1 + api.random() * 3
          continue
        }
        // on along the way; wait if the player is right there, or doesn't want them near just now
        b.look = undefined
        const gap = pl ? Math.hypot(pl.transform.x - next.x - 0.5, pl.transform.z - next.z - 0.5) : Infinity
        const blocked = gap < 0.6 || (engaged && gap < cfg.giveRoom && gap < Math.hypot(pl!.transform.x - t.x, pl!.transform.z - t.z))
        b.v = blocked ? coast(t, b.v, pace, dt) : stroll(t, b.path, b.v, pace, dt)
        const gy = api.walk.floorAt(t.x, t.z)
        t.y += (gy - t.y) * Math.min(1, dt * 12)
        npc.biped!.speed = b.v / PACE
        if (blocked) continue
        if ((b.steps += b.v * dt) >= cfg.stride) {
          b.steps = 0
          const sound = blocks.get(api.world.getBlock(Math.floor(t.x), Math.round(t.y) - 1, Math.floor(t.z)))?.sounds?.step
          if (sound) api.audio.play(sound, { at: t, volume: cfg.stepVolume })
        }
        if (!b.path.length) b.wait = INDOORS.has(b.activity) ? 0 : 2 + api.random() * 6
      }
    },
  })
  api.events.on('entity:despawned', ({ entity }) => brains.delete(entity))
  /** Somebody on a cell at once (their doorstep without one), with nothing left of what they were at. */
  const put = (id: string, to?: Cell): boolean => {
    const home = homeOf(id)
    if (!home || api.interiors.current !== null) return false
    for (const npc of npcs) {
      if (npc.villager.id !== id) continue
      const { x, z: zz } = to ?? door(home)
      const at = { x: x + 0.5, y: api.walk.floorAt(x + 0.5, zz + 0.5), z: zz + 0.5 }
      Object.assign(npc.transform, at)
      const b = brains.get(npc)
      if (!b) return true
      pour(npc, b, true)
      Object.assign(b, { path: [], v: 0, wait: 0, asleep: false, home: false, up: 0, hail: false, enters: false })
      b.leaves = b.water = b.face = b.look = undefined
      show(npc, b, true)
      return true
    }
    return false
  }
  return {
    brains,
    held,
    put,
    giveBack,
    player,
    raining,
    silenceHail,
    /** Who the player is talking to (they stand and look at the player); null when the talk is over. */
    talkWith: (npc: Entity | null) => void (talkingTo = npc),
  }
}
