/**
 * Boulders along the banks of the sea, rivers and ponds and at the foot of high cliffs: sculpted
 * stones in a handful of shapes, merged by pieces of the island, snow-capped in winter. Those at the
 * banks stand in the water; a big one under a cliff stands in the way, and one walks round it.
 *
 * Nothing is saved: the rocks follow from the world itself (`place.ts`, a hash per cell and the
 * seed), so the same island always has the same rocks and edits move only the ones beside them.
 */
import { bankLean, definePlugin } from '@sdk'
import type { RockClearance } from './clearance'
import { Config } from './config'
import { BoulderField, type Rect } from './field'
import { emptyGround, readGround, readPlaces, widen } from './ground'
import { REACH, type Lay } from './sites'
import { rockShape } from './rockShape'
import { BouldersView } from './view'

declare module '@sdk' {
  interface Services {
    'boulders:clearance': Pick<RockClearance, 'blocked'>
  }
}

/** A dig changes a few blocks one after another: the rocks are looked at once it is over (s; with a frame for each piece round it still before the meadow, whose grass minds them). */
const SETTLE = 0.08

export default definePlugin({
  id: 'boulders',
  version: '0.2.0',
  description: 'Валуны по берегам и у обрывов',
  dependsOn: ['terrain'],
  optionalDependsOn: ['seasons', 'tools', 'trails', 'landscaping'],

  setup(api) {
    const cfg = api.config.define(Config)
    const view = new BouldersView(api, cfg)
    api.services.provide('boulders:clearance', view.clearance)
    let field: BoulderField | null = null
    /** What of the island has changed since the rocks were placed; null — all of it. */
    let changed: Rect | null = null
    let dirty = true
    let wait = 0
    /** The pieces to draw anew: all in one frame when the island is new, a piece a frame after a change. */
    const stale = new Set<number>()
    let atOnce = true
    /** Cells of worn ground, as last heard. */
    let trodden = new Uint8Array(0)
    /** The big stones on dry land, by their cells: the height one stands at beside them, and how wide they are. */
    const inTheWay = new Map<number, { y: number; r: number }>()
    // (not by the size of the world: asked from inside a room too, when a place on the island is looked for)
    const cellKey = (x: number, z: number) => x * 65536 + z
    /** Before there is someone to walk on the island it is still being laid out, and the rocks are in nobody's way. */
    const players = api.entities.query('player')

    const points = () => Array.from({ length: cfg.shapes }, (_, i) => rockShape(i, { ...cfg, detail: 1 }).position)
    let shapes = points()
    const lay = (): Lay => {
      return {
        seed: api.world.seed,
        rules: cfg,
        points: shapes,
        bank: bankLean(api.engineConfig.render.terrain),
      }
    }
    /** Place the rocks where they are out of date. */
    const place = () => {
      dirty = false
      const { sizeX, sizeZ } = api.world
      if (field && changed && field.ground.sizeX === sizeX && field.ground.sizeZ === sizeZ) {
        // (what lies about may have changed too: all that decides about the rocks here is read again)
        const { x0, z0, x1, z1 } = changed
        const now = readGround(api, cfg, field.ground, { x0: x0 - 2 * REACH, z0: z0 - 2 * REACH, x1: x1 + 2 * REACH, z1: z1 + 2 * REACH })
        if (now) for (const key of field.change(now)) stale.add(key)
      } else {
        const ground = emptyGround(sizeX, sizeZ)
        readPlaces(api, cfg, ground)
        readGround(api, cfg, ground, { x0: 0, z0: 0, x1: sizeX, z1: sizeZ })
        trodden = new Uint8Array(sizeX * sizeZ)
        if (field) for (const key of field.pieces.keys()) stale.add(key)
        field = new BoulderField(ground, lay(), cfg.region)
        for (const key of field.pieces.keys()) stale.add(key)
        atOnce = true
      }
      changed = null
      inTheWay.clear()
      if (!players.size) return
      for (const r of field.rocks()) {
        if (!r.bars) continue
        const x = Math.floor(r.x)
        const z = Math.floor(r.z)
        inTheWay.set(cellKey(x, z), { y: field.ground.land[x + z * sizeX]!, r: r.bars })
      }
    }
    const settle = (dt: number) => {
      if (api.interiors.current || !dirty || (wait > 0 && (wait -= dt) > 0)) return
      place()
    }
    api.systems.add({ id: 'place', outdoors: true, phase: 'postUpdate', run: ({ dt }) => settle(dt) })
    api.systems.add({
      id: 'rebuild',
      outdoors: true, // the island's rocks: worked out when one is on the island
      phase: 'render',
      run: () => {
        view.showFoam()
        // (also while no time goes by: under the title, in a pause)
        if (wait <= 0) settle(0)
        if (!field || !stale.size) return
        for (const key of stale) {
          const rocks = field.pieces.get(key)
          if (rocks) view.build(key, rocks, field.ground)
          else view.drop(key)
          stale.delete(key)
          if (!atOnce) break
        }
        if (stale.size) return
        atOnce = false
        view.finish()
      },
    })
    const soon = () => {
      dirty = true
      changed = null
      wait = 0
    }
    api.events.on('world:generated', () => {
      inTheWay.clear()
      soon()
    })
    api.events.on('session:started', soon)
    /** Something is different at these columns (of the island: also while one is in a room, whose own cells lie far off). */
    const near = (x0: number, z0: number, x1: number, z1: number) => {
      if (!field || (dirty && !changed)) return
      if (x1 <= 0 || z1 <= 0 || x0 >= field.ground.sizeX || z0 >= field.ground.sizeZ) return
      if (!dirty) wait = SETTLE
      changed = widen(changed, x0, z0, x1, z1)
      dirty = true
    }
    api.events.on('world:blockChanged', ({ x, z }) => near(x, z, x + 1, z + 1))
    // a trail is trodden (or laid, a moment after a new island is there), or grows over: no stone lies on one
    api.events.on('trails:changed', () => {
      const trails = api.services.find('trails:wear')
      if (!field || !trails) return
      const { sizeX, sizeZ } = field.ground
      for (let z = 0; z < sizeZ; z++)
        for (let x = 0; x < sizeX; x++) {
          const on = trails.at(x, z) >= cfg.keepWorn ? 1 : 0
          if (trodden[x + z * sizeX] === on) continue
          trodden[x + z * sizeX] = on
          near(x, z, x + 1, z + 1)
        }
    })
    // what is put there or taken away, too: a stone makes way for a table, and comes back
    const standing = api.entities.query('blocker', 'transform')
    const moved = ({ blocker: b, transform: t }: { blocker: { w?: number; d?: number }; transform: { x: number; z: number } }) =>
      near(Math.floor(t.x - (b.w ?? 1) / 2), Math.floor(t.z - (b.d ?? 1) / 2), Math.ceil(t.x + (b.w ?? 1) / 2), Math.ceil(t.z + (b.d ?? 1) / 2))
    standing.onAdded(moved)
    standing.onRemoved(moved)
    api.config.onChange(() => {
      shapes = points()
      view.reshape()
      soon()
    })
    api.events.on('interior:changed', ({ id }) => view.setVisible(!id))
    api.events.on('seasons:cover', ({ snow }) => view.snow(snow))

    const stoneAt = (x: number, y: number, z: number) => {
      const s = inTheWay.size ? inTheWay.get(cellKey(x, z)) : undefined
      return s && y >= s.y - 1 && y <= s.y + 1 ? s : null
    }
    api.hooks.tap('movement:blocked', (blocked, { x, y, z }) => blocked || stoneAt(x, y, z) !== null)
    api.hooks.tap('movement:round', (r, { x, y, z }) => stoneAt(x, y, z)?.r ?? r)

    api.commands.register({
      name: 'boulders',
      description: 'Сколько валунов на острове',
      run: () => `boulders ${field?.count ?? 0}`,
    })
  },
})
