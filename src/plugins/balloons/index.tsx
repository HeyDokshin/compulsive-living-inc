/**
 * Floating surprise balloons (HEY-53):
 * - Periodically drifts a surprise balloon across the island during live play.
 * - Visual balloon lifetime is separate from island-scoped reward state:
 *   if a balloon drifts off the island or the player reloads mid-flight, its reward
 *   becomes `'missed'` (recoverable) rather than lost or claimed.
 * - Claiming (either by popping a live balloon or via the recovery window) checks full
 *   inventory capacity before delivery and only marks the reward `'claimed'` after delivery.
 */
import { definePlugin, signal, ui, z, type Entity, type PluginApi, type ReadonlySignal } from '@sdk'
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
})

export default definePlugin({
  id: 'balloons',
  version: '0.1.0',
  description: 'Воздушные шарики с подарками и восстановление пропущенных наград',
  dependsOn: ['items'],
  optionalDependsOn: ['daily'],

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

    const inventory = () => api.services.get('items:inventory')
    const itemDefs = () => api.registry('items')
    const playerEntity = () => [...api.entities.world.with('player', 'transform')][0]
    const maxStackOf = (itemId: string) => itemDefs().get(itemId)?.stack ?? 10
    const itemNameOf = (itemId: string) => itemDefs().get(itemId)?.name ?? itemId

    const despawnVisual = (recordId: string) => {
      for (const e of [...api.entities.world.with('balloon')]) {
        if (e.balloon?.recordId === recordId) api.entities.despawn(e)
      }
    }

    const spawnVisual = (rec: BalloonRewardRecord, def: BalloonRewardDef | undefined) => {
      const dir: 1 | -1 = state.seq % 2 === 0 ? 1 : -1
      const x = dir === 1 ? 2 : Math.max(2, api.world.sizeX - 3)
      const zPos = Math.max(4, Math.min(api.world.sizeZ - 5, Math.floor(api.world.sizeZ * 0.5) + ((state.seq * 7) % 11) - 5))
      const baseY = api.world.ground + cfg.altitude
      api.entities.spawn({
        name: def?.title ?? 'Воздушный подарок',
        transform: { x, y: baseY, z: zPos, rotY: 0 },
        model: { shape: 'box', size: [0.95, 1.15, 0.95], color: def?.color ?? '#e6645a', anchor: 'center' },
        balloon: { recordId: rec.id, dir, baseY, phase: state.seq * 1.1, speed: cfg.speed },
      })
    }

    const spawnBalloon = (): BalloonRewardRecord | null => {
      const defs = rewardsReg.all()
      const rec = scheduleBalloon(state, defs, api.time.dayIndex)
      if (!rec) return null
      const def = rewardsReg.get(rec.rewardId)
      spawnVisual(rec, def)
      version.value++
      api.events.emit('balloons:spawned', { id: rec.id, rewardId: rec.rewardId })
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
          api.ui.toast(`Подарок: ${itemNameOf(res.record.itemId)} ×${res.record.count}`, { icon })
        })
      } else if (res.reason === 'inventory_full') {
        api.ui.toast('Карманы полны — подарок остался в бюро находок')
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

    api.save.register<BalloonState>({
      version: 1,
      save: () => state,
      load: (data) => {
        state = loadBalloonState(data)
        version.value++
      },
    })

    api.events.on('session:started', () => {
      if (!api.save.hasData) {
        state = freshBalloonState()
        version.value++
      }
    })

    // Live day changes spawn a fresh surprise balloon; catch-up days do not spam live entities.
    api.events.on('time:day', ({ catchUp }) => {
      if (catchUp || !cfg.enabled || api.testing) return
      if (state.lastSpawnDay !== api.time.dayIndex) spawnBalloon()
    })

    // Drift live visual balloons across the island; despawning transitions them to `'missed'` (recoverable).
    api.systems.add({
      id: 'drift',
      phase: 'update',
      run: ({ dt, time }) => {
        for (const e of [...api.entities.world.with('balloon', 'transform')]) {
          const b = e.balloon!
          const t = e.transform!
          t.x += b.dir * b.speed * dt
          t.y = b.baseY + Math.sin(time * 2.1 + b.phase) * 0.3
          if (t.x < 1 || t.x > api.world.sizeX - 2) missBalloon(b.recordId)
        }
      },
    })

    api.registry('interactions').register({
      id: 'balloons:pop',
      entity: 'balloon',
      priority: 65,
      label: 'Лопнуть шарик',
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

    try {
      api.registry('daily:sections').register({
        id: 'balloons:missed',
        order: 55,
        line: () => {
          const missed = recoverableBalloons(state)
          if (!missed.length) return null
          return { icon: '🎈', text: `Пропущенных подарков с шариков: ${missed.length} (команда: balloon recover).` }
        },
      })
    } catch {
      // daily plugin not installed
    }

    api.ui.window({
      id: 'balloons:recovery',
      title: 'Воздушные подарки',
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
      description: 'Воздушные шарики: balloon [spawn | list | recover]',
      usage: '[spawn | list | recover]',
      run: ([sub]) => {
        if (sub === 'spawn') {
          const rec = spawnBalloon()
          return rec ? `запущен шарик ${rec.id} (${rec.itemId} ×${rec.count})` : 'нет наград'
        }
        if (sub === 'recover') {
          api.ui.open('balloons:recovery')
          return `пропущенных: ${recoverableBalloons(state).length}`
        }
        const missed = recoverableBalloons(state)
        const all = Object.values(state.records)
        return `всего: ${all.length} · к получению: ${missed.length}`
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
        <div style={{ fontSize: '14px', color: 'var(--ui-text-soft)' }}>Все подарки с воздушных шариков уже получены.</div>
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
            <ui.Button onClick={() => onClaim(rec.id)}>Забрать</ui.Button>
          </div>
        ))
      )}
    </div>
  )
}
