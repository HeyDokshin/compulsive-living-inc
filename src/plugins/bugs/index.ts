/**
 * Bugs around the player: butterflies on flowers, dragonflies in the air, cicadas on trees, crickets in
 * the grass, pill bugs by rocks, pond skaters on water. Which species appear depends on the place,
 * season, hour and weather (collection plugin). How close one may come depends on the player's gait:
 * standing and sneaking don't scare them, walking does from `walkScareRadius` blocks and running from
 * `runScareRadius` (config): the last step up to a bug is taken sneaking. A missed swing scares the ones
 * around. Each body plan moves its own way (`gaits` in the config, `gait` of a species): butterflies flap
 * slow and bob, dragonflies hover and dart, beetles crawl in short runs. Bugs are not saved — new ones
 * keep arriving.
 */
import { definePlugin, z, type Entity, type PluginApi, type Services } from '@sdk'
import { readyBugs } from './ready'
import { haloSize, makeHalo, type Halo } from '@shared/halo'
import { nightfall } from '@shared/nightfall'
import {
  bugTakeoff,
  FLEE_RATE,
  followPosture,
  mixPosture,
  newPosture,
  type BugTakeoff,
  bugFleeModeForPlace,
  bugGaitFor,
  bugHopHeight,
  bugPause,
  bugScaleForSpecies,
  computeBugPosture,
  easeBugSpeed,
  shouldScareBug,
  smoothBugHeading,
  stepSmoothLanding,
  type BugFleeMode,
  type BugGaitName,
  type BugPosture,
} from './behavior'

type SpeciesDef = NonNullable<ReturnType<Services['collection:catalog']['get']>>
type Three = PluginApi['render']['three']
type Obj = InstanceType<Three['Object3D']>

/** One body plan's way of moving (see `BugGait`); every number has a default per gait below. */
const gait = (d: {
  speed: number
  pause?: [number, number]
  wing?: [number, number, number]
  bob?: [number, number]
  lean?: number
  hop?: number
  glide?: number
  look?: number
  breath?: number
  stretch?: number
  hopPitch?: number
}) =>
  z
    .object({
      speed: z.number().min(0.05).max(12).default(d.speed).meta({ step: 0.05 }),
      pauseMin: z
        .number()
        .min(0)
        .max(30)
        .default(d.pause?.[0] ?? 0)
        .meta({ label: 'pause min (s)', step: 0.1 }),
      pauseMax: z
        .number()
        .min(0)
        .max(30)
        .default(d.pause?.[1] ?? 0)
        .meta({ label: 'pause max (s)', step: 0.1 }),
      wingRate: z
        .number()
        .min(0)
        .max(120)
        .default(d.wing?.[0] ?? 0)
        .meta({ label: 'wing beat (rad/s)', step: 1 }),
      wingSwing: z
        .number()
        .min(0)
        .max(1.5)
        .default(d.wing?.[1] ?? 0)
        .meta({ label: 'wing swing (rad)', step: 0.01 }),
      wingRest: z
        .number()
        .min(0)
        .max(1.5)
        .default(d.wing?.[2] ?? 0)
        .meta({ label: 'wings at rest (rad)', step: 0.01 }),
      bob: z
        .number()
        .min(0)
        .max(0.5)
        .default(d.bob?.[0] ?? 0)
        .meta({ label: 'bob (blocks)', step: 0.005 }),
      bobRate: z
        .number()
        .min(0)
        .max(30)
        .default(d.bob?.[1] ?? 0)
        .meta({ label: 'bob speed (rad/s)', step: 0.1 }),
      lean: z
        .number()
        .min(0)
        .max(0.6)
        .default(d.lean ?? 0)
        .meta({ label: 'sway (rad)', step: 0.01 }),
      hop: z
        .number()
        .min(0)
        .max(2)
        .default(d.hop ?? 0)
        .meta({ label: 'hop height (blocks)', step: 0.05 }),
      glide: z
        .number()
        .min(0)
        .max(0.9)
        .default(d.glide ?? 0)
        .meta({ label: 'glides (share of time)', step: 0.01 }),
      look: z
        .number()
        .min(0)
        .max(1.5)
        .default(d.look ?? 0)
        .meta({ label: 'looks about (rad)', step: 0.01 }),
      breath: z
        .number()
        .min(0)
        .max(0.3)
        .default(d.breath ?? 0)
        .meta({ label: 'breath (share of height)', step: 0.005 }),
      stretch: z
        .number()
        .min(0)
        .max(0.4)
        .default(d.stretch ?? 0)
        .meta({ label: 'stretch (share of length)', step: 0.01 }),
      hopPitch: z
        .number()
        .min(0)
        .max(1.2)
        .default(d.hopPitch ?? 0)
        .meta({ label: 'hop pitch (rad)', step: 0.01 }),
    })
    .prefault({})

