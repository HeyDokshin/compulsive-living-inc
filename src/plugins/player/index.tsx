/**
 * The player: camera-relative movement (keyboard or gamepad), voxel collision with auto-step,
 * no walking off cliffs or into water, smooth turning, camera follow, a soft cursor on the
 * cell in front of the player, and the one action (a click, or the use key) that runs the
 * interaction matrix there: where there are two things to do, a small choice asks which.
 *
 * Three gaits: walking by default, running while the run key (Space) is held, sneaking while the
 * use key or the left mouse button is held — the use key then acts when it is let go. The gait
 * (by actual speed) is kept in the `player` component, so others (bugs) can tell how loud one is.
 * Click-to-walk cuts the grid path's corners, takes new clicks without stopping, and follows the
 * cursor while the button is held.
 */
import { definePlugin, findPath, lineWalkable, signal, ui, z, type Cell, type Entity, type PluginApi, type Signal } from '@sdk'
import {
  boxHits,
  easeOut,
  gaitOf,
  moveBody,
  nearestStand,
  steer,
  unstick,
  type Body,
  type Gait,
  type MoveRules,
  type SteerRules,
  type WorldQuery,
} from './physics'
import { Pace } from './pace'
import { Footprints } from './footprints'

declare module '@sdk' {
  interface Components {
    player?: { vx: number; vz: number; vy: number; grounded: boolean; gait: Gait }
  }
  interface GameEvents {
    /** The cell in front of the player changed. */
    'player:target': { x: number; y: number; z: number; block: string }
    /** A click-to-walk reached the clicked cell (and should act on it). */
    'player:arrived': { x: number; z: number }
    /** A click-walk came to a `movement:link` (a ladder): whoever made it takes the player across. */
    'player:link': { ax: number; az: number; bx: number; bz: number }
  }
  interface Services {
    'player:control': PlayerControl
  }
}

/** Scenes take the player by the hand: no controls for a while, walk somewhere, ride a boat. */
export interface PlayerControl {
  /**
   * Take the controls away (keys, clicks, the use key) until the returned function is called; locks
   * from several plugins add up. `freeze`: no walking or falling either — the player is carried
   * (set their transform yourself). `keepWalk`: the walk under way goes on afterwards.
   */
  lock(reason: string, opts?: { freeze?: boolean; keepWalk?: boolean }): () => void
  /** Some lock is on (read in components: it is a signal). */
  readonly locked: boolean
  /** Walk to the cell (x, z) round obstacles, at a gait (default walk); false: no way there. Works while locked. */
  walkTo(x: number, z: number, opts?: { gait?: Gait }): boolean
  /** A walk (a click or `walkTo`) is under way. */
  readonly walking: boolean
  stop(): void
}

/** Click-to-walk in progress. */
interface Walk {
  path: Cell[]
  /** Cell to face (and act on) when the path ends. */
  target?: Cell
  act: boolean
  stuckFor: number
}

/** State shared by setup() and start() of one plugin instance. */
interface Shared {
  walk: Walk | null
  /** The use key is held (sneak; it acts on release). */
  useHeld: boolean
  /** The left button is held since `clickAt` (performance.now()). */
  clickHeld: boolean
  clickAt: number
  /** Seconds until the grid path is next checked for corners to cut. */
  lookIn: number
  /** performance.now() of the last movement key, stick or action key (the marker is for them, not the mouse). */
  keysAt: number
  /** Step rule between columns for click-to-walk (set in start). */
  canStep: ((a: Cell, b: Cell) => boolean) | null
  /** Who took the controls away, and whether one of them carries the player. */
  locks: Map<string, { freeze: boolean }>
  lockCount: Signal<number>
  /** Pace of a walk a scene asked for (null: the keys decide). */
  walkGait: Gait | null
}
const shared = new WeakMap<object, Shared>()
const stateOf = (api: PluginApi) => {
  let st = shared.get(api)
  if (!st)
    shared.set(
      api,
      (st = {
        walk: null,
        useHeld: false,
        clickHeld: false,
        clickAt: 0,
        lookIn: 0,
        keysAt: -Infinity,
        canStep: null,
        locks: new Map(),
        lockCount: signal(0),
        walkGait: null,
      }),
    )
  return st
}

