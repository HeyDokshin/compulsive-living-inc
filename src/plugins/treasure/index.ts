/**
 * Buried treasure locations (HEY-56):
 * - Stable location IDs placed deterministically on the island.
 * - Discovery state is persisted in an island-scoped save slot, independent of shovel hole
 *   records (`tools:holes`) so refilling or revisiting a dug tile never resets discovery.
 * - Switching to another island loads that island's own save state, keeping discoveries isolated.
 * - Does not alter general shovel behavior: registers a targeted interaction on `treasureSpot` markers.
 * - Markers are put on the island only while the player is on it: in a room `api.world` is the room's
 *   own small world. Each takes the ground nearest to its location, once, and stays there (HEY-156).
 */
import { definePlugin, registerStrings, signal, t, z, type Entity, type ReadonlySignal } from '@sdk'
import { topBlockY } from '@shared/topBlock'
import {
  TreasureConfig,
  TreasureLocationSchema,
  discoverTreasure,
  freshTreasureState,
  isTreasureDiscovered,
  loadTreasureState,
  migrateTreasureState,
  resolveLocationCoords,
  undiscoveredLocations,
  type DiscoverResult,
  type TreasureLocationDef,
  type TreasureState,
} from './state'

registerStrings('en', {
  'Найден клад: {title}!': 'Treasure found: {title}!',
  'Выкопать клад': 'Dig up the treasure',
  'На острове ещё спрятано кладов: {n}.': 'Treasures still hidden on the island: {n}.',
})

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

const Config = TreasureConfig.extend({
  /** How far from its location a marker may look for ground to stand on (cells). */
  reach: z.number().int().min(0).max(16).default(6).meta({ label: 'marker reach' }),
  /** What a marker may stand on: block ids and `#tags`. */
  ground: z.array(z.string()).default(['#core:ground']),
})

/** What marks the place: a heap of dug earth with two sticks across it. */
const MARKER: NonNullable<Entity['model']> = { shape: 'voxel', ref: 'treasure:spot', size: [0.5, 0.14, 0.5], color: '#a37a52', anchor: 'bottom' }

export default definePlugin({
  id: 'treasure',
  version: '0.1.0',
  description: 'Зарытые клады с устойчивым сохранением находок на острове',
  dependsOn: ['items', 'tools'],
  optionalDependsOn: ['economy', 'daily'],

  setup(api) {
    const cfg = api.config.define(Config)
    const locationsReg = api.createRegistry<TreasureLocationDef>('treasure:locations', TreasureLocationSchema)
    const version = signal(0)
    let state: TreasureState = freshTreasureState()

    api.components.define('treasureSpot', z.object({ locationId: z.string() }))

    const items = () => api.services.get('items:inventory')
    const onIsland = () => api.interiors.current === null
    /** Where a location's marker stands, or would (on the island only: elsewhere the world is not the island's). */
    const coordsOf = (def: TreasureLocationDef) => state.placed[def.id] ?? resolveLocationCoords(def, api.world.sizeX, api.world.sizeZ, cfg.edgeMargin)
    /** The ground nearest to a location: its own cell may be water, a path or under a building. */
    const groundFor = (def: TreasureLocationDef): { x: number; z: number } => {
      const at = resolveLocationCoords(def, api.world.sizeX, api.world.sizeZ, cfg.edgeMargin)
      const site = api.placement.find(at, { ground: cfg.ground }, 0, cfg.reach)
      return site ? { x: site.x, z: site.z } : at
    }

    /** Markers are due once the player is back on the island. */
    let markersDue = false
    const syncMarkers = () => {
      markersDue = !onIsland()
      if (markersDue) return
      // Remove any stale markers (discovered, obsolete or doubled).
      const standing = new Map<string, Entity>()
      for (const e of [...api.entities.query('treasureSpot')]) {
        const id = e.treasureSpot!.locationId
        if (isTreasureDiscovered(state, id) || !locationsReg.has(id) || standing.has(id)) api.entities.despawn(e)
        else standing.set(id, e)
      }
      // Each undiscovered location has its marker in its own cell: one standing elsewhere (put there by a
      // version that placed them while in a room) is moved.
      for (const def of undiscoveredLocations(state, locationsReg.all())) {
        const at = (state.placed[def.id] ??= groundFor(def))
        const { x, z: zPos } = at
        const old = standing.get(def.id)
        if (old?.transform && Math.floor(old.transform.x) === x && Math.floor(old.transform.z) === zPos) {
          // (an island from before the marker had a model of its own)
          if (old.model?.ref !== MARKER.ref) api.render.views.setModel(old, { ...MARKER })
          continue
        }
        if (old) api.entities.despawn(old)
        const y = topBlockY(api.world, x, zPos)
        api.entities.spawn({
          name: def.title,
          transform: { x: x + 0.5, y: y + 1.02, z: zPos + 0.5, rotY: 0 },
          model: { ...MARKER },
          treasureSpot: { locationId: def.id },
        })
      }
    }

    const despawnMarker = (locationId: string) => {
      for (const e of [...api.entities.query('treasureSpot')]) {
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
      const dropY = spawnAt ? spawnAt.y + 1 : topBlockY(api.world, coords.x, coords.z) + 1
      const dropZ = spawnAt ? spawnAt.z + 0.5 : coords.z + 0.5
      items().spawnDrop(res.reward.itemId, res.reward.count, dropX, dropY, dropZ)
      if (res.reward.bells > 0 && api.services.find('economy:wallet')) {
        api.services.find('economy:wallet')?.add(res.reward.bells)
        api.audio.play('economy:coins')
      }
      api.fx.burst('core:sparkle', { x: dropX, y: dropY + 0.4, z: dropZ })
      api.ui.toast(t('Найден клад: {title}!', { title: t(def.title) }))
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
      version: 2,
      save: () => state,
      load: (data) => {
        state = loadTreasureState(data)
        version.value++
      },
      migrations: { 1: migrateTreasureState },
    })

    api.events.on('session:started', () => {
      if (!api.save.hasData) {
        state = freshTreasureState()
        version.value++
      }
      syncMarkers()
    })
    api.events.on('interior:changed', ({ id }) => id === null && markersDue && syncMarkers())

    api.registry('interactions').register({
      id: 'treasure:dig',
      tags: ['core:digs'],
      tool: '#core:diggers',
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

    api.findRegistry('daily:sections')?.register({
      id: 'treasure:today',
      order: 35,
      line: () => {
        const left = undiscoveredLocations(state, locationsReg.all()).length
        if (!left) return null
        return { icon: 'map', text: t('На острове ещё спрятано кладов: {n}.', { n: left }) }
      },
    })

    api.commands.register({
      name: 'treasure',
      description: 'Клады острова: treasure [list | dig <id>]',
      usage: '[list | dig <id>]',
      run: ([sub, id]) => {
        if (sub === 'dig' && id) {
          if (!onIsland()) return 'клады копают на острове'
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