export const Config = z.object({
  maxBugs: z.number().int().min(0).max(40).default(9).meta({ label: 'max bugs', step: 1 }),
  radius: z.number().min(5).max(40).default(15).meta({ step: 1 }),
  spawnEvery: z.number().min(0.1).max(30).default(1.6).meta({ label: 'spawn every (s)', step: 0.1 }),
  /** How far from a tree's middle a bug sits on its trunk (blocks): on the bark of a trunk 0.39 thick. */
  onTrunk: z.number().min(0.1).max(0.6).default(0.42).meta({ label: 'on a trunk', step: 0.01 }),
  /** Bugs never appear closer than this to the player. */
  minSpawnDistance: z.number().min(0).max(20).default(5).meta({ label: 'min spawn distance', step: 0.5 }),
  /** A walking player scares bugs closer than this (blocks): closer than that one sneaks. 0: walking never scares. */
  walkScareRadius: z.number().min(0).max(10).default(0.45).meta({ label: 'scare radius: walking', step: 0.1 }),
  /** A running player scares bugs closer than this (blocks). */
  runScareRadius: z.number().min(0).max(10).default(2.0).meta({ label: 'scare radius: running', step: 0.1 }),
  /** Short hysteresis cooldown (s) after spawning or scaring to avoid oscillation. */
  scareCooldown: z.number().min(0).max(5).default(0.6).meta({ label: 'scare cooldown (s)', step: 0.1 }),
  /** A missed net swing scares bugs this close (blocks). */
  missScareRadius: z.number().min(0).max(10).default(2.5).meta({ label: 'scare radius: miss', step: 0.1 }),
  /** The net catches bugs this close to the swing point in front of the player. */
  netReach: z.number().min(0.3).max(3).default(1.8).meta({ label: 'net reach', step: 0.05 }),
  scale: z.number().min(0.2).max(2).default(0.55).meta({ label: 'bug scale', step: 0.01 }),
  /** Brightness of glowing bugs (fireflies, moths) at night. */
  glow: z.number().min(0).max(2).default(1).meta({ step: 0.05 }),
  /** …and how wide their light is (× the species' own), at most what share of the picture's height. */
  haloScale: z.number().min(0).max(2).default(0.75).meta({ label: 'halo size', step: 0.05 }),
  haloMost: z.number().min(0.01).max(0.5).default(0.12).meta({ label: 'largest halo (share of the picture)', step: 0.01 }),
  flySpeed: z.number().min(0.1).max(6).default(1.1).meta({ label: 'fly speed', step: 0.1 }),
  crawlSpeed: z.number().min(0.05).max(3).default(0.35).meta({ label: 'crawl speed', step: 0.05 }),
  /** Seconds a bug stays before it may leave (when the player isn't close). */
  lifeMin: z.number().min(5).max(600).default(50).meta({ step: 5 }),
  lifeMax: z.number().min(5).max(900).default(140).meta({ step: 5 }),
  /** A crawler on a flower wanders this far from the middle of it (blocks). */
  perchRadius: z.number().min(0).max(1).default(0.2).meta({ label: 'perch radius', step: 0.01 }),
  /** A flier slows down over the last blocks before the spot it flies to, and takes this long (s) to pick up speed. */
  arriveRadius: z.number().min(0).max(3).default(0.7).meta({ label: 'arrive radius', step: 0.05 }),
  /** A winged bug of the water (a damselfly) flies this low over it: the least height and how much more at random (blocks). */
  skimHeight: z.number().min(0).max(2).default(0.25).meta({ label: 'skim height', step: 0.05 }),
  skimSpan: z.number().min(0).max(2).default(0.5).meta({ label: 'skim span', step: 0.05 }),
  speedRamp: z.number().min(0).max(2).default(0.25).meta({ label: 'speed ramp (s)', step: 0.05 }),
  /** Sitting down on a perch and taking off is spread over this long; a body turns and leans over in about this long (s). */
  settleTime: z.number().min(0.01).max(2).default(0.28).meta({ label: 'takes off, sits down (s)', step: 0.02 }),
  leanTime: z.number().min(0.01).max(1).default(0.12).meta({ label: 'leans over (s)', step: 0.01 }),
  /** Frightened, it crouches this long before it springs off (s), and turns away this fast (rad/s). A new one grows out this long (s). */
  crouch: z.number().min(0).max(1).default(0.09).meta({ label: 'crouches (s)', step: 0.01 }),
  fleeTurn: z.number().min(1).max(60).default(14).meta({ label: 'turns away (rad/s)', step: 1 }),
  growIn: z.number().min(0.01).max(3).default(0.5).meta({ label: 'grows in (s)', step: 0.05 }),
  /** The slowest a flier gets while easing in and out (share of its speed). */
  easeFloor: z.number().min(0.01).max(1).default(0.12).meta({ label: 'ease floor', step: 0.01 }),
  /** How each body plan moves: speed, pauses (a hover in the air), wing beat, bobbing, sway, hops. */
  gaits: z
    .object({
      butterfly: gait({ speed: 0.8, wing: [9, 1.2, 0.45], bob: [0.07, 4.6], lean: 0.14, glide: 0.22 }),
      moth: gait({ speed: 1, wing: [17, 0.75, 0.3], bob: [0.04, 7], lean: 0.1, glide: 0.08 }),
      bee: gait({ speed: 0.9, pause: [0.3, 1.2], wing: [70, 0.35, 0], bob: [0.02, 6], lean: 0.1, look: 0.25 }),
      dragonfly: gait({ speed: 2.6, pause: [0.7, 2], wing: [55, 0.16, 0], bob: [0.012, 3], lean: 0.07, look: 0.5 }),
      beetle: gait({ speed: 1, pause: [0.6, 2.6], lean: 0.05, look: 0.3, breath: 0.03 }),
      scurry: gait({ speed: 2.2, pause: [0.2, 1], lean: 0.04, look: 0.45 }),
      hopper: gait({ speed: 5, pause: [1.2, 3.5], lean: 0.04, hop: 0.4, look: 0.2, breath: 0.04, hopPitch: 0.5 }),
      skater: gait({ speed: 2.2, pause: [0.3, 1.4], look: 0.15 }),
      creeper: gait({ speed: 0.3, pause: [0, 0.6], look: 0.12, stretch: 0.1 }),
    })
    .prefault({}),
})
type Config = z.infer<typeof Config>

