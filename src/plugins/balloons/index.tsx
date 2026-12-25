/**
 * Floating surprise balloons (HEY-53):
 * - Periodically drifts a surprise balloon across the island during live play.
 * - Visual balloon lifetime is separate from island-scoped reward state:
 *   if a balloon drifts off the island or the player reloads mid-flight, its reward
 *   becomes `'missed'` (recoverable) rather than lost or claimed.
 * - Claiming (either by popping a live balloon or via the recovery window) checks full
 *   inventory capacity before delivery and only marks the reward `'claimed'` after delivery.
 * - Balloons fly too high to reach: the slingshot (`#balloons:slingshots`, in the starting kit) brings one
 *   down. With it in hand the action (key or tap, from where one stands) shoots a pebble at the nearest
 *   balloon in range; the pebble flies after it and pops it.
 */
import { definePlugin, signal, ui, z, type Entity, type PluginApi, type ReadonlySignal, registerStrings, t as tr } from '@sdk'
import english from './balloons.en.json'
import {
  BalloonRewardSchema,
  canFitInInventory,
  claimBalloonReward,
  freshBalloonState,
  loadBalloonState,
  markBalloonMissed,
  recoverableBalloons,
  scheduleBalloon,
  type BalloonRewardDef,
  type BalloonRewardRecord,
  type BalloonState,
  type ClaimResult,
} from './state'

// English under the Russian text: what the balloons say and their window
registerStrings('en', english)

export interface BalloonService {
  state(): BalloonState
  recoverable(): BalloonRewardRecord[]
  spawn(): BalloonRewardRecord | null
  miss(recordId: string): boolean
  claim(actor: Entity, recordId: string): ClaimResult
  readonly version: ReadonlySignal<number>
}

declare module '@sdk' {
  interface Registries {
    'balloons:rewards': BalloonRewardDef
  }
  interface Components {
    balloon?: { recordId: string; dir: 1 | -1; baseY: number; phase: number; speed: number }
    /** A slingshot pebble on its way to a balloon (runtime only). */
    pebble?: { recordId: string }
  }
  interface Services {
    'balloons:service': BalloonService
  }
  interface GameEvents {
    'balloons:spawned': { id: string; rewardId: string }
    'balloons:missed': { id: string; rewardId: string }
    'balloons:claimed': { id: string; rewardId: string; itemId: string; count: number }
  }
}

const Config = z.object({
  enabled: z.boolean().default(true),
  /** Horizontal drift speed in blocks per second. */
  speed: z.number().min(0.2).max(8).default(1.4),
  /** Height above ground level. */
  altitude: z.number().min(2).max(12).default(4.2),
  /** The flight across: starts this many blocks in from the side, is gone this close to the other; its lane keeps this far from the shores and wanders up to `laneSpread` off the middle; it bobs so high (blocks), so fast (rad/s). */
  flight: z
    .object({
      startInset: z.number().int().min(0).max(20).default(2).meta({ step: 1 }),
      exitInset: z.number().int().min(0).max(20).default(1).meta({ step: 1 }),
      laneMargin: z.number().int().min(0).max(30).default(4).meta({ step: 1 }),
      laneSpread: z.number().int().min(0).max(30).default(5).meta({ step: 1 }),
      bobHeight: z.number().min(0).max(2).default(0.3).meta({ step: 0.05 }),
      bobSpeed: z.number().min(0).max(10).default(2.1).meta({ step: 0.1 }),
    })
    .prefault({}),
  /** What a balloon looks like (a `models` entry) and how tall it is drawn (blocks; picking and aiming). */
  model: z.string().default('balloons:balloon'),
  height: z.number().min(0.5).max(4).default(1.5).meta({ label: 'balloon height', step: 0.1 }),
  /** How far the slingshot reaches, along the ground (blocks). */
  range: z.number().min(2).max(40).default(12).meta({ label: 'slingshot range', step: 0.5 }),
  /** Pebble speed (blocks per second) and the share of the balloon's height it aims at (from the bottom). */
  pebbleSpeed: z.number().min(2).max(60).default(18).meta({ label: 'pebble speed', step: 1 }),
  aimAt: z.number().min(0).max(1).default(0.7).meta({ step: 0.05 }),
  /** A pebble this close to its balloon (blocks) pops it. */
  hitRadius: z.number().min(0.05).max(2).default(0.3).meta({ label: 'pebble hit radius', step: 0.05 }),
  /** A slingshot note (no balloon near) is shown at most once per this many seconds. */
  noteCooldown: z.number().min(0).max(30).default(3).meta({ step: 0.5 }),
})

