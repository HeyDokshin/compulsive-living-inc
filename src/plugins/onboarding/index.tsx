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
import { definePlugin, signal, z, type Entity, type PluginApi, type ReadonlySignal, type Signal } from '@sdk'
import { disembarkAt, oarPoint, oarSwing, type Disembark, type OarAim, type Spot, type Step } from './ashore'
import { boatAt, boatWake, departAt, quarterFacing, shotAt, type BoatPose, type Ride, type ShotPose } from './arrival'
import { findLanding, pierCells, pierPoint, type Cell, type Landing } from './landing'

export type Stage = 'create' | 'arrive' | 'shop' | 'home' | 'done'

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

const KeySchema = z.object({ at: z.number(), yaw: z.number(), pitch: z.number(), zoom: z.number().positive(), focus: z.number() })
const CastSchema = z.object({
  name: z.string(),
  /** A skinned body instead of the rig. */ skin: z.string().optional(),
  head: z.string(),
  colors: z.record(z.string(), z.string()),
})

const Config = z.object({
  /** The pier the boat comes to: cells out from the beach (two wide); open sea needed past its end. */
  pierLength: z.number().int().min(2).max(12).default(5).meta({ label: 'pier length', step: 1 }),
  clear: z.number().int().min(1).max(12).default(4).meta({ label: 'open sea past the pier', step: 1 }),
  /** How far out at sea the ride starts (blocks past the pier) and how far the boat swings aside. */
  approach: z.number().min(6).max(80).default(24).meta({ label: 'ride from (blocks)', step: 1 }),
  sway: z.number().min(0).max(12).default(3.5).meta({ step: 0.1 }),
  rideSeconds: z.number().min(3).max(60).default(17).meta({ label: 'ride (s)', step: 0.5 }),
  /** The title card shows over this part of the ride. */
  titleFrom: z.number().min(0).max(1).default(0.14).meta({ step: 0.01 }),
  titleTo: z.number().min(0).max(1).default(0.56).meta({ step: 0.01 }),
  /** From this share of the ride the camera eases onto where it would follow the player anyway. */
  settleFrom: z.number().min(0).max(1).default(0.7).meta({ label: 'camera settles from', step: 0.01 }),
  /** The camera's way: offsets from the usual view (degrees, × zoom), and what it looks at (0 land … 1 boat). */
  shot: z.array(KeySchema).default([
    { at: 0, yaw: 32, pitch: -7, zoom: 0.43, focus: 0.95 },
    { at: 0.38, yaw: 24, pitch: -8, zoom: 0.58, focus: 0.96 },
    { at: 0.72, yaw: 10, pitch: -5, zoom: 1.05, focus: 1 },
    { at: 1, yaw: 0, pitch: 0, zoom: 1, focus: 1 },
  ]),
  /** Waves under the boat: up and down (blocks), rolling (radians). */
  bob: z.number().min(0).max(0.5).default(0.05).meta({ step: 0.005 }),
  roll: z.number().min(0).max(0.3).default(0.035).meta({ step: 0.005 }),
  /**
   * The boat model (blocks; along it from the middle, the bow at +): the floor and the seats over its bottom, how deep
   * it sits, its length, where the newcomer and Ося sit, where one stands on the foredeck and how high that is.
   */
  boat: z
    .object({
      model: z.string().default('onboarding:boat'),
      deck: z.number().default(0.375),
      seat: z.number().default(0.625),
      draft: z.number().default(0.22),
      length: z.number().default(3.75),
      bowSeat: z.number().default(0.78),
      rowSeat: z.number().default(-0.34),
      foredeck: z.number().default(1.34),
      foredeckHeight: z.number().default(0.75),
    })
    .default({
      model: 'onboarding:boat',
      deck: 0.375,
      seat: 0.625,
      draft: 0.22,
      length: 3.75,
      bowSeat: 0.78,
      rowSeat: -0.34,
      foredeck: 1.34,
      foredeckHeight: 0.75,
    }),
  /** How high over their feet each one's seat is when sitting (blocks): they are put that much lower than the seat. */
  hips: z.object({ player: z.number().default(0.4), osya: z.number().default(0.36) }).default({ player: 0.4, osya: 0.36 }),
  /**
   * Ося's oars: the rowlocks (how far from the middle line, how high, where along the boat), how far out the blade's
   * middle is, the grip's length and the widest swing (radians), how they lie when let go (radians: swung towards the stern, tipped up), how fast they are taken up and
   * let go (1/s), how far the blades dip on the pull and rise on the way back (radians) and how fast they turn from
   * one to the other (1/s), and the splash of a blade going in.
   */
  oars: z
    .object({
      model: z.string().default('onboarding:oar'),
      apart: z.number().default(0.78),
      height: z.number().default(0.8),
      along: z.number().default(-0.53),
      blade: z.number().default(1.6),
      restYaw: z.number().default(0.5),
      restPitch: z.number().default(0.12),
      inboard: z.number().default(0.4),
      sweep: z.number().default(0.7),
      take: z.number().default(5),
      dip: z.number().default(0.5),
      lift: z.number().default(0.1),
      feather: z.number().default(8),
      splash: z.number().default(0.18),
    })
    .default({
      model: 'onboarding:oar',
      apart: 0.78,
      height: 0.8,
      along: -0.53,
      blade: 1.6,
      restYaw: 0.5,
      restPitch: 0.12,
      inboard: 0.4,
      sweep: 0.7,
      take: 5,
      dip: 0.5,
      lift: 0.1,
      feather: 8,
      splash: 0.18,
    }),
  /** Getting out: seconds to get up from the seat, walking pace (blocks/s), how high the feet go over a step (blocks). */
  ashore: z
    .object({ rise: z.number().default(0.6), pace: z.number().default(1.5), lift: z.number().default(0.14) })
    .default({ rise: 0.6, pace: 1.5, lift: 0.14 }),
  /** Ося leaving: seconds, and the share of them spent turning round. */
  departSeconds: z.number().min(2).max(40).default(13).meta({ label: 'boat leaves (s)', step: 0.5 }),
  departTurn: z.number().min(0).max(0.6).default(0.18).meta({ step: 0.01 }),
  /** Seconds between wake splashes behind the moving boat. */
  wakeEvery: z.number().min(0.05).max(2).default(0.22).meta({ step: 0.01 }),
  /** Distance between GPU wake impulses, and the speed at which the wake reaches full strength. */
  wakeSpacing: z.number().min(0.15).max(2).default(0.55).meta({ step: 0.05 }),
  wakeFullSpeed: z.number().min(0.5).max(12).default(2.5).meta({ step: 0.1 }),
  /** On the way in: the newcomer looks round (radians, turns a ride), and waves to the shore from here on. */
  lookRound: z.number().min(0).max(2).default(0.7).meta({ label: 'look round (rad)', step: 0.05 }),
  lookTurns: z.number().min(0).max(10).default(2.5).meta({ label: 'look round (times)', step: 0.5 }),
  waveFrom: z.number().min(0).max(1).default(0.6).meta({ label: 'wave from', step: 0.01 }),
  waveEvery: z.number().min(0.5).max(20).default(3).meta({ label: 'wave every (s)', step: 0.1 }),
  /** How long one wave from the seat lasts (s), and the moment of the ride (0…1) from which Ося lets the boat run in, oars up. */
  waveSeconds: z.number().min(0.2).max(10).default(1.6).meta({ label: 'a wave lasts (s)', step: 0.1 }),
  shipOars: z.number().min(0).max(1).default(0.93).meta({ label: 'oars up from', step: 0.01 }),
  /** Home: the walk is over with the player this near Капа (blocks); seconds outdoors before she comes up. */
  homeNear: z.number().min(1).max(8).default(2.6).meta({ label: 'home near', step: 0.1 }),
  homeDelay: z.number().min(0).max(10).default(0.8).meta({ label: 'home delay (s)', step: 0.1 }),
  /** Where the player stands to be handed the kit: this far in front of Тоша (blocks). */
  counterGap: z.number().min(0.5).max(5).default(1.6).meta({ step: 0.1 }),
  /** Seconds the kit scene waits in the shop for Тоша to be standing there (a slow first frame), then plays without her. */
  practiceSeconds: z.number().min(1).max(300).default(30),
  keeperWait: z.number().min(0).max(120).default(30).meta({ label: 'keeper wait (s)', step: 1 }),
  /** The marker over the stall: height over its roof, bobbing, color. */
  markerHeight: z.number().min(1).max(10).default(4.4).meta({ step: 0.1 }),
  /** …and over Капа walking home: height over her feet, size. */
  leadHeight: z.number().min(0.5).max(6).default(2.3).meta({ label: 'marker over Kapa', step: 0.1 }),
  leadScale: z.number().min(0.1).max(2).default(0.5).meta({ step: 0.05 }),
  markerBob: z.number().min(0).max(1).default(0.22).meta({ step: 0.01 }),
  markerColor: z.string().default('#ff8fa8').meta({ color: true }),
  cast: z.object({ osya: CastSchema }).default({
    osya: {
      name: 'Ося',
      skin: 'onboarding:osya',
      head: 'onboarding:head_otter',
      colors: { s: '#7a5238', S: '#e8d6bf', t: '#fffaf0', p: '#2f3e5c', o: '#3a2a22' },
    },
  }),
})
type Config = z.infer<typeof Config>

