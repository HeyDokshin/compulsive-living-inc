/**
 * The night of the lighthouse (HEY-325), the end of its finale: everybody at the tower, the light put out and lit
 * anew, Ося's boat on the beam, Efim home. The words are the script `lighthouse:f3_night`
 * (content/lighthouse/scenes.scripts.json5); what its `run` steps do is here.
 *
 * It counts once it has been seen to its end, or skipped: the quest is done then, and the game saved. Cut short —
 * the game closed, another scene, an error — it has not been, and may be begun again any evening from its first
 * picture. Whichever way it ends, `clear` puts everything back.
 */
import { signal, t, type Entity, type PluginApi, type Services, type Signal } from '@sdk'
import { turnBy } from '@shared/stroll'
import type { Cfg } from './config'
import type { Guests, Saved } from './defs'
import type { setupEfim } from './efim'
import { setupFerry } from './ferry'
import { astern, setupFilm, type Point } from './film'
import { HOSTS, type Places, type setupGathering } from './gather'
import type { BeamLight } from './light'
import { linesFor } from './nightLines'

const SCRIPT = 'lighthouse:f3_night'
/** Seconds till it is dark enough to move people about (the overlay's own fade is a little shorter). */
const VEIL = 0.55
/** …and till nothing is left of the dark. */
const VEIL_OUT = 1

type Scenes = Services['scenes:play']
type PlayOptions = NonNullable<Parameters<Scenes['play']>[1]>
type Actors = NonNullable<PlayOptions['actors']>

/** What the scene has the lights do, whatever the hour and the story say (null: nothing). */
export interface Lights {
  lit: boolean
}

interface Deps {
  cfg: Cfg
  state: Signal<Saved>
  tower(): Entity | undefined
  gathering: ReturnType<typeof setupGathering>
  efim: ReturnType<typeof setupEfim>
  beam: BeamLight
  lights: { value: Lights | null }
  chime(notes: number[]): void
  /** The night has been: the quest is done, if it was still to do. */
  been(): void
  credits(after: boolean): void
}