/** The phone app where missed gifts wait (also named in the morning note). */
const APP_NAME = 'Подарки шариков'

/** How a pebble from the slingshot looks. */
const PEBBLE = { size: [0.14, 0.14, 0.14], color: '#b8b0a2' } as const

export default definePlugin({
  id: 'balloons',
  version: '0.1.0',
  description: 'Воздушные шарики с подарками и восстановление пропущенных наград',
  dependsOn: ['items'],
  optionalDependsOn: ['daily', 'phone'],

  setup(api) {
    const cfg = api.config.define(Config)
    const rewardsReg = api.createRegistry<BalloonRewardDef>('balloons:rewards', BalloonRewardSchema)
    const version = signal(0)
    let state: BalloonState = freshBalloonState()

    api.components.define(
      'balloon',
      z.object({
        recordId: z.string(),
        dir: z.union([z.literal(1), z.literal(-1)]),
        baseY: z.number(),
        phase: z.number(),
        speed: z.number(),
      }),
    )
    // (in the save with its thing, so that one caught in flight is known for a pebble after the load)
    api.components.define('pebble', z.object({ recordId: z.string() }))

    const inventory = () => api.services.get('items:inventory')
    const itemDefs = () => api.registry('items')
    const playerEntity = () => api.entities.player()
    const maxStackOf = (itemId: string) => itemDefs().get(itemId)?.stack ?? 10
    const itemNameOf = (itemId: string) => tr(itemDefs().get(itemId)?.name ?? itemId)

    const despawnVisual = (recordId: string) => {
      for (const e of [...api.entities.query('balloon')]) {
        if (e.balloon?.recordId === recordId) api.entities.despawn(e)
      }
    }

    const spawnVisual = (rec: BalloonRewardRecord, def: BalloonRewardDef | undefined) => {
      const dir: 1 | -1 = state.seq % 2 === 0 ? 1 : -1
      const { startInset, laneMargin, laneSpread } = cfg.flight
      const x = dir === 1 ? startInset : Math.max(startInset, api.world.sizeX - 1 - startInset)
      const lane = ((state.seq * 7) % (laneSpread * 2 + 1)) - laneSpread
      const zPos = Math.max(laneMargin, Math.min(api.world.sizeZ - 1 - laneMargin, Math.floor(api.placement.sizeZ * 0.5) + lane))
      const baseY = api.world.ground + cfg.altitude
      api.entities.spawn({
        name: tr(def?.title ?? 'Воздушный подарок'),
        transform: { x, y: baseY, z: zPos, rotY: 0 },
        model: { shape: 'voxel', ref: cfg.model, size: [1, cfg.height, 1], color: def?.color ?? '#e6645a', anchor: 'bottom' },
        balloon: { recordId: rec.id, dir, baseY, phase: state.seq * 1.1, speed: cfg.speed },
      })
    }

    const spawnBalloon = (): BalloonRewardRecord | null => {
      // in a room `api.world` is the room's own small world: a balloon flies over the island only
      if (api.interiors.current) return null
      const defs = rewardsReg.all()
      const rec = scheduleBalloon(state, defs, api.time.dayIndex)
      if (!rec) return null
      const def = rewardsReg.get(rec.rewardId)
      spawnVisual(rec, def)
      version.value++
      api.events.emit('balloons:spawned', { id: rec.id, rewardId: rec.rewardId })
      api.ui.toast(tr('Над островом летит воздушный шарик с подарком — собьёте его из рогатки?'), { icon: '🎈' })
      return rec
    }

    const missBalloon = (recordId: string): boolean => {
      despawnVisual(recordId)
      if (!markBalloonMissed(state, recordId)) return false
      const rec = state.records[recordId]!
      version.value++
      api.events.emit('balloons:missed', { id: rec.id, rewardId: rec.rewardId })
      return true
    }

    const claim = (actor: Entity, recordId: string): ClaimResult => {
      const res = claimBalloonReward(state, recordId, api.time.dayIndex, (itemId, count) => {
        const inv = inventory().of(actor)
        if (!canFitInInventory(inv, itemId, count, maxStackOf(itemId))) return false
        const left = inventory().add(actor, itemId, count, { quiet: true })
        return left === 0
      })
      if (res.ok) {
        despawnVisual(recordId)
        version.value++
        api.audio.play('ui:pop')
        api.events.emit('balloons:claimed', {
          id: res.record.id,
          rewardId: res.record.rewardId,
          itemId: res.record.itemId,
          count: res.record.count,
        })
        void api.ui.itemIcon(res.record.itemId).then((icon) => {
          api.ui.toast(tr('Подарок: {itemId} ×{count}', { itemId: itemNameOf(res.record.itemId), count: res.record.count }), { icon })
        })
      } else if (res.reason === 'inventory_full') {
        api.ui.toast(tr('Карманы полны — подарок остался в бюро находок'))
      }
      return res
    }

    api.services.provide('balloons:service', {
      state: () => state,
      recoverable: () => recoverableBalloons(state),
      spawn: spawnBalloon,
      miss: missBalloon,
      claim,
      version,
    })

    /** The day's balloon is still to come: the day started while the player was away from the island. */
    let morningDue = false
    api.save.register<BalloonState & { morningDue?: boolean }>({
      version: 2,
      save: () => (morningDue ? { ...state, morningDue } : state),
      load: (data) => {
        state = loadBalloonState(data)
        morningDue = !!data?.morningDue
        version.value++
      },
      // version 1 had no `morningDue`
      migrations: { 1: (d) => d },
    })

    api.events.on('session:started', () => {
      if (!api.save.hasData) {
        state = freshBalloonState()
        version.value++
      }
    })

    // Live day changes spawn a fresh surprise balloon; catch-up days do not spam live entities.
    // Once per date (`claim`: moving the calendar back and forth sends no second one), and over the island:
    // a day that starts while the player is in a room sends its balloon when they are back.
    const morning = () => {
      morningDue = !!api.interiors.current
      if (morningDue || state.lastSpawnDay === api.time.dayIndex) return
      if (api.time.claim(`balloons:day:${api.time.dayIndex}`)) spawnBalloon()
    }
    api.events.on('time:day', ({ catchUp }) => {
      if (catchUp || !cfg.enabled || api.testing) return
      morning()
    })
    api.events.on('interior:changed', ({ id }) => id === null && morningDue && morning())

    // Drift live visual balloons across the island; despawning transitions them to `'missed'` (recoverable).
    // A missed balloon is despawned mid-loop, so walk a snapshot (same order as the query's own iterator).
    const flying = api.entities.query('balloon', 'transform')
    const drifting: Entity[] = []
    api.systems.add({
      id: 'drift',
      phase: 'update',
      run: ({ dt, time }) => {
        // away from the island they wait where they are: the world's edge here is not the island's
        if (api.interiors.current) return
        drifting.length = 0
        for (const e of flying) drifting.push(e)
        for (let i = 0; i < drifting.length; i++) {
          const e = drifting[i]!
          const b = e.balloon!
          const t = e.transform!
          t.x += b.dir * b.speed * dt
          t.y = b.baseY + Math.sin(time * cfg.flight.bobSpeed + b.phase) * cfg.flight.bobHeight
          if (t.x < cfg.flight.exitInset || t.x > api.world.sizeX - 1 - cfg.flight.exitInset) missBalloon(b.recordId)
        }
      },
    })

    api.registry('interactions').register({
      id: 'balloons:pop',
      entity: 'balloon',
      priority: 65,
      label: tr('Лопнуть шарик'),
      anim: 'none',
      run: ({ actor, target }) => {
        const b = target?.balloon
        if (!b) return false
        const res = claim(actor, b.recordId)
        if (!res.ok && res.reason === 'inventory_full') {
          // Do not lose the reward: move it to the recovery surface while clearing the visual entity.
          missBalloon(b.recordId)
        }
      },
    })

    // --- the slingshot -------------------------------------------------------------------------
    const balloons = api.entities.query('balloon', 'transform')
    const pebbles = api.entities.query('pebble', 'transform')
    /** Balloons a pebble is already on its way to (one is enough). */
    const aimed = new Set<string>()
    /** The balloon in range nearest to the actor, not shot at yet. */
    const aim = (actor: Entity): Entity | undefined => {
      const t = actor.transform
      if (!t || api.interiors.current) return undefined
      let best: Entity | undefined
      let bestD = cfg.range
      for (const e of balloons) {
        if (aimed.has(e.balloon!.recordId)) continue
        const d = Math.hypot(e.transform!.x - t.x, e.transform!.z - t.z)
        if (d <= bestD) {
          bestD = d
          best = e
        }
      }
      return best
    }
    const pop = (actor: Entity, target: Entity) => {
      const b = target.balloon!
      const t = target.transform!
      api.fx.burst('balloons:pop', { x: t.x, y: t.y + cfg.height * cfg.aimAt, z: t.z })
      api.audio.play('balloons:pop', { at: { x: t.x, z: t.z } })
      const res = claim(actor, b.recordId)
      // do not lose the reward: it waits in the recovery window
      if (!res.ok) missBalloon(b.recordId)
    }
    /** Who shot each pebble (by the balloon it flies at). */
    const shooters = new Map<string, Entity>()
    api.systems.add({
      id: 'pebbles',
      phase: 'update',
      run: ({ dt }) => {
        if (!pebbles.size) return
        for (const p of [...pebbles]) {
          const id = p.pebble!.recordId
          let target: Entity | undefined
          for (const e of balloons) if (e.balloon!.recordId === id) target = e
          if (!target) {
            aimed.delete(id)
            shooters.delete(id)
            api.entities.despawn(p)
            continue
          }
          const pt = p.transform!
          const bt = target.transform!
          const dx = bt.x - pt.x
          const dy = bt.y + cfg.height * cfg.aimAt - pt.y
          const dz = bt.z - pt.z
          const d = Math.hypot(dx, dy, dz)
          const step = cfg.pebbleSpeed * dt
          if (d <= Math.max(step, cfg.hitRadius)) {
            const actor = shooters.get(id) ?? playerEntity()
            aimed.delete(id)
            shooters.delete(id)
            api.entities.despawn(p)
            if (actor) pop(actor, target)
            continue
          }
          pt.x += (dx / d) * step
          pt.y += (dy / d) * step
          pt.z += (dz / d) * step
        }
      },
    })
    /** A pebble that was saved without its component (by an older version) and hung in the air ever since. */
    const isStray = ({ model }: Entity) => model?.shape === 'box' && model.color === PEBBLE.color && model.size.every((n, i) => n === PEBBLE.size[i])
    // pebbles are not kept: whatever was in the air when the island was saved is gone
    api.events.on('session:started', () => {
      aimed.clear()
      shooters.clear()
      for (const p of [...pebbles]) api.entities.despawn(p)
      for (const e of [...api.entities.query('model', 'transform')]) if (isStray(e)) api.entities.despawn(e)
    })
    const interactions = api.registry('interactions')
    interactions.register({
      id: 'balloons:shoot',
      tool: '#balloons:slingshots',
      priority: 70,
      inPlace: true,
      anim: 'swing',
      label: tr('Выстрелить по шарику'),
      when: (ctx) => !!aim(ctx.actor),
      run: (ctx) => {
        const target = aim(ctx.actor)
        const t = ctx.actor.transform
        if (!target || !t) return false
        const bt = target.transform!
        t.rotY = Math.atan2(bt.x - t.x, bt.z - t.z)
        const id = target.balloon!.recordId
        aimed.add(id)
        shooters.set(id, ctx.actor)
        api.entities.spawn({
          name: tr('Камешек'),
          transform: { x: t.x + Math.sin(t.rotY) * 0.3, y: t.y + 1.2, z: t.z + Math.cos(t.rotY) * 0.3, rotY: 0 },
          model: { shape: 'box', size: [...PEBBLE.size], color: PEBBLE.color, anchor: 'center' },
          pebble: { recordId: id },
        })
        api.audio.play('balloons:shoot')
      },
    })
    let lastNote = 0
    interactions.register({
      id: 'balloons:no_balloon',
      tool: '#balloons:slingshots',
      priority: -10,
      idle: true,
      label: tr('Шариков рядом нет'),
      sound: 'core:swing',
      run: () => {
        const now = performance.now() / 1000
        if (now - lastNote < cfg.noteCooldown) return
        lastNote = now
        api.ui.toast(balloons.size ? tr('Шарик далеко: подойдите поближе.') : tr('Шариков сейчас нет: они пролетают над островом раз в день.'))
      },
    })

    api.findRegistry('daily:sections')?.register({
      id: 'balloons:missed',
      order: 55,
      line: () => {
        const missed = recoverableBalloons(state)
        if (!missed.length) return null
        return {
          icon: '🎈',
          text: tr('Пропущенных подарков с шариков: {length} — заберите их в телефоне («{APP_NAME}»).', { length: missed.length, APP_NAME: tr(APP_NAME) }),
          today: true,
        }
      },
    })

    // missed gifts are collected from the phone (keyboard, gamepad and touch alike); shown only while some wait
    api.findRegistry('phone:apps')?.register({
      id: 'balloons:missed',
      name: APP_NAME,
      icon: '🎈',
      color: '#ffd6e0',
      order: 1, // first: it is there only while something waits
      window: 'balloons:recovery',
      waiting: () => (version.value, recoverableBalloons(state).length),
    })

    api.ui.window({
      id: 'balloons:recovery',
      title: tr('Воздушные подарки'),
      component: () => (
        <RecoveryWindow
          api={api}
          version={version}
          recoverable={() => recoverableBalloons(state)}
          rewardTitle={(id) => rewardsReg.get(id)?.title ?? id}
          itemName={itemNameOf}
          onClaim={(recordId) => {
            const pl = playerEntity()
            if (pl) claim(pl, recordId)
          }}
        />
      ),
    })

    api.commands.register({
      name: 'balloon',
      description: tr('Воздушные шарики: balloon [spawn | list | recover]'),
      usage: '[spawn | list | recover]',
      run: ([sub]) => {
        if (sub === 'spawn') {
          const rec = spawnBalloon()
          return rec ? tr('запущен шарик {id} ({itemId} ×{count})', { id: rec.id, itemId: rec.itemId, count: rec.count }) : tr('нет наград')
        }
        if (sub === 'recover') {
          api.ui.open('balloons:recovery')
          return tr('пропущенных: {length}', { length: recoverableBalloons(state).length })
        }
        const missed = recoverableBalloons(state)
        const all = Object.values(state.records)
        return tr('всего: {length} · к получению: {length2}', { length: all.length, length2: missed.length })
      },
    })
  },
})

