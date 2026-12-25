/**
 * Paths of boards as carpentry: blocks marked `decking` are drawn as real boards on beams over the ground, which runs
 * on level under them. Put together from the blocks that lie there now, by pieces of the island: one taken up or laid
 * changes the pieces near it and no others. Nothing is saved. Other plugins have boards of their own drawn the same way
 * (`decking:boards`: the piers).
 */
import { definePlugin, registerStrings, type Finish } from '@sdk'
import { DECK_REACH, type DeckCell } from '@shared/decking'
import { Config } from './config'
import { DeckingView, type Laid } from './view'

declare module '@sdk' {
  interface Services {
    'decking:boards': {
      /** Boards of one's own as an object: to be put into the scene, and freed (`userData.dispose()`). */
      build(d: Laid): ReturnType<DeckingView['build']>
      /** Asked for the dye of the boards of each cell of the island; `dyed()` once some have changed. */
      dyes(of: (x: number, z: number) => Finish | undefined): void
      dyed(): void
    }
  }
}

registerStrings('en', { 'Настилы и дощатые дорожки: настоящие доски на лагах над землёй': 'Decks and board paths: real boards on beams over the ground' })

const ID = 'decking:boards'
/** Cells along a side of a piece of the island. */
const PIECE = 16

export default definePlugin({
  id: 'decking',
  version: '0.1.0',
  description: 'Настилы и дощатые дорожки: настоящие доски на лагах над землёй',
  optionalDependsOn: ['seasons', 'snow'],

  setup(api) {
    const cfg = api.config.define(Config)
    const view = new DeckingView(api, cfg)
    const root = api.render.add(new api.render.three.Group(), { cull: true })
    root.name = 'decking'
    type Piece = ReturnType<DeckingView['build']>
    const pieces = new Map<number, Piece>()
    /** The island's boards by cell (x + z · sizeX). */
    const cells = new Map<number, DeckCell>()
    const stale = new Set<number>()
    /** The cells to look at again; null: all. */
    let look: Set<number> | null = null
    let dirty = true
    let dye: (x: number, z: number) => Finish | undefined = () => undefined
    let width = 0

    const drop = (key: number) => {
      const p = pieces.get(key)
      if (!p) return
      pieces.delete(key)
      root.remove(p)
      ;(p.userData.dispose as () => void)()
    }
    const pieceKey = (x: number, z: number) => Math.floor(x / PIECE) + Math.floor(z / PIECE) * 4096
    const clear = () => {
      for (const key of [...pieces.keys()]) drop(key)
      cells.clear()
      stale.clear()
      look = null
      dirty = true
    }
    api.onDispose(() => {
      clear()
      view.dispose()
      api.services.find('snow:cover')?.swept(ID, null)
    })

    /** What lies in a cell now; did it change? */
    const read = (x: number, z: number): boolean => {
      const w = api.world
      const key = x + z * w.sizeX
      const was = cells.get(key)
      const y = w.surfaceY(x, z)
      const block = y > 0 ? w.getBlock(x, y - 1, z) : w.AIR
      if (!api.registry('blocks').get(block)?.decking) return cells.delete(key)
      const finish = dye(x, z)
      const now = finish ? `${block} ${JSON.stringify(finish)}` : block
      if (was && was.y === y && was.look === now) return false
      cells.set(key, { y, look: now })
      return true
    }
    const scan = () => {
      dirty = false
      const { sizeX, sizeZ } = api.world
      width = sizeX
      const again = look
      look = new Set()
      // (after `clear` nothing is known: whoever asks what lies here hears it even if there is none)
      let any = !cells.size
      const changed = (x: number, z: number) => {
        any = true
        for (const dx of [-DECK_REACH, 0, DECK_REACH]) for (const dz of [-DECK_REACH, 0, DECK_REACH]) stale.add(pieceKey(x + dx, z + dz))
      }
      if (again) {
        for (const key of again) if (read(key % sizeX, Math.floor(key / sizeX))) changed(key % sizeX, Math.floor(key / sizeX))
      } else for (let z = 0; z < sizeZ; z++) for (let x = 0; x < sizeX; x++) if (read(x, z)) changed(x, z)
      if (!any) return
      const flat = new Set(cells.keys())
      api.render.ground.flatten(ID, flat, cfg.top)
      api.services.find('snow:cover')?.swept(ID, flat)
    }
    const at = (x: number, z: number) => (x < 0 || x >= width ? undefined : cells.get(x + z * width))
    const ground = (x: number, z: number, y: number) =>
      api.world.surfaceY(x, z) === y && !api.registry('blocks').isTagged(api.world.getBlock(x, y - 2, z), '#core:liquid')
    const wood = (l: string) => {
      const space = l.indexOf(' ')
      const block = api.registry('blocks').get(space < 0 ? l : l.slice(0, space))
      const finish = space < 0 ? undefined : (JSON.parse(l.slice(space + 1)) as Finish)
      return { color: block?.color ?? '#ffffff', boards: block?.decking?.boards ?? 1, finish }
    }
    const build = (key: number) => {
      drop(key)
      const x0 = (key % 4096) * PIECE
      const z0 = Math.floor(key / 4096) * PIECE
      let any = false
      for (let z = z0; z < z0 + PIECE && !any; z++) for (let x = x0; x < x0 + PIECE && !any; x++) any = !!at(x, z)
      if (!any) return
      const p = view.build({ at, x0, z0, x1: x0 + PIECE, z1: z0 + PIECE, wood, ground })
      pieces.set(key, p)
      root.add(p)
    }
    api.systems.add({
      id: 'boards',
      phase: 'render',
      run: () => {
        root.visible = api.interiors.current === null
        if (!root.visible || (!dirty && !stale.size)) return
        if (dirty) scan()
        for (const key of stale) if (key >= 0) build(key)
        stale.clear()
      },
    })

    api.services.provide('decking:boards', {
      build: (d) => view.build(d),
      dyes: (of) => {
        dye = of
        look = null
        dirty = true
      },
      dyed: () => {
        if (!look) return
        for (const key of cells.keys()) look.add(key)
        dirty = true
      },
    })
    api.events.on('world:generated', clear)
    api.events.on('session:started', clear)
    // (one may have come home from a room while boards were laid outside)
    api.events.on('interior:changed', () => {
      look = null
      dirty = true
    })
    api.events.on('world:blockChanged', ({ x, z }) => {
      if (!look || x < 0 || z < 0 || x >= width || api.interiors.current !== null) return
      look.add(x + z * width)
      dirty = true
      // (a hole dug beside boards: their shade no longer lies there)
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (at(x + dx, z + dz)) stale.add(pieceKey(x + dx, z + dz))
    })
    api.events.on('seasons:cover', ({ snow }) => view.cover(snow))
    api.config.onChange(() => {
      view.tune()
      clear()
    })
  },
})
