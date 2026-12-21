/**
 * Piers: a model over the water. The deck's cells hold a block one walks on and the sea is drawn in
 * (`piers:deck`); whoever builds a pier lays them through the `piers:deck` service, and the boards, posts
 * and legs are put together here from the cells alone. Piers of older islands, built of plank blocks,
 * become such piers when the island is loaded.
 */
import { definePlugin, z, type WaterObstacle } from '@sdk'
import { pieces, renewOldPiers, type DeckCell, type Part } from './layout'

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
  /** How far below the deck's top the models begin (the deck's is as thick as this). */
  deckDrop: z.number().min(0).max(1).default(0.25).meta({ step: 0.01 }),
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
  optionalDependsOn: ['terrain'],

  setup(api) {
    const cfg = api.config.define(Config)
    const group = api.render.add(new api.render.three.Group())
    group.name = 'piers'
    let dirty = true
    const touch = () => void (dirty = true)
    api.config.onChange(touch)

    const clear = () => {
      for (const o of group.children) (o.userData.dispose as (() => void) | undefined)?.()
      group.clear()
    }
    api.onDispose(() => {
      clear()
      api.render.ground.flatten(null)
      if (api.services.has('terrain:water')) api.services.get('terrain:water').setObstacles?.('piers', [])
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
      if (inside === null) api.render.ground.flatten(flat.size ? flat : null)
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
      if (inside === null && api.services.has('terrain:water')) api.services.get('terrain:water').setObstacles?.('piers', obstacles)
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
