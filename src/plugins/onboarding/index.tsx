/**
 * The first day. A new island starts in the atelier (the `wardrobe` studio), then Ося rows the new
 * islander in to a pier on the beach — the camera comes in from a wide look at the island and ends
 * exactly in the usual view — where Капа meets them and points them toward a first find and the shop (the scene `onboarding:welcome`). Their things wait in the shop:
 * a marker over the stall shows the way, and inside Тоша returns the starter kit together
 * (`onboarding:kit`). Outside Капа waits and walks them home (`onboarding:home`), stopping when they
 * fall behind. Every part can be skipped; old islands are simply done.
 *
 * Stages are saved: create → arrive → shop → home → done. The starting kit is taken out of the pockets on
 * a new island and kept here until Тоша gives it back. Капа is one of the `visitors`; Ося
 * in her boat is an entity of this plugin, tagged `introActor` and cleared away when an island is loaded.
 */
import { definePlugin, signal, z, type Entity, type ReadonlySignal, registerStrings, t } from '@sdk'
import { setupBoat } from '@shared/boat'
import { setupCast } from './cast'
import { Config } from './config'
import { setupKit } from './kit'
import { pierCells, pierPoint, type Landing } from './landing'
import { setupMarker } from './marker'
import { Overlay } from './overlay'
import { setupPier } from './pier'
import { setupPractice } from './practice'
import { setupRide } from './ride'
import { SavedSchema, type Saved, type Stage } from './state'
import english from './onboarding.en.json'

// English under the Russian text: the first day, the workbench lesson and who speaks in them
registerStrings('en', english)

export type { Stage } from './state'

declare module '@sdk' {
  interface Components {
    /** Someone of the introduction (Ося): cleared away when an island is loaded. */
    introActor?: { role: string }
  }
  interface Services {
    /** Where the introduction is now (`done`: over, or an island from before it). */
    'onboarding:stage': ReadonlySignal<Stage>
    /** The pier Ося's boat comes to: its cells and the point at its end (null: the island has none). */
    'onboarding:pier': () => { cells: Array<{ x: number; z: number }>; end: { x: number; z: number } } | null
  }
  interface GameEvents {
    /** The introduction moved on (`done`: the island is the player's own). */
    'onboarding:stage': { stage: Stage }
  }
}