/** The light round a bug: one with a lantern of its own is a point of light in a soft glow, a pale moth only glimmers (its wings are to be seen). */
const LANTERN = { core: 1, point: 0.2, soft: 0.5, fall: 2.6 }
/** How far behind its middle a bug has it, and how far before that, towards the lens (blocks). */
const TAIL = 0.12
const BEFORE = 0.2
const PALE = { core: 0, point: 0.2, soft: 0.6, fall: 2.2 }
const PLACES = ['flowers', 'trees', 'air', 'ground', 'rocks', 'water', 'beach'] as const
type Place = (typeof PLACES)[number]

interface Bug {
  species: SpeciesDef
  place: Place
  obj: Obj
  gait: BugGaitName
  /** Lives on the wing here: in the air, about a flower, or — with wings — over the water. */
  flier: boolean
  /** On its way to (tx, tz), and for how long (s). */
  moving: boolean
  since: number
  /** Blocks left to the spot, the whole way there, and how high the hop is right now. */
  leg: number
  span: number
  hop: number
  /** Wing parts of a rigged bug (flap), if any. */
  wings: [Obj, Obj] | null
  halo: Halo | null
  x: number
  y: number
  z: number
  /** Where it lives (flower, tree…), it returns to or circles around it. */
  home: { x: number; y: number; z: number }
  host: Entity | null
  heading: number
  /** Where it flees to. */
  away: number
  /** Wing beats so far (rad), how much it flies (0 sits … 1), how much of it has grown in, and how it holds itself. */
  beat: number
  aloft: number
  grown: number
  held: BugPosture
  tx: number
  ty: number
  tz: number
  rest: number
  t: number
  life: number
  flying: boolean
  landing: boolean
  fleeing: number
  fleeMode: BugFleeMode
  scareCooldown: number
}

