/**
 * Island generator: flat island with raised land (`world.tier` blocks high) → rivers with waterfalls → ponds → beaches → voxels.
 * Every step is an entry in the `worldgen` registry, so other plugins can add steps between these
 * (orders 100…400), replace one (`registry.modify(id, s => ({ ...s, run }))`) or switch it off.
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
import { Config, connect, ponds, rivers, seaBedY, seaEdges, seaRing, shape, tileRects, surface, td, voxels, type TerrainData, type WaterKind } from './gen'
import { visualWaterLevels, waterDepths } from './waterCells'
import { generatedKinds, KINDS, kindsFromBlocks, sameIsland } from './waterMap'

export type { ElevationLayout, IslandArchetype, TerrainData, WaterKind } from './gen'

export interface TerrainWater {
  /** Kind of water in a column, or null when the column has no water on top. */
  kindAt(x: number, z: number): WaterKind | null
  /** Bilinear render current at world coordinates. Gameplay water cells are unchanged. */
  flowAt?(x: number, z: number): WaterFlow
  /** Replace one source's obstacles after its geometry has been rebuilt. */
  setObstacles?(source: string, obstacles: readonly WaterObstacle[]): void
}

declare module '@sdk' {
  interface Services {
    'terrain:water': TerrainWater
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

    steps.register({
      id: 'terrain:shape',
      order: 100,
      description: 'Island mask and terraced height levels',
      run: (ctx) => shape(ctx, cfg),
    })
    steps.register({
      id: 'terrain:rivers',
      order: 200,
      description: 'Rivers from the highlands to the sea, with waterfalls',
      run: (ctx) => rivers(ctx, cfg),
    })
    steps.register({
      id: 'terrain:ponds',
      order: 210,
      description: 'Small ponds on flat ground',
      run: (ctx) => ponds(ctx, cfg),
    })
    steps.register({
      id: 'terrain:paths',
      order: 250,
      description: 'Stairs between terraces and bridges over rivers until the island is walkable',
      run: (ctx) => connect(ctx, cfg),
    })
    steps.register({
      id: 'terrain:surface',
      order: 300,
      description: 'Grass, beaches and river beds',
      run: (ctx) => surface(ctx, cfg),
    })
    steps.register({
      id: 'terrain:voxels',
      order: 400,
      description: 'Write columns (surface, soil, rock) and water into the world',
      run: (ctx) => voxels(ctx, cfg),
    })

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
    api.registry('worldgen').register({
      id: 'terrain:stats',
      order: 999,
      description: 'Remember the kinds of water, and island stats for the `island` command',
      run: (ctx) => {
        last = ctx.data.terrain as TerrainData | undefined
        kinds = last ? generatedKinds(last) : null
      },
    })
    const liquids = api.registry('blocks')
    const isLiquid = (id: string) => liquids.isTagged(id, '#core:liquid')
    /** What today's generator makes of the seed. */
    const sketched = () =>
      api.world.sketch((ctx) => {
        shape(ctx, cfg)
        rivers(ctx, cfg)
        ponds(ctx, cfg)
      })
    /** The kinds of water; of an island whose save has none they are worked out, once. The world has to be the island. */
    const known = (): Uint8Array => {
      const { sizeX, sizeZ } = api.world
      if (kinds?.length === sizeX * sizeZ) return kinds
      const cells = waterDepths(api.world, isLiquid)
      const sketch = sketched()
      const same = sameIsland(td(sketch), sketch.heightMap, cells, cfg.sameIsland)
      return (kinds = same ? generatedKinds(td(sketch)) : kindsFromBlocks(cells, sizeX, sizeZ))
    }
    api.save.register<{ kinds: string; cells: number }>({
      version: 1,
      save: () => (kinds ? { kinds: encodeRuns(kinds), cells: kinds.length } : { kinds: '', cells: 0 }),
      load: (d) => void (kinds = d.cells ? decodeRuns(d.kinds, d.cells) : null),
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
      description: 'Остров: площадь, лестницы, мосты, проходимость',
      run: () => {
        const cells = api.world.sizeX * api.world.sizeZ
        last ??= td(sketched()) // a loaded island was not generated now
        const f = last?.landFraction ?? 0
        return (
          `world ${api.world.sizeX}×${api.world.sizeZ}, land ${(f * 100).toFixed(1)}% ≈ ${Math.round(f * cells)} cells` +
          `, shape ${last?.archetype ?? '?'}, layout ${last?.elevation ?? '?'}, falls ${last?.waterfalls ?? 0}\n` +
          `stairs ${last?.stairsBuilt ?? 0}, bridges ${last?.bridgesBuilt ?? 0}, walkable regions ${last?.regions ?? '?'}`
        )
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