export default definePlugin({
  id: 'onboarding',
  version: '0.1.0',
  description: 'Первый день: ателье, лодка к острову, встреча с Капой, вещи у Тоши',
  dependsOn: ['player', 'scenes', 'items', 'visitors', 'piers', 'characters'],
  optionalDependsOn: ['wardrobe', 'shop', 'cutscene', 'terrain', 'minimap'],

  setup(api) {
    const cfg = api.config.define(Config)
    const cam = api.render.camera
    api.components.define('introActor', z.object({ role: z.string() }))

    const state: Saved = { stage: 'done', kit: [], landing: null }
    /** False once the plugin is unloaded (scenes it awaited end then: don't act on their endings). */
    let alive = true
    const stage = signal<Stage>('done')
    const shellPrompt = signal(false)
    api.services.provide('onboarding:stage', stage)
    api.services.provide('onboarding:pier', () =>
      state.landing ? { cells: pierCells(state.landing), end: pierPoint(state.landing, state.landing.length) } : null,
    )
    const at: Array<{ x: number; z: number }> = []
    let of: Saved['landing'] = null
    api.findRegistry('minimap:marks')?.register({
      id: 'onboarding:pier',
      color: '#4f9fb5',
      icon: '⚓',
      label: 'Пирс',
      order: 16,
      places: () => {
        if (of !== state.landing) {
          of = state.landing
          at.length = 0
          if (of) at.push(pierPoint(of, of.length))
        }
        return at
      },
    })
    api.save.register<Saved>({
      version: 1,
      save: () => ({ stage: state.stage, kit: state.kit.map((k) => ({ ...k })), landing: state.landing && { ...state.landing } }),
      load: (d) => {
        const r = SavedSchema.safeParse(d)
        if (!r.success) return api.log.warn('onboarding: odd save, the island counts as done')
        Object.assign(state, r.data)
        stage.value = state.stage
      },
    })
    const setStage = (s: Stage) => {
      state.stage = s
      stage.value = s
      api.events.emit('onboarding:stage', { stage: s })
    }

    const player = (): Entity | undefined => api.entities.player()
    const inventory = () => api.services.get('items:inventory')
    const scenes = () => api.services.get('scenes:play')
    const visitors = () => api.services.get('visitors:people')
    const { actor, spawnOsya, clearCast } = setupCast(api, cfg)
    const blocks = api.registry('blocks')

    // the HUD's first-days card and the morning card wait until the island is the player's own
    api.control.wait(() => stage.value !== 'done' || !!drill.at.value)

    const { stall, routeToShop, buildLanding, seaLevel } = setupPier(api, cfg)
    const boat = setupBoat(api, cfg, () => actor('osya'), 'onboarding:boat')
    const ride = setupRide(api, cfg, { state, player, actor, spawnOsya, clearCast, seaLevel, boat, welcome: () => void welcome() })
    const { title, riding, startArrival, skipRide, sailAway, homeView } = ride

    // --- Капа's welcome -----------------------------------------------------------------------------------
    const shore = (l: Landing) => {
      const path = routeToShop(l)
      return path?.[1] ?? path?.[0] ?? { x: l.x, z: l.z }
    }

    const dropShell = (at: { x: number; z: number }) => {
      if (!api.registry('items').get('core:shell')) return false
      const path = routeToShop(at)
      for (const c of path?.slice(1, 5) ?? []) {
        const y = api.walk.stand(c.x, c.z)
        if (y === null || api.world.blockerAt(c.x, c.z) || blocks.isTagged(api.world.getBlock(c.x, y - 1, c.z), '#core:deck')) continue
        inventory().spawnDrop('core:shell', 1, c.x + 0.5, y, c.z + 0.5)
        return true
      }
      return false
    }

    const welcome = async () => {
      const p = player()
      if (!p?.transform) return
      let kapa = actor('kapa')
      if (!kapa) {
        // no pier: Капа comes up to the player
        const t = p.transform
        const fx = Math.round(Math.sin(t.rotY) * 2)
        const fz = Math.round(Math.cos(t.rotY) * 2)
        const x = Math.floor(t.x) + fx
        const z = Math.floor(t.z) + fz
        const at = api.placement.find({ x, z }, { anywhere: true }) ?? { x, z, y: api.world.surfaceY(x, z) }
        kapa = visitors().put('kapa', { x: at.x + 0.5, y: at.y, z: at.z + 0.5, rotY: Math.atan2(-fx, -fz) }, { stay: true })
      }
      const l = state.landing
      const at = l ? shore(l) : undefined
      if (actor('osya') && !ride.leaving()) sailAway()
      if (at && l) {
        const y = api.walk.stand(at.x, at.z)
        if (y !== null) {
          // Hand the scene over from the clear beach, outside the boat's silhouette.
          Object.assign(p.transform, { x: at.x + 0.5, y, z: at.z + 0.5, rotY: Math.atan2(-l.dx, -l.dz) })
          cam.jumpTo(p.transform.x, y + api.engineConfig.camera.focusHeight, p.transform.z)
        }
      }
      if (kapa) {
        // The talk system moves the listener to speaking distance. Crowd avoidance must
        // not push them back towards the boat on each simulation tick.
        const release = api.control.hold('onboarding:welcome', { freeze: true })
        try {
          await scenes().play('onboarding:welcome', { actors: { kapa } })
        } finally {
          release()
        }
      }
      if (!alive) return // the plugins are reloading (an island loads): nothing more to do here
      visitors().release('kapa')
      homeView()
      if (state.stage === 'arrive') {
        const t = p.transform
        if (at && l) t.rotY = Math.atan2(-l.dx, -l.dz)
        shellPrompt.value = dropShell({ x: Math.floor(t.x), z: Math.floor(t.z) })
        setStage(stall() ? 'shop' : 'home')
        if (!stall()) escortSoon()
      }
      void api.save.saveNow()
    }

    // --- the shop: a marker over the stall, the kit handed over inside -----------------------------------
    const marker = setupMarker(api, cfg, { stage, scenes, stall, actor, leading: () => leading })
    const { giveAll, kitScene } = setupKit(api, cfg, { state, player, inventory, scenes, setStage, alive: () => alive })

    // --- home: Капа walks the player there -----------------------------------------------------------------
    /** The cell before the house's door. */
    const doorstep = (): { x: number; z: number } | null => {
      for (const e of api.entities.query('home', 'transform')) {
        return { x: Math.floor(e.transform.x), z: Math.floor(e.transform.z + (e.blocker?.d ?? 0) / 2 + 0.5) }
      }
      return null
    }
    let escorting = false
    /** Капа walks ahead and the player follows. */
    let leading = false
    const escort = async () => {
      const p = player()
      if (!alive || escorting || !p?.transform || state.stage !== 'home' || api.interiors.current !== null || scenes().current.value) return
      escorting = true
      try {
        const door = doorstep()
        const kapa = door && (await visitors().come('kapa'))
        // (gone indoors while she was coming: once out again, she comes anew)
        if (!alive || state.stage !== 'home' || api.interiors.current !== null) return
        if (!door || !kapa) return finish() // no house (a mod took it away), or nowhere to walk
        await scenes().play('onboarding:home', {
          actors: { kapa },
          actions: { lead: () => void (leading = visitors().lead('kapa', door)) },
          tasks: {
            'onboarding:follow': {
              check: ({ player: pl }) =>
                visitors().there('kapa') && Math.hypot(pl.transform!.x - kapa.transform!.x, pl.transform!.z - kapa.transform!.z) <= cfg.homeNear,
            },
          },
        })
        if (alive && state.stage === 'home') {
          finish()
          drill.start()
        }
      } finally {
        escorting = leading = false
      }
    }
    api.events.on('scenes:taskDone', ({ task }) => {
      if (task === 'onboarding:follow') leading = false
    })
    const escortSoon = () => setTimeout(() => void escort(), cfg.homeDelay * 1000)

    const finish = () => {
      giveAll()
      setStage('done')
      visitors().release('kapa')
      for (const e of [...api.entities.query('introActor')]) if (!ride.leaving()) api.entities.despawn(e)
      if (!ride.leaving()) boat.showBoat(false)
      api.audio.play('onboarding:welcome')
      api.ui.toast(t('🏝️ Остров «{name}» — твой дом. Хорошего первого дня! ✿', { name: api.session.name || t('Остров') }), { ms: 5200 })
      void api.save.saveNow()
    }

    // --- the stages ----------------------------------------------------------------------------------------
    api.events.on('session:created', ({ intro }) => {
      if (!intro) return
      const p = player()
      // the kit waits at Тоша's
      if (p?.inventory) {
        const inv = inventory()
        const kit: Saved['kit'] = []
        for (const s of p.inventory.slots) if (s) kit.push({ id: s.id, count: s.count })
        for (const k of kit) inv.remove(p, k.id, k.count)
        state.kit = kit
      }
      state.landing = buildLanding()
      if (state.landing) ride.lieAt(seaLevel(state.landing))
      setStage('create')
      // no atelier (a mod took it away): straight onto the boat
      if (!api.services.find('wardrobe:atelier')) {
        setStage('arrive')
        startArrival()
      }
    })
    api.events.on('wardrobe:created', () => {
      if (state.stage !== 'create') return
      setStage('arrive')
      // made in place (not in the studio): the ride starts now; from the studio — once out of it (the veil is up)
      if (api.interiors.current === null) startArrival()
    })
    /** Outdoors with the boat still to come (not on it, not already met): it comes in. */
    const comeIn = () => {
      if (alive && state.stage === 'arrive' && api.interiors.current === null && !ride.underWay() && !scenes().current.value && !actor('kapa')) startArrival()
    }
    api.events.on('interior:changed', ({ id }) => {
      if (id === null) comeIn()
      if (id === null && state.stage === 'home') escortSoon()
      // into the shop with the kit waiting
      if (id === 'shop:room' && state.stage === 'shop') setTimeout(() => alive && void kitScene(), 700)
    })
    /** Loaded with the character still to be made, and not in the studio: the game was closed on the way there. */
    let unmade = false
    api.systems.add({
      id: 'unmade',
      phase: 'update',
      run: () => {
        if (!unmade || api.ui.modalOpen.value) return
        unmade = false
        if (state.stage === 'create' && api.interiors.current === null) api.services.find('wardrobe:atelier')?.create()
      },
    })
    api.events.on('session:started', ({ loaded }) => {
      unmade = loaded && state.stage === 'create' && api.interiors.current === null
      if (!loaded) return
      clearCast()
      if (state.landing) ride.lieAt(seaLevel(state.landing))
      // the tab was closed on the way: the boat comes in again
      // (once: the ride may have started, or even ended, on the way back outdoors meanwhile)
      if (state.stage === 'arrive') setTimeout(comeIn, 300)
      if (state.stage === 'home') escortSoon()
      if (state.stage === 'shop' && api.interiors.current === 'shop:room') setTimeout(() => alive && void kitScene(), 900)
    })

    api.onDispose(() => {
      alive = false
      ride.dispose()
    })

    const drill = setupPractice(api, cfg, { player, inventory, marker: marker.group, ndc: marker.ndc })
    api.events.on('session:started', () => {
      drill.end()
      shellPrompt.value = false
    })
    api.events.on('items:picked', ({ actor, id }) => {
      if (actor.player && id === 'core:shell') shellPrompt.value = false
    })
    api.ui.slot('screen', () => (
      <Overlay
        title={title}
        riding={riding}
        skip={skipRide}
        shopHint={marker.shopHint}
        edgeRef={marker.setEdge}
        labelRef={marker.setLabel}
        device={api.input.device.value}
        moveKey={api.input.keyLabel('player:up')}
        pickupKey={api.input.keyLabel('player:pickUp')}
        shellPrompt={shellPrompt.value}
        practice={drill.shown.value}
        dismiss={drill.end}
        useKey={api.input.keyLabel('player:use')}
      />
    ))

    api.commands.register({
      name: 'intro',
      description:
        'Знакомство с островом: intro — где мы; intro skip — пропустить всё; intro ride — заново приплыть; intro shop — вещи у Тоши; intro home — Капа проводит домой',
      usage: '[skip | ride | shop | home]',
      run: ([a]) => {
        if (a === 'skip') {
          scenes().skip()
          skipRide()
          finish()
          return 'готово: остров ваш'
        }
        if (a === 'ride') {
          if (!state.landing) state.landing = buildLanding()
          setStage('arrive')
          startArrival()
          return state.landing ? 'плывём' : 'нет места для причала — встреча на месте'
        }
        if (a === 'home') {
          setStage('home')
          escortSoon()
          return 'Капа идёт'
        }
        if (a === 'shop') {
          setStage('shop')
          return 'заходите в лавку'
        }
        return `этап: ${state.stage}; вещи у Тоши: ${state.kit.map((k) => `${k.id}×${k.count}`).join(', ') || 'нет'}; причал: ${state.landing ? `${state.landing.x},${state.landing.z}` : 'нет'}`
      },
    })
  },
})
