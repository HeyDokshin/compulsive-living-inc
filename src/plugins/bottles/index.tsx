/**
 * Shore recipe bottles (HEY-59):
 * - Washes up recipe bottles along the island shore during live play.
 * - Unopened bottles persist across reloads; missed bottles remain recoverable via the
 *   `bottles:recovery` window (including across reloads).
 * - Uses `crafting:book`'s `knows`, `learn`, and `cardOf` so unique recipes are never
 *   duplicated in known recipes or inventory, while leaving ordinary shop cards and
 *   workbench learning untouched.
 */
import { definePlugin, signal, ui, z, type Entity, type PluginApi, type ReadonlySignal, registerStrings, t } from '@sdk'
import {
  BottlePoolEntrySchema,
  freshBottleState,
  loadBottleState,
  markBottleMissed,
  openBottle,
  recoverableBottles,
  shoreBottles,
  washUpBottle,
  type BottlePoolEntry,
  type BottleRecord,
  type BottleState,
  type OpenBottleResult,
} from './state'
import english from './bottles.en.json'

// English under the Russian text: who sends a bottle and what the note says
registerStrings('en', english)

export interface BottleService {
  state(): BottleState
  shore(): BottleRecord[]
  recoverable(): BottleRecord[]
  washUp(): BottleRecord | null
  miss(recipeId: string): boolean
  open(actor: Entity, recipeId: string): OpenBottleResult
  readonly version: ReadonlySignal<number>
}

declare module '@sdk' {
  interface Registries {
    'bottles:recipes': BottlePoolEntry
  }
  interface Components {
    recipeBottle?: { recipeId: string }
  }
  interface Services {
    'bottles:service': BottleService
  }
  interface GameEvents {
    'bottles:washed_up': { recipeId: string; entryId: string; x: number; z: number }
    'bottles:opened': { recipeId: string; learned: boolean }
  }
}

const Config = z.object({
  enabled: z.boolean().default(true),
})

/** The phone app where missed bottles wait (also named in the morning note). */
const APP_NAME = 'Бутылки с берега'