const KitSchema = z.array(z.object({ id: z.string(), count: z.number().int().min(1) }))
const SavedSchema = z.object({
  stage: z.enum(['create', 'arrive', 'shop', 'home', 'done']),
  kit: KitSchema,
  landing: z.object({ x: z.number(), z: z.number(), dx: z.number(), dz: z.number(), length: z.number() }).nullable(),
})
type Saved = z.infer<typeof SavedSchema>

type Obj = InstanceType<PluginApi['render']['three']['Object3D']>

/** What the ride is doing right now. */
interface RideState {
  phase: 'ride' | 'ashore'
  t: number
  /** Ride time at the start of this tick (the boat is drawn between the two). */
  prevT: number
  ride: Ride
  level: number
  /** The way out of the boat (filled in as it touches the pier). */
  out: Disembark
  unlock: () => void
}

export default definePlugin({
  id: 'onboarding',
  version: '0.1.0',
  description: 'Первый день: ателье, лодка к острову, встреча с Капой, вещи у Тоши',
  dependsOn: ['player', 'scenes', 'items', 'visitors', 'piers', 'characters'],
  optionalDependsOn: ['wardrobe', 'shop', 'cutscene', 'terrain', 'minimap'],

  setup(api) {
    const cfg = api.config.define(Config)
    const T = api.render.three
    const cam = api.render.camera
    api.components.define('introActor', z.object({ role: z.string() }))

    const state: Saved = { stage: 'done', kit: [], landing: null }
    /** False once the plugin is unloaded (scenes it awaited end then: don't act on their endings). */
    let alive = true
    const stage = signal<Stage>('done')
    const shellPrompt = signal(false)
    const practice = signal<{ x: number; z: number } | null>(null)
    const practiceShown = signal(false)
    let practiceLeft = 0
    api.services.provide('onboarding:stage', stage)
    api.services.provide('onboarding:pier', () =>
      state.landing ? { cells: pierCells(state.landing), end: pierPoint(state.landing, state.landing.length) } : null,
    )
    try {
      const at: Array<{ x: number; z: number }> = []
      let of: Saved['landing'] = null
      api.registry('minimap:marks').register({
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
    } catch {
      // no map
    }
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

    const player = (): Entity | undefined => {
      for (const e of api.entities.world.with('player', 'transform')) return e
      return undefined
    }
    const inventory = () => api.services.get('items:inventory')
    const control = () => api.services.get('player:control')
    const scenes = () => api.services.get('scenes:play')
    const visitors = () => api.services.get('visitors:people')
    /** Ося while she is about (looked up every frame: kept at hand). */
    let osyaE: Entity | undefined
    const actor = (role: 'kapa' | 'osya'): Entity | undefined => {
      if (role === 'kapa') return visitors().get('kapa')
      const e = osyaE
      return e && api.entities.world.has(e) ? e : undefined
    }
    const blocks = api.registry('blocks')
    const liquid = (x: number, y: number, z: number) => blocks.isTagged(api.world.getBlock(x, y, z), '#core:liquid')

    // the HUD's first-days card and the morning card wait until the island is the player's own
    api.hooks.tap('daily:wait', (v) => v || stage.value !== 'done' || !!practice.value)

    // --- the landing: a pier on a beach, close to the shop ---------------------------------------------
    const cellOf = (x: number, z: number): Cell => {
      const y = api.world.surfaceY(x, z)
      if (y <= 0) return 'other'
      if (liquid(x, y, z)) return 'sea'
      return blocks.isTagged(api.world.getBlock(x, y - 1, z), '#core:beach') && !api.world.blockerAt(x, z) ? 'sand' : 'other'
    }
    let stallE: Entity | undefined
    const stall = (): Entity | undefined => {
      if (stallE && api.entities.world.has(stallE)) return stallE
      stallE = undefined
      for (const e of api.entities.world.with('shopStall', 'transform')) return (stallE = e)
      return undefined
    }
    const routeToShop = (from: { x: number; z: number }) => {
      const shop = stall()
      if (!shop?.transform) return null
      const to = { x: Math.floor(shop.transform.x), z: Math.floor(shop.transform.z) }
      const x0 = Math.floor(shop.transform.x - (shop.blocker?.w ?? 1) / 2 + 0.001)
      const z0 = Math.floor(shop.transform.z - (shop.blocker?.d ?? 1) / 2 + 0.001)
      const x1 = x0 + (shop.blocker?.w ?? 1) - 1
      const z1 = z0 + (shop.blocker?.d ?? 1) - 1
      const goal = (x: number, z: number) => Math.max(x0 - x, x - x1, 0) + Math.max(z0 - z, z - z1, 0) === 1
      return api.walk.path(from, { to, goal, links: true })
    }

    const buildLanding = (): Landing | null => {
      const s = stall()?.transform
      const near = s ? { x: s.x, z: s.z } : { x: api.world.sizeX / 2, z: api.world.sizeZ / 2 }
      const l = findLanding(
        { sizeX: api.world.sizeX, sizeZ: api.world.sizeZ, cell: cellOf },
        { length: cfg.pierLength, clear: cfg.clear, near, accept: ({ x, z }) => api.walk.stand(x, z) !== null && (!s || !!routeToShop({ x, z })) },
      )
      if (!l) return null
      const y = api.world.surfaceY(l.x, l.z)
      for (const c of pierCells(l)) api.services.get('piers:deck').lay(c.x, y, c.z)
      // A sign beside the entrance, clear of the route out of the pier.
      const sx = l.x - 2 * l.dz
      const sz = l.z - 2 * l.dx
      if (cellOf(sx, sz) === 'sand' && api.placement.fits(sx, sz, { shore: true }) !== null)
        api.entities.spawn({
          name: 'Табличка у причала',
          transform: { x: sx + 0.5, y: api.world.surfaceY(sx, sz), z: sz + 0.5, rotY: Math.atan2(-l.dx, -l.dz) },
          model: { shape: 'voxel', ref: 'onboarding:sign', size: [1, 1, 1], color: '#c8875a', anchor: 'bottom' },
          blocker: { w: 1, d: 1, h: 1 },
        })
      return l
    }
    /** The sea's surface by the pier (its top water block, plus one). */
    const seaLevel = (l: Landing) => {
      const p = pierPoint(l, l.length + 1)
      const x = Math.floor(p.x)
      const z = Math.floor(p.z)
      let y = api.world.surfaceY(x, z)
      while (liquid(x, y + 1, z)) y++
      return liquid(x, y, z) ? y + 1 : api.world.surfaceY(l.x, l.z) - 0.4
    }

    // --- Ося's boat ---------------------------------------------------------------------------------------
    const boat = api.render.add(new T.Group())
    boat.name = 'onboarding:boat'
    boat.visible = false
    let hull: Obj | null = null
    interface Oar {
      oar: Obj
      side: number
      lock: Spot
      aim: OarAim
      /** How much of it is in Ося's hand (0 let go … 1 held). */
      held: number
      wet: boolean
      hand: Obj | null
      /** Where the hand was along the boat a frame ago, and the blade's tilt for the stroke (down on the pull). */
      handZ: number
      stroke: number
    }
    const oars: Oar[] = []
    const sit = (e: Entity | undefined, pose: 'seated' | 'rowing' | 'seatedWave' | null) => {
      if (e) api.services.get('characters:pose').set(e, pose)
    }
    const hand = new T.Vector3()
    const blade: Spot = { x: 0, y: 0, z: 0 }
    let handsOf: Obj | null = null
    /**
     * The oars lie in their rowlocks with the grips in Ося's hands: wherever her arms put them, the blades
     * go the other way — into the water as she pulls, out of it as she reaches. Let go, they trail.
     */
    const pull = (dt: number, rowing: boolean, level: number) => {
      const view = (actor('osya')?.view as Obj | undefined) ?? null
      // (her body may still be loading when she is first seen: looked for until it is there)
      if (view !== handsOf || (view && !oars[0]?.hand)) {
        handsOf = view
        for (const o of oars) o.hand = view?.getObjectByName(o.side > 0 ? 'handR' : 'handL') ?? null
      }
      boat.updateWorldMatrix(true, false)
      const k = Math.min(1, cfg.oars.take * dt)
      for (const o of oars) {
        const holds = rowing && !!o.hand
        o.held += ((holds ? 1 : 0) - o.held) * k
        let yaw = o.side * cfg.oars.restYaw
        let pitch = cfg.oars.restPitch
        if (o.hand && o.held > 0.001) {
          // where the hand is along the boat, from where she sits (she faces the stern): the boat and she are
          // drawn a frame apart, which must not show in the oars
          const along = cfg.boat.rowSeat - view!.worldToLocal(o.hand.getWorldPosition(hand)).z
          yaw += (oarSwing(o.lock.z, along, o.side, cfg.oars.inboard, cfg.oars.sweep) - yaw) * o.held
          // the hands coming back to her (towards the bow) pull: the blades go down; going out again, they clear the water
          const pulls = along > o.handZ
          if (along !== o.handZ) o.stroke += ((pulls ? -cfg.oars.dip : cfg.oars.lift) - o.stroke) * Math.min(1, cfg.oars.feather * dt)
          o.handZ = along
          pitch += (o.stroke - pitch) * o.held
        }
        o.aim.yaw = yaw
        o.aim.pitch = pitch
        o.oar.rotation.set(0, yaw, o.side * pitch, 'YZX')
        // a blade going into the sea: a little splash, and the stroke is heard
        oarPoint(o.lock, o.aim, o.side, cfg.oars.blade, blade)
        const wet = boat.localToWorld(hand.set(blade.x, blade.y, blade.z)).y < level
        if (wet && !o.wet && rowing) {
          api.fx.burst('core:splash', { x: hand.x, y: level, z: hand.z }, { amount: cfg.oars.splash, scale: 0.45 })
          if (o.side > 0) api.audio.play('onboarding:oar', { at: { x: hand.x, z: hand.z } })
        }
        o.wet = wet
      }
    }
    const showBoat = (on: boolean) => {
      if (on && !hull) {
        hull = api.render.voxelModel(cfg.boat.model, { shadow: true })
        boat.add(hull)
        // Ося's oars, in the rowlocks ahead of her (she faces the stern)
        const c = cfg.oars
        for (const side of [1, -1]) {
          const oar = new T.Group()
          oar.position.set(side * c.apart, c.height, c.along)
          const model = api.render.voxelModel(c.model, { shadow: true })
          if (side < 0) model.rotation.y = Math.PI
          oar.add(model)
          boat.add(oar)
          oars.push({
            oar,
            side,
            lock: { x: side * c.apart, y: c.height, z: c.along },
            aim: { yaw: 0, pitch: 0 },
            held: 0,
            wet: false,
            hand: null,
            handZ: 0,
            stroke: c.restPitch,
          })
        }
      }
      boat.visible = on
    }
    /** Where the boat is drawn: the ride's or the departure's pose, waves on top. */
    const pose: BoatPose = { x: 0, z: 0, heading: 0 }
    let waveTime = 0
    /** The sea's surface at the pier (the boat lying there between ride and departure). */
    let seaLevelCache = 0
    const placeBoat = (p: BoatPose, level: number) => {
      boat.position.set(p.x, level - cfg.boat.draft + Math.sin(waveTime * 1.7) * cfg.bob, p.z)
      boat.rotation.set(Math.sin(waveTime * 1.3) * cfg.roll * 0.5, p.heading, Math.sin(waveTime * 1.1) * cfg.roll)
    }
    /** A spot on the boat (blocks along it from the middle, `up` over its bottom) in the world. */
    const onBoat = (p: BoatPose, along: number, up: number, level: number, out: Spot) => {
      out.x = p.x + Math.sin(p.heading) * along
      out.z = p.z + Math.cos(p.heading) * along
      out.y = level - cfg.boat.draft + up + Math.sin(waveTime * 1.7) * cfg.bob
      return out
    }
    const spot: Spot = { x: 0, y: 0, z: 0 }
    const step: Step = { x: 0, y: 0, z: 0, walking: false, done: false }
    /** Keep someone on their seat in the boat (Ося faces the stern, as rowers do). */
    const carry = (e: Entity | undefined, p: BoatPose, along: number, hips: number, level: number, back = false) => {
      const t = e?.transform
      if (!t) return
      onBoat(p, along, cfg.boat.seat - hips, level, spot)
      t.x = spot.x
      t.y = spot.y
      t.z = spot.z
      t.rotY = back ? p.heading + Math.PI : p.heading
    }
    const carryOsya = (osya: Entity | undefined, p: BoatPose, level: number) => carry(osya, p, cfg.boat.rowSeat, cfg.hips.osya, level, true)
    let wake = 0
    const trail = boatWake((x, z, heading, speed) => {
      const halfLength = cfg.boat.length / 2
      const strength = 0.85 * Math.min(1, speed / cfg.wakeFullSpeed)
      api.render.waterImpulse?.(x - Math.sin(heading) * halfLength, z - Math.cos(heading) * halfLength, halfLength, strength, heading)
    })
    const splashes = (p: BoatPose, level: number, dt: number, moving: boolean) => {
      if (!moving) {
        trail.reset()
        return
      }
      trail.advance(p, dt, cfg.wakeSpacing)
      if ((wake -= dt) <= 0) {
        wake = cfg.wakeEvery
        const back = -cfg.boat.length / 2
        const x = p.x + Math.sin(p.heading) * back
        const z = p.z + Math.cos(p.heading) * back
        api.fx.burst('core:splash', { x, y: level, z }, { amount: 0.25, scale: 0.6 })
      }
    }

    const spawnOsya = (at: { x: number; y: number; z: number; rotY: number }) => {
      const c = cfg.cast.osya
      return (osyaE = api.entities.spawn({
        name: c.name,
        transform: { ...at },
        model: {
          shape: 'rig',
          ref: 'core:chibi',
          palette: c.colors,
          parts: { head: c.head },
          ...(c.skin ? { skin: c.skin } : {}),
          size: [1, 1, 1],
          color: '#fff',
          anchor: 'bottom',
        },
        biped: { speed: 0 },
        introActor: { role: 'osya' },
      }))
    }
    const clearCast = () => {
      for (const e of [...api.entities.world.with('introActor')]) api.entities.despawn(e)
      osyaE = undefined
      visitors().dismiss('kapa')
    }

    // --- the ride in --------------------------------------------------------------------------------------
    let ride: RideState | null = null
    const title = signal<string | null>(null)
    const riding = signal(false)
    const shot: ShotPose = { yaw: 0, pitch: 0, zoom: 1, focus: 1 }
    const look = new T.Vector3()
    const land = new T.Vector3()

    /**
     * Back to the island's usual view (quarter 0: rooms face it with their door) once the ride, which
     * turned the camera towards the sea, is over — else the shop is first seen from behind its counter.
     */
    const homeView = () => {
      const d = (((0 - cam.quarter) % 4) + 4) % 4
      if (d) cam.rotate(d === 3 ? -1 : d)
    }

    const startArrival = () => {
      const p = player()
      if (!p?.transform || ride) return
      clearCast()
      const l = state.landing
      if (!l) return void welcome() // no beach for a pier: meet right where the player is
      const level = (seaLevelCache = seaLevel(l))
      const dock = pierPoint(l, l.length + cfg.boat.length / 2 + 0.05)
      const from = pierPoint(l, l.length + cfg.boat.length / 2 + cfg.approach)
      const r: Ride = { from, to: dock, sway: cfg.sway }
      const deckY = api.world.surfaceY(l.x, l.z)
      const tip = pierPoint(l, l.length - 0.5)
      ride = {
        phase: 'ride',
        t: 0,
        prevT: 0,
        ride: r,
        level,
        out: {
          seat: { x: 0, y: 0, z: 0 },
          way: [
            { x: 0, y: 0, z: 0 },
            { x: 0, y: 0, z: 0 },
            { x: tip.x, y: deckY, z: tip.z },
          ],
          ...cfg.ashore,
        },
        unlock: control().lock('onboarding:ride', { freeze: true }),
      }
      // the camera: the view at the end looks the way the boat comes in (the usual one comes back after the welcome)
      boatAt(r, 1, pose)
      const want = quarterFacing(pose.heading)
      const d = (((want - cam.quarter) % 4) + 4) % 4
      cam.rotate(d === 3 ? -1 : d)
      boatAt(r, 0, pose)
      waveTime = 0
      showBoat(true)
      placeBoat(pose, level)
      carry(p, pose, cfg.boat.bowSeat, cfg.hips.player, level)
      sit(p, 'seated')
      const osya = spawnOsya({ x: pose.x, y: level, z: pose.z, rotY: pose.heading })
      carryOsya(osya, pose, level)
      sit(osya, 'rowing')
      const kapaAt = pierPoint(l, -0.35)
      visitors().put('kapa', { x: kapaAt.x, y: deckY, z: kapaAt.z, rotY: Math.atan2(l.dx, l.dz) }, { stay: true })
      waveIn = 0
      cam.target.set(pose.x, level, pose.z)
      land.set(pierPoint(l, 0).x, deckY, pierPoint(l, 0).z)
      shotFor(0)
      cam.cut(true, 0.01)
      riding.value = true
      api.ui.cinema.value = true
    }

    /** The camera at time `u` of the ride. */
    const shotFor = (u: number) => {
      shotAt(cfg.shot, u, shot)
      const focus = api.engineConfig.camera.focusHeight
      look.set(boat.position.x, boat.position.y + focus, boat.position.z)
      look.lerp(land, 1 - Math.min(1, Math.max(0, shot.focus)))
      // the end: onto where the camera follows the player anyway — handing it back is invisible
      const s = Math.min(1, Math.max(0, (u - cfg.settleFrom) / (1 - cfg.settleFrom)))
      look.lerp(cam.target, s * s * (3 - 2 * s))
      cam.shot.target.copy(look)
      cam.shot.yaw = cam.targetYaw + shot.yaw
      cam.shot.pitch = api.engineConfig.camera.pitch + shot.pitch
      cam.shot.zoom = api.engineConfig.camera.zoom * shot.zoom
      cam.shot.clip = 200
    }

    const skipRide = () => {
      if (ride?.phase === 'ride') ride.prevT = ride.t = cfg.rideSeconds
    }

    const docked = () => {
      if (!ride) return
      const p = player()
      api.audio.play('onboarding:bell')
      cam.cut(false, 0.35)
      riding.value = false
      title.value = null
      ride.phase = 'ashore'
      ride.t = 0
      // the way out: up from the seat, onto the foredeck, over onto the pier
      boatAt(ride.ride, 1, pose)
      const o = ride.out
      onBoat(pose, cfg.boat.bowSeat, cfg.boat.seat - cfg.hips.player, ride.level, o.seat)
      onBoat(pose, cfg.boat.bowSeat + (cfg.boat.foredeck - cfg.boat.bowSeat) * 0.4, cfg.boat.deck, ride.level, o.way[0])
      onBoat(pose, cfg.boat.foredeck, cfg.boat.foredeckHeight, ride.level, o.way[1])
      sit(p, null)
      sit(actor('osya'), 'seated')
    }

    const ashore = () => {
      if (!ride) return
      ride.unlock()
      ride = null
      sit(player(), null)
      api.ui.cinema.value = false
      api.audio.play('core:step_wood')
      if (state.stage === 'arrive') void welcome() // (not when all of it was skipped on the way)
    }

    /** The newcomer on the way in: looks round at the sea, then waves to Капа, who waves back. */
    let waveIn = 0
    const aboard = (p: Entity | undefined, u: number, dt: number) => {
      if (!p?.transform) return
      if (u < cfg.waveFrom) {
        const calm = Math.min(1, (cfg.waveFrom - u) / 0.1)
        p.transform.rotY += Math.sin((u / cfg.waveFrom) * cfg.lookTurns * Math.PI * 2) * cfg.lookRound * calm
        return
      }
      if ((waveIn -= dt) > 0) return void (waveIn < cfg.waveEvery - cfg.waveSeconds && sit(p, 'seated'))
      waveIn = cfg.waveEvery
      sit(p, 'seatedWave')
      const kapa = actor('kapa')
      if (kapa?.biped) kapa.biped.action = { name: u > 0.9 ? 'cheer' : 'wave', t: 0 }
    }

    api.systems.add({
      id: 'ride',
      phase: 'update',
      run: ({ dt }) => {
        const r = ride
        if (!r) return
        const p = player()
        const osya = actor('osya')
        if (r.phase === 'ride') {
          r.prevT = r.t
          r.t = Math.min(cfg.rideSeconds, r.t + dt)
          const u = r.t / cfg.rideSeconds
          boatAt(r.ride, u, pose)
          carry(p, pose, cfg.boat.bowSeat, cfg.hips.player, r.level)
          carryOsya(osya, pose, r.level)
          if (p?.biped) p.biped.speed = 0
          aboard(p, u, dt)
          const showTitle = u >= cfg.titleFrom && u < cfg.titleTo
          if (showTitle !== (title.value !== null)) title.value = showTitle ? api.session.name || 'Остров' : null
          if (r.t >= cfg.rideSeconds) docked()
          return
        }
        // out of the boat: up from the seat, along it and over onto the pier's end
        r.t += dt
        disembarkAt(r.out, r.t, step)
        const t = p?.transform
        if (t) {
          t.x = step.x
          t.y = step.y
          t.z = step.z
          t.rotY = pose.heading
        }
        if (p?.biped) p.biped.speed = step.walking ? 1 : 0
        carryOsya(osya, pose, r.level)
        if (step.done) ashore()
      },
    })

    // the boat is drawn every frame between the last two ticks of the ride (like the entities on it)
    let leaving: { t: number; ride: Ride; level: number } | null = null
    api.systems.add({
      id: 'boat',
      phase: 'render',
      run: ({ dt, alpha }) => {
        if (!boat.visible) return trail.reset()
        waveTime += dt
        if (ride) {
          const u = (ride.phase === 'ride' ? ride.prevT + (ride.t - ride.prevT) * alpha : cfg.rideSeconds) / cfg.rideSeconds
          boatAt(ride.ride, u, pose)
          placeBoat(pose, ride.level)
          splashes(pose, ride.level, dt, ride.phase === 'ride' && u < 0.97)
          pull(dt, ride.phase === 'ride' && u < cfg.shipOars, ride.level)
          if (ride.phase === 'ride') shotFor(u)
          return
        }
        if (leaving) {
          leaving.t += dt
          const u = leaving.t / cfg.departSeconds
          departAt(leaving.ride, u, cfg.departTurn, pose)
          placeBoat(pose, leaving.level)
          const osya = actor('osya')
          carryOsya(osya, pose, leaving.level)
          splashes(pose, leaving.level, dt, u > cfg.departTurn)
          pull(dt, true, leaving.level)
          if (u >= 1) {
            leaving = null
            showBoat(false)
            if (osya) api.entities.despawn(osya)
          }
          return
        }
        // lying at the pier (Ося rocks with it; she may turn to talk)
        placeBoat(pose, seaLevelCache)
        const osya = actor('osya')?.transform
        if (osya) osya.y = onBoat(pose, cfg.boat.rowSeat, cfg.boat.seat - cfg.hips.osya, seaLevelCache, spot).y
        pull(dt, false, seaLevelCache)
      },
    })

    const sailAway = () => {
      const l = state.landing
      if (!l || !boat.visible) return
      const from = pierPoint(l, l.length + cfg.boat.length / 2 + 0.05)
      sit(actor('osya'), 'rowing')
      leaving = { t: 0, ride: { from, to: pierPoint(l, l.length + cfg.boat.length / 2 + cfg.approach), sway: 0 }, level: seaLevel(l) }
    }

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
      if (actor('osya') && !leaving) sailAway()
      if (at && l) {
        const y = api.walk.stand(at.x, at.z)
        if (y !== null) {
          // Hand the scene over from the clear beach, outside the boat's silhouette.
          Object.assign(p.transform, { x: at.x + 0.5, y, z: at.z + 0.5, rotY: Math.atan2(-l.dx, -l.dz) })
          cam.target.set(p.transform.x, y + api.engineConfig.camera.focusHeight, p.transform.z)
        }
      }
      if (kapa) {
        // The talk system moves the listener to speaking distance. Crowd avoidance must
        // not push them back towards the boat on each simulation tick.
        const release = control().lock('onboarding:welcome', { freeze: true })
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
    const marker = api.render.add(new T.Group())
    marker.name = 'onboarding:marker'
    marker.visible = false
    const markerMat = api.render.stylize(new T.MeshBasicMaterial({ color: cfg.markerColor }))
    const whiteMat = api.render.stylize(new T.MeshBasicMaterial({ color: '#ffffff' }))
    const arrowHead = new T.Mesh(new T.ConeGeometry(0.42, 0.6, 24).rotateX(Math.PI), markerMat)
    const arrowShaft = new T.Mesh(new T.CylinderGeometry(0.17, 0.17, 0.55, 16), markerMat)
    arrowShaft.position.y = 0.55
    const dot = new T.Mesh(new T.SphereGeometry(0.11, 12, 8), whiteMat)
    dot.position.set(0, 0.1, 0.3)
    marker.add(arrowHead, arrowShaft)
    arrowHead.add(dot)
    let markerTime = 0
    const ndc = new T.Vector3()
    /** The arrow at the edge of the screen (moved by hand: no re-render per frame). */
    let edge: HTMLElement | null = null
    let shopLabel: HTMLElement | null = null
    const shopHint = signal(false)

    api.systems.add({
      id: 'marker',
      phase: 'render',
      run: ({ dt }) => {
        // over the stall, or over Капа leading the way home
        const toShop = stage.value === 'shop' && !scenes().current.value && !api.interiors.changing && !cam.shotWeight
        const s = toShop ? stall() : leading ? actor('kapa') : undefined
        const hinted = toShop && !!s && api.interiors.current === null
        if (shopHint.value !== hinted) shopHint.value = hinted
        const on = !!s && api.interiors.current === null
        marker.visible = on
        if (!on || !s?.transform) {
          if (edge) edge.style.opacity = '0'
          if (shopLabel) shopLabel.style.opacity = '0'
          return
        }
        markerTime += dt
        const above = toShop ? cfg.markerHeight : cfg.leadHeight
        marker.scale.setScalar(toShop ? 1 : cfg.leadScale)
        const lift = api.render.groundLift(s.transform.x, s.transform.z)
        marker.position.set(s.transform.x, s.transform.y + lift + above + Math.sin(markerTime * 2.4) * cfg.markerBob, s.transform.z)
        marker.rotation.y = markerTime * 1.6
        // off screen: an arrow at the edge points the way
        if (!edge) return
        ndc.copy(marker.position).project(cam.camera)
        const inside = Math.abs(ndc.x) < 0.92 && Math.abs(ndc.y) < 0.88
        edge.style.opacity = inside ? '0' : '1'
        if (shopLabel) {
          shopLabel.style.opacity = toShop ? '1' : '0'
          shopLabel.style.left = `clamp(102px, ${(ndc.x * 0.5 + 0.5) * 100}%, calc(100% - 102px))`
          shopLabel.style.top = `clamp(130px, ${(-ndc.y * 0.5 + 0.5) * 100}%, calc(100% - 100px))`
        }
        if (inside) return
        const m = Math.max(Math.abs(ndc.x) / 0.9, Math.abs(ndc.y) / 0.84)
        const ex = ndc.x / m
        const ey = ndc.y / m
        edge.style.left = `${(ex * 0.5 + 0.5) * 100}%`
        edge.style.top = `${(-ey * 0.5 + 0.5) * 100}%`
        edge.style.transform = `translate(-50%, -50%) rotate(${Math.atan2(-ey, ex)}rad)`
      },
    })

    /** Keep overflow in the saved kit until the player is safely back outdoors. */
    const giveAll = () => {
      const p = player()
      if (!p?.transform) return
      const { x, y, z } = p.transform
      const remaining: Saved['kit'] = []
      for (const k of state.kit) {
        const left = inventory().add(p, k.id, k.count, { quiet: true, moved: true })
        if (left && api.interiors.current) remaining.push({ ...k, count: left })
        else if (left) {
          const drop = inventory().spawnDrop(k.id, left, x, y, z)
          if (drop.item) drop.item.dropped = true
        }
      }
      state.kit = remaining
    }

    const kitScene = async (since = performance.now()) => {
      if (!alive || state.stage !== 'shop' || api.interiors.current !== 'shop:room' || scenes().current.value) return
      const shop = api.services.has('shop:counter') ? api.services.get('shop:counter') : null
      const tosha = shop?.keeper() ?? undefined
      // the room puts her in on its first frame, which a slow device draws late
      if (shop && !tosha && performance.now() - since < cfg.keeperWait * 1000) {
        setTimeout(() => void kitScene(since), 250)
        return
      }
      // the player steps up to her, on the room's side of her (by the door the other side is the wall)
      const room = api.interiors.area('shop:room')
      const side = tosha && tosha.position.z > room.z + room.d / 2 ? -1 : 1
      const spots: Record<string, { x: number; z: number }> = {}
      if (tosha) {
        const { x, y, z } = tosha.position
        const gap = cfg.counterGap
        const clear = (px: number, pz: number) => api.world.getBlock(Math.floor(px), Math.floor(y), Math.floor(pz)) === 'air'
        // furniture on that side of her: beside her then, on the side the player is already on
        const beside = (player()?.transform?.x ?? x) < x ? -1 : 1
        const tries = [
          { x, z: z + gap * side },
          { x: x + gap * beside, z },
          { x: x - gap * beside, z },
        ]
        spots.counter = tries.find((t) => clear(t.x, t.z)) ?? tries[0]!
      }
      await scenes().play('onboarding:kit', {
        actors: tosha ? { tosha } : {},
        spots,
        actions: {
          give: () => {
            giveAll()
            api.audio.play('onboarding:gift')
          },
        },
      })
      if (!alive) return
      giveAll()
      setStage('home')
      void api.save.saveNow()
    }

    // --- home: Капа walks the player there -----------------------------------------------------------------
    /** The cell before the house's door. */
    const doorstep = (): { x: number; z: number } | null => {
      for (const e of api.entities.world.with('home', 'transform')) {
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
        if (!alive || state.stage !== 'home') return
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
          startPractice()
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
      for (const e of [...api.entities.world.with('introActor')]) if (!leaving) api.entities.despawn(e)
      if (!leaving) showBoat(false)
      api.audio.play('onboarding:welcome')
      api.ui.toast(`🏝️ Остров «${api.session.name || 'Остров'}» — твой дом. Хорошего первого дня! ✿`, { ms: 5200 })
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
      if (state.landing) seaLevelCache = seaLevel(state.landing)
      setStage('create')
      // no atelier (a mod took it away): straight onto the boat
      if (!api.services.has('wardrobe:atelier')) {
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
      if (alive && state.stage === 'arrive' && api.interiors.current === null && !ride && !scenes().current.value && !actor('kapa')) startArrival()
    }
    api.events.on('interior:changed', ({ id }) => {
      if (id === null) comeIn()
      if (id === null && state.stage === 'home') escortSoon()
      // into the shop with the kit waiting
      if (id === 'shop:room' && state.stage === 'shop') setTimeout(() => alive && void kitScene(), 700)
    })
    api.events.on('session:started', ({ loaded }) => {
      if (!loaded) return
      clearCast()
      if (state.landing) seaLevelCache = seaLevel(state.landing)
      // the tab was closed on the way: the boat comes in again
      // (once: the ride may have started, or even ended, on the way back outdoors meanwhile)
      if (state.stage === 'arrive') setTimeout(comeIn, 300)
      if (state.stage === 'home') escortSoon()
      if (state.stage === 'shop' && api.interiors.current === 'shop:room') setTimeout(() => alive && void kitScene(), 900)
    })

    api.onDispose(() => {
      alive = false
      ride?.unlock()
      if (riding.value) {
        cam.cut(false, 0.1)
        api.ui.cinema.value = false
      }
    })

    const startPractice = () => {
      const p = player()
      if (!p?.transform || inventory().count(p, 'core:shovel') === 0) return
      const from = { x: Math.floor(p.transform.x), z: Math.floor(p.transform.z) }
      for (let r = 1; r <= 4; r++)
        for (let dz = -r; dz <= r; dz++)
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue
            const x = from.x + dx
            const z = from.z + dz
            const ctx = api.interactions.at(p, x, z)
            if (api.interactions.find({ ...ctx, held: 'core:shovel', via: 'click' })?.id !== 'landscaping:hole') continue
            if (!api.walk.path(from, { to: { x, z } })) continue
            practice.value = { x, z }
            practiceLeft = cfg.practiceSeconds
            return
          }
    }
    const endPractice = () => {
      practice.value = null
      practiceShown.value = false
    }
    api.events.on('interaction:performed', ({ id, ctx }) => {
      if (ctx.actor.player && id === 'landscaping:hole') endPractice()
    })
    api.events.on('interior:changed', ({ id }) => {
      if (id) endPractice()
    })
    api.events.on('session:started', () => {
      endPractice()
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
        shopHint={shopHint}
        edgeRef={(el) => (edge = el)}
        labelRef={(el) => (shopLabel = el)}
        device={api.input.device.value}
        moveKey={api.input.keyLabel('player:up')}
        pickupKey={api.input.keyLabel('player:pickUp')}
        shellPrompt={shellPrompt.value}
        practice={practiceShown.value}
        dismiss={endPractice}
        useKey={api.input.keyLabel('player:use')}
      />
    ))
    api.systems.add({
      id: 'practice-marker',
      phase: 'render',
      priority: 1,
      run: ({ dt }) => {
        const cell = practice.value
        if (!cell) return
        if (api.interiors.current || api.interiors.changing || api.ui.cinema.value || cam.shotWeight) return
        if (!api.ui.modalOpen.value && (practiceLeft -= dt) <= 0) return endPractice()
        const { x, z } = cell
        marker.position.set(x + 0.5, api.world.surfaceY(x, z) + api.render.groundLift(x + 0.5, z + 0.5) + 1.25, z + 0.5)
        ndc.copy(marker.position).project(cam.camera)
        const visible = Math.abs(ndc.x) < 0.9 && Math.abs(ndc.y) < 0.8 && Math.abs(ndc.z) < 1
        if (visible) practiceShown.value = true
        marker.visible = visible
        marker.scale.setScalar(cfg.leadScale)
      },
    })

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

const CSS = `
.cl-intro-bars::before, .cl-intro-bars::after { content: ''; position: absolute; left: 0; right: 0; height: 9vh; background: #120c14;
  animation: cl-intro-bar .9s ease-out both; }
.cl-intro-bars::before { top: 0; } .cl-intro-bars::after { bottom: 0; }
@keyframes cl-intro-bar { from { transform: scaleY(0); } }
.cl-intro-bars::before { transform-origin: top; } .cl-intro-bars::after { transform-origin: bottom; }
.cl-intro-title { position: absolute; left: 50%; top: 22%; transform: translateX(-50%); text-align: center; color: #fff; pointer-events: none;
  text-shadow: 0 2px 18px rgba(30, 20, 40, .55); animation: cl-intro-title 1.4s ease-out both; }
.cl-intro-title small { display: block; font: 800 15px var(--ui-font); letter-spacing: .32em; text-transform: uppercase; opacity: .9; }
.cl-intro-title b { display: block; font: 900 clamp(34px, 6.4vw, 64px) var(--ui-font); margin-top: 6px; }
@keyframes cl-intro-title { from { opacity: 0; transform: translate(-50%, 10px); letter-spacing: .04em; } }
.cl-intro-skip { position: absolute; z-index: 1; right: max(18px, env(safe-area-inset-right)); bottom: calc(9vh + 14px); pointer-events: auto; border: 0;
  border-radius: 999px; padding: 8px 14px; background: rgba(255, 255, 255, .18); color: #fff; font: 800 13px var(--ui-font); cursor: pointer; }
.cl-intro-skip:hover { background: rgba(255, 255, 255, .3); }
.cl-ui[data-touch] .cl-intro-skip { padding: 12px 18px; }
.cl-intro-label { position: absolute; transform: translate(-50%, -135%); pointer-events: none; opacity: 0;
  background: #fff9ed; border-radius: 999px; padding: 4px 10px; white-space: nowrap; font: 800 13px var(--ui-font); }
.cl-intro-hint small { display: block; font-weight: 500; }
.cl-intro-hint.cl-intro-practice { pointer-events: auto; display: flex; gap: 8px; align-items: center; }
.cl-intro-practice .cl-close { flex: none; }
.cl-intro-hint { position: absolute; left: 0; right: 0; margin: 0 auto; width: max-content; top: max(18px, env(safe-area-inset-top)); max-width: min(460px, 90vw);
  background: rgba(255, 250, 240, .95); border-radius: 22px; padding: 10px 18px; box-shadow: var(--ui-shadow); font: 700 15px/1.35 var(--ui-font);
  text-align: center; animation: cl-pop .3s ease-out; pointer-events: none; }
/* toasts come in under the hint, not over it */
.cl-ui:has(.cl-intro-hint) .cl-toasts { top: calc(max(18px, env(safe-area-inset-top)) + 60px); }
/* a phone held upright: the clock, the map and the phone fill the top — over the tool bar instead */
@media (max-width: 560px) and (max-aspect-ratio: 11/10) {
  .cl-intro-hint { top: auto; bottom: calc(var(--cl-bot, 12px) + 190px); max-width: calc(100vw - 32px); }
  .cl-ui:has(.cl-intro-hint) .cl-toasts { top: auto; bottom: calc(var(--cl-bot, 12px) + 250px); }
}
.cl-intro-edge { position: absolute; width: 0; height: 0; pointer-events: none; opacity: 0; transition: opacity .25s; }
.cl-intro-edge::before { content: ''; position: absolute; left: -18px; top: -16px; border: 16px solid transparent; border-left: 26px solid var(--ui-accent);
  filter: drop-shadow(0 2px 4px rgba(40, 20, 30, .35)); }
`
let styled = false
function useStyle(): void {
  if (styled || typeof document === 'undefined') return
  styled = true
  const s = document.createElement('style')
  s.textContent = CSS
  document.head.appendChild(s)
}

function Overlay(props: {
  title: Signal<string | null>
  riding: Signal<boolean>
  skip: () => void
  shopHint: Signal<boolean>
  edgeRef: (el: HTMLElement | null) => void
  labelRef: (el: HTMLElement | null) => void
  device: string
  moveKey: string
  pickupKey: string
  shellPrompt: boolean
  practice: boolean
  dismiss: () => void
  useKey: string
}) {
  useStyle()
  return (
    <>
      <div class="cl-intro-edge" ref={props.edgeRef} />
      <div class="cl-intro-label" ref={props.labelRef} aria-hidden="true">
        Лавка Тоши
      </div>
      {props.riding.value && (
        <div class="cl-intro-bars" data-pad-layer="quiet" style={{ position: 'absolute', inset: 0 }}>
          {props.title.value && (
            <div class="cl-intro-title">
              <small>Добро пожаловать на остров</small>
              <b>«{props.title.value}»</b>
            </div>
          )}
          <button class="cl-intro-skip" onClick={props.skip}>
            Пропустить ▸▸
          </button>
        </div>
      )}
      {props.shopHint.value && (
        <div class="cl-intro-hint">
          🛍 Забери инструменты в лавке Тоши
          {props.shellPrompt && (
            <small>
              {props.device === 'touch'
                ? 'Коснись земли, чтобы идти, или ракушки, чтобы подобрать её.'
                : props.device === 'gamepad'
                  ? `Иди левым стиком. ${props.pickupKey} рядом с ракушкой — подобрать.`
                  : `Щёлкни по земле или иди клавишами (${props.moveKey} — вперёд). Щёлкни по ракушке или нажми ${props.pickupKey} рядом.`}
            </small>
          )}
        </div>
      )}
      {props.practice && (
        <div class="cl-intro-hint cl-intro-practice">
          <div>
            Попробуй лопату
            <small>
              Возьми лопату с панели.{' '}
              {props.device === 'touch' ? 'Коснись отмеченной земли.' : `Укажи на отмеченную землю или подойди и нажми ${props.useKey}.`}
            </small>
          </div>
          <button class="cl-close" aria-label="Скрыть подсказку" onClick={props.dismiss}>
            ×
          </button>
        </div>
      )}
    </>
  )
}