export default definePlugin({
  id: 'bugs',
  version: '0.1.0',
  description: 'Насекомые: появляются по месту, времени и погоде, ловятся сачком',
  dependsOn: ['items', 'collection'],
  optionalDependsOn: ['terrain', 'garden', 'nature'],

  setup(api) {
    const cfg = api.config.define(Config)
    const T = api.render.three
    const catalog = () => api.services.get('collection:catalog')
    const blocks = api.registry('blocks')
    const group = api.render.add(new T.Group(), { cull: true })
    // indoors only the room is drawn
    group.visible = !api.interiors.current
    api.events.on('interior:changed', ({ id }) => void (group.visible = !id))
    const bugs: Bug[] = []
    const hosts = new Set<Entity>()

    const player = () => api.entities.player()

    // --- where bugs can be ---------------------------------------------------------------------
    const topBlock = (x: number, z: number) => {
      const y = api.world.surfaceY(x, z)
      return { y, block: api.world.getBlock(x, y - 1, z), above: api.world.getBlock(x, y, z) }
    }
    const ringCell = (px: number, pz: number) => {
      const a = Math.random() * Math.PI * 2
      const d = cfg.minSpawnDistance + Math.random() * Math.max(0, cfg.radius - cfg.minSpawnDistance)
      return { x: Math.floor(px + Math.cos(a) * d), z: Math.floor(pz + Math.sin(a) * d) }
    }
    const inRing = (e: Entity, px: number, pz: number) => {
      const d = Math.hypot(e.transform!.x - px, e.transform!.z - pz)
      return d >= cfg.minSpawnDistance && d <= cfg.radius
    }
    const nearHost = (component: 'flower' | 'tree' | 'rock', px: number, pz: number): Entity | null => {
      const list = [...api.entities.query(component, 'transform')].filter((e) => !hosts.has(e) && inRing(e, px, pz))
      if (component === 'tree') return list.filter((e) => e.blocker).sort(() => Math.random() - 0.5)[0] ?? null
      return list[Math.floor(Math.random() * list.length)] ?? null
    }
    type Spot = { x: number; y: number; z: number; host: Entity | null; heading: number }
    const findSpot = (place: Place, px: number, pz: number): Spot | null => {
      const heading = Math.random() * Math.PI * 2
      switch (place) {
        case 'flowers': {
          const f = nearHost('flower', px, pz)
          return f ? { x: f.transform!.x, y: f.transform!.y + 0.5, z: f.transform!.z, host: f, heading } : null
        }
        case 'trees': {
          const t = nearHost('tree', px, pz)
          if (!t) return null
          // on the trunk, on the side facing the camera-ish (south/east) so it can be seen
          const side = Math.random() < 0.5 ? 0 : Math.PI / 2
          return {
            x: t.transform!.x + Math.sin(side) * cfg.onTrunk,
            y: t.transform!.y + 0.75 + Math.random() * 0.35,
            z: t.transform!.z + Math.cos(side) * cfg.onTrunk,
            host: t,
            heading: side,
          }
        }
        case 'rocks': {
          const r = nearHost('rock', px, pz)
          if (!r) return null
          const side = Math.floor(Math.random() * 4) * (Math.PI / 2)
          const x = r.transform!.x + Math.sin(side) * 0.62
          const z = r.transform!.z + Math.cos(side) * 0.62
          return { x, y: api.world.surfaceY(x, z), z, host: r, heading: side + Math.PI }
        }
        default: {
          for (let i = 0; i < 6; i++) {
            const c = ringCell(px, pz)
            const top = topBlock(c.x, c.z)
            if (top.y <= 0 || api.world.blockerAt(c.x, c.z)) continue
            const liquid = blocks.isTagged(top.above, '#core:liquid')
            const spot = { x: c.x + 0.5, y: top.y, z: c.z + 0.5, host: null, heading }
            if (place === 'water') {
              const kind = api.services.find('terrain:water')?.kindAt(c.x, c.z) ?? null
              if (liquid && (kind === 'river' || kind === 'pond')) return { ...spot, y: top.y + 0.84 }
              continue
            }
            if (liquid) continue
            const grass = blocks.isTagged(top.block, '#core:grassland')
            const sand = blocks.isTagged(top.block, '#core:beach')
            if (place === 'ground' && grass) return spot
            if (place === 'beach' && sand) return spot
            if (place === 'air' && (grass || sand)) return { ...spot, y: top.y + 1.3 + Math.random() }
          }
          return null
        }
      }
    }

    // on a flower, bugs that crawl (#collection:crawlers) walk about it instead of hovering; over water only the winged fly
    const species = api.registry('collection:species')
    readyBugs(api)
    const flies = (s: SpeciesDef, place: Place, winged: boolean) =>
      place === 'air' || (place === 'flowers' && !species.isTagged(s.id, '#collection:crawlers')) || (place === 'water' && winged)

    const spawn = (px: number, pz: number) => {
      const order = [...PLACES].sort(() => Math.random() - 0.5)
      for (const place of order) {
        const species = catalog().pick('bug', place)
        if (!species) continue
        const spot = findSpot(place, px, pz)
        if (!spot) continue
        const rigged = api.registry('rigs').has(species.model)
        const obj = rigged ? api.render.models.rig(species.model) : api.render.models.voxel(species.model)
        group.add(obj)
        const wingL = rigged ? obj.getObjectByName('wingL') : undefined
        const wingR = rigged ? obj.getObjectByName('wingR') : undefined
        let halo: Bug['halo'] = null
        if (species.glow) {
          halo = makeHalo(api.render, species.glow.color, species.glow.pulse ? LANTERN : PALE)
          group.add(halo)
        }
        const flier = flies(species, place, !!(wingL && wingR))
        const b: Bug = {
          species,
          place,
          obj,
          gait: bugGaitFor(species.gait, species.flap, !!(wingL && wingR)),
          flier,
          moving: false,
          since: 0,
          leg: 0,
          span: 0,
          hop: 0,
          wings: wingL && wingR ? [wingL, wingR] : null,
          halo,
          x: spot.x,
          y: spot.y,
          z: spot.z,
          home: { x: spot.x, y: spot.y, z: spot.z },
          host: spot.host,
          heading: spot.heading,
          away: spot.heading,
          // (they face every way: no two beat together)
          beat: spot.heading * 3,
          aloft: place === 'air' || (flier && place === 'water') ? 1 : 0,
          grown: 0,
          held: newPosture(),
          tx: spot.x,
          ty: spot.y,
          tz: spot.z,
          rest: 1 + Math.random() * 3,
          t: Math.random() * 10,
          life: cfg.lifeMin + Math.random() * Math.max(0, cfg.lifeMax - cfg.lifeMin),
          flying: place === 'air' || (flier && place === 'water'),
          landing: false,
          fleeing: 0,
          fleeMode: bugFleeModeForPlace(place, flier),
          scareCooldown: cfg.scareCooldown,
        }
        if (b.host) hosts.add(b.host)
        bugs.push(b)
        return
      }
    }

    const remove = (b: Bug) => {
      b.obj.removeFromParent()
      if (b.halo) {
        b.halo.removeFromParent()
        b.halo.material.dispose()
      }
      if (b.host) hosts.delete(b.host)
      const i = bugs.indexOf(b)
      if (i >= 0) bugs.splice(i, 1)
    }
    const clear = () => {
      for (const b of [...bugs]) remove(b)
    }
    api.events.on('session:started', clear)
    api.events.on('world:generated', clear)
    api.events.on('entity:despawned', ({ entity }) => {
      for (const b of bugs) if (b.host === entity) flee(b)
    })
    api.onDispose(clear)

    const flee = (b: Bug) => {
      if (b.fleeing) return
      b.fleeing = 0.001
      b.scareCooldown = cfg.scareCooldown
      b.fleeMode = bugFleeModeForPlace(b.place, b.flier)
      if (b.host) hosts.delete(b.host)
      b.host = null
      const p = player()
      b.away = p ? Math.atan2(b.x - p.transform.x, b.z - p.transform.z) : b.heading
      b.flying = b.fleeMode === 'takeoff'
    }

    // --- net -------------------------------------------------------------------------------------
    const inReach = (ctx: { actor: Entity; x: number; z: number }) => {
      const t = ctx.actor.transform!
      // the net sweeps the arc in front of the actor and around the target cell (generous for fluttering butterflies)
      const fx = t.x + Math.sin(t.rotY) * 1.05
      const fz = t.z + Math.cos(t.rotY) * 1.05
      let best: Bug | null = null
      let bestD = cfg.netReach
      for (const b of bugs) {
        if (b.fleeing > 0.45) continue
        if (b.y - t.y > 3.4 || b.y - t.y < -1.4) continue
        const dSwing = Math.hypot(b.x - fx, b.z - fz)
        const dCell = Math.hypot(b.x - (ctx.x + 0.5), b.z - (ctx.z + 0.5))
        const dSelf = Math.hypot(b.x - t.x, b.z - t.z)
        const d = Math.min(dSwing, dCell, dSelf <= 1.35 ? dSelf : Infinity)
        if (d < bestD) ((best = b), (bestD = d))
      }
      return best
    }
    const interactions = api.registry('interactions')
    interactions.register({
      id: 'bugs:catch',
      tool: '#core:nets',
      priority: 40,
      label: 'Поймать сачком',
      sound: 'core:swing',
      when: (ctx) => !!inReach(ctx),
      run: (ctx) => {
        const b = inReach(ctx)
        if (!b) return false
        remove(b)
        catalog().celebrate(ctx.actor, b.species.id, { x: b.x, y: b.y - 1, z: b.z })
      },
    })
    // A miss scares bugs nearby.
    api.events.on('interaction:performed', ({ ctx, id }) => {
      // a net swung at nothing, whoever's net it is
      if (!interactions.isTagged(id, '#core:net_swings')) return
      const t = ctx.actor.transform
      if (!t) return
      for (const b of bugs) if (Math.hypot(b.x - t.x, b.z - t.z) < cfg.missScareRadius) flee(b)
    })

    // --- per frame -------------------------------------------------------------------------------
    let spawnIn = 0
    const scare = { runRadius: 0, walkRadius: 0 }
    api.systems.add({
      id: 'bugs',
      outdoors: true, // the island waits while you're in a room
      phase: 'render',
      run: ({ dt }) => {
        const p = player()
        if (!p || dt <= 0) return
        const px = p.transform.x
        const pz = p.transform.z
        // how far the player's steps carry: running scares from runScareRadius, walking from walkScareRadius, sneaking never
        const gait = p.player?.gait

        if ((spawnIn -= dt) <= 0) {
          spawnIn = cfg.spawnEvery
          if (bugs.length < cfg.maxBugs) spawn(px, pz)
        }

        scare.runRadius = cfg.runScareRadius
        scare.walkRadius = cfg.walkScareRadius
        for (let i = bugs.length - 1; i >= 0; i--) {
          const b = bugs[i]!
          b.t += dt
          b.life -= dt
          if (b.scareCooldown > 0) b.scareCooldown = Math.max(0, b.scareCooldown - dt)
          const dist = Math.hypot(b.x - px, b.z - pz)
          if (dist > cfg.radius * 1.5 || (b.life < 0 && dist > 8)) {
            remove(b)
            continue
          }
          if (!b.fleeing && shouldScareBug(b.x, b.z, px, pz, gait, scare, b.scareCooldown)) {
            flee(b)
          }
          update(b, dt)
          if (b.fleeing > (b.fleeMode === 'hide' ? 1.1 : 2.2)) remove(b)
        }
      },
    })

    const update = (b: Bug, dt: number) => {
      const s = bugScaleForSpecies(cfg.scale, b.species.size)
      const flyer = b.flier
      if (b.fleeing) {
        b.landing = false
        b.fleeing += dt
        const dur = b.fleeMode === 'hide' ? 1.1 : 2.2
        const off = bugTakeoff(b.fleeing, cfg.crouch, cfg.speedRamp, dur, spring)
        b.heading = smoothBugHeading(b.heading, b.away, cfg.fleeTurn, dt)
        if (b.fleeMode === 'takeoff') {
          const speed = cfg.flySpeed * 3 * off.speed
          b.x += Math.sin(b.heading) * speed * dt
          b.z += Math.cos(b.heading) * speed * dt
          b.y += dt * 1.75 * off.speed
        } else if (b.fleeMode === 'dart') {
          const speed = cfg.crawlSpeed * 6.5 * off.speed
          b.x += Math.sin(b.heading) * speed * dt
          b.z += Math.cos(b.heading) * speed * dt
        } else if (b.fleeMode === 'hide') {
          const speed = cfg.crawlSpeed * 2.4 * off.speed
          b.x += Math.sin(b.heading) * speed * dt
          b.z += Math.cos(b.heading) * speed * dt
          b.y -= dt * 0.18
        } else {
          const zig = b.heading + Math.sin(b.t * 14) * 0.35
          const speed = cfg.crawlSpeed * 5 * off.speed
          b.x += Math.sin(zig) * speed * dt
          b.z += Math.cos(zig) * speed * dt
        }
        place(b, s * off.size, flyer || b.flying, dt, off.squash)
        return
      }
      const g = cfg.gaits[b.gait]
      b.since += dt
      const skims = b.flier && b.place === 'water'
      switch (skims ? 'air' : b.place) {
        case 'air': {
          // fly to a spot, hover there (dragonflies, bees) and dart to the next; butterflies and moths never stop
          if (b.rest > 0) {
            b.rest -= dt
            b.moving = false
          } else if (!b.moving || moveTo(b, cfg.flySpeed * g.speed * easeBugSpeed(b.leg, b.since, cfg.arriveRadius, cfg.speedRamp, cfg.easeFloor), dt) < 0.1) {
            if (b.moving && g.pauseMax > 0) b.rest = bugPause(g, Math.random())
            b.tx = b.home.x + (Math.random() * 2 - 1) * 3.5
            b.tz = b.home.z + (Math.random() * 2 - 1) * 3.5
            const ground = api.world.surfaceY(b.tx, b.tz)
            // over the water it keeps low, and clears the bank where the spot is ashore
            b.ty = skims
              ? Math.max(ground, b.home.y) + cfg.skimHeight + Math.random() * cfg.skimSpan
              : Math.max(ground, b.home.y - 1.3) + 1.1 + Math.random() * 1.2
            setOff(b)
          }
          if (b.moving) b.leg = Math.hypot(b.tx - b.x, b.tz - b.z)
          b.y += (b.ty - b.y) * Math.min(1, dt * 1.5)
          break
        }
        case 'flowers': {
          // sit, take off to flutter around the flower, then smoothly glide back onto the perch
          if (b.landing) {
            b.heading = smoothBugHeading(b.heading, Math.atan2(b.home.x - b.x, b.home.z - b.z), 6.5, dt)
            if (stepSmoothLanding(b, b.home, cfg.flySpeed * g.speed, dt)) {
              b.landing = false
              b.flying = false
              b.rest = 3 + Math.random() * 5
            }
          } else if (!flyer) {
            // a crawler walks about the flower in short runs
            if (b.rest > 0) {
              b.rest -= dt
              b.moving = false
            } else if (!b.moving || moveTo(b, cfg.crawlSpeed * g.speed, dt) < 0.02) {
              if (b.moving) b.rest = bugPause(g, Math.random())
              const a = Math.random() * Math.PI * 2
              const r = Math.sqrt(Math.random()) * cfg.perchRadius
              b.tx = b.home.x + Math.sin(a) * r
              b.tz = b.home.z + Math.cos(a) * r
              setOff(b)
            }
          } else if (b.rest > 0) {
            b.rest -= dt
            if (b.rest <= 0) {
              b.flying = true
              b.since = 0
              b.rest = -(2 + Math.random() * 3)
            }
          } else {
            b.rest += dt
            const a = b.t * 1.7
            b.tx = b.home.x + Math.sin(a) * 0.55
            b.tz = b.home.z + Math.cos(a) * 0.55
            b.ty = b.home.y + 0.35 + Math.sin(b.t * 3.1) * 0.15
            moveTo(b, cfg.flySpeed * g.speed * (cfg.speedRamp > 0 ? Math.min(1, b.since / cfg.speedRamp) : 1), dt)
            b.y += (b.ty - b.y) * Math.min(1, dt * 3)
            if (b.rest >= 0) b.landing = true
          }
          break
        }
        case 'ground':
        case 'beach':
        case 'water': {
          if (b.rest > 0) {
            b.rest -= dt
            b.moving = false
          } else if (!b.moving || (b.leg = moveTo(b, cfg.crawlSpeed * g.speed, dt)) < 0.05) {
            if (b.moving) b.rest = bugPause(g, Math.random())
            b.moving = false
            b.hop = 0
            for (let k = 0; k < 4; k++) {
              const x = b.home.x + (Math.random() * 2 - 1) * 2
              const z = b.home.z + (Math.random() * 2 - 1) * 2
              const top = topBlock(Math.floor(x), Math.floor(z))
              const liquid = blocks.isTagged(top.above, '#core:liquid')
              if (api.world.blockerAt(Math.floor(x), Math.floor(z)) || liquid !== (b.place === 'water')) continue
              if (!liquid && Math.abs(top.y - b.home.y) > 0.5) continue
              b.tx = x
              b.tz = z
              setOff(b)
              break
            }
            // nowhere to go from here: look again after a pause, not every frame
            if (!b.moving && b.rest <= 0) b.rest = bugPause(g, Math.random())
          } else b.hop = bugHopHeight(b.leg, b.span, g.hop)
          break
        }
        default:
          // trees and rocks: sit still, now and then a little shuffle
          b.y = b.home.y + (b.place === 'trees' ? Math.sin(b.t * 0.7) * 0.04 : 0)
      }
      place(b, s, b.flying, dt)
    }

    /** Start towards (tx, tz). */
    const setOff = (b: Bug) => {
      b.moving = true
      b.since = 0
      b.span = b.leg = Math.hypot(b.tx - b.x, b.tz - b.z)
    }

    const moveTo = (b: Bug, speed: number, dt: number) => {
      const dx = b.tx - b.x
      const dz = b.tz - b.z
      const d = Math.hypot(dx, dz)
      if (d < 1e-3) return 0
      b.heading = smoothBugHeading(b.heading, Math.atan2(dx, dz), b.flying ? 6.5 : 8.5, dt)
      const step = Math.min(d, speed * dt)
      b.x += (dx / d) * step
      b.z += (dz / d) * step
      return d - step
    }

    const aloft = newPosture()
    const perched = newPosture()
    const spring: BugTakeoff = { speed: 0, size: 1, squash: 1 }
    const toLens = new T.Vector3()
    const place = (b: Bug, size: number, flying: boolean, dt: number, squash = 1) => {
      const o = b.obj
      const g = cfg.gaits[b.gait]
      // how far through a hop it is, where it hops
      const hopAt = !flying && b.moving && g.hop > 0 && b.span > 0 ? 1 - b.leg / b.span : -1
      b.beat += g.wingRate * (b.fleeing ? FLEE_RATE : 1) * dt
      b.grown = Math.min(1, b.grown + dt / cfg.growIn)
      const s = size * b.grown * (2 - b.grown)
      const step = dt / cfg.settleTime
      b.aloft = flying ? Math.min(1, b.aloft + step) : Math.max(0, b.aloft - step)
      // (in between it does a little of both: the wings open as it lets go of the flower)
      const wanted = b.aloft > 0 ? computeBugPosture(b.place, true, b.fleeing, b.species.flap, g, b.moving, b.t, aloft, -1, b.beat) : perched
      if (b.aloft < 1) {
        computeBugPosture(b.place, false, b.fleeing, b.species.flap, g, b.moving, b.t, perched, hopAt)
        if (b.aloft > 0) mixPosture(wanted, perched, 1 - b.aloft)
      }
      const posture = followPosture(b.held, wanted, 1 - Math.exp(-dt / cfg.leanTime))
      const high = posture.bobY + (b.fleeing ? 0 : b.hop)
      const lift = b.place === 'water' ? 0 : api.render.ground.lift(b.x, b.z)
      o.position.set(b.x, b.y + lift + high, b.z)
      o.rotation.set(posture.roll, b.heading - Math.PI / 2 + posture.yaw, b.place === 'trees' && !b.fleeing ? 1.25 : posture.pitch)
      // (the body runs along its own x)
      o.scale.set(s * posture.stretch, s * posture.squash * squash, s)
      if (b.wings) {
        b.wings[0].rotation.x = posture.wingAmp
        b.wings[1].rotation.x = -posture.wingAmp
      }
      if (b.halo) {
        const g = b.species.glow!
        const pulse = g.pulse ? 0.55 + 0.45 * Math.sin(b.t * 3.1) : 1
        // (a lantern is at the tail, and before it: inside the body it would not be seen; the rest glimmer all over)
        const back = g.pulse ? TAIL * (s / cfg.scale) : 0
        const at = b.halo.position
        at.set(b.x - Math.sin(b.heading) * back, b.y + lift + high + (g.pulse ? 0.03 : 0.12), b.z - Math.cos(b.heading) * back)
        if (g.pulse) at.add(toLens.copy(api.render.camera.camera.position).sub(at).setLength(BEFORE))
        b.halo.material.opacity = Math.min(1, cfg.glow * nightfall(api.time.sunHour) * pulse * (s / cfg.scale))
        b.halo.scale.setScalar(haloSize(g.size * cfg.haloScale, cfg.haloMost, api.render.camera.halfHeight))
        b.halo.visible = b.halo.material.opacity > 0.01 && api.render.inView(b.x, b.y + lift, b.z, 1)
      }
    }

    api.commands.register({
      name: 'bugs',
      description: 'Насекомые рядом',
      run: () =>
        bugs.map((b) => `${b.species.name} (${b.place}) @ ${b.x.toFixed(1)},${b.y.toFixed(1)},${b.z.toFixed(1)}${b.fleeing ? ' убегает' : ''}`).join('\n') ||
        'рядом никого',
    })
  },
})