const Config = z.object({
  /** Holding the use key or the left mouse button: bugs don't notice. */
  sneakSpeed: z.number().min(0.2).max(6).default(1.2).meta({ label: 'sneak speed', step: 0.1 }),
  walkSpeed: z.number().min(0.5).max(12).default(2.4).meta({ label: 'walk speed', step: 0.1 }),
  runSpeed: z.number().min(0.5).max(20).default(4.4).meta({ label: 'run speed', step: 0.1 }),
  /** How quickly the character reaches its speed (gentle start). */
  acceleration: z.number().min(1).max(60).default(6).meta({ step: 0.5 }),
  /** How quickly the character slows down when you let go. */
  deceleration: z.number().min(1).max(80).default(9).meta({ step: 0.5 }),
  /** How fast the direction of movement turns (rad/s): changes of direction are arcs. */
  steerRate: z.number().min(1).max(60).default(9).meta({ label: 'steer rate', step: 0.5 }),
  /** How quickly the body turns to face where it goes. */
  turnSpeed: z.number().min(1).max(40).default(10).meta({ label: 'turn speed', step: 0.5 }),
  radius: z.number().min(0.1).max(0.49).default(0.3).meta({ step: 0.01 }),
  height: z.number().min(0.5).max(3).default(1.3).meta({ step: 0.05 }),
  /** Found inside something solid: look this far (blocks) for a free spot, in rings this far apart. */
  /** How fast one is eased out of a hole's edge (blocks a second). */
  easeSpeed: z.number().min(0.2).max(10).default(2.5).meta({ label: 'ease out speed', step: 0.1 }),
  unstickRange: z.number().min(0.5).max(6).default(2.5).meta({ label: 'unstick range', step: 0.1 }),
  /** No free spot that close: the nearest free cell anywhere, looked for at most this often (s). */
  rescueEvery: z.number().min(0.1).max(10).default(1).meta({ label: 'rescue every (s)', step: 0.1 }),
  unstickStep: z.number().min(0.05).max(1).default(0.2).meta({ label: 'unstick ring step', step: 0.05 }),
  /** The gamepad's pace button: taps this close together (s) run, held this long (s) walks slowly. */
  pace: z
    .object({
      tapGap: z.number().min(0.1).max(2).default(0.55).meta({ label: 'tap gap (s)', step: 0.05 }),
      hold: z.number().min(0.05).max(1).default(0.25).meta({ label: 'hold (s)', step: 0.05 }),
    })
    .prefault({}),
  step: z.number().int().min(0).max(3).default(1).meta({ label: 'step height', step: 1 }),
  maxDrop: z.number().int().min(0).max(32).default(1).meta({ label: 'max drop', step: 1 }),
  gravity: z.number().min(1).max(80).default(32).meta({ step: 1 }),
  waterBlocks: z.boolean().default(true).meta({ label: 'water blocks walking' }),
  /** Prints in the snow and wet ones after a puddle: how long they stay and fade (s), how many steps shoes stay wet. */
  footprints: z
    .object({
      snowStay: z.number().min(1).max(600).default(32).meta({ label: 'snow print (s)', step: 1 }),
      snowFade: z.number().min(0).max(600).default(6).meta({ label: 'snow print fades (s)', step: 1 }),
      wetStay: z.number().min(1).max(600).default(16).meta({ label: 'wet print (s)', step: 1 }),
      wetFade: z.number().min(0).max(600).default(12).meta({ label: 'wet print dries (s)', step: 1 }),
      wetSteps: z.number().int().min(0).max(60).default(12).meta({ label: 'wet steps', step: 1 }),
      /** Loudness of a splash when walking through a puddle. */
      splash: z.number().min(0).max(1).default(0.45).meta({ label: 'puddle volume', step: 0.05 }),
    })
    .prefault({}),
  /** Footstep spacing in blocks (walking / running). */
  stride: z.number().min(0.3).max(3).default(0.9).meta({ step: 0.05 }),
  runStride: z.number().min(0.3).max(3).default(1.15).meta({ label: 'run stride', step: 0.05 }),
  /** Footsteps are this loud while sneaking (walking 0.8, running 1). */
  sneakVolume: z.number().min(0).max(1).default(0.4).meta({ label: 'sneak volume', step: 0.05 }),
  /** Left button held this long (s): sneak towards the cursor and follow it. */
  holdDelay: z.number().min(0.05).max(1).default(0.2).meta({ label: 'hold delay (s)', step: 0.01 }),
  /** While following the cursor, a new path at most this often (s). */
  repathEvery: z.number().min(0.02).max(1).default(0.12).meta({ label: 'repath every (s)', step: 0.01 }),
  /** Corners of the click path are cut this often (s): it goes in straight lines where it can. */
  lookEvery: z.number().min(0.02).max(1).default(0.08).meta({ label: 'look ahead every (s)', step: 0.01 }),
  /** A waypoint on the way counts as passed this close (blocks). */
  cornerRadius: z.number().min(0.05).max(1).default(0.45).meta({ label: 'corner radius', step: 0.05 }),
  /** Slows down this far before the end of a click path (blocks). */
  arriveDistance: z.number().min(0.1).max(3).default(0.7).meta({ label: 'arrive distance', step: 0.05 }),
  /** The end of a click path counts as reached this close (blocks). */
  arriveRadius: z.number().min(0.02).max(0.5).default(0.1).meta({ label: 'arrive radius', step: 0.01 }),
  /** A use key press this soon after a window closed (s) is the one that closed it, not a new action. */
  menuGrace: z.number().min(0).max(1).default(0.25).meta({ label: 'menu grace (s)', step: 0.05 }),
  /** Seconds the mouse cursor keeps showing the hovered cell after it stops moving. */
  hoverTimeout: z.number().min(0).max(30).default(4).meta({ label: 'hover timeout (s)', step: 0.5 }),
  /** Draw the marker on the cell in front (what the key does works either way). */
  cursor: z.boolean().default(false),
  /**
   * Draw the cell marker while the mouse is in use too (under it, in front, where a click walks).
   * Off: with the mouse there is no frame on the blocks; keys and gamepad bring it back.
   */
  cursorOnHover: z.boolean().default(false).meta({ label: 'cursor with mouse' }),
  /** The marker hides on cells this much higher than the feet (walls). */
  /** The cell in front changes only once the spot ahead is this far (blocks) into the next one: no flicker walking along a row. */
  targetHold: z.number().min(0).max(0.45).default(0.18).meta({ label: 'target hold', step: 0.01 }),
  markerMaxRise: z.number().min(0.5).max(10).default(1.6).meta({ label: 'marker max rise', step: 0.1 }),
  cursorColor: z.string().default('#ffffff').meta({ color: true }),
})
type Config = z.infer<typeof Config>

