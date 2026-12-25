/**
 * Piers: a model over the water. The deck's cells hold a block one walks on and the sea is drawn in
 * (`piers:deck`); whoever builds a pier lays them through the `piers:deck` service, and the posts and legs are put
 * together here from the cells alone, the boards by the `decking` plugin, as on every path of boards. Piers of older islands, built of plank blocks,
 * become such piers when the island is loaded.
 */
import { definePlugin, z, type WaterObstacle } from '@sdk'
import { groups, pieces, renewOldPiers, type DeckCell, type Part } from './layout'

export interface PierDeck {
  /** A cell of a pier: one stands on it at `y`. */
  lay(x: number, y: number, z: number): void
}
declare module '@sdk' {
  interface Services {
    'piers:deck': PierDeck
  }
}

const DECK = 'piers:deck'

const Config = z.object({
  postEvery: z.number().int().min(1).max(8).default(2).meta({ label: 'post every (rows)', step: 1 }),
  postOut: z.number().min(0).max(0.5).default(0.06).meta({ label: 'posts out of the side', step: 0.01 }),
  /** The deck's wood, how many boards lie side by side in a cell, and how deep the beams under them are. */
  wood: z.string().default('#d9a874').meta({ label: 'pier: wood' }),
  boards: z.number().int().min(1).max(8).default(3).meta({ step: 1 }),
  /** The boards lie a hair over the blocks' tops, and the land is level by them: what runs on under their first ends does not come through. */
  deckOver: z.number().min(0).max(0.1).default(0.025).meta({ step: 0.005 }),
  beamDrop: z.number().min(0).max(1).default(0.19).meta({ step: 0.01 }),
  /** How far below the deck's top the posts and the legs begin. */
  postDrop: z.number().min(0).max(2).default(0.5).meta({ step: 0.01 }),
  legDrop: z.number().min(0).max(8).default(4.4).meta({ step: 0.1 }),
  /** What older piers were built of, and what the sea is. */
  planks: z.string().default('core:planks'),
  water: z.string().default('core:water'),
})

export default definePlugin({
  id: 'piers',
  version: '0.1.0',
  description: 'Причалы: настил, столбы и сваи отдельной моделью над водой',
  dependsOn: ['decking'],
  optionalDependsOn: ['terrain'],

  setup(api) {
    const cfg = api.config.define(Config)
    const group = api.render.add(new api.render.three.Group())
    group.name = 'piers'
    const decks = api.render.add(new api.render.three.Group(), { cull: true })
    let dirty = true
    const touch = () => void (dirty = true)
    api.config.onChange(touch)

    const clear = () => {
      for (const g of [group, decks]) {
        for (const o of g.children) (o.userData.dispose as (() => void) | undefined)?.()
        g.clear()
      }
    }
    api.onDispose(() => {
      clear()
      api.services.find('terrain:water')?.setObstacles?.('piers', [])
    })

    api.services.provide('piers:deck', { lay: (x, y, z) => void api.world.setBlock(x, y - 1, z, DECK) })

    const build = () => {
      clear()
      const w = api.world
      const cells: DeckCell[] = []
      const flat = new Set<number>()
      // (an islet one sails to lies in a world of its own, far off the island)
      const inside = api.interiors.current
      const b = inside === null ? { x: 0, z: 0, w: w.sizeX, d: w.sizeZ } : api.interiors.bounds(inside)
      for (let z = b.z; z < b.z + b.d; z++)
        for (let x = b.x; x < b.x + b.w; x++) {
          const y = w.surfaceY(x, z)
          if (y <= 0 || w.getBlock(x, y - 1, z) !== DECK) continue
          cells.push({ x, z, y })
          if (inside === null) flat.add(x + z * w.sizeX)
        }
      if (inside === null) api.render.ground.flatten(DECK, flat, cfg.deckOver)
      const carpenter = api.services.get('decking:boards')
      for (const pier of groups(cells)) {
        const mine = new Map(pier.map((c) => [`${c.x},${c.z}`, { y: c.y, look: DECK }]))
        const xs = pier.map((c) => c.x)
        const zs = pier.map((c) => c.z)
        const boards = carpenter.build({
          at: (x, z) => mine.get(`${x},${z}`),
          x0: Math.min(...xs),
          z0: Math.min(...zs),
          x1: Math.max(...xs) + 1,
          z1: Math.max(...zs) + 1,
          wood: () => ({ color: cfg.wood, boards: cfg.boards }),
          top: cfg.deckOver,
          drop: cfg.beamDrop,
        })
        for (const m of boards.children) m.castShadow = true
        decks.add(boards)
      }
      const places = new Map<Part, Array<{ x: number; y: number; z: number; rotY: number }>>()
      const land = (x: number, z: number, y: number) => w.surfaceY(x, z) === y && w.getBlock(x, y - 1, z) !== DECK
      const obstacles: WaterObstacle[] = []
      for (const { part, ...at } of pieces(cells, land, cfg)) {
        places.set(part, [...(places.get(part) ?? []), at])
        if (inside !== null || (part !== 'leg' && part !== 'post' && part !== 'mooring')) continue
        const model = api.registry('models').get(`piers:${part}`)
        const layers = model?.layers
        if (!model || !layers?.length) continue
        const scale = model.scale
        const width = layers[0]?.[0]?.length ?? 1,
          depth = layers[0]?.length ?? 1
        const halfW = (width * scale) / 2,
          halfD = (depth * scale) / 2
        const c = Math.cos(at.rotY),
          s = Math.sin(at.rotY)
        const outline = [
          [-halfW, -halfD],
          [halfW, -halfD],
          [halfW, halfD],
          [-halfW, halfD],
        ].map(([x, z]) => ({
          x: at.x + x! * c + z! * s,
          z: at.z - x! * s + z! * c,
        }))
        obstacles.push({ x: at.x, z: at.z, radius: Math.hypot(halfW, halfD), low: at.y, high: at.y + layers.length * scale, outline })
      }
      if (inside === null) api.services.find('terrain:water')?.setObstacles?.('piers', obstacles)
      for (const [part, list] of places) group.add(api.render.models.instanced(`piers:${part}`, list))
    }

    /** An island from before the model: its piers' planks give way to the deck, their posts to the sea. */
    let checked = true
    const renew = () => {
      checked = true
      renewOldPiers(api.world, cfg.planks, cfg.water, DECK)
    }

    api.events.on('world:generated', touch)
    api.events.on('session:started', ({ loaded }) => {
      if (loaded) checked = false
      touch()
    })
    api.events.on('interior:changed', touch)
    api.events.on('world:blockChanged', ({ from, to }) => {
      if (from === DECK || to === DECK) touch()
    })
    api.systems.add({
      id: 'piers',
      phase: 'render',
      run: () => {
        if (!dirty) return
        dirty = false
        // (a game saved in a room: once back on the island)
        if (!checked && api.interiors.current === null) renew()
        build()
      },
    })
  },
})
