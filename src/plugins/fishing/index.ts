/**
 * Fishing. Fish swim in rivers, ponds and the sea around the player (which species depends on
 * the water — fish bite at any hour and season, see the collection plugin). Cast the rod at water: a
 * fish that can swim straight to the bobber notices it, comes closer, nibbles a few times and then
 * bites. Press the action key right on the bite to hook it — the fish that bit is the one caught: too
 * early and it goes on nibbling, and once it bites it holds on until it is hooked. Only a running player
 * scares it off (the bite goes with it), and one that cannot reach the bobber gives up and swims away.
 * Walking away reels the line in. The rod in the hand bends with the cast, the nibble and the bite, and the
 * line is reeled in for all to see: the bobber swings back to the rod's tip before both are put away.
 */
import { definePlugin, registerStrings, t, z, type Entity, type PluginApi, type Services } from '@sdk'
import { catchSpray } from '@shared/catchSpray'
import { planBite, reelDoes, type BitePlan } from './bite'
import { waterMarks, wakeStrength } from './waterMarks'
import { WaterFx } from './fx'
import { fishingLine, liftCrossing } from './lineWater'
import { newPose, poseFish } from './pose'
import { fishBody, readyFish } from './body'
import {
  bobberArcPosition,
  freshRodAnim,
  reelBobberPosition,
  reelProgress,
  resetRodAnim,
  RodConfig,
  startCastAnim,
  startReelAnim,
  updateRodAnim,
  writeFishingLine,
} from './rodAnim'
import { approachRoute, swimApproach, clearSwimLine, pickWaterFleeTarget, shouldScareByPlayer, stepOrganicSwim, type SwimStep, type Wet, wetAt } from './swim'

registerStrings('en', {
  'Ещё рано — подождите, пока поплавок нырнёт.': 'Too early: wait until the float goes under.',
  'Подсечь!': 'Hook it!',
  'Ждать поклёвки': 'Wait for a bite',
  'Вытянуть удочку': 'Reel in',
  'Бросить наживку': 'Throw bait',
  'Никто не приплыл… Попробуйте в другом месте.': 'Nobody came… Try another spot.',
})

const Config = z.object({
  maxFish: z.number().int().min(0).max(40).default(10).meta({ label: 'max fish', step: 1 }),
  /** At most this share of the fish in one kind of water (sea, river, pond). */
  maxShare: z.number().min(0.1).max(1).default(0.6).meta({ label: 'max share per water', step: 0.05 }),
  /** Random cells looked at per spawn attempt. */
  spawnSamples: z.number().int().min(1).max(200).default(40).meta({ label: 'spawn samples', step: 1 }),
  /** Fish live within this many blocks of the player. */
  radius: z.number().min(4).max(40).default(14).meta({ step: 1 }),
  spawnEvery: z.number().min(0.1).max(20).default(1.2).meta({ label: 'spawn every (s)', step: 0.1 }),
  swimSpeed: z.number().min(0.05).max(4).default(0.45).meta({ label: 'swim speed', step: 0.05 }),
  approachSpeed: z.number().min(0.1).max(4).default(0.8).meta({ label: 'approach speed', step: 0.05 }),
  /** A fish this close to the bobber may notice it. */
  noticeRadius: z.number().min(1).max(10).default(4.5).meta({ label: 'notice radius', step: 0.5 }),
  noticeMin: z.number().min(0).max(20).default(1).meta({ label: 'notice after min (s)', step: 0.1 }),
  noticeMax: z.number().min(0).max(20).default(3.5).meta({ label: 'notice after max (s)', step: 0.1 }),
  minNibbles: z.number().int().min(0).max(6).default(0).meta({ step: 1 }),
  maxNibbles: z.number().int().min(0).max(8).default(3).meta({ step: 1 }),
  gapMin: z.number().min(0.2).max(5).default(0.8).meta({ label: 'nibble gap min (s)', step: 0.1 }),
  gapMax: z.number().min(0.2).max(8).default(2.2).meta({ label: 'nibble gap max (s)', step: 0.1 }),
  /** Seconds between tugs on the line while a biting fish waits to be hooked. */
  tugEvery: z.number().min(0.3).max(10).default(1.4).meta({ label: 'tug every (s)', step: 0.1 }),
  /** Neighbouring cells of the same water a fish needs (rivers are narrow, the sea is wide). */
  inlandNeighbours: z.number().int().min(0).max(4).default(2).meta({ label: 'inland neighbours', step: 1 }),
  seaNeighbours: z.number().int().min(0).max(4).default(3).meta({ label: 'sea neighbours', step: 1 }),
  /** If no fish noticed the bobber after this many seconds, one swims in from nearby (deterministic). */
  helpAfter: z.number().min(0).max(60).default(4.5).meta({ label: 'fish swims in after (s)', step: 0.5 }),
  /** A fish that has not reached the bobber in this many seconds gives up and swims away. */
  approachTimeout: z.number().min(1).max(60).default(8).meta({ label: 'approach gives up after (s)', step: 0.5 }),
  /** A click on water this far away (cells) casts there from the nearest bank. */
  castReach: z.number().min(1).max(8).default(4).meta({ label: 'cast reach', step: 0.5 }),
  /** Reeling in too soon is answered with a hint, at most this often (s). */
  hintEvery: z.number().min(0.5).max(20).default(3).meta({ label: 'hint every (s)', step: 0.5 }),
  /** Seconds a new fish takes to fade in. */
  fadeIn: z.number().min(0.05).max(5).default(1.2).meta({ label: 'fade in (s)', step: 0.05 }),
  shake: z.number().min(0).max(0.5).default(0.07).meta({ label: 'bite shake', step: 0.01 }),
  /** A fish lured by bait appears within this many blocks. */
  baitRadius: z.number().min(1.5).max(8).default(3).meta({ label: 'bait radius', step: 0.5 }),
  /** Fish length for size 1 and 6 (blocks). */
  // Keep the old length keys for existing tuning files.
  shadowMin: z.number().min(0.1).max(2).default(0.35).meta({ step: 0.05 }),
  shadowMax: z.number().min(0.2).max(3).default(1.3).meta({ step: 0.05 }),
  /** A running player scares nearby fish within this many blocks (walking/standing does not). */
  runScareRadius: z.number().min(0).max(10).default(2.0).meta({ label: 'scare radius: running', step: 0.1 }),
  /** Short hysteresis cooldown (s) after spawning or scaring to avoid oscillation. */
  scareCooldown: z.number().min(0).max(5).default(0.6).meta({ label: 'scare cooldown (s)', step: 0.1 }),
  /** Stepping this far (blocks) from where the rod was cast reels the line in. */
  reelOffDistance: z.number().min(0.05).max(4).default(0.35).meta({ label: 'reel in when moved', step: 0.05 }),
  /** How the rod, line and bobber move. */
  rod: RodConfig,
})
type Config = z.infer<typeof Config>
type SpeciesDef = NonNullable<ReturnType<Services['collection:catalog']['get']>>

