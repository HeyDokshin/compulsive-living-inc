/**
 * Buried treasure locations (HEY-56):
 * - Stable location IDs placed deterministically on the island.
 * - Discovery state is persisted in an island-scoped save slot, independent of shovel hole
 *   records (`tools:holes`) so refilling or revisiting a dug tile never resets discovery.
 * - Switching to another island loads that island's own save state, keeping discoveries isolated.
 * - Does not alter general shovel behavior: registers a targeted interaction on `treasureSpot` markers.
 */
import { definePlugin, signal, z, type ReadonlySignal } from '@sdk'
import {
  TreasureLocationSchema,
  discoverTreasure,
  freshTreasureState,
  isTreasureDiscovered,
  loadTreasureState,
  resolveLocationCoords,
  undiscoveredLocations,
  type DiscoverResult,
  type TreasureLocationDef,
  type TreasureState,
} from './state'

export interface TreasureService {
  locations(): TreasureLocationDef[]
  state(): TreasureState
  isDiscovered(locationId: string): boolean
  coordsOf(locationId: string): { x: number; z: number } | null
  discover(locationId: string): DiscoverResult | null
  readonly version: ReadonlySignal<number>
}

declare module '@sdk' {
  interface Registries {
    'treasure:locations': TreasureLocationDef
  }
  interface Components {
    treasureSpot?: { locationId: string }
  }
  interface Services {
    'treasure:service': TreasureService
  }
  interface GameEvents {
    'treasure:discovered': { locationId: string; x: number; z: number; itemId: string; count: number; bells: number }
  }
}

export default definePlugin({
  id: 'treasure',
  version: '0.1.0',
  description: 'Зарытые клады с устойчивым сохранением находок на острове',
  dependsOn: ['items', 'tools'],
  optionalDependsOn: ['economy', 'daily'],

  setup(api) {
    const locationsReg = api.createRegistry<TreasureLocationDef>('treasure:locations', TreasureLocationSchema)
    const version = signal(0)
    let state: TreasureState = freshTreasureState()

    api.components.define('treasureSpot', z.object({ locationId: z.string() }))

    const items = () => api.services.get('items:inventory')
    const coordsOf = (def: TreasureLocationDef) => resolveLocationCoords(def, api.world.sizeX, api.world.sizeZ)

    const surfaceY = (x: number, zPos: number): number => {
      for (let y = api.world.height - 1; y >= 0; y--) {
        if (api.world.getBlock(x, y, zPos) !== api.world.AIR) return y
      }
      return api.world.ground
    }

    const syncMarkers = () => {
      // Remove any stale markers (discovered or obsolete).
      const existing = new Map<string, boolean>()
      for (const e of [...api.entities.world.with('treasureSpot')]) {
        const id = e.treasureSpot!.locationId
        if (isTreasureDiscovered(state, id) || !locationsReg.has(id)) {
          api.entities.despawn(e)
        } else {
          existing.set(id, true)
        }
      }
      // Spawn markers for undiscovered locations.
      for (const def of undiscoveredLocations(state, locationsReg.all())) {
        if (existing.has(def.id)) continue
        const { x, z: zPos } = coordsOf(def)
        const y = surfaceY(x, zPos)
        api.entities.spawn({
          name: def.title,
          transform: { x: x + 0.5, y: y + 1.02, z: zPos + 0.5, rotY: 0 },
          model: { shape: 'box', size: [0.38, 0.08, 0.38], color: '#d8a648', anchor: 'bottom' },
          treasureSpot: { locationId: def.id },
        })
      }
    }

    const despawnMarker = (locationId: string) => {
      for (const e of [...api.entities.world.with('treasureSpot')]) {
        if (e.treasureSpot?.locationId === locationId) api.entities.despawn(e)
      }
    }

    const discover = (locationId: string, spawnAt?: { x: number; y: number; z: number }): DiscoverResult | null => {
      const def = locationsReg.get(locationId)
      if (!def) return null
      const coords = coordsOf(def)
      const res = discoverTreasure(state, def, coords, api.time.dayIndex)
      if (!res.discovered) return res
      despawnMarker(def.id)
      const dropX = spawnAt ? spawnAt.x + 0.5 : coords.x + 0.5
      const dropY = spawnAt ? spawnAt.y + 1 : surfaceY(coords.x, coords.z) + 1
      const dropZ = spawnAt ? spawnAt.z + 0.5 : coords.z + 0.5
      items().spawnDrop(res.reward.itemId, res.reward.count, dropX, dropY, dropZ)
      if (res.reward.bells > 0 && api.services.has('economy:wallet')) {
        api.services.get('economy:wallet').add(res.reward.bells)
        api.audio.play('economy:coins')
      }
      api.fx.burst('core:sparkle', { x: dropX, y: dropY + 0.4, z: dropZ })
      api.ui.toast(`Найден клад: ${def.title}!`)
      version.value++
      api.events.emit('treasure:discovered', {
        locationId: def.id,
        x: coords.x,
        z: coords.z,
        itemId: res.reward.itemId,
        count: res.reward.count,
        bells: res.reward.bells,
      })
      return res
    }

    api.services.provide('treasure:service', {
      locations: () => locationsReg.all(),
      state: () => state,
      isDiscovered: (id) => isTreasureDiscovered(state, id),
      coordsOf: (id) => {
        const def = locationsReg.get(id)
        return def ? coordsOf(def) : null
      },
      discover: (id) => discover(id),
      version,
    })

    api.save.register<TreasureState>({
      version: 1,
      save: () => state,
      load: (data) => {
        state = loadTreasureState(data)
        version.value++
      },
    })

    api.events.on('session:started', () => {
      if (!api.save.hasData) {
        state = freshTreasureState()
        version.value++
      }
      syncMarkers()
    })

    api.registry('interactions').register({
      id: 'treasure:dig',
      tool: '#core:big_shovels',
      entity: 'treasureSpot',
      priority: 65,
      label: 'Выкопать клад',
      sound: 'core:dig',
      particles: 'core:clods',
      particleColor: 'block',
      run: (ctx) => {
        const locId = ctx.target?.treasureSpot?.locationId
        if (!locId) return false
        discover(locId, { x: ctx.x, y: ctx.y, z: ctx.z })
      },
    })

    try {
      api.registry('daily:sections').register({
        id: 'treasure:today',
        order: 35,
        line: () => {
          const left = undiscoveredLocations(state, locationsReg.all()).length
          if (!left) return null
          return { icon: '🗺️', text: `На острове ещё спрятано кладов: ${left}.` }
        },
      })
    } catch {
      // daily plugin not installed
    }

    api.commands.register({
      name: 'treasure',
      description: 'Клады острова: treasure [list | dig <id>]',
      usage: '[list | dig <id>]',
      run: ([sub, id]) => {
        if (sub === 'dig' && id) {
          const res = discover(id)
          if (!res) return `неизвестный клад: ${id}`
          return res.discovered ? `выкопан: ${id}` : `уже найден: ${id}`
        }
        const all = locationsReg.all()
        const found = all.filter((d) => isTreasureDiscovered(state, d.id)).length
        return `найдено кладов: ${found}/${all.length}`
      },
    })
  },
})