export default definePlugin({
  id: 'player',
  version: '0.1.0',
  description: 'Игрок: движение, столкновения, камера, курсор клетки',
  dependsOn: ['characters'],

  setup(api) {
    const cfg = api.config.define(Config)
    api.placement.mark('player', 'body')
    api.components.define(
      'player',
      z.object({
        vx: z.number().default(0),
        vz: z.number().default(0),
        vy: z.number().default(0),
        grounded: z.boolean().default(false),
        gait: z.enum(['sneak', 'walk', 'run']).default('sneak'),
      }),
    )

    const keys = {
      up: api.input.action('up', ['KeyW', 'ArrowUp', 'Pad12'], 'Идти вверх'),
      down: api.input.action('down', ['KeyS', 'ArrowDown', 'Pad13'], 'Идти вниз'),
      left: api.input.action('left', ['KeyA', 'ArrowLeft', 'Pad14'], 'Идти влево'),
      right: api.input.action('right', ['KeyD', 'ArrowRight', 'Pad15'], 'Идти вправо'),
      run: api.input.action('run', ['Space'], 'Бежать'),
      pace: api.input.action('pace', ['Pad0'], 'Бег (нажимать) и шаг (держать)'),
      click: api.input.action('click', ['Mouse0']),
    }

    const pace = new Pace(cfg.pace)
    api.input.on(keys.pace, () => pace.press(performance.now() / 1000))

    const blocks = api.registry('blocks')
    const liquidCache = new Map<string, boolean>()
    api.registry('blocks').onChange(() => liquidCache.clear())
    const blockedCtx = { x: 0, y: 0, z: 0 }
    const query: WorldQuery = {
      solid: (x, y, z) => {
        if (api.world.isSolid(x, y, z)) return true
        blockedCtx.x = x
        blockedCtx.y = y
        blockedCtx.z = z
        // a hole: level ground to a body, eased round its edge (`easeOut`)
        if (api.hooks.run('movement:round', 0, blockedCtx) > 0) return false
        return api.hooks.run('movement:blocked', false, blockedCtx)
      },
      liquid: (x, y, z) => {
        const id = api.world.getBlock(x, y, z)
        let v = liquidCache.get(id)
        if (v === undefined) liquidCache.set(id, (v = blocks.isTagged(id, '#core:liquid')))
        return v
      },
    }
    // Reused every tick (no garbage in the hot path).
    const rules: MoveRules = { step: 0, maxDrop: 0, gravity: 0, waterBlocks: true }
    const steering: SteerRules = { acceleration: 0, deceleration: 0, turnRate: 0 }
    const shape = { radius: 0, height: 0 }
    const body: Body = { x: 0, y: 0, z: 0, vy: 0, grounded: false }

    const linked = (ax: number, az: number, bx: number, bz: number) =>
      Math.abs(ax - bx) + Math.abs(az - bz) === 1 && api.hooks.run('movement:link', false, { ax, az, bx, bz })
    /** Out of holes and the like around the body, gently. */
    const roundsAside = (b: Body, dt: number) => {
      const cx = Math.floor(b.x)
      const cz = Math.floor(b.z)
      blockedCtx.y = Math.floor(b.y + 0.01)
      for (let z = cz - 1; z <= cz + 1; z++)
        for (let x = cx - 1; x <= cx + 1; x++) {
          blockedCtx.x = x
          blockedCtx.z = z
          const r = api.hooks.run('movement:round', 0, blockedCtx)
          if (r <= 0) continue
          const y = blockedCtx.y
          easeOut(b, shape, query, x + 0.5, z + 0.5, r + shape.radius, cfg.easeSpeed * dt)
          blockedCtx.y = y
        }
    }
    const dir = new api.render.three.Vector3()
    // Too deep inside something to step out (a house built there, a save from before): to the nearest
    // free cell — on the island at any height, in a room on the floor one is on.
    const feet = (x: number, z: number) => {
      const y = api.world.surfaceY(x, z)
      return api.interiors.current && Math.abs(y - body.y) > cfg.step ? -1 : y
    }
    let rescueAt = 0
    const rescue = () => {
      const now = performance.now()
      if (now < rescueAt) return // nothing free anywhere the last time: no search every tick
      rescueAt = now + cfg.rescueEvery * 1000
      nearestStand(body, shape, rules, query, Math.max(api.world.sizeX, api.world.sizeZ), feet)
    }
    // Reuse the player restored from a save (or kept across a hot reload); otherwise create one.
    const footprints = new Footprints(api, cfg.footprints)
    let stepDist = 0
    let printDist = 0
    api.systems.add({
      id: 'move',
      phase: 'update',
      run: ({ dt }) => {
        rules.step = cfg.step
        rules.maxDrop = cfg.maxDrop
        rules.gravity = cfg.gravity
        rules.waterBlocks = cfg.waterBlocks
        steering.acceleration = cfg.acceleration
        steering.deceleration = cfg.deceleration
        steering.turnRate = cfg.steerRate
        shape.radius = cfg.radius
        shape.height = cfg.height
        const st = stateOf(api)
        for (const e of api.entities.world.with('player', 'transform')) {
          const p = e.player
          const t = e.transform
          // Carried (a boat): the scene moves the player.
          if (frozen(st)) {
            p.vx = p.vz = p.vy = 0
            continue
          }
          // Input: keys + left stick, relative to the camera (up = away from the camera).
          // No walking while a window is open or during a tool swing / pickup; a scene's lock takes the keys only.
          const busy = api.ui.modalOpen.value || !!e.biped?.action
          const locked = busy || st.locks.size > 0
          let r = locked ? 0 : Number(api.input.isDown(keys.right)) - Number(api.input.isDown(keys.left)) + api.input.stick.x
          let u = locked ? 0 : Number(api.input.isDown(keys.up)) - Number(api.input.isDown(keys.down)) - api.input.stick.y
          const mag = Math.hypot(r, u)
          if (mag > 1) ((r /= mag), (u /= mag))
          // Gait: run on its key; sneak while the use key or the left button is held; walk otherwise.
          const dragging = st.clickHeld && api.input.isDown(keys.click) && performance.now() - st.clickAt > cfg.holdDelay * 1000
          const gait: Gait =
            st.walkGait ??
            (api.input.isDown(keys.run)
              ? 'run'
              : (pace.gait(performance.now() / 1000, api.input.isDown(keys.pace)) ?? (st.useHeld || dragging ? 'sneak' : 'walk')))
          const speed = gait === 'run' ? cfg.runSpeed : gait === 'sneak' ? cfg.sneakSpeed : cfg.walkSpeed
          let tx = 0
          let tz = 0
          if (mag > 0.01) {
            st.keysAt = performance.now()
            st.walk = null // keys/stick take over from click-to-walk
            api.render.camera.screenToWorldDir(r, u, dir)
            const len = Math.hypot(dir.x, dir.z) || 1
            const k = Math.min(1, mag) * speed
            tx = (dir.x / len) * k
            tz = (dir.z / len) * k
          } else if (st.walk && !busy) {
            const w = st.walk
            // Cut corners: skip a waypoint when the next one is in a straight, walkable line.
            if ((st.lookIn -= dt) <= 0 && st.canStep) {
              st.lookIn = cfg.lookEvery
              while (w.path.length > 1 && lineWalkable(t.x, t.z, w.path[1]!.x + 0.5, w.path[1]!.z + 0.5, cfg.radius, st.canStep)) w.path.shift()
            }
            // Drop passed waypoints: corners loosely (no slowing down on the way), the end exactly.
            while (w.path.length) {
              const c = w.path[0]!
              const d = Math.hypot(c.x + 0.5 - t.x, c.z + 0.5 - t.z)
              if (d >= (w.path.length > 1 ? cfg.cornerRadius : cfg.arriveRadius)) break
              w.path.shift()
            }
            const next = w.path[0]
            if (next && Math.abs(api.world.surfaceY(next.x, next.z) - t.y) > cfg.step + 0.1 && linked(Math.floor(t.x), Math.floor(t.z), next.x, next.z)) {
              api.events.emit('player:link', { ax: Math.floor(t.x), az: Math.floor(t.z), bx: next.x, bz: next.z })
              // nobody took the player across: no way on
              if (!frozen(st)) st.walk = null
              continue
            }
            if (next) {
              const dx = next.x + 0.5 - t.x
              const dz = next.z + 0.5 - t.z
              const len = Math.hypot(dx, dz) || 1
              // ease in to the last cell instead of stopping dead on it
              const k = w.path.length === 1 ? speed * Math.min(1, Math.max(0.25, len / cfg.arriveDistance)) : speed
              tx = (dx / len) * k
              tz = (dz / len) * k
            } else {
              st.walk = null
              st.walkGait = null
              if (w.target) {
                t.rotY = Math.atan2(w.target.x + 0.5 - t.x, w.target.z + 0.5 - t.z)
                if (w.act) api.events.emit('player:arrived', { x: w.target.x, z: w.target.z })
              }
            }
          }
          steer(p, tx, tz, steering, dt)
          if (!mag && !st.walk && Math.hypot(p.vx, p.vz) < 0.05) p.vx = p.vz = 0

          body.x = t.x
          body.y = t.y
          body.z = t.z
          body.vy = p.vy
          body.grounded = p.grounded
          // something solid where the player stands (set down on them, grown there): step out first
          if (boxHits(query, shape, body.x, body.y, body.z) && !unstick(body, shape, rules, query, cfg.unstickRange, cfg.unstickStep)) rescue()
          moveBody(body, shape, rules, query, p.vx * dt, p.vz * dt, dt)
          roundsAside(body, dt)
          // Velocity that actually happened (so walking into a wall doesn't keep the legs running).
          const realVx = (body.x - t.x) / dt
          const realVz = (body.z - t.z) / dt
          t.x = body.x
          t.y = body.y
          t.z = body.z
          p.vy = body.vy
          p.grounded = body.grounded

          const hs = Math.hypot(realVx, realVz)
          const moved = gaitOf(hs, cfg.sneakSpeed, cfg.walkSpeed)
          if (p.gait !== moved) p.gait = moved
          // Give up a click-walk that can't make progress (blocked by something new).
          if (st.walk) {
            st.walk.stuckFor = hs < 0.3 && Math.hypot(tx, tz) > 0.1 ? st.walk.stuckFor + dt : 0
            if (st.walk.stuckFor > 0.8) ((st.walk = null), (st.walkGait = null))
          }
          // Footsteps (and puffs of dust when running) by the block underfoot; soft when sneaking.
          if (p.grounded && hs > 0.3) {
            stepDist += hs * dt
            printDist += hs * dt
            if (printDist >= cfg.stride * 0.52) {
              printDist = 0
              const puddle = footprints.step(t.x, t.y, t.z, t.rotY)
              if (puddle > 0.5 && moved !== 'sneak') {
                api.audio.play('core:puddle', { at: t, volume: moved === 'run' ? 1 : cfg.footprints.splash })
                api.fx.burst('core:splash', { x: t.x, y: t.y + 0.05, z: t.z }, { amount: moved === 'run' ? 0.5 : 0.2, scale: 0.6 })
              }
            }
            if (stepDist >= (moved === 'run' ? cfg.runStride : cfg.stride)) {
              stepDist = 0
              const under = api.world.getBlock(Math.floor(t.x), Math.round(t.y) - 1, Math.floor(t.z))
              const sound = api.render.groundLift(t.x, t.z) > 0.03 ? 'core:step_snow' : blocks.get(under)?.sounds?.step
              if (sound) api.audio.play(sound, { at: t, volume: moved === 'run' ? 1 : moved === 'walk' ? 0.8 : cfg.sneakVolume })
              if (moved === 'run') api.fx.burst('core:dust', { x: t.x, y: t.y + 0.05, z: t.z })
            }
          } else ((stepDist = 0.6), (printDist = 0.3))
          footprints.update(dt)
          // Face where the body actually goes.
          if (Math.hypot(p.vx, p.vz) > 0.1) {
            const want = Math.atan2(p.vx, p.vz)
            const diff = Math.atan2(Math.sin(want - t.rotY), Math.cos(want - t.rotY))
            t.rotY += diff * Math.min(1, cfg.turnSpeed * dt)
          }
          if (e.biped) e.biped.speed = hs / cfg.walkSpeed
        }
      },
    })

    api.commands.register({
      name: 'tp',
      description: 'Переместить игрока: tp x z (на землю) или tp spawn',
      usage: '<x> <z> | spawn',
      run: ([a, b]) => {
        const e = playerEntity(api)
        if (!e) throw new Error('no player')
        if (a === 'spawn') placeAtSpawn(api, e)
        else {
          const x = Number(a)
          const z = Number(b)
          if (Number.isNaN(x) || Number.isNaN(z)) throw new Error('x and z must be numbers')
          e.transform!.x = Math.floor(x) + 0.5
          e.transform!.z = Math.floor(z) + 0.5
          e.transform!.y = api.world.surfaceY(x, z)
        }
        const t = e.transform!
        return `player at ${t.x.toFixed(1)} ${t.y.toFixed(1)} ${t.z.toFixed(1)}`
      },
    })
  },

  start(api) {
    const cfg = api.config.define(Config)
    const blockedCtx = { x: 0, y: 0, z: 0 }
    const query: WorldQuery = {
      solid: (x, y, z) => {
        if (api.world.isSolid(x, y, z)) return true
        blockedCtx.x = x
        blockedCtx.y = y
        blockedCtx.z = z
        return api.hooks.run('movement:blocked', false, blockedCtx)
      },
      liquid: (x, y, z) => api.registry('blocks').isTagged(api.world.getBlock(x, y, z), '#core:liquid'),
    }
    // Reuse the player restored from a save (or kept across a hot reload); otherwise create one.
    let e = playerEntity(api)
    if (!e) {
      e = api.entities.spawn('player:player', { transform: { x: 0, y: 0, z: 0, rotY: Math.PI / 4 } })
      placeAtSpawn(api, e)
    }
    const player = e
    // a body the prefab gained after this save was made (a skinned character) is put on; the look of the
    // rig's parts stays in the save for when it is taken off
    const skin = (api.registry('prefabs').get('player:player')?.components as { model?: { skin?: string } } | undefined)?.model?.skin
    if (skin && player.model?.shape === 'rig' && player.model.skin === undefined) {
      player.model = { ...player.model, skin }
      api.render.refreshView(player)
    }
    api.render.follow(player)
    api.events.on('world:generated', () => placeAtSpawn(api, player))

    const cursor = new Cursor(api, cfg)
    const st = stateOf(api)
    // The cell under the mouse. Re-pick only when the mouse or the camera moved (the ray walk is cheap, but not free).
    let pickKey = ''
    let pickCell: Cell | null = null
    const pointed = (): Cell | null => {
      const ptr = api.input.pointer
      if (!ptr.inside) return null
      const c = api.render.camera.target
      const f = api.render.camera.forwardXZ()
      const key = `${ptr.x},${ptr.y},${c.x.toFixed(2)},${c.y.toFixed(2)},${c.z.toFixed(2)},${f.x.toFixed(3)},${api.engineConfig.camera.zoom}`
      if (key !== pickKey) {
        pickKey = key
        const hit = api.world.pick(ptr.x, ptr.y)
        pickCell = hit ? { x: hit.x, z: hit.z } : null
      }
      return pickCell
    }
    // Mouse hover: show the hovered cell for a while after the mouse moves.
    const hovered = (): Cell | null => {
      if (api.ui.modalOpen.value || st.locks.size || performance.now() - api.input.pointer.movedAt > cfg.hoverTimeout * 1000) return null
      return pointed()
    }
    api.systems.add({
      id: 'cursor',
      phase: 'render',
      priority: 800,
      run: ({ dt }) => {
        const walking = st.walk?.target
        // the mouse moved since the last key: it is what one plays with now, no frame on the blocks
        const ptr = api.input.pointer
        const mouse = ptr.inside && ptr.movedAt > st.keysAt
        cursor.update(player, dt, walking ?? hovered(), (!cfg.cursorOnHover && (mouse || !!walking)) || st.locks.size > 0)
      },
    })

    /** What the move being played will do, and in how many seconds. */
    let pending: { id: string; x: number; z: number; button: 'primary' | 'secondary'; via: 'click' | 'key'; in: number } | null = null
    api.systems.add({
      id: 'useLands',
      phase: 'preUpdate',
      run: ({ dt }) => {
        const p = pending
        if (!p) return
        // called off: another action took over, a window opened, a scene began
        if (!player.biped?.action || api.ui.modalOpen.value || st.locks.size) return void (pending = null)
        if ((p.in -= dt) > 0) return
        pending = null
        // the world may have changed meanwhile: only what was meant to happen does
        const ctx = { ...api.interactions.at(player, p.x, p.z), button: p.button, via: p.via }
        if (api.interactions.find(ctx)?.id === p.id) api.interactions.perform(ctx)
      },
    })
    /** Two things to do with one cell: which? */
    const choice = signal<{ x: number; z: number; via: 'click' | 'key'; options: Array<{ button: 'primary' | 'secondary'; label: string }> } | null>(null)
    api.ui.window({
      id: 'player:choice',
      title: 'Что сделать?',
      bare: true,
      backdrop: 'clear',
      align: 'bottom',
      component: () => {
        const c = choice.value
        return (
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center', marginBottom: '110px' }}>
            {c?.options.map((o, i) => (
              <ui.Button
                key={o.button}
                secondary={i > 0}
                onClick={() => {
                  api.ui.close()
                  perform(c.x, c.z, o.button, c.via)
                }}
              >
                {o.label}
              </ui.Button>
            ))}
          </div>
        )
      },
    })
    /** The one action: what there is to do with the cell (a choice when there are two things). */
    const act = (x: number, z: number, via: 'click' | 'key' = 'key') => {
      if (api.ui.modalOpen.value || st.locks.size) return
      const ctx = { ...api.interactions.at(player, x, z), via }
      const options = api.interactions.options(ctx)
      const first = options[0]
      if (!first) return
      // done where one stands, at once: not even a move still being played holds it up
      if (first.inPlace) {
        if (api.interactions.perform({ ...ctx, button: first.button ?? 'primary' }) && player.biped && first.anim !== 'none')
          player.biped.action = { name: first.anim ?? 'swing', t: 0 }
        return
      }
      if (player.biped?.action) return
      if (options.length === 1) return perform(x, z, first.button ?? 'primary', via)
      choice.value = {
        x,
        z,
        via,
        options: options.map((d) => {
          const button = d.button ?? 'primary'
          return { button, label: api.interactions.label(d, { ...ctx, button }) }
        }),
      }
      api.ui.open('player:choice')
    }
    const perform = (x: number, z: number, button: 'primary' | 'secondary', via: 'click' | 'key') => {
      if (api.ui.modalOpen.value || player.biped?.action || st.locks.size) return
      const ctx = { ...api.interactions.at(player, x, z), button, via }
      const found = api.interactions.find(ctx)
      const anim = found?.anim ?? (ctx.held ? api.registry('items').get(ctx.held)?.held?.anim : undefined) ?? 'swing'
      const wait = found && anim !== 'none' && player.view ? (api.render.skinned(player.view)?.hit(anim) ?? 0) : 0
      // a move with a moment of effect (the axe lands): it is done then, not as the move begins
      if (found && wait > 0 && player.biped) {
        player.biped.action = { name: anim as Exclude<typeof anim, 'none'>, t: 0 }
        pending = { id: found.id, x, z, button, via, in: wait }
        return
      }
      const def = api.interactions.perform(ctx)
      if (def && player.biped && anim !== 'none') player.biped.action = { name: anim, t: 0 }
    }

    // Use: whatever the interaction matrix says for (held item × cell in front). Holding the key
    // sneaks (bugs don't notice); it acts when let go — like walking up to a bug with the net raised.
    const useKey = api.input.action('use', ['KeyE', 'Enter', 'Pad1'], 'Действие')
    let modalAt = -Infinity
    api.input.on(useKey, () => {
      // the press that closed a window (or answered it) is not a new action
      st.keysAt = performance.now()
      if (!api.ui.modalOpen.value && !st.locks.size && performance.now() - modalAt > cfg.menuGrace * 1000) st.useHeld = true
    })
    api.systems.add({
      id: 'use',
      phase: 'preUpdate',
      run: () => {
        if (api.ui.modalOpen.value || st.locks.size) {
          modalAt = performance.now()
          st.useHeld = false
        }
        if (st.useHeld && !api.input.isDown(useKey)) {
          st.useHeld = false
          act(cursor.front.x, cursor.front.z)
        }
      },
    })

    // Pick up: what lies or grows in front, underfoot or right by — with whatever is in the hands.
    const PICK_AROUND = [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const
    const pickAt = (x: number, z: number): boolean => {
      const ctx = { ...api.interactions.at(player, x, z), held: null, via: 'key' as const }
      if (api.interactions.find({ ...ctx })?.anim !== 'pickup') return false
      if (!api.interactions.perform(ctx)) return false
      if (player.biped) player.biped.action = { name: 'pickup', t: 0 }
      return true
    }
    api.input.on(api.input.action('pickUp', ['KeyF', 'Pad2'], 'Подобрать'), () => {
      const t = player.transform
      if (!t || api.ui.modalOpen.value || st.locks.size || player.biped?.action) return
      if (pickAt(cursor.front.x, cursor.front.z)) return
      for (const [dx, dz] of PICK_AROUND) if (pickAt(Math.floor(t.x) + dx, Math.floor(t.z) + dz)) return
    })

    // Click: walk next to the clicked cell and act on it (or just walk there).
    const standY = (x: number, z: number): number | null => {
      const y = api.world.surfaceY(x, z)
      if (y <= 0 || query.liquid(x, y - 1, z) || query.liquid(x, y, z)) return null
      if (query.solid(x, y, z) || query.solid(x, y + 1, z)) return null
      // Respect physical body radius & furniture/blockers so click-to-walk never squeezes into half-cell gaps (A6)
      if (boxHits(query, { radius: cfg.radius, height: cfg.height }, x + 0.5, y, z + 0.5)) return null
      return y
    }
    const canStep = (a: Cell, b: Cell) => {
      const ha = standY(a.x, a.z) ?? Math.round(player.transform!.y)
      const hb = standY(b.x, b.z)
      return hb !== null && hb - ha <= cfg.step && ha - hb <= cfg.maxDrop
    }
    st.canStep = canStep
    /** …or climb. */
    const canGo = (a: Cell, b: Cell) => {
      if (canStep(a, b)) return true
      if (Math.abs(a.x - b.x) + Math.abs(a.z - b.z) !== 1 || standY(b.x, b.z) === null) return false
      return api.hooks.run('movement:link', false, { ax: a.x, az: a.z, bx: b.x, bz: b.z })
    }
    /** Where the last click-walk went (holding the button walks on only when the cursor moves on). */
    let lastGoal: Cell | null = null
    /** Path to the cell (next to it when there is something to do there); keeps the current pace. */
    const walkTo = (target: Cell, clicked = false): boolean => {
      const t = player.transform!
      const start = { x: Math.floor(t.x), z: Math.floor(t.z) }
      // only something real to do there brings the player next to the cell (an empty swing doesn't)
      const def = api.interactions.options({ ...api.interactions.at(player, target.x, target.z), via: 'click' })[0]
      const here = clicked && Math.abs(start.x - target.x) + Math.abs(start.z - target.z) <= 1
      const actsThere = !!def && (!def.near || here)
      const reach = def?.reach ?? 1
      const adjacent = (c: Cell) => Math.abs(c.x - target.x) + Math.abs(c.z - target.z) === 1
      const within = (c: Cell) => adjacent(c) || Math.hypot(c.x - target.x, c.z - target.z) <= reach
      const isGoal =
        actsThere && def.near
          ? () => true
          : actsThere && reach > 1
            ? within
            : actsThere || standY(target.x, target.z) === null
              ? adjacent
              : (c: Cell) => c.x === target.x && c.z === target.z
      const path = findPath(start, { canStep: canGo, isGoal, target, maxNodes: 5000 })
      if (!path) return false
      st.walk = { path, target, act: actsThere, stuckFor: 0 }
      lastGoal = target
      st.lookIn = 0 // straighten the new path right away
      return true
    }
    /** Is a click there done from where one stands (a line reeled in)? */
    const inPlace = (c: Cell) => !!api.interactions.find({ ...api.interactions.at(player, c.x, c.z), via: 'click' })?.inPlace
    api.input.on('player:click', () => {
      if (api.ui.modalOpen.value || st.locks.size) return
      st.clickHeld = true
      st.clickAt = performance.now()
      // the line is out: any click, wherever it lands, is for it
      if (inPlace(cursor.front)) {
        st.clickHeld = false
        st.walk = null
        return act(cursor.front.x, cursor.front.z, 'click')
      }
      const cell = pointed()
      if (cell && !walkTo(cell, true)) api.audio.play('ui:close')
    })
    // Holding the button: sneak after the cursor, like dragging the character along.
    let repathIn = 0
    api.systems.add({
      id: 'drag',
      phase: 'preUpdate',
      run: ({ dt }) => {
        if (!st.clickHeld) return
        if (!api.input.isDown('player:click') || api.ui.modalOpen.value || st.locks.size) {
          st.clickHeld = false
          return
        }
        if (performance.now() - st.clickAt < cfg.holdDelay * 1000 || (repathIn -= dt) > 0) return
        // the button still held from the cast: no walking off with the line out
        if (inPlace(cursor.front)) return void (st.clickHeld = false)
        const cell = pointed()
        // only a new cell under the cursor (the one reached is not acted on again)
        if (!cell || (lastGoal && lastGoal.x === cell.x && lastGoal.z === cell.z)) return
        repathIn = cfg.repathEvery
        walkTo(cell)
      },
    })
    api.events.on('player:arrived', ({ x, z }) => act(x, z, 'click'))

    const control: PlayerControl = {
      lock(reason, opts) {
        st.locks.set(reason, { freeze: !!opts?.freeze })
        st.lockCount.value = st.locks.size
        st.useHeld = false
        st.clickHeld = false
        if (!st.walkGait && !opts?.keepWalk) st.walk = null // the player's own walk ends; a scene's goes on
        return () => {
          st.locks.delete(reason)
          st.lockCount.value = st.locks.size
        }
      },
      get locked() {
        return st.lockCount.value > 0
      },
      walkTo(x, z, opts) {
        const ok = walkTo({ x, z })
        if (ok) {
          st.walk!.act = false
          st.walkGait = opts?.gait ?? 'walk'
        }
        return ok
      },
      get walking() {
        return !!st.walk
      },
      stop() {
        st.walk = null
        st.walkGait = null
      },
    }
    api.services.provide('player:control', control)
    // through a door: the path led to the place left behind
    api.events.on('interior:changed', () => control.stop())
    // a new island or a load starts with free hands
    api.onDispose(() => {
      st.locks.clear()
      st.lockCount.value = 0
      st.walkGait = null
    })
  },
})

const frozen = (st: Shared): boolean => {
  if (!st.locks.size) return false
  for (const l of st.locks.values()) if (l.freeze) return true
  return false
}

function playerEntity(api: PluginApi): Entity | undefined {
  for (const e of api.entities.world.with('player')) return e
  return undefined
}

/** Nearest dry, open spot to the island center. */
function placeAtSpawn(api: PluginApi, e: Entity): void {
  // the middle of the island, or the nearest place to it with room to stand
  const at = api.placement.find({ x: api.world.sizeX / 2, z: api.world.sizeZ / 2 }, { anywhere: true })
  if (!at) return
  const t = e.transform!
  t.x = at.x + 0.5
  t.y = at.y
  t.z = at.z + 0.5
  if (e.player) e.player.vx = e.player.vz = e.player.vy = 0
}

type Three = PluginApi['render']['three']

/** Rounded-square marker on the cell in front of the player (the cell "use" acts on). */
class Cursor {
  private mesh: InstanceType<Three['Mesh']>
  private last = ''
  private pos = { x: 0, y: 0, z: 0 }
  private time = 0
  /** The marked cell is a wall's top (the marker fades out). */
  private high = false
  /** Cell (column) in front of the player — what the use key acts on. */
  front = { x: 0, z: 0 }
  /** Cell the marker shows (front, or the mouse-hovered / clicked one). */
  cell = { x: 0, z: 0 }

  constructor(
    private api: PluginApi,
    private cfg: Config,
  ) {
    const T = api.render.three
    const tex = new T.CanvasTexture(cursorCanvas())
    tex.colorSpace = T.SRGBColorSpace
    const mat = api.render.stylize(new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, color: cfg.cursorColor }))
    this.mesh = api.render.add(new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat))
    this.mesh.renderOrder = 2
  }

  /** `quiet`: the cell is resolved (the target) but no marker is drawn (playing with the mouse). */
  update(e: Entity, dt: number, pointed: Cell | null = null, quiet = false): void {
    this.time += dt
    const t = e.transform
    const view = e.view
    // the cell in front (what E does) is resolved whether or not its marker is drawn
    const ready = !this.api.ui.modalOpen.value && !!t && !!view
    // the marker fades out and in instead of blinking
    const mat = this.mesh.material as InstanceType<Three['MeshBasicMaterial']>
    const goal = ready && this.cfg.cursor && !quiet && !this.high ? 1 : 0
    mat.opacity += (goal - mat.opacity) * Math.min(1, dt * 12)
    this.mesh.visible = mat.opacity > 0.01
    if (!ready) return
    mat.color.set(this.cfg.cursorColor)
    // The cell one step ahead in the facing direction.
    const fx = Math.sin(t.rotY)
    const fz = Math.cos(t.rotY)
    let ax = view.position.x + fx * 0.85
    let az = view.position.z + fz * 0.85
    let cx = Math.floor(ax)
    let cz = Math.floor(az)
    const ownX = Math.floor(view.position.x)
    const ownZ = Math.floor(view.position.z)
    if (cx === ownX && cz === ownZ) {
      ax = view.position.x + fx * 1.3
      az = view.position.z + fz * 1.3
      cx = Math.floor(ax)
      cz = Math.floor(az)
    }
    // keep the cell in front while the spot ahead is still near it (walking along a row doesn't flicker)
    const hold = this.cfg.targetHold
    const pf = this.front
    if (
      (cx !== pf.x || cz !== pf.z) &&
      (pf.x !== ownX || pf.z !== ownZ) &&
      ax > pf.x - hold &&
      ax < pf.x + 1 + hold &&
      az > pf.z - hold &&
      az < pf.z + 1 + hold &&
      Math.abs(pf.x - ownX) <= 1 &&
      Math.abs(pf.z - ownZ) <= 1
    ) {
      cx = pf.x
      cz = pf.z
    }
    this.front.x = cx
    this.front.z = cz
    if (pointed) {
      cx = pointed.x
      cz = pointed.z
    }
    this.cell.x = cx
    this.cell.z = cz
    const ctx = this.api.interactions.at(e, cx, cz)
    const top = ctx.y + 1
    // a wall in front (its top far above the feet): no marker floating up there
    this.high = top > t.y + this.cfg.markerMaxRise
    const k = Math.min(1, dt * 18)
    this.pos.x += (cx + 0.5 - this.pos.x) * k
    this.pos.z += (cz + 0.5 - this.pos.z) * k
    // on the snow, not under it: the highest of the drawn ground at the cell's middle and corners
    const lift = this.api.render.groundLift
    const snow = Math.max(
      lift(cx + 0.5, cz + 0.5),
      lift(cx + 0.05, cz + 0.05),
      lift(cx + 0.95, cz + 0.05),
      lift(cx + 0.05, cz + 0.95),
      lift(cx + 0.95, cz + 0.95),
    )
    this.pos.y += (top + 0.03 + snow - this.pos.y) * k
    this.mesh.position.set(this.pos.x, this.pos.y, this.pos.z)
    this.mesh.scale.setScalar(1 + Math.sin(this.time * 4) * 0.035)

    const key = `${cx},${top},${cz},${ctx.block}`
    if (key !== this.last) {
      this.last = key
      this.api.events.emit('player:target', { x: cx, y: ctx.y, z: cz, block: ctx.block })
    }
  }
}

function cursorCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const r = 14
  const m = 5
  g.lineWidth = 5
  g.strokeStyle = 'rgba(255,255,255,0.95)'
  g.fillStyle = 'rgba(255,255,255,0.18)'
  g.beginPath()
  g.roundRect(m, m, 64 - m * 2, 64 - m * 2, r)
  g.fill()
  g.stroke()
  return c
}