type Three = PluginApi['render']['three']
type Obj = InstanceType<Three['Object3D']>

interface Fish {
  species: SpeciesDef
  kind: string
  x: number
  z: number
  y: number
  heading: number
  tx: number
  tz: number
  rest: number
  state: 'swim' | 'approach' | 'nibble' | 'flee'
  pose: ReturnType<typeof newPose>
  view: ReturnType<typeof fishBody>
  /** Little dart forward on a nibble. */
  bump: number
  /** Fish length (blocks) and visibility 0…1 (fades in when it appears, out when it flees). */
  len: number
  fade: number
  escapeTime: number
  wakeDelay: number
  scareCooldown: number
  speed: number
  phase: number
  /** Whether a cell holds this fish's water (made once: asked every frame). */
  inWater: Wet
}

interface Cast {
  actor: Entity
  from: { x: number; z: number }
  x: number
  y: number
  z: number
  kind: string
  t: number
  noticeAt: number
  fish: Fish | null
  plan: BitePlan | null
  /** Seconds since the fish reached the bobber. */
  since: number
  nextNibble: number
  bit: boolean
  /** When the biting fish tugs again (like `since`). */
  tugAt: number
  bobber: Obj
  line: Obj
  dip: number
  landed: boolean
  shownDip: number
  /** When the last "too soon" hint may be said again (like `t`). */
  hintAt: number
  route: ReturnType<typeof approachRoute> | null
  /** Seconds the fish has been swimming towards the bobber. */
  approachFor: number
}