export function setupNight(api: PluginApi, d: Deps) {
  const cfg = d.cfg.night
  const bond = () => api.services.find('villagers:bond')
  const people = () => api.services.find('visitors:people')
  const film = setupFilm(api, cfg)
  const ferry = setupFerry(api, cfg)
  /** The dark over the picture while everybody is put in their places: coming, or going. */
  const veil = signal<'in' | 'out'>('out')
  const running = signal(false)
  /** There is something of it on the screen (till the dark is gone, and not a moment longer: put up anew, it would fade again). */
  const begun = signal(false)
  let fading = 0
  /** What is waited for; let go of all at once when the scene is over. */
  const waits = new Set<{ until: (dt: number) => boolean; done: () => void }>()
  const until = (test: (dt: number) => boolean) => new Promise<void>((done) => void waits.add({ until: test, done }))
  const sleep = (seconds: number) => {
    let left = seconds
    return until((dt) => (left -= dt) <= 0)
  }
  let at: Places | null = null
  /** Капа, Мира, Efim and the player: what each turns to. */
  const looks = new Map<Entity, { x: number; z: number }>()

  api.systems.add({
    id: 'night',
    phase: 'frame',
    run: ({ dt }) => {
      if (begun.value && !running.value && (fading -= dt) <= 0) begun.value = false
      // (behind the menu the night stands still)
      if (!running.value || api.ui.modalOpen.value) return
      for (const w of waits)
        if (w.until(dt)) {
          waits.delete(w)
          w.done()
        }
      // (in a close-up the two are turned by it)
      if (api.services.find('cutscene:talk')?.active) return
      for (const [e, to] of looks)
        if (e.transform) e.transform.rotY = turnBy(e.transform.rotY, Math.atan2(to.x - e.transform.x, to.z - e.transform.z), cfg.turn * dt)
    },
  })

  const lampAt = (): Point => {
    const c = d.state.value.sites.lighthouse!
    return { x: c.x + 0.5, y: c.y, z: c.z + 0.5 }
  }
  const middle = (c: { x: number; z: number }): Point => ({ x: c.x + 0.5, y: api.walk.floorAt(c.x + 0.5, c.z + 0.5), z: c.z + 0.5 })
  /** Out at sea, where the boat comes from (without one: somewhere beyond the lighthouse). */
  const sea = (p: Places) => p.berth?.ride.from ?? { x: lampAt().x, z: lampAt().z - cfg.boat.length }
  /** Everybody looks there (`to` may move). */
  const allLook = (p: Places, to: { x: number; z: number }, not?: Entity) => {
    for (const id of p.guests.keys()) bond()?.hold(id, true, to)
    for (const e of [api.entities.player(), ...HOSTS.map((h) => people()?.get(h))]) if (e && e !== not) looks.set(e, to)
  }
  const everybody = (p: Places) => [...[...p.guests.keys()].map((id) => bond()?.body(id)), ...HOSTS.map((h) => people()?.get(h)), api.entities.player()]
  const all = (p: Places, move: 'cheer' | 'wave' | 'clap') => {
    for (const e of everybody(p)) if (e?.biped) e.biped.action = { name: move, t: 0 }
  }

  /** Behind the dark: everybody is in their places, Efim and Ося out at sea. */
  const prepare = (again: boolean): { actors: Actors; speakers: string[]; places: Places } | null => {
    // (remembered, it is as it was: who has moved in since was not there)
    const was = d.state.value.guests
    const p = d.gathering.all(again ? (id) => was[id] === 'comes' : undefined)
    const me = api.entities.player()
    if (!p || !me?.transform) return null
    Object.assign(me.transform, middle(p.hub))
    const efim = d.efim.stage(middle(p.efim))
    const osya = p.berth ? people()?.put('osya', { ...middle(p.berth.shore), rotY: 0 }, { stay: true }) : undefined
    ferry.ready(p, efim, osya)
    const speakers = [...p.guests.keys()].slice(0, cfg.speakers)
    const actors: Actors = { efim }
    for (const h of HOSTS) {
      const e = people()?.get(h)
      if (e) actors[h] = e
    }
    speakers.forEach((id, i) => {
      const e = bond()?.body(id)
      if (e) actors[`g${i + 1}`] = e
    })
    allLook(p, middle(p.hosts.kapa))
    looks.delete(actors.kapa as Entity)
    if (actors.kapa) looks.set(actors.kapa as Entity, middle(p.hub))
    film.show('crowd', middle(p.hub), { now: true })
    void api.render.warmUp()
    return { actors, speakers, places: p }
  }

  const actionsOf = (p: Places, efim: Entity, speakers: string[]): NonNullable<PlayOptions['actions']> => {
    const boat: Point = { x: 0, y: 0, z: 0 }
    /** The boat, as everybody and the light follow it: filled in every frame. */
    const follow = (out: Point) => {
      const there = ferry.subject(out)
      if (there) Object.assign(boat, out)
      return there
    }
    const meet = (i: number) => () => {
      const id = speakers[i]
      const guest = id ? bond()?.body(id) : undefined
      if (!id || !guest?.transform || !efim.transform) return
      // (they look at the one they speak with: in a close-up the picture is of them and the player)
      bond()?.hold(id, true)
      efim.transform.rotY = Math.atan2(guest.transform.x - efim.transform.x, guest.transform.z - efim.transform.z)
      if (guest.biped) guest.biped.action = { name: 'present', t: 0 }
    }
    return {
      open: () => void (veil.value = 'out'),
      dark: async () => {
        d.lights.value = { lit: false }
        d.beam.out(true)
        film.show('dark', middle(p.hub))
        await sleep(cfg.dark)
      },
      light: async () => {
        d.lights.value = { lit: true }
        d.beam.out(false)
        const lamp = lampAt()
        api.fx.burst('core:sparkle', { ...lamp, y: lamp.y + d.cfg.lampHeight }, { amount: 3, scale: 2 })
        d.chime([60, 64, 67, 72, 76, 79, 84])
        allLook(p, lamp)
        film.show('lamp', lamp)
        await sleep(cfg.lit * cfg.cheer)
        all(p, 'cheer')
        await sleep(cfg.lit * (1 - cfg.cheer))
      },
      sea: async () => {
        Object.assign(boat, sea(p))
        d.beam.hold(boat)
        allLook(p, boat)
        ferry.sail()
        const ride = p.berth?.ride
        if (ride) film.show('boat', follow, { turned: astern(ride.from, ride.to) })
        else film.show('sea', middle(p.hub))
        await sleep(cfg.sight)
      },
      land: async () => {
        // (it has led the boat in; on the shore it would only stand over everybody)
        d.beam.hold(null)
        ferry.land()
        film.show('shore', follow)
        await until(() => ferry.there())
        looks.set(efim, middle(p.hosts.kapa))
        allLook(p, middle(p.efim))
      },
      meet1: meet(0),
      meet2: meet(1),
      meet3: meet(2),
      door: () => {
        const me = api.entities.player()
        if (me?.transform) Object.assign(me.transform, middle(p.hub))
        for (const id of speakers) bond()?.hold(id, true, middle(p.efim))
        if (efim.transform && me?.transform) efim.transform.rotY = Math.atan2(me.transform.x - efim.transform.x, me.transform.z - efim.transform.z)
      },
      wave: async () => {
        const out = sea(p)
        looks.set(efim, out)
        allLook(p, out)
        film.show('crowd', middle(p.hub))
        const [first, again] = cfg.waves
        await sleep(cfg.wave * first)
        all(p, 'wave')
        if (efim.biped) efim.biped.action = { name: 'wave', t: 0 }
        await sleep(cfg.wave * (again - first))
        all(p, 'wave')
        await sleep(cfg.wave * (1 - again))
      },
      rise: async () => {
        film.show('last', lampAt())
        await sleep(cfg.rise)
      },
    }
  }

  /** Everything as it is without the scene, however it has ended. */
  const clear = () => {
    waits.clear()
    looks.clear()
    d.lights.value = null
    d.beam.out(false)
    d.beam.hold(null)
    film.end(0.01)
    ferry.over()
    people()?.dismiss('osya')
    if (at) for (const id of at.guests.keys()) bond()?.hold(id, false)
    at = null
    d.efim.settle()
  }

  /**
   * Who is of that night, for its words, for the credits and for what they say of it later: whoever lives here now (and
   * whoever was `here`, should they have moved away in the middle of it); who said they would come and has moved away
   * before it is one of those who wrote.
   */
  const guestsOf = (here: Iterable<string> = []): Guests => {
    const guests = { ...d.state.value.guests }
    for (const id of Object.keys(guests)) if (guests[id] === 'comes') guests[id] = 'writes'
    for (const id of [...here, ...(bond()?.ids() ?? [])]) guests[id] = 'comes'
    return guests
  }

  /** `again`: only remembered: nothing is counted. */
  const start = async (again: boolean): Promise<void> => {
    if (running.value) return
    const scenes = api.services.find('scenes:play')
    const give = api.control.hold('lighthouse:night', { controls: true, hideHud: true })
    running.value = begun.value = true
    let how: string = 'failed'
    let here: string[] = []
    try {
      // (without scenes there is nothing to see: the night has been all the same)
      if (!scenes) how = 'played'
      else {
        veil.value = 'in'
        await sleep(VEIL)
        const set = prepare(again)
        if (!set) api.ui.toast(t('lh.night.room'), { icon: '🗼', ms: cfg.tell * 1000 })
        else {
          at = set.places
          here = [...set.places.guests.keys()]
          const said = linesFor(api, again ? d.state.value : { ...d.state.value, guests: guestsOf() }, set.speakers, here.length, !!at.berth)
          const efim = set.actors.efim as Entity
          how = (await scenes.play(SCRIPT, { interrupt: true, actors: set.actors, actions: actionsOf(set.places, efim, set.speakers), ...said })).how
        }
      }
    } catch (e) {
      api.log.error('the night of the lighthouse failed:', e)
    } finally {
      clear()
      running.value = false
      give()
      veil.value = 'out'
      fading = VEIL_OUT
    }
    if (how !== 'played' && how !== 'skipped') return
    if (!again) {
      d.state.value = { ...d.state.value, guests: guestsOf(here) }
      d.been()
      void api.save.saveNow()
    }
    d.gathering.linger()
    d.credits(!again)
  }

  return { start, running, begun, veil }
}