export default definePlugin({
  id: 'bottles',
  version: '0.1.0',
  description: 'Бутылки с рецептами на берегу и восстановление пропущенных бутылок',
  dependsOn: ['items', 'crafting'],
  optionalDependsOn: ['daily', 'phone'],

  setup(api) {
    const cfg = api.config.define(Config)
    const poolReg = api.createRegistry<BottlePoolEntry>('bottles:recipes', BottlePoolEntrySchema)
    const version = signal(0)
    let state: BottleState = freshBottleState()

    api.components.define('recipeBottle', z.object({ recipeId: z.string() }))

    const book = () => api.services.get('crafting:book')
    const inventory = () => api.services.get('items:inventory')
    const playerEntity = () => api.entities.player()

    const surfaceY = (x: number, zPos: number): number => {
      for (let y = api.world.height - 1; y >= 0; y--) {
        if (api.world.getBlock(x, y, zPos) !== api.world.AIR) return y
      }
      return api.world.ground
    }

    const findShoreSpot = (seedOffset: number): { x: number; z: number } => {
      const blocks = api.registry('blocks')
      const candidates: Array<{ x: number; z: number }> = []
      for (let x = 3; x < api.world.sizeX - 3; x += 2) {
        for (let zPos = 3; zPos < api.world.sizeZ - 3; zPos += 2) {
          const y = surfaceY(x, zPos)
          const b = api.world.getBlock(x, y, zPos)
          if (blocks.isTagged(b, '#core:beach')) candidates.push({ x, z: zPos })
        }
      }
      if (candidates.length) return candidates[Math.abs(seedOffset) % candidates.length]!
      return { x: Math.max(3, Math.floor(api.world.sizeX * 0.25)), z: Math.max(3, api.world.sizeZ - 5) }
    }

    const despawnVisual = (recipeId: string) => {
      for (const e of [...api.entities.query('recipeBottle')]) {
        if (e.recipeBottle?.recipeId === recipeId) api.entities.despawn(e)
      }
    }

    /** Bottles are put on the shore once the player is back on the island (in a room the world is the room's). */
    let shoreDue = false
    const syncShoreVisuals = () => {
      shoreDue = !!api.interiors.current
      if (shoreDue) return
      const active = new Map(shoreBottles(state).map((r) => [r.recipeId, r]))
      const present = new Set<string>()
      for (const e of [...api.entities.query('recipeBottle')]) {
        const id = e.recipeBottle!.recipeId
        if (!active.has(id)) api.entities.despawn(e)
        else present.add(id)
      }
      for (const rec of active.values()) {
        if (present.has(rec.recipeId)) continue
        const y = surfaceY(rec.x, rec.z)
        api.entities.spawn({
          name: t('Бутылка с рецептом'),
          transform: { x: rec.x + 0.5, y: y + 1.05, z: rec.z + 0.5, rotY: 0.4 },
          model: { shape: 'box', size: [0.24, 0.44, 0.24], color: '#7cc6b8', anchor: 'bottom' },
          recipeBottle: { recipeId: rec.recipeId },
        })
      }
    }

    const washUp = (): BottleRecord | null => {
      if (api.interiors.current) return null
      const spot = findShoreSpot(api.time.dayIndex + Object.keys(state.records).length * 7)
      const rec = washUpBottle(state, poolReg.all(), (id) => book().knows(id), spot, api.time.dayIndex)
      // (yesterday's is off the shore now, also when there is no new one)
      syncShoreVisuals()
      version.value++
      if (!rec) return null
      api.events.emit('bottles:washed_up', { recipeId: rec.recipeId, entryId: rec.entryId, x: rec.x, z: rec.z })
      return rec
    }

    const miss = (recipeId: string): boolean => {
      despawnVisual(recipeId)
      if (!markBottleMissed(state, recipeId)) return false
      version.value++
      return true
    }

    const open = (actor: Entity, recipeId: string): OpenBottleResult => {
      const res = openBottle(state, recipeId, api.time.dayIndex, book(), {
        count: (itemId) => inventory().count(actor, itemId),
      })
      if (res.ok) {
        despawnVisual(recipeId)
        version.value++
        api.audio.play('ui:pop')
        const entry = poolReg.all().find((e) => e.recipeId === recipeId)
        api.ui.notify(entry ? `${t(entry.sender)}: «${t(entry.note)}»` : t('Выучен рецепт из бутылки!'), { icon: '🍾' })
        api.events.emit('bottles:opened', { recipeId, learned: true })
      } else if (res.reason === 'already_known') {
        despawnVisual(recipeId)
        version.value++
        api.ui.toast(t('Этот рецепт уже известен — дубликат не добавлен.'))
        api.events.emit('bottles:opened', { recipeId, learned: false })
      }
      return res
    }

    api.services.provide('bottles:service', {
      state: () => state,
      shore: () => shoreBottles(state),
      recoverable: () => recoverableBottles(state),
      washUp,
      miss,
      open,
      version,
    })

    /** The day's bottle is still to come: the day started while the player was away from the island. */
    let morningDue = false
    api.save.register<BottleState & { morningDue?: boolean }>({
      version: 2,
      save: () => (morningDue ? { ...state, morningDue } : state),
      load: (data) => {
        state = loadBottleState(data)
        morningDue = !!data?.morningDue
        version.value++
      },
      // version 1 had no `morningDue`
      migrations: { 1: (d) => d },
    })

    api.events.on('session:started', () => {
      if (!api.save.hasData) {
        state = freshBottleState()
        version.value++
      }
      syncShoreVisuals()
    })

    // Once per date (`claim`: moving the calendar back and forth washes up no second one), and on the island:
    // a day that starts while the player is in a room brings its bottle when they are back.
    const morning = () => {
      morningDue = !!api.interiors.current
      if (morningDue || state.lastSpawnDay === api.time.dayIndex) return
      if (api.time.claim(`bottles:day:${api.time.dayIndex}`)) washUp()
    }
    api.events.on('time:day', ({ catchUp }) => {
      if (catchUp || !cfg.enabled || api.testing) return
      morning()
    })
    api.events.on('interior:changed', ({ id }) => {
      if (id !== null) return
      if (shoreDue) syncShoreVisuals()
      if (morningDue) morning()
    })

    api.registry('interactions').register({
      id: 'bottles:open',
      entity: 'recipeBottle',
      priority: 65,
      label: t('Открыть бутылку'),
      anim: 'none',
      run: ({ actor, target }) => {
        const recipeId = target?.recipeBottle?.recipeId
        if (!recipeId) return false
        open(actor, recipeId)
      },
    })

    api.findRegistry('daily:sections')?.register({
      id: 'bottles:today',
      order: 56,
      line: () => {
        const missed = recoverableBottles(state).length
        const onShore = shoreBottles(state).length
        if (!missed && !onShore) return null
        if (missed)
          return {
            icon: '🍾',
            text: t('Пропущенных бутылок с рецептами: {missed} — откройте их в телефоне («{APP_NAME}»).', { missed, APP_NAME: t(APP_NAME) }),
            today: true,
          }
        return { icon: '🍾', text: t('На берегу ждёт бутылка с рецептом.'), today: true }
      },
    })

    // missed bottles are opened from the phone (keyboard, gamepad and touch alike); shown only while some wait
    api.findRegistry('phone:apps')?.register({
      id: 'bottles:missed',
      name: APP_NAME,
      icon: '🍾',
      color: '#cde9f2',
      order: 2, // first: it is there only while something waits
      window: 'bottles:recovery',
      waiting: () => (version.value, recoverableBottles(state).length),
    })

    api.ui.window({
      id: 'bottles:recovery',
      title: t('Бутылки с берега'),
      component: () => (
        <RecoveryWindow
          api={api}
          version={version}
          recoverable={() => recoverableBottles(state)}
          entryFor={(recipeId) => poolReg.all().find((e) => e.recipeId === recipeId)}
          onOpen={(recipeId) => {
            const pl = playerEntity()
            if (pl) open(pl, recipeId)
          }}
        />
      ),
    })

    api.commands.register({
      name: 'bottle',
      description: t('Бутылки с рецептами: bottle [spawn | list | recover]'),
      usage: '[spawn | list | recover]',
      run: ([sub]) => {
        if (sub === 'spawn') {
          const rec = washUp()
          return rec ? t('на берегу бутылка: {recipeId}', { recipeId: rec.recipeId }) : t('все рецепты из бутылок уже известны')
        }
        if (sub === 'recover') {
          api.ui.open('bottles:recovery')
          return t('пропущенных: {length}', { length: recoverableBottles(state).length })
        }
        return t('на берегу: {length} · к восстановлению: {length2}', { length: shoreBottles(state).length, length2: recoverableBottles(state).length })
      },
    })
  },
})

function RecoveryWindow({
  version,
  recoverable,
  entryFor,
  onOpen,
}: {
  api: PluginApi
  version: ReadonlySignal<number>
  recoverable: () => BottleRecord[]
  entryFor: (recipeId: string) => BottlePoolEntry | undefined
  onOpen: (recipeId: string) => void
}) {
  void version.value
  const list = recoverable()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: 'min(420px, 86vw)' }}>
      {list.length === 0 ? (
        <div style={{ fontSize: '14px', color: 'var(--ui-text-soft)' }}>{t('Все бутылки с берега уже открыты.')}</div>
      ) : (
        list.map((rec) => {
          const entry = entryFor(rec.recipeId)
          return (
            <div
              key={rec.recipeId}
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
                <div style={{ fontWeight: 700, fontSize: '14px' }}>🍾 {t(entry?.sender ?? 'Послание с берега')}</div>
                <div style={{ fontSize: '12px', color: 'var(--ui-text-soft)' }}>{entry?.note ?? rec.recipeId}</div>
              </div>
              <ui.Button onClick={() => onOpen(rec.recipeId)}>{t('Открыть')}</ui.Button>
            </div>
          )
        })
      )}
    </div>
  )
}