export default definePlugin({
  id: 'fishing',
  version: '0.1.0',
  description: 'Рыбалка: рыбы под водой, поплавок, поклёвка и подсечка',
  dependsOn: ['items', 'collection', 'terrain'],
  optionalDependsOn: ['faces', 'boulders'],

  setup(api) {
    const cfg = api.config.define(Config)
    const T = api.render.three
    const catalog = () => api.services.get('collection:catalog')
    const water = () => api.services.get('terrain:water')
    const faces = () => api.services.find('faces:control') ?? null
    const liquid = (id: string) => api.registry('blocks').isTagged(id, '#core:liquid')

    /** Top water cell of a column (y), or -1. */
    const waterTop = (x: number, z: number): number => {
      let y = api.world.surfaceY(x, z)
      if (!liquid(api.world.getBlock(x, y, z))) return -1
      while (y + 1 < api.world.height && liquid(api.world.getBlock(x, y + 1, z))) y++
      return y
    }
    const rocks = api.services.find('boulders:clearance') ?? null
    // Fish cannot cross a waterfall, even when both cells belong to the same river.
    let frameId = 0
    const channel = (kind: string, level: number, r: number): Wet => {
      // Spine fitting probes the same few columns repeatedly. Only cache terrain, never sub-cell rock tests.
      const cells = new Map<number, boolean>()
      let seen = -1
      return (cx, cz, x = cx + 0.5, z = cz + 0.5) => {
        if (rocks?.blocked(x, z, r, level + 0.06, level + 0.88)) return false
        if (seen !== frameId) {
          cells.clear()
          seen = frameId
        }
        for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++)
          for (let j = Math.floor(z - r); j <= Math.floor(z + r); j++) {
            if (i < 0 || j < 0 || i >= api.world.sizeX || j >= api.world.sizeZ) return false
            const key = i + j * api.world.sizeX
            let ok = cells.get(key)
            if (ok === undefined) {
              ok =
                water().kindAt(i, j) === kind &&
                !api.world.blockerAt?.(i, j) &&
                liquid(api.world.getBlock(i, level, j)) &&
                !liquid(api.world.getBlock(i, level + 1, j))
              cells.set(key, ok)
            }
            if (!ok) return false
          }
        return true
      }
    }
    /** Open water of a kind: the cell and enough of its 4 neighbours hold that water. */
    const openWater = (x: number, z: number, kind: string) => {
      const w = water()
      if (w.kindAt(x, z) !== kind) return false
      let n = 0
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const)
        if (w.kindAt(x + dx, z + dz) === kind) n++
      return n >= (kind === 'sea' ? cfg.seaNeighbours : cfg.inlandNeighbours)
    }

    const fish: Fish[] = []
    // One tracked container: fish, bobber and line come and go as its children.
    const group = api.render.add(new T.Group(), { cull: true })
    // indoors only the room is drawn
    group.visible = !api.interiors.current
    api.events.on('interior:changed', ({ id }) => void (group.visible = !id))

    const player = () => api.entities.player()

    // Sample cells around the player, then choose the kind of water evenly among those found — so a
    // small pond or a river next to the sea still gets its own fish.
    const byKind = new Map<string, Array<[number, number]>>()
    const spawnFish = (px: number, pz: number) => {
      byKind.clear()
      for (let tries = 0; tries < cfg.spawnSamples; tries++) {
        const a = Math.random() * Math.PI * 2
        const d = 3 + Math.random() * (cfg.radius - 3)
        const x = Math.floor(px + Math.cos(a) * d)
        const z = Math.floor(pz + Math.sin(a) * d)
        const kind = water().kindAt(x, z)
        if (!kind || !openWater(x, z, kind)) continue
        let list = byKind.get(kind)
        if (!list) byKind.set(kind, (list = []))
        list.push([x, z])
      }
      const kinds = [...byKind.keys()].filter((k) => fish.filter((f) => f.kind === k).length < Math.ceil(cfg.maxFish * cfg.maxShare))
      const kind = kinds[Math.floor(Math.random() * kinds.length)]
      if (!kind) return
      const cells = byKind.get(kind)!
      const [x, z] = cells[Math.floor(Math.random() * cells.length)]!
      spawnAt(x, z, kind)
    }
    const spawnAt = (x: number, z: number, kind: string): Fish | null => {
      const species = catalog().pick('fish', kind)
      if (!species) return null
      const y = waterTop(x, z)
      const len = cfg.shadowMin + ((species.size - 1) / 5) * (cfg.shadowMax - cfg.shadowMin)
      if (y < 0) return null
      const view = fishBody(api, species.model, len)
      const inWater = channel(kind, y, Math.max(0.055, view.radius + 0.018))
      if (!inWater(x, z)) {
        view.dispose()
        return null
      }
      group.add(view.body)
      const heading = Math.random() * Math.PI * 2
      const rest = Math.random() * 2
      const phase = Math.random() * Math.PI * 2
      const f: Fish = {
        species,
        kind,
        x: x + 0.5,
        z: z + 0.5,
        y: y + 0.66,
        heading,
        tx: x + 0.5,
        tz: z + 0.5,
        rest,
        state: 'swim',
        view,
        bump: 0,
        len,
        fade: 0,
        escapeTime: 0,
        wakeDelay: 0,
        scareCooldown: cfg.scareCooldown,
        speed: 0,
        phase,
        pose: newPose(species.model, phase, heading),
        inWater,
      }
      fish.push(f)
      return f
    }
    /** A fish swims in towards a bobber in water too small for regular spawns — from where it can reach it. */
    const spawnNear = (cx: number, cz: number, kind: string, maxR: number): Fish | null => {
      const cells: Array<[number, number]> = []
      const r = Math.ceil(maxR)
      const inKind = channel(kind, waterTop(Math.floor(cx), Math.floor(cz)), 0.1)
      for (let dz = -r; dz <= r; dz++)
        for (let dx = -r; dx <= r; dx++) {
          const x = Math.floor(cx) + dx
          const z = Math.floor(cz) + dz
          const d = Math.hypot(dx, dz)
          if (d >= 1.5 && d <= maxR && inKind(x, z) && clearSwimLine(x + 0.5, z + 0.5, cx, cz, inKind)) cells.push([x, z])
        }
      // a puddle of water: right where the bobber is
      const cell = cells[Math.floor(Math.random() * cells.length)] ?? [Math.floor(cx), Math.floor(cz)]
      return spawnAt(cell[0], cell[1], kind)
    }
    const removeFish = (f: Fish, keepView = false) => {
      if (!keepView) f.view.dispose()
      const i = fish.indexOf(f)
      if (i >= 0) fish.splice(i, 1)
    }
    const clearFish = () => {
      for (const f of [...fish]) removeFish(f)
    }

    const pickTarget = (f: Fish) => {
      for (let i = 0; i < 6; i++) {
        const x = Math.floor(f.x + (Math.random() * 2 - 1) * 3)
        const z = Math.floor(f.z + (Math.random() * 2 - 1) * 3)
        if (water().kindAt(x, z) === f.kind && openWater(x, z, f.kind)) {
          const tx = x + 0.5 + (Math.random() - 0.5) * 0.6
          const tz = z + 0.5 + (Math.random() - 0.5) * 0.6
          if (!clearSwimLine(f.x, f.z, tx, tz, f.inWater, 0.1)) continue
          f.tx = tx
          f.tz = tz
          return
        }
      }
    }

    /** Move towards (tx, tz) along a smooth, shoreline-safe swimming path; returns remaining distance. */
    // reused every step: no objects or closures per fish per frame
    const swimOpts = { maxSpeed: 0, direct: false, turnRate: 3.2 }
    const swimStep: SwimStep = { dist: 0, tailSwish: 0 }
    const swimTo = (f: Fish, tx: number, tz: number, speed: number, dt: number, direct = false) => {
      swimOpts.maxSpeed = speed
      swimOpts.direct = direct
      swimOpts.turnRate = direct ? 2.55 : 2.45
      stepOrganicSwim(f, tx, tz, swimOpts, f.inWater, dt, swimStep)
      return swimStep.dist
    }

    const fx = new WaterFx(api, group)
    const marks = waterMarks(api, group)
    readyFish(api, group)

    // --- casting -------------------------------------------------------------------------------
    const LINE_SEGMENTS = 20
    let cast: Cast | null = null
    const rodAnim = freshRodAnim()
    // scratch for the per-frame rod, bobber and line update
    const rodAuth = { hasCast: false, hasFish: false, biting: false, dip: 0 }
    const tip = { x: 0, y: 0, z: 0 }
    // Five voxels at 1/16 block, waterline at the red/white seam.
    const eyeHeight = 4.5 / 16
    const draft = 2 / 16
    const surface = 1 - 0.125 // LIQUID_INSET in the terrain mesher
    const launch = { x: 0, y: 0, z: 0 }
    const castAt = { x: 0, y: 0, z: 0 }
    const bobAt = { x: 0, y: 0, z: 0 }
    const lineEnd = { x: 0, y: 0, z: 0 }
    const bobAxis = new T.Vector3(0, 1, 0)
    const eye = new T.Vector3()
    const locateEye = (bobber: Obj) => {
      eye.set(0, eyeHeight, 0).applyQuaternion(bobber.quaternion).add(bobber.position)
      lineEnd.x = eye.x
      lineEnd.y = eye.y
      lineEnd.z = eye.z
    }
    const bobContact = { x: 0, y: 0, z: 0, radius: 0.09, strength: 0 }
    const clearContact = () => api.render.water.setContact(null)
    const floatPose = (c: Cast, bob: { x: number; y: number; z: number }, dt: number, landed: boolean) => {
      const model = c.bobber
      // The field affects only the visual tilt. The cast target and bite remain
      // at the chosen cell and the model turns around the red/white seam.
      const current = landed ? water().flowAt?.(c.x, c.z) : undefined
      const amount = (current?.strength ?? 0) * 0.23 * (1 - c.shownDip * 0.7)
      const k = -Math.expm1(-Math.max(0, dt) / 0.13)
      model.rotation.x += ((current?.z ?? 0) * amount - model.rotation.x) * k
      model.rotation.z += (-(current?.x ?? 0) * amount - model.rotation.z) * k
      bobAxis.set(0, 1, 0).applyQuaternion(model.quaternion)
      model.position.set(bob.x - bobAxis.x * draft, bob.y + draft - bobAxis.y * draft, bob.z - bobAxis.z * draft)
      if (!landed) {
        clearContact()
        return
      }
      const surfaceY = c.y + draft
      const h = (surfaceY - model.position.y) / Math.max(0.01, bobAxis.y)
      const strength = Math.min(1, Math.max(0, h / 0.055), Math.max(0, (0.3 - h) / 0.07))
      if (strength <= 0) {
        clearContact()
        return
      }
      // The surface meets the bobber's axis at this point, not its root.
      bobContact.x = model.position.x + bobAxis.x * h
      bobContact.y = surfaceY
      bobContact.z = model.position.z + bobAxis.z * h
      bobContact.radius = 0.035 + 0.059 * Math.min(1, Math.max(0, (0.245 - h) / 0.045), Math.max(0, h / 0.066))
      bobContact.strength = strength
      api.render.water.setContact(bobContact)
    }
    const scareOpts = { runRadius: 0, walkRadius: 0 }
    const linePos = new Float32Array((LINE_SEGMENTS + 1) * 3)
    const waterLevel = (x: number, z: number) => {
      const level = waterTop(x, z)
      return level < 0 ? -Infinity : level + surface
    }
    const drawnLine = fishingLine(api, waterLevel)
    const spray = catchSpray(
      T,
      group,
      (x, z) => {
        const cx = Math.floor(x),
          cz = Math.floor(z)
        const wet = waterLevel(cx, cz)
        return Number.isFinite(wet) ? wet : api.world.surfaceY(cx, cz)
      },
      (m) => api.render.stylize(m),
    )
    api.onDispose(spray.dispose)
    let lineDirty = false
    const drawLine = () => {
      writeFishingLine(linePos, LINE_SEGMENTS, tip, lineEnd, rodAnim.lineTension, time, cfg.rod)
      drawnLine.update(linePos)
    }
    const updateLine = () => {
      lineDirty = true
    }
    const mouth = new T.Vector3()
    const forward = new T.Vector3()
    const liftStart = new T.Quaternion()
    const liftTarget = new T.Quaternion()
    const liftEuler = new T.Euler(0, 0, 0, 'YXZ')
    const smooth = (t: number) => {
      t = Math.max(0, Math.min(1, t))
      return t * t * (3 - 2 * t)
    }
    const held = () => api.services.get('items:held')
    /** The line being reeled in after a cast is over: the bobber comes back to the rod, then both are put away. */
    let reeled: {
      actor: Entity
      bobber: Obj
      line: Obj
      lift?: { fish: Fish; offset: InstanceType<Three['Vector3']>; previous: InstanceType<Three['Vector3']>; surface: number; sprayed: boolean }
    } | null = null
    const reelFrom = { x: 0, y: 0, z: 0 }
    /** The float that hangs on the rod (a part of its model): not there while it is out on the water. */
    const hangFloat = (actor: Entity, there: boolean) => {
      const float = actor.view?.getObjectByName('float')
      if (float) float.visible = there
    }
    const putAway = () => {
      if (!reeled) return
      hangFloat(reeled.actor, true)
      reeled.bobber.removeFromParent()
      reeled.line.removeFromParent()
      reeled.lift?.fish.view.dispose()
      held().lean(reeled.actor, 0)
      reeled = null
    }
    /** The cast is over. The line is reeled in for all to see, unless the place itself is gone (`atOnce`). */
    const endCast = (mood?: 'neutral' | 'joy', atOnce = false, caught?: Fish) => {
      clearContact()
      if (atOnce) (putAway(), resetRodAnim(rodAnim))
      if (!cast) return
      const actor = cast.actor
      fx.hideMark()
      if (cast.fish && cast.fish.state !== 'flee') cast.fish.state = 'swim'
      putAway()
      reeled = { actor, bobber: cast.bobber, line: cast.line }
      reelFrom.x = cast.bobber.position.x
      reelFrom.y = cast.bobber.position.y
      reelFrom.z = cast.bobber.position.z
      if (caught) {
        const body = caught.view.body
        liftStart.copy(body.quaternion)
        forward.set(1, 0, 0).applyQuaternion(liftStart)
        mouth.copy(body.position).addScaledVector(forward, caught.len * 0.5)
        reeled.lift = {
          fish: caught,
          offset: mouth.clone().sub(cast.bobber.position),
          previous: mouth.clone(),
          surface: cast.y + draft,
          sprayed: false,
        }
      }
      cast = null
      if (atOnce) (putAway(), resetRodAnim(rodAnim))
      else startReelAnim(rodAnim, cfg.rod)
      if (mood === 'joy') faces()?.show(actor, 'joy', 2.4)
      else faces()?.show(actor, 'neutral', 0.15)
    }
    const resetFishing = () => {
      endCast(undefined, true)
      clearFish()
      marks.clear()
      spray.clear()
      fx.clear()
      spawnIn = 0
    }
    api.onDispose(resetFishing)
    api.events.on('session:started', resetFishing)
    api.events.on('world:generated', resetFishing)
    api.events.on('interior:changed', ({ id }) => {
      if (id) resetFishing()
    })

    const scare = (f: Fish | null, awayFrom?: { x: number; z: number }) => {
      if (!f || f.state === 'flee') return
      f.state = 'flee'
      f.scareCooldown = cfg.scareCooldown
      const away = awayFrom ? Math.atan2(f.x - awayFrom.x, f.z - awayFrom.z) : f.heading + Math.PI
      const target = pickWaterFleeTarget(f.x, f.z, away, 6, f.inWater)
      f.escapeTime = 0
      f.speed = Math.min(f.speed, cfg.swimSpeed)
      f.tx = target.x
      f.tz = target.z
      f.wakeDelay = 0
    }

    /** The fish leaves the line, and its nibbles and bite with it: the next one starts afresh. */
    const loseFish = (c: Cast) => {
      c.fish = null
      c.plan = null
      c.bit = false
      c.since = 0
      c.nextNibble = 0
      c.tugAt = 0
      c.dip = 0
      c.route = null
      c.approachFor = 0
      c.noticeAt = c.t + 1
      fx.hideMark()
    }

    const startCast = (actor: Entity, cx: number, cz: number, kind: string) => {
      endCast()
      const t = actor.transform!
      // The interaction already selected a cell. Never overshoot it based on actor yaw.
      const y = waterTop(cx, cz)
      if (y < 0 || api.world.blockerAt?.(cx, cz)) return false
      let x = cx + 0.5,
        z = cz + 0.5
      if (rocks?.blocked(x, z, 0.11, y + 0.54, y + 1.15)) {
        let found = false
        for (const radius of [0.17, 0.36]) {
          for (let i = 0; i < 12; i++) {
            const angle = t.rotY + (Math.PI * i) / 6
            x = cx + 0.5 + radius * Math.sin(angle)
            z = cz + 0.5 + radius * Math.cos(angle)
            if (!rocks.blocked(x, z, 0.11, y + 0.54, y + 1.15)) {
              found = true
              break
            }
          }
          if (found) break
        }
        if (!found) return false
      }
      // (a line still coming in from the last cast is put away first)
      putAway()
      const bobber = api.render.models.voxel('fishing:bobber')
      group.add(bobber)
      rodTip(actor)
      launch.x = tip.x
      launch.y = tip.y - eyeHeight
      launch.z = tip.z
      bobber.position.set(launch.x, launch.y, launch.z)
      const line = drawnLine.group
      group.add(line)
      drawnLine.update(linePos.fill(0))
      cast = {
        actor,
        from: { x: t.x, z: t.z },
        x,
        y: y + surface - draft,
        z,
        landed: false,
        kind,
        t: 0,
        noticeAt: cfg.noticeMin + Math.random() * Math.max(0, cfg.noticeMax - cfg.noticeMin),
        fish: null,
        plan: null,
        since: 0,
        nextNibble: 0,
        bit: false,
        tugAt: 0,
        bobber,
        line,
        dip: 0,
        shownDip: 0,
        hintAt: 0,
        route: null,
        approachFor: 0,
      }
      hangFloat(actor, false)
      startCastAnim(rodAnim, cfg.rod)
      api.audio.play('fishing:cast', { at: { x: t.x, z: t.z } })
      faces()?.show(actor, 'focus')
      return true
    }

    const reel = () => {
      const c = cast
      if (!c) return false
      const at = { x: c.x, y: c.y, z: c.z }
      const does = reelDoes(!!c.fish, c.bit)
      if (does === 'wait') {
        // too soon: nothing lost, the fish goes on nibbling
        if (c.t >= c.hintAt) {
          c.hintAt = c.t + cfg.hintEvery
          api.ui.toast(t('Ещё рано — подождите, пока поплавок нырнёт.'))
        }
        return false
      }
      if (does === 'catch' && c.fish) {
        const f = c.fish
        removeFish(f, true)
        c.fish = null
        endCast('joy', false, f)
        fx.ripple(at.x, at.y + 0.15, at.z, 1.8, 0.8)
        fx.ripple(at.x, at.y + 0.15, at.z, 2.5, 1.05, 0.14)
        api.render.shake(cfg.shake * 0.6, 0.25)
        catalog().celebrate(c.actor, f.species.id, at)
        return true
      }
      endCast('neutral')
      return true
    }

    const interactions = api.registry('interactions')
    interactions.register({
      id: 'fishing:reel',
      inPlace: true,
      tool: '#core:rods',
      priority: 100,
      label: () => (cast?.bit ? 'Подсечь!' : cast?.fish ? 'Ждать поклёвки' : 'Вытянуть удочку'),
      sound: 'core:swing',
      when: (ctx) => !!cast && cast.actor === ctx.actor,
      run: () => reel(),
    })
    // Bait (crafted from shells): toss it in and a fish swims up.
    interactions.register({
      id: 'fishing:bait',
      reach: cfg.castReach,
      tool: '#fishing:baits',
      block: '#core:liquid',
      priority: 15,
      label: 'Бросить наживку',
      sound: 'fishing:plop',
      when: (ctx) => !!water().kindAt(ctx.x, ctx.z),
      run: (ctx) => {
        const kind = water().kindAt(ctx.x, ctx.z)!
        if (api.services.get('items:inventory').remove(ctx.actor, ctx.held!, 1) < 1) return false
        const y = waterTop(ctx.x, ctx.z)
        fx.ripple(ctx.x + 0.5, y + 0.9, ctx.z + 0.5, 1.6)
        api.render.water.impulse?.(ctx.x + 0.5, ctx.z + 0.5, 0.45, 0.72)
        if (!spawnNear(ctx.x + 0.5, ctx.z + 0.5, kind, cfg.baitRadius)) api.ui.toast(t('Никто не приплыл… Попробуйте в другом месте.'))
      },
    })
    interactions.register({
      id: 'fishing:cast',
      reach: cfg.castReach,
      tool: '#core:rods',
      block: '#core:liquid',
      priority: 10,
      label: 'Забросить удочку',
      when: (ctx) => !cast && !!water().kindAt(ctx.x, ctx.z),
      run: (ctx) => startCast(ctx.actor, ctx.x, ctx.z, water().kindAt(ctx.x, ctx.z)!),
    })

    // --- per frame -----------------------------------------------------------------------------
    let spawnIn = 0
    /** Where the line leaves the rod: its tip as it is drawn, or (no rod drawn in the hand) a spot before the angler. */
    // Skeletal poses and interpolation are applied after the fishing system. Redraw the line
    // from the final rod tip without advancing the cast, reel or bites a second time.
    api.render.views.afterPose(() => {
      if (!lineDirty) return
      lineDirty = false
      const actor = cast?.actor ?? reeled?.actor
      if (!actor) return
      held().tip(actor, tip)
      drawLine()
    })
    const rodTip = (actor: Entity) => {
      if (held().tip(actor, tip)) return
      const t = actor.transform!
      const reach = cfg.rod.tipReach + Math.sin(rodAnim.rodPitch) * cfg.rod.tipSwing
      tip.x = t.x + Math.sin(t.rotY) * reach
      tip.y = t.y + cfg.rod.tipHeight - Math.sin(rodAnim.rodPitch) * cfg.rod.tipDrop
      tip.z = t.z + Math.cos(t.rotY) * reach
    }
    const present = (f: Fish, dt: number, bob?: { x: number; y: number; z: number }, bit = false, untilTouch = Infinity) => {
      const { pose, view } = f
      if (!poseFish(pose, f, view.height, dt, bob, bit, untilTouch)) {
        if (cast?.fish === f) loseFish(cast)
        removeFish(f)
        return false
      }
      view.body.position.set(pose.x, pose.y, pose.z)
      view.body.rotation.set(pose.roll, pose.yaw - Math.PI / 2, 0, 'YXZ')
      view.update(pose.phase, f.speed, f.fade, pose.power, pose.depth, pose.bend)
      const x = Math.floor(pose.x),
        z = Math.floor(pose.z),
        bed = Math.floor(f.y)
      // Only a solid floor immediately under the top cell can receive a contact shade.
      if (api.world.isSolid(x, bed - 1, z)) {
        const floor = bed + api.render.ground.lift(pose.x, pose.z)
        marks.shadow(pose, f.len, view.height, floor, f.fade)
        if (dt > 0 && !bob) marks.turn(pose, f.len, view.height, floor, f.speed, f.fade, f.inWater)
      }
      return true
    }
    let time = 0
    api.systems.add({
      id: 'fishing',
      outdoors: true, // the island waits while you're in a room
      phase: 'render',
      after: ['items:heldModel'], // the rod is in the hand by now
      run: ({ dt }) => {
        frameId++
        time += dt
        fx.update(dt)
        spray.update(dt)
        marks.frame(dt)
        const p = player()
        if (!p) return
        const px = p.transform.x
        const pz = p.transform.z

        if ((spawnIn -= dt) <= 0) {
          spawnIn = cfg.spawnEvery
          if (fish.length < cfg.maxFish) spawnFish(px, pz)
        }

        const gait = p.player?.gait
        scareOpts.runRadius = cfg.runScareRadius
        for (let i = fish.length - 1; i >= 0; i--) {
          const f = fish[i]!
          if (f.scareCooldown > 0) f.scareCooldown = Math.max(0, f.scareCooldown - dt)
          // A terrain edit can put a rock or dry land under a swimmer.
          if (!wetAt(f.inWater, f.x, f.z)) {
            if (cast?.fish === f) loseFish(cast)
            removeFish(f)
            continue
          }
          const far = Math.hypot(f.x - px, f.z - pz) > cfg.radius * 1.4
          if (far && f !== cast?.fish) {
            removeFish(f)
            continue
          }
          if (f.state !== 'flee' && shouldScareByPlayer(f.x, f.z, px, pz, gait, scareOpts, f.scareCooldown)) {
            if (cast?.fish === f) loseFish(cast)
            scare(f, { x: px, z: pz })
          }
          const oldX = f.x,
            oldZ = f.z
          if (f.state === 'swim') {
            if (f.rest > 0) {
              f.speed *= Math.exp(-dt * 7)
              f.rest -= dt
              f.phase += dt * 1.8
            } else if (swimTo(f, f.tx, f.tz, cfg.swimSpeed, dt, false) < 0.08) {
              f.rest = 0.5 + Math.random() * 2.5
              pickTarget(f)
            }
          } else if (f.state === 'flee') {
            swimTo(f, f.tx, f.tz, cfg.swimSpeed * 5, dt, true)
            // Let the turn finish before the fish sinks out of sight.
            f.escapeTime += dt
            const sink = Math.max(0, Math.min(1, (f.escapeTime - 1.45) / 0.95))
            f.fade = Math.min(f.fade, 1 - sink * sink * (3 - 2 * sink))
            if (f.fade <= 0) {
              removeFish(f)
              continue
            }
          }
          if (f.state !== 'flee' && f.fade < 1) f.fade = Math.min(1, f.fade + dt / cfg.fadeIn)
          f.bump = Math.max(0, f.bump - dt * 3)
          // The active swimmer is posed after the float moves in this frame.
          if (f !== cast?.fish && !present(f, dt)) continue
          if (f.state === 'flee' && dt > 0) {
            f.wakeDelay -= dt
            if (f.wakeDelay <= 0) {
              const speed = Math.hypot(f.x - oldX, f.z - oldZ) / dt
              const strength = wakeStrength(f.pose.depth - f.view.height * 0.5, speed, f.fade)
              if (strength > 0.05) {
                marks.burst(f.pose, f.len, Math.floor(f.y) + 0.82, strength)
                api.render.water.impulse?.(f.pose.x, f.pose.z, f.len * 0.8, strength * 0.65, f.pose.yaw)
                f.wakeDelay = 0.11
              }
            }
          }
        }

        const c = cast
        if (!c) {
          rodAuth.hasCast = false
          rodAuth.hasFish = false
          rodAuth.biting = false
          rodAuth.dip = 0
          updateRodAnim(rodAnim, rodAuth, dt, cfg.rod)
          if (!reeled) return
          const finished = rodAnim.phase !== 'reeling'
          // the line comes in: the rod leans back, the bobber swings up to its tip
          held().lean(reeled.actor, rodAnim.rodPitch)
          rodTip(reeled.actor)
          launch.x = tip.x
          launch.y = tip.y - eyeHeight
          launch.z = tip.z
          // A place change is handled by resetFishing. A large in-place teleport must
          // also never pull the old fish and line across the island.
          if (Math.hypot(tip.x - reelFrom.x, tip.z - reelFrom.z) > 22) return putAway()
          const progress = finished ? 1 : reelProgress(rodAnim, cfg.rod)
          const back = reelBobberPosition(reelFrom, launch, progress, cfg.rod, bobAt)
          if (reeled.lift) back.y += 0.25 * Math.sin(progress * Math.PI)
          reeled.bobber.position.set(back.x, back.y, back.z)
          const relax = finished ? 0 : Math.exp(-Math.max(0, dt) / 0.09)
          reeled.bobber.rotation.x *= relax
          reeled.bobber.rotation.z *= relax
          const lift = reeled.lift
          if (lift) {
            const { fish: f, offset, previous } = lift
            const body = f.view.body
            const turn = smooth(progress / 0.65)
            liftEuler.set(0, f.pose.yaw - Math.PI / 2, 1.0 + Math.sin(time * 19) * 0.08, 'YXZ')
            liftTarget.setFromEuler(liftEuler)
            body.quaternion.copy(liftStart).slerp(liftTarget, turn)
            forward.set(1, 0, 0).applyQuaternion(body.quaternion)
            mouth.set(back.x + offset.x * (1 - turn), back.y + offset.y * (1 - turn) - 0.038 * turn, back.z + offset.z * (1 - turn))
            body.position.copy(mouth).addScaledVector(forward, -f.len * 0.5)
            if (!lift.sprayed) {
              const crossing = liftCrossing(previous, mouth, lift.surface, dt)
              if (crossing) {
                lift.sprayed = true
                const a = crossing.at
                // A fish lifted across dry land or out of a different pool cannot spray at the old surface.
                if (Math.abs(waterLevel(Math.floor(a.x), Math.floor(a.z)) - lift.surface) < 0.01) spray.burst(a, crossing.velocity, f.len)
              }
            }
            previous.copy(mouth)
            f.pose.phase += dt * 12
            f.view.update(f.pose.phase, 1.2, 1 - smooth((progress - 0.82) / 0.18), 0.11, Math.max(0, lift.surface - body.position.y))
          }
          locateEye(reeled.bobber)
          updateLine()
          if (finished) putAway()
          return
        }
        // walking away reels in
        if (Math.hypot(p.transform.x - c.from.x, p.transform.z - c.from.z) > cfg.reelOffDistance && c.actor === p) {
          scare(c.fish, { x: p.transform.x, z: p.transform.z })
          endCast()
          return
        }
        // An existing free swimmer has already advanced and been drawn this frame.
        const activeAtStart = c.fish
        c.t += dt
        const cellX = Math.floor(c.x),
          cellZ = Math.floor(c.z)
        const level = waterTop(cellX, cellZ)
        if (
          level < 0 ||
          level !== Math.floor(c.y) ||
          water().kindAt(cellX, cellZ) !== c.kind ||
          api.world.blockerAt?.(cellX, cellZ) ||
          rocks?.blocked(c.x, c.z, 0.11, level + 0.54, level + 1.15)
        ) {
          endCast()
          return
        }
        if (!c.landed && c.t >= cfg.rod.castSeconds) {
          c.landed = true
          api.render.water.impulse?.(c.x, c.z, 0.36, 0.9)
          fx.ripple(c.x, c.y + 0.15, c.z, 1.35, 0.85)
          fx.ripple(c.x, c.y + 0.15, c.z, 1.95, 1, 0.14)
          api.fx.burst('core:splash', { x: c.x, y: c.y + draft, z: c.z }, { amount: 0.5, scale: 0.65 })
        }
        if (c.landed && !c.fish && c.t >= c.noticeAt) {
          let best: Fish | null = null
          let bestD = cfg.noticeRadius
          for (const f of fish) {
            if (f.state !== 'swim' || f.kind !== c.kind) continue
            const d = Math.hypot(f.x - c.x, f.z - c.z)
            if (d < bestD && clearSwimLine(f.x, f.z, c.x, c.z, f.inWater, 0.09)) ((best = f), (bestD = d))
          }
          if (!best && c.t >= cfg.helpAfter) {
            best = spawnNear(c.x, c.z, c.kind, cfg.noticeRadius)
            if (best && !clearSwimLine(best.x, best.z, c.x, c.z, best.inWater, 0.09)) {
              removeFish(best)
              best = null
            }
          }
          if (best) {
            c.route = approachRoute(best, c.x, c.z, best.len, cfg.approachSpeed, best.inWater)
            best.state = 'approach'
            c.fish = best
            c.approachFor = 0
          } else c.noticeAt = c.t + 1 // look again a bit later
        }
        const f = activeAtStart ?? (c.fish?.pose.ready ? null : c.fish)
        if (f && f.state === 'approach' && (c.approachFor += dt) > cfg.approachTimeout) {
          // it could not get round the bank: it gives up, and another one is looked for
          loseFish(c)
          scare(f)
        } else if (f && f.state === 'approach' && c.route) {
          if (swimApproach(f, c.route, f.inWater, dt)) {
            c.route = null
            f.speed = 0
            f.state = 'nibble'
            c.plan = planBite(cfg, Math.random)
            c.since = 0
            c.nextNibble = 0
          }
        } else if (f && f.state === 'nibble' && c.plan) {
          c.since += dt
          const next = c.plan.nibbles[c.nextNibble]
          if (next !== undefined && c.since >= next) {
            c.nextNibble++
            c.dip = 0.35
            f.bump = 1
            fx.ripple(c.x, c.y + 0.15, c.z, 0.95, 0.7)
            api.fx.burst('core:splash', { x: c.x, y: c.y, z: c.z }, { amount: 0.25, scale: 0.45 })
            api.audio.play('fishing:plop', { at: { x: c.x, z: c.z } })
          }
          if (!c.bit && c.since >= c.plan.biteAt) {
            c.bit = true
            c.tugAt = c.since + cfg.tugEvery
            c.dip = 1
            f.bump = 1
            api.audio.play('fishing:bite', { at: { x: c.x, z: c.z } })
            api.fx.burst('core:splash', { x: c.x, y: c.y, z: c.z }, { amount: 1.0 })
            fx.ripple(c.x, c.y + 0.15, c.z, 1.5, 0.75)
            fx.ripple(c.x, c.y + 0.15, c.z, 2.2, 1.0, 0.12)
            fx.ripple(c.x, c.y + 0.15, c.z, 2.8, 1.2, 0.24)
            fx.showMark(c.x, c.y + 1.15, c.z)
            faces()?.show(c.actor, 'surprised', 1.0)
            api.render.shake(cfg.shake, 0.3)
          }
          // it holds on until it is hooked, tugging at the line
          if (c.bit && c.since >= c.tugAt) {
            c.tugAt = c.since + cfg.tugEvery
            f.bump = 1
            fx.showMark(c.x, c.y + 1.15, c.z)
            fx.ripple(c.x, c.y + 0.15, c.z, 1.5, 0.75)
            api.audio.play('fishing:plop', { at: { x: c.x, z: c.z } })
          }
        }

        // bobber & curved line synchronized with authoritative fishing state
        c.dip = c.bit ? 1 : Math.max(0, c.dip - dt * 2.5)
        rodAuth.hasCast = true
        rodAuth.hasFish = c.fish?.state === 'nibble'
        rodAuth.biting = c.bit
        c.shownDip += (c.dip - c.shownDip) * -Math.expm1(-dt / (c.dip > c.shownDip ? 0.036 : 0.082))
        rodAuth.dip = c.shownDip
        updateRodAnim(rodAnim, rodAuth, dt, cfg.rod)
        // the rod itself bends with the cast, the nibble and the bite; the line starts at its tip
        held().lean(c.actor, rodAnim.rodPitch)
        rodTip(c.actor)
        const afloat = Math.max(0, c.t - cfg.rod.castSeconds)
        const settle = -0.07 * Math.sin(afloat * 24) * Math.exp(-afloat * 9)
        const bobOffsetY = Math.sin(afloat * 2.2) * 0.02 + settle - c.shownDip * 0.22
        castAt.x = c.x
        castAt.y = c.y
        castAt.z = c.z
        if (rodAnim.castProgress === 0) {
          launch.x = tip.x
          launch.y = tip.y - eyeHeight
          launch.z = tip.z
        }
        const bob = bobberArcPosition(launch, castAt, rodAnim.castProgress, bobOffsetY, cfg.rod, bobAt)
        floatPose(c, bob, dt, c.landed && rodAnim.castProgress >= 1)
        if (f && c.fish === f) {
          const touch = c.plan?.nibbles[c.nextNibble] ?? c.plan?.biteAt ?? Infinity
          present(c.fish, dt, bob, c.bit, touch - c.since)
        }
        locateEye(c.bobber)
        updateLine()
      },
    })

    api.commands.register({
      name: 'fish',
      description: 'Рыбы рядом: вид и вода',
      run: () => fish.map((f) => `${f.species.name} (${f.kind}) ${f.state} @ ${f.x.toFixed(1)},${f.z.toFixed(1)}`).join('\n') || 'рядом нет рыб',
    })
  },
})
