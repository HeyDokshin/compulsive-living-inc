/**
 * Island generator: a plan of the whole island (outline, hills, water, landmarks, zones) → land on two levels → rivers with
 * waterfalls → ponds → bridges → beaches and soils → voxels.
 * Every step is an entry in the `worldgen` registry, so other plugins can add steps between these
 * (orders 50…400), replace one (`registry.modify(id, s => ({ ...s, run }))`) or switch it off.
 * All numbers live in config/terrain.json5 and are tunable live in the debug panel (F2): the world regenerates.
 */
import { decodeRuns, encodeRuns } from '@shared/runs'
import {
  definePlugin,
  sampleWaterFlow,
  waterCharacterSteps,
  type WaterCharacter,
  type WaterObstacle,
  type WaterFlow,
  type PluginApi,
  type SurfaceRect,
} from '@sdk'
import { Config, type Landmark, seaBedY, seaEdges, seaRing, STEPS, tileRects, type TerrainData, type WaterKind, type ZoneKind, ZONES } from './gen'
import { visualWaterLevels, waterDepths } from './waterCells'
import { generatedKinds, KINDS, kindsFromBlocks } from './waterMap'

export type { IslandPlan, Landmark, LandmarkKind, Silhouette, TerrainData, WaterKind, ZoneKind } from './gen'

export interface TerrainWater {
  /** Kind of water in a column, or null when the column has no water on top. */
  kindAt(x: number, z: number): WaterKind | null
  /** Bilinear render current at world coordinates. Gameplay water cells are unchanged. */
  flowAt?(x: number, z: number): WaterFlow
  /** Replace one source's obstacles after its geometry has been rebuilt. */
  setObstacles?(source: string, obstacles: readonly WaterObstacle[]): void
}

/** What the land of the island is by its places. */
export interface TerrainZones {
  /** The kind of place a column is in; null: in the sea, off the island, or on an island made before there were zones. */
  zoneAt(x: number, z: number): ZoneKind | null
  /** What the island is remembered by, the biggest first (none on an island made before there were zones). */
  landmarks(): readonly Landmark[]
}

/** What a save keeps of the generation: what the blocks do not tell. */
interface Saved {
  /** Kinds of water, a byte a column in runs; '' and no cells: not known. */
  kinds: string
  cells: number
  /** Numbers of `ZONES`, the same way; '': the island has no zones. */
  zones: string
  landmarks: Landmark[]
}

declare module '@sdk' {
  interface Services {
    'terrain:water': TerrainWater
    'terrain:zones': TerrainZones
  }
}