function RecoveryWindow({
  version,
  recoverable,
  rewardTitle,
  itemName,
  onClaim,
}: {
  api: PluginApi
  version: ReadonlySignal<number>
  recoverable: () => BalloonRewardRecord[]
  rewardTitle: (rewardId: string) => string
  itemName: (itemId: string) => string
  onClaim: (recordId: string) => void
}) {
  void version.value
  const list = recoverable()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: 'min(420px, 86vw)' }}>
      {list.length === 0 ? (
        <div style={{ fontSize: '14px', color: 'var(--ui-text-soft)' }}>{tr('Все подарки с воздушных шариков уже получены.')}</div>
      ) : (
        list.map((rec) => (
          <div
            key={rec.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              padding: '8px 10px',
              borderRadius: '10px',
              background: 'var(--ui-surface-soft, rgba(255,255,255,0.06))',
            }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: '14px' }}>🎈 {rewardTitle(rec.rewardId)}</div>
              <div style={{ fontSize: '12px', color: 'var(--ui-text-soft)' }}>
                {itemName(rec.itemId)} ×{rec.count}
              </div>
            </div>
            <ui.Button onClick={() => onClaim(rec.id)}>{tr('Забрать')}</ui.Button>
          </div>
        ))
      )}
    </div>
  )
}
