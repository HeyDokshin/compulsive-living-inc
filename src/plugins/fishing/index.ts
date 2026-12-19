/**
 * Fishing. Fish shadows swim in rivers, ponds and the sea around the player (which species depends on
 * the water — fish bite at any hour and season, see the collection plugin). Cast the rod at water: a
 * shadow that can swim straight to the bobber notices it, comes closer, nibbles a few times and then
 * bites. Press the action key right on the bite to hook it — the fish that bit is the one caught: too
 * early and it goes on nibbling, and once it bites it holds on until it is hooked. Only a running player
 * scares it off (the bite goes with it), and one that cannot reach the bobber gives up and swims away.
 * Walking away reels the line in. The rod in the hand bends with the cast, the nibble and the bite, and the
 * line is reeled in for all to see: the bobber swings back to the rod's tip before both are put away.
 */
import { definePlugin, z, type Entity, type PluginApi, type Services } from '@sdk'
import { planBite, reelDoes, type BitePlan } from './bite'
import { WaterFx } from './fx'
import { outlineMesh, sideProfile } from './outline'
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
import { clearSwimLine, pickWaterFleeTarget, shouldScareByPlayer, stepOrganicSwim, type SwimStep } from './swim'

const Config = z.object({
  maxFish: z.number().int().min(0).max(40).default(10).meta({ label: 'max shadows', step: 1 }),
  /** At most this share of the shadows in one kind of water (sea, river, pond). */
  maxShare: z.number().min(0.1).max(1).default(0.6).meta({ label: 'max share per water', step: 0.05 }),
  /** Random cells looked at per spawn attempt. */
  spawnSamples: z.number().int().min(1).max(200).default(40).meta({ label: 'spawn samples', step: 1 }),
  /** Shadows live within this many blocks of the player. */
  radius: z.number().min(4).max(40).default(14).meta({ step: 1 }),
  spawnEvery: z.number().min(0.1).max(20).default(1.2).meta({ label: 'spawn every (s)', step: 0.1 }),
  swimSpeed: z.number().min(0.05).max(4).default(0.45).meta({ label: 'swim speed', step: 0.05 }),
  approachSpeed: z.number().min(0.1).max(4).default(0.8).meta({ label: 'approach speed', step: 0.05 }),
  /** A shadow this close to the bobber may notice it. */
  noticeRadius: z.number().min(1).max(10).default(4.5).meta({ label: 'notice radius', step: 0.5 }),
  noticeMin: z.number().min(0).max(20).default(1).meta({ label: 'notice after min (s)', step: 0.1 }),
  noticeMax: z.number().min(0).max(20).default(3.5).meta({ label: 'notice after max (s)', step: 0.1 }),
  minNibbles: z.number().int().min(0).max(6).default(0).meta({ step: 1 }),
  maxNibbles: z.number().int().min(0).max(8).default(3).meta({ step: 1 }),
  gapMin: z.number().min(0.2).max(5).default(0.8).meta({ label: 'nibble gap min (s)', step: 0.1 }),
  gapMax: z.number().min(0.2).max(8).default(2.2).meta({ label: 'nibble gap max (s)', step: 0.1 }),
  /** Seconds between tugs on the line while a biting fish waits to be hooked. */
  tugEvery: z.number().min(0.3).max(10).default(1.4).meta({ label: 'tug every (s)', step: 0.1 }),
  /** Neighbouring cells of the same water a shadow needs (rivers are narrow, the sea is wide). */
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
  /** Seconds a new shadow takes to fade in. */
  fadeIn: z.number().min(0.05).max(5).default(1.2).meta({ label: 'fade in (s)', step: 0.05 }),
  shake: z.number().min(0).max(0.5).default(0.07).meta({ label: 'bite shake', step: 0.01 }),
  /** A fish lured by bait appears within this many blocks. */
  baitRadius: z.number().min(1.5).max(8).default(3).meta({ label: 'bait radius', step: 0.5 }),
  shadowOpacity: z.number().min(0).max(1).default(0.36).meta({ label: 'shadow opacity', step: 0.01 }),
  /** Shadow length for size 1 and 6 (blocks). */
  shadowMin: z.number().min(0.1).max(2).default(0.35).meta({ step: 0.05 }),
  shadowMax: z.number().min(0.2).max(3).default(1.3).meta({ step: 0.05 }),
  /** A shadow's shape is its fish's side outline: how wide it is from above for how tall from the side,
   * and the soft rim (share of its length). */
  shadowWidth: z.number().min(0.2).max(2.5).default(1.3).meta({ label: 'shadow width', step: 0.01 }),
  shadowFeather: z.number().min(0).max(0.2).default(0.05).meta({ label: 'shadow feather', step: 0.005 }),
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
  mesh: InstanceType<Three['Mesh']>
  /** Little dart forward on a nibble. */
  bump: number
  /** Shadow length (blocks) and visibility 0…1 (fades in when it appears, out when it flees). */
  len: number
  fade: number
  scareCooldown: number
  speed: number
  phase: number
  tailSwish: number
  /** Whether a cell holds this fish's water (made once: asked every frame). */
  inWater: (cellX: number, cellZ: number) => boolean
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
  line: InstanceType<Three['Line']>
  dip: number
  /** When the last "too soon" hint may be said again (like `t`). */
  hintAt: number
  /** Seconds the fish has been swimming towards the bobber. */
  approachFor: number
}

export default definePlugin({
  id: 'fishing',
  version: '0.1.0',
  description: 'Рыбалка: тени рыб, поплавок, поклёвка и подсечка',
  dependsOn: ['items', 'collection', 'terrain'],
  optionalDependsOn: ['faces'],

  setup(api) {
    const cfg = api.config.define(Config)
    const T = api.render.three
    const catalog = () => api.services.get('collection:catalog')
    const water = () => api.services.get('terrain:water')
    const faces = () => (api.services.has('faces:control') ? api.services.get('faces:control') : null)
    const liquid = (id: string) => api.registry('blocks').isTagged(id, '#core:liquid')

    /** Top water cell of a column (y), or -1. */
    const waterTop = (x: number, z: number): number => {
      let y = api.world.surfaceY(x, z)
      if (!liquid(api.world.getBlock(x, y, z))) return -1
      while (y + 1 < api.world.height && liquid(api.world.getBlock(x, y + 1, z))) y++
      return y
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

    // --- shadows -------------------------------------------------------------------------------
    // each species its own shape, from its model (made once, on its first shadow)
    type Geo = NonNullable<ConstructorParameters<typeof T.Mesh>[0]>
    const shapes = new Map<string, Geo>()
    /** White, with the rim's fade as alpha: the material gives the colour. */
    const geometry = (position: Float32Array, alpha: Float32Array | null, index: Uint16Array | null): Geo => {
      const g: Geo = new T.BufferGeometry()
      g.setAttribute('position', new T.BufferAttribute(position, 3))
      const rgba = new Float32Array((position.length / 3) * 4).fill(1)
      if (alpha) for (let i = 0; i < alpha.length; i++) rgba[i * 4 + 3] = alpha[i]!
      g.setAttribute('color', new T.BufferAttribute(rgba, 4))
      if (index) g.setIndex(new T.BufferAttribute(index, 1))
      return g
    }
    // a fish without a model: a plain oval
    const oval = new T.CircleGeometry(0.5, 18).rotateX(-Math.PI / 2).scale(1, 1, 0.48)
    const fallback = geometry(oval.attributes.position!.array as Float32Array, null, oval.index!.array as Uint16Array)
    oval.dispose()
    const shapeOf = (s: SpeciesDef): Geo => {
      const had = shapes.get(s.id)
      if (had) return had
      const layers = api.registry('models').get(s.model)?.layers
      const m = layers ? outlineMesh(sideProfile(layers), cfg.shadowWidth, cfg.shadowFeather) : null
      const g = m?.index.length ? geometry(m.position, m.alpha, m.index) : fallback
      shapes.set(s.id, g)
      return g
    }
    const dropShapes = () => {
      for (const g of shapes.values()) if (g !== fallback) g.dispose()
      shapes.clear()
    }
    const mat = api.render.stylize(
      new T.MeshBasicMaterial({ color: '#173847', transparent: true, opacity: cfg.shadowOpacity, depthWrite: false, vertexColors: true }),
    )
    api.config.onChange(() => {
      mat.opacity = cfg.shadowOpacity
      // the shapes' settings may have changed: made again, the shadows swimming now too
      dropShapes()
      for (const f of fish) f.mesh.geometry = shapeOf(f.species)
    })
    api.onDispose(() => (dropShapes(), fallback.dispose()))
    const fish: Fish[] = []
    // One tracked container: shadows, bobber and line come and go as its children.
    const group = api.render.add(new T.Group())
    // indoors only the room is drawn
    group.visible = !api.interiors.current
    api.events.on('interior:changed', ({ id }) => void (group.visible = !id))

    const player = () => {
      for (const e of api.entities.world.with('player', 'transform')) return e
      return undefined
    }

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
      const mesh = new T.Mesh(shapeOf(species), mat)
      mesh.scale.setScalar(0.001)
      mesh.renderOrder = 2
      group.add(mesh)
      const f: Fish = {
        species,
        kind,
        x: x + 0.5,
        z: z + 0.5,
        y: y + 0.66,
        heading: Math.random() * Math.PI * 2,
        tx: x + 0.5,
        tz: z + 0.5,
        rest: Math.random() * 2,
        state: 'swim',
        mesh,
        bump: 0,
        len,
        fade: 0,
        scareCooldown: cfg.scareCooldown,
        speed: 0,
        phase: Math.random() * Math.PI * 2,
        tailSwish: 0,
        inWater: (cx, cz) => water().kindAt(cx, cz) === kind,
      }
      fish.push(f)
      return f
    }
    /** A fish swims in towards a bobber in water too small for regular spawns — from where it can reach it. */
    const spawnNear = (cx: number, cz: number, kind: string, maxR: number): Fish | null => {
      const cells: Array<[number, number]> = []
      const r = Math.ceil(maxR)
      const inKind = (x: number, z: number) => water().kindAt(x, z) === kind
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
    const removeFish = (f: Fish) => {
      f.mesh.removeFromParent()
      const i = fish.indexOf(f)
      if (i >= 0) fish.splice(i, 1)
    }
    const clearFish = () => {
      for (const f of [...fish]) removeFish(f)
    }
    api.events.on('world:generated', clearFish)
    api.events.on('session:started', clearFish)
    api.onDispose(clearFish)

    const pickTarget = (f: Fish) => {
      for (let i = 0; i < 6; i++) {
        const x = Math.floor(f.x + (Math.random() * 2 - 1) * 3)
        const z = Math.floor(f.z + (Math.random() * 2 - 1) * 3)
        if (water().kindAt(x, z) === f.kind && openWater(x, z, f.kind)) {
          f.tx = x + 0.5 + (Math.random() - 0.5) * 0.6
          f.tz = z + 0.5 + (Math.random() - 0.5) * 0.6
          return
        }
      }
    }

    /** Move towards (tx, tz) along a smooth, shoreline-safe swimming path; returns remaining distance. */
    // reused every step: no objects or closures per fish per frame
    const swimOpts = { maxSpeed: 0, direct: false }
    const swimStep: SwimStep = { dist: 0, tailSwish: 0 }
    const swimTo = (f: Fish, tx: number, tz: number, speed: number, dt: number, direct = false) => {
      swimOpts.maxSpeed = speed
      swimOpts.direct = direct
      stepOrganicSwim(f, tx, tz, swimOpts, f.inWater, dt, swimStep)
      f.tailSwish = swimStep.tailSwish
      return swimStep.dist
    }

    const fx = new WaterFx(api, group)

    // --- casting -------------------------------------------------------------------------------
    const LINE_SEGMENTS = 8
    let cast: Cast | null = null
    const rodAnim = freshRodAnim()
    // scratch for the per-frame rod, bobber and line update
    const rodAuth = { hasCast: false, hasFish: false, biting: false, dip: 0 }
    const tip = { x: 0, y: 0, z: 0 }
    const castAt = { x: 0, y: 0, z: 0 }
    const bobAt = { x: 0, y: 0, z: 0 }
    const lineEnd = { x: 0, y: 0, z: 0 }
    const scareOpts = { runRadius: 0, walkRadius: 0 }
    const lineGeo = new T.BufferGeometry()
    const linePos = new Float32Array((LINE_SEGMENTS + 1) * 3)
    lineGeo.setAttribute('position', new T.BufferAttribute(linePos, 3))
    const lineMat = new T.LineBasicMaterial({ color: '#f4f0e6', transparent: true, opacity: 0.85 })
    api.onDispose(() => (lineGeo.dispose(), lineMat.dispose(), mat.dispose()))

    const held = () => api.services.get('items:held')
    /** The line being reeled in after a cast is over: the bobber comes back to the rod, then both are put away. */
    let reeled: { actor: Entity; bobber: Obj; line: Obj } | null = null
    const reelFrom = { x: 0, y: 0, z: 0 }
    const putAway = () => {
      if (!reeled) return
      reeled.bobber.removeFromParent()
      reeled.line.removeFromParent()
      held().lean(reeled.actor, 0)
      reeled = null
    }
    /** The cast is over. The line is reeled in for all to see, unless the place itself is gone (`atOnce`). */
    const endCast = (mood?: 'neutral' | 'joy', atOnce = false) => {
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
      cast = null
      if (atOnce) (putAway(), resetRodAnim(rodAnim))
      else startReelAnim(rodAnim, cfg.rod)
      if (mood === 'joy') faces()?.show(actor, 'joy', 2.4)
      else faces()?.show(actor, 'neutral', 0.15)
    }
    api.onDispose(() => endCast(undefined, true))
    api.events.on('session:started', () => endCast(undefined, true))
    api.events.on('interior:changed', () => endCast(undefined, true))

    const scare = (f: Fish | null, awayFrom?: { x: number; z: number }) => {
      if (!f || f.state === 'flee') return
      f.state = 'flee'
      f.scareCooldown = cfg.scareCooldown
      const away = awayFrom ? Math.atan2(f.x - awayFrom.x, f.z - awayFrom.z) : f.heading + Math.PI
      const target = pickWaterFleeTarget(f.x, f.z, away, 6, f.inWater)
      f.heading = target.heading
      f.tx = target.x
      f.tz = target.z
      fx.ripple(f.x, f.y + 0.24, f.z, 1.3, 0.7)
      api.fx.burst('core:splash', { x: f.x, y: f.y + 0.18, z: f.z }, { amount: 0.45, scale: 0.6 })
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
      c.approachFor = 0
      c.noticeAt = c.t + 1
      fx.hideMark()
    }

    const startCast = (actor: Entity, cx: number, cz: number, kind: string) => {
      endCast()
      const t = actor.transform!
      // land the bobber one cell further out when that is still the same water
      const dirX = Math.round(Math.sin(t.rotY))
      const dirZ = Math.round(Math.cos(t.rotY))
      if (water().kindAt(cx + dirX, cz + dirZ) === kind) {
        cx += dirX
        cz += dirZ
      }
      const y = waterTop(cx, cz)
      if (y < 0) return false
      // (a line still coming in from the last cast is put away first)
      putAway()
      const bobber = api.render.voxelModel('fishing:bobber')
      group.add(bobber)
      bobber.position.set(cx + 0.5, y + 0.82, cz + 0.5)
      const line = new T.Line(lineGeo, lineMat)
      group.add(line)
      line.frustumCulled = false
      cast = {
        actor,
        from: { x: t.x, z: t.z },
        x: cx + 0.5,
        y: y + 0.82,
        z: cz + 0.5,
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
        hintAt: 0,
        approachFor: 0,
      }
      startCastAnim(rodAnim, cfg.rod)
      fx.ripple(cx + 0.5, y + 0.9, cz + 0.5, 1.35, 0.85)
      fx.ripple(cx + 0.5, y + 0.9, cz + 0.5, 1.95, 1.0, 0.14)
      api.audio.play('fishing:cast', { at: { x: cx + 0.5, z: cz + 0.5 } })
      api.fx.burst('core:splash', { x: cx + 0.5, y: y + 0.85, z: cz + 0.5 }, { amount: 0.5, scale: 0.65 })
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
          api.ui.toast('Ещё рано — подождите, пока поплавок нырнёт.')
        }
        return false
      }
      if (does === 'catch' && c.fish) {
        const f = c.fish
        removeFish(f)
        c.fish = null
        endCast('joy')
        api.fx.burst('core:splash', at, { amount: 1.4 })
        fx.ripple(at.x, at.y + 0.08, at.z, 1.8, 0.8)
        fx.ripple(at.x, at.y + 0.08, at.z, 2.5, 1.05, 0.14)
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
        if (!spawnNear(ctx.x + 0.5, ctx.z + 0.5, kind, cfg.baitRadius)) api.ui.toast('Никто не приплыл… Попробуйте в другом месте.')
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
    const rodTip = (actor: Entity) => {
      if (held().tip(actor, tip)) return
      const t = actor.transform!
      const reach = cfg.rod.tipReach + Math.sin(rodAnim.rodPitch) * cfg.rod.tipSwing
      tip.x = t.x + Math.sin(t.rotY) * reach
      tip.y = t.y + cfg.rod.tipHeight - Math.sin(rodAnim.rodPitch) * cfg.rod.tipDrop
      tip.z = t.z + Math.cos(t.rotY) * reach
    }
    let time = 0
    api.systems.add({
      id: 'fishing',
      outdoors: true, // the island waits while you're in a room
      phase: 'render',
      run: ({ dt }) => {
        time += dt
        fx.update(dt)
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
          const far = Math.hypot(f.x - px, f.z - pz) > cfg.radius * 1.4
          if (far && f !== cast?.fish) {
            removeFish(f)
            continue
          }
          if (f.state !== 'flee' && shouldScareByPlayer(f.x, f.z, px, pz, gait, scareOpts, f.scareCooldown)) {
            if (cast?.fish === f) loseFish(cast)
            scare(f, { x: px, z: pz })
          }
          if (f.state === 'swim') {
            if (f.rest > 0) {
              f.rest -= dt
              f.phase += dt * 1.8
              f.tailSwish = Math.sin(f.phase)
            } else if (swimTo(f, f.tx, f.tz, cfg.swimSpeed, dt, false) < 0.08) {
              f.rest = 0.5 + Math.random() * 2.5
              pickTarget(f)
            }
          } else if (f.state === 'flee') {
            swimTo(f, f.tx, f.tz, cfg.swimSpeed * 5, dt, true)
            f.fade -= dt * 0.8
            if (f.fade <= 0) {
              removeFish(f)
              continue
            }
          }
          if (f.state !== 'flee' && f.fade < 1) f.fade = Math.min(1, f.fade + dt / cfg.fadeIn)
          f.mesh.scale.setScalar(f.len * f.fade)
          f.bump = Math.max(0, f.bump - dt * 3)
          const bx = Math.sin(f.heading) * f.bump * 0.18
          const bz = Math.cos(f.heading) * f.bump * 0.18
          const depthBob = Math.sin(time * 1.7 + f.phase * 0.3 + i) * 0.022
          const swishYaw = f.tailSwish * (0.04 + f.speed * 0.08)
          f.mesh.position.set(f.x + bx, f.y + depthBob, f.z + bz)
          f.mesh.rotation.y = f.heading - Math.PI / 2 + swishYaw
        }

        const c = cast
        if (!c) {
          rodAuth.hasCast = false
          rodAuth.hasFish = false
          rodAuth.biting = false
          rodAuth.dip = 0
          updateRodAnim(rodAnim, rodAuth, dt, cfg.rod)
          if (!reeled) return
          if (rodAnim.phase !== 'reeling') return putAway()
          // the line comes in: the rod leans back, the bobber swings up to its tip
          held().lean(reeled.actor, rodAnim.rodPitch)
          rodTip(reeled.actor)
          const back = reelBobberPosition(reelFrom, tip, reelProgress(rodAnim, cfg.rod), cfg.rod, bobAt)
          reeled.bobber.position.set(back.x, back.y, back.z)
          lineEnd.x = back.x
          lineEnd.y = back.y + 0.25
          lineEnd.z = back.z
          writeFishingLine(linePos, LINE_SEGMENTS, tip, lineEnd, rodAnim.lineTension, time, cfg.rod)
          lineGeo.attributes.position!.needsUpdate = true
          return
        }
        // walking away reels in
        if (Math.hypot(p.transform.x - c.from.x, p.transform.z - c.from.z) > cfg.reelOffDistance && c.actor === p) {
          scare(c.fish, { x: p.transform.x, z: p.transform.z })
          endCast()
          return
        }
        c.t += dt
        if (!c.fish && c.t >= c.noticeAt) {
          let best: Fish | null = null
          let bestD = cfg.noticeRadius
          for (const f of fish) {
            if (f.state !== 'swim' || f.kind !== c.kind) continue
            const d = Math.hypot(f.x - c.x, f.z - c.z)
            if (d < bestD && clearSwimLine(f.x, f.z, c.x, c.z, f.inWater)) ((best = f), (bestD = d))
          }
          if (!best && c.t >= cfg.helpAfter) best = spawnNear(c.x, c.z, c.kind, cfg.noticeRadius)
          if (best) {
            best.state = 'approach'
            c.fish = best
            c.approachFor = 0
          } else c.noticeAt = c.t + 1 // look again a bit later
        }
        const f = c.fish
        if (f && f.state === 'approach' && (c.approachFor += dt) > cfg.approachTimeout) {
          // it could not get round the bank: it gives up, and another one is looked for
          loseFish(c)
          scare(f)
        } else if (f && f.state === 'approach') {
          // stop with the nose at the bobber (or at the bobber itself, when that spot is on the bank)
          const len = f.len * 0.5
          const ang = Math.atan2(f.x - c.x, f.z - c.z)
          let tx = c.x + Math.sin(ang) * len
          let tz = c.z + Math.cos(ang) * len
          if (!f.inWater(Math.floor(tx), Math.floor(tz))) ((tx = c.x), (tz = c.z))
          if (swimTo(f, tx, tz, cfg.approachSpeed, dt, true) < 0.05) {
            f.state = 'nibble'
            f.heading = Math.atan2(c.x - f.x, c.z - f.z)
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
            fx.ripple(c.x, c.y + 0.08, c.z, 0.95, 0.7)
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
            fx.ripple(c.x, c.y + 0.08, c.z, 1.5, 0.75)
            fx.ripple(c.x, c.y + 0.08, c.z, 2.2, 1.0, 0.12)
            fx.ripple(c.x, c.y + 0.08, c.z, 2.8, 1.2, 0.24)
            fx.showMark(c.x, c.y + 1.15, c.z)
            faces()?.show(c.actor, 'surprised', 1.0)
            api.render.shake(cfg.shake, 0.3)
          }
          // it holds on until it is hooked, tugging at the line
          if (c.bit && c.since >= c.tugAt) {
            c.tugAt = c.since + cfg.tugEvery
            f.bump = 1
            fx.showMark(c.x, c.y + 1.15, c.z)
            fx.ripple(c.x, c.y + 0.08, c.z, 1.5, 0.75)
            api.audio.play('fishing:plop', { at: { x: c.x, z: c.z } })
          }
        }

        // bobber & curved line synchronized with authoritative fishing state
        c.dip = c.bit ? 1 : Math.max(0, c.dip - dt * 2.5)
        rodAuth.hasCast = true
        rodAuth.hasFish = !!c.fish
        rodAuth.biting = c.bit
        rodAuth.dip = c.dip
        updateRodAnim(rodAnim, rodAuth, dt, cfg.rod)
        // the rod itself bends with the cast, the nibble and the bite; the line starts at its tip
        held().lean(c.actor, rodAnim.rodPitch)
        rodTip(c.actor)
        const bobOffsetY = Math.sin(c.t * 2.2) * 0.02 - c.dip * 0.22
        castAt.x = c.x
        castAt.y = c.y
        castAt.z = c.z
        const bob = bobberArcPosition(tip, castAt, rodAnim.castProgress, bobOffsetY, cfg.rod, bobAt)
        c.bobber.position.set(bob.x, bob.y, bob.z)
        lineEnd.x = bob.x
        lineEnd.y = bob.y + 0.25
        lineEnd.z = bob.z
        writeFishingLine(linePos, LINE_SEGMENTS, tip, lineEnd, rodAnim.lineTension, time, cfg.rod)
        lineGeo.attributes.position!.needsUpdate = true
      },
    })

    api.commands.register({
      name: 'fish',
      description: 'Тени рыб рядом: вид и вода',
      run: () => fish.map((f) => `${f.species.name} (${f.kind}) ${f.state} @ ${f.x.toFixed(1)},${f.z.toFixed(1)}`).join('\n') || 'рядом нет рыб',
    })
  },
})