export default definePlugin({
  id: 'terrain',
  version: '0.1.0',
  description: 'Генератор острова с террасами, реками, прудами и пляжами',

  setup(api) {
    const cfg = api.config.define(Config)
    api.config.onChange(() => api.world.regenerateSoon())
    const steps = api.registry('worldgen')

    for (const { id, order, description, run } of STEPS) steps.register({ id, order, description, run: (ctx) => run(ctx, cfg) })

    // Backdrop only — nothing is generated out there: a flat sea and sea bed drawn around the world.
    let sea: ReturnType<PluginApi['render']['blockSurface']>[] = []
    const buildSea = () => {
      for (const m of sea) {
        m.removeFromParent()
        m.geometry.dispose()
      }
      sea = []
      if (!cfg.seaBackdrop || !api.world.sizeX) return
      const sx = api.world.sizeX
      const sz = api.world.sizeZ
      const round = api.engineConfig.render.terrain.style === 'round'
      const step = round ? 1 / (api.engineConfig.render.terrain.subdiv | 1) : 1
      // Match the chunk mesh along the first offshore strip. A coarser edge bends differently and opens a crack.
      const rings: SurfaceRect[] = [
        ...seaRing(sx, sz, 0, 1, step),
        ...seaRing(sx, sz, 1, 24, 1),
        ...seaRing(sx, sz, 24, 64, 2),
        ...seaRing(sx, sz, 64, 160, 4),
        ...seaRing(sx, sz, 160, 480, 16),
      ]
      const depth = api.world.sea - seaBedY(api.world.sea, cfg)
      // the island's own ground and water are sampled in the middles of fine cells: it lies that half a cell off
      const off = round ? step * 0.5 : 0
      const edge = seaEdges(sx, sz, off, step)
      // in tiles, so only the sea in the picture is drawn
      for (const [x0, z0, x1, z1, cell] of tileRects(rings, cfg.seaTile)) {
        const tile: SurfaceRect = [x0 + off, z0 + off, x1 + off, z1 + off, cell ?? 1]
        sea.push(api.render.blockSurface(cfg.blocks.sand, [tile], seaBedY(api.world.sea, cfg), { cull: true, depth, edge }))
        sea.push(api.render.blockSurface(cfg.blocks.water, [tile], api.world.sea - 0.125, { cull: true, depth, edge }))
      }
      showSea()
    }
    // Inside a room only the room is drawn: no sea around it.
    const showSea = () => {
      for (const m of sea) m.visible = !api.interiors.current
    }
    api.events.on('world:generated', buildSea)
    api.events.on('interior:changed', showSea)

    let last: TerrainData | undefined
    /** What water every column of the island holds (numbers of `KINDS`); null: not known yet. */
    let kinds: Uint8Array | null = null
    /** The zone of every column (numbers of `ZONES`); null: the island has none. */
    let zones: Uint8Array | null = null
    let landmarks: readonly Landmark[] = []
    /** How many columns across the map of zones is. */
    let across = 0
    /** No house goes up in the clearing of the old tree: one walks there for the tree. */
    const keepClear = () => {
      const open = landmarks.filter((l) => l.kind === 'old_tree')
      api.placement.keep(api.id, open.length ? (x, z) => open.some((l) => Math.hypot(x + 0.5 - l.x, z + 0.5 - l.z) < l.r) : null)
    }
    api.onDispose(() => api.placement.keep(api.id, null))
    // (before the steps of what grows and stands there, which ask for the zones)
    steps.register({
      id: 'terrain:stats',
      order: 450,
      description: 'Remember the kinds of water, the zones and the landmarks',
      run: (ctx) => {
        last = ctx.data.terrain as TerrainData | undefined
        kinds = last ? generatedKinds(last) : null
        zones = last?.plan.zones ?? null
        landmarks = last?.plan.landmarks ?? []
        across = ctx.sizeX
        keepClear()
      },
    })
    const liquids = api.registry('blocks')
    const isLiquid = (id: string) => liquids.isTagged(id, '#core:liquid')
    /** The kinds of water; of an island whose save has none they are worked out, once. The world has to be the island. */
    const known = (): Uint8Array => {
      const { sizeX, sizeZ } = api.world
      if (kinds?.length !== sizeX * sizeZ) kinds = kindsFromBlocks(waterDepths(api.world, isLiquid), sizeX, sizeZ)
      return kinds
    }
    api.save.register<Saved>({
      version: 2,
      // 2: zones and landmarks; an island from before has none
      migrations: { 1: (old) => ({ ...(old as { kinds: string; cells: number }), zones: '', landmarks: [] }) },
      save: () => ({ kinds: kinds ? encodeRuns(kinds) : '', cells: kinds?.length ?? 0, zones: zones ? encodeRuns(zones) : '', landmarks: [...landmarks] }),
      load: (d) => {
        last = undefined
        kinds = d.cells ? decodeRuns(d.kinds, d.cells) : null
        zones = d.zones ? decodeRuns(d.zones, d.cells) : null
        landmarks = d.landmarks
        across = 0
        keepClear()
      },
    })
    // (now the world is the island, also when the save was made in a room: later it may not be)
    api.events.on('save:loaded', () => void known())
    const kindAt = (x: number, z: number): WaterKind | null => {
      if (x < 0 || z < 0 || x >= api.world.sizeX || z >= api.world.sizeZ) return null
      const y = api.world.surfaceY(x, z)
      // surfaceY is the first air above the top solid block; water sits on top of it
      if (!isLiquid(api.world.getBlock(x, y, z))) return null
      return KINDS[known()[x + z * api.world.sizeX]!]!
    }
    api.services.provide('terrain:zones', {
      zoneAt: (x, z) => {
        across ||= api.placement.sizeX
        if (!zones || x < 0 || z < 0 || x >= across || z * across >= zones.length) return null
        const zone = ZONES[zones[Math.floor(x) + Math.floor(z) * across]!]
        return zone && zone !== 'none' ? zone : null
      },
      landmarks: () => landmarks,
    })
    let map: WaterCharacter | null = null
    const geometry = new Map<string, readonly WaterObstacle[]>()
    let dirty = true,
      delay = 0
    const touch = (seconds = 0) => {
      dirty = true
      delay = seconds
    }
    api.services.provide('terrain:water', {
      kindAt,
      flowAt: (x, z) => (map && !api.interiors.current ? sampleWaterFlow(map, x, z) : { x: 0, z: 0, strength: 0 }),
      setObstacles: (source, obstacles) => {
        const old = geometry.get(source) ?? []
        if (
          old.length === obstacles.length &&
          old.every((a, i) => {
            const b = obstacles[i]!
            return (
              a.x === b.x &&
              a.z === b.z &&
              a.radius === b.radius &&
              a.low === b.low &&
              a.high === b.high &&
              (a.outline?.length ?? 0) === (b.outline?.length ?? 0) &&
              (!a.outline || a.outline.every((p, j) => p.x === b.outline![j]!.x && p.z === b.outline![j]!.z))
            )
          })
        )
          return
        if (obstacles.length) geometry.set(source, obstacles)
        else geometry.delete(source)
        touch()
      },
    })

    // Exposed water defines fishing. The visual field also continues under the
    // deck of a bridge, so a bridge cannot accidentally turn a river into a lake.
    function* waterKinds() {
      const w = api.world,
        sx = w.sizeX,
        sz = w.sizeZ
      if (!sx || !sz) return
      const { ground, height } = yield* visualWaterLevels(w, isLiquid)
      const terrain = known()
      map = yield* waterCharacterSteps(sx, sz, (x, z) => (height[x + z * sx] ? KINDS[terrain[x + z * sx]!]! : null), {
        levelAt: (x, z) => height[x + z * sx]!,
        groundAt: (x, z) => ground[x + z * sx]!,
        seaLevel: w.sea,
        obstacles: [...geometry.values()].flat(),
      })
      api.render.water.setCharacter(map)
    }
    /** The field being worked out, a little each frame; the one before is drawn until it is done. */
    let job: Generator<void> | null = null
    api.events.on('world:generated', () => {
      geometry.clear()
      map = null
      job = null
      api.render.water.setCharacter(null)
      touch()
    })
    api.events.on('session:started', () => touch())
    api.events.on('world:blockChanged', ({ x, z, from, to }) => {
      if (api.interiors.current) return
      if (!map?.shore || isLiquid(from) || isLiquid(to) || from === 'core:planks' || to === 'core:planks' || from === 'piers:deck' || to === 'piers:deck') {
        touch(0.18)
        return
      }
      // Dry edits away from the water cannot change the visual field.
      for (let dz = -2; dz <= 2; dz++)
        for (let dx = -2; dx <= 2; dx++) {
          const a = x + dx,
            b = z + dz
          if (a >= 0 && b >= 0 && a < map.sizeX && b < map.sizeZ && map.shore[(a + b * map.sizeX) * 4]) {
            touch(0.18)
            return
          }
        }
    })
    api.events.on('interior:changed', ({ id }) => {
      if (!id) touch()
    })
    api.systems.add({
      id: 'water-field',
      phase: 'render',
      after: ['boulders:rebuild', 'piers:piers'], // the water is measured against the rocks and piers as they are now, and the fishing pose against the water
      before: ['fishing:fishing'],
      run: ({ dt }) => {
        if (api.interiors.current) {
          job = null
          return
        }
        if (dirty && (delay -= dt) <= 0) {
          dirty = false
          job = waterKinds()
        }
        if (!job) return
        // (a new island waits for its first one)
        const until = map ? performance.now() + cfg.waterBudget : Infinity
        do
          if (job.next().done) {
            job = null
            return
          }
        while (performance.now() < until)
      },
    })

    api.commands.register({
      name: 'island',
      description: 'Остров: размер, форма, мосты, достопримечательности и зоны',
      run: () => {
        const { sizeX, sizeZ } = api.placement
        const cells = new Map<string, number>()
        for (const z of zones ?? []) if (z) cells.set(ZONES[z]!, (cells.get(ZONES[z]!) ?? 0) + 1)
        return [
          `world ${sizeX}×${sizeZ}, ${api.placement.land} cells to stand on`,
          // (what only generating it tells)
          last && `outline ${last.plan.silhouette}, falls ${last.plan.waterfalls}, bridges ${last.bridgesBuilt}, walkable regions ${last.regions}`,
          landmarks.length && `landmarks ${landmarks.map((l) => `${l.kind} ${l.x},${l.z}`).join('; ')}`,
          zones ? `zones ${[...cells].map(([id, n]) => `${id} ${n}`).join(', ')}` : 'no zones (made before 0.94)',
        ]
          .filter(Boolean)
          .join('\n')
      },
    })

    api.commands.register({
      name: 'seed',
      description: 'Новый остров: seed [число] (без числа — случайный)',
      usage: '[seed]',
      run: async ([s]) => {
        const seed = s ? Number(s) : Math.floor(Math.random() * 2 ** 31)
        if (!Number.isSafeInteger(seed)) throw new Error(`не число: ${s}`)
        await api.world.regenerate(seed)
        return `seed = ${seed}`
      },
    })
  },
})
