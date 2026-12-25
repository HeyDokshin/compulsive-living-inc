/** Home as a tent: an island furnished before the cloth had slopes keeps every thing, and what stood by a wall stays by it as the house grows. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { roomId, type HomeLook } from '../../src/plugins/villagers/homes'
import type { Entity } from '../../src/sdk'
import { carried, clock, goInto, having, headlessIsland, playerOf, reload, service } from '../helpers/headlessIsland'

beforeEach(() => clock(2026, 6, 1))
afterEach(() => void vi.useRealTimers())

const HOME = 'house:home'
const run = (g: HeadlessGame, ...args: string[]) =>
  g.commands
    .all()
    .find((c) => c.name === 'house')!
    .run(args, {} as never)
const inHome = (g: HeadlessGame) => having(g, 'decor').filter((e) => g.interiors.roomAt(e.transform!.x, e.transform!.z) === HOME)
const clear = (g: HeadlessGame) => {
  for (const e of inHome(g)) g.entities.despawn(e)
}
/** Put down by hand of the save: where the rules of today would not let it stand. */
const put = (g: HeadlessGame, piece: string, variant: string, x: number, z: number, more: { y?: number; rotY?: number } = {}): Entity => {
  const def = service(g, 'decor:pieces').get(piece)!
  return g.entities.spawn({
    transform: { x, y: more.y ?? 9, z, rotY: more.rotY ?? 0 },
    decor: { piece, variant },
    ...(def.layer === 'floor'
      ? { blocker: { w: def.size?.[0] ?? 1, d: def.size?.[1] ?? 1, h: 2, loose: true } }
      : def.layer === 'wall'
        ? { blocker: { w: 1, d: 1, h: 1 } }
        : {}),
  } as Partial<Entity>)
}
/** The corner of the tent's ring of walls. */
const corner = (g: HeadlessGame) => {
  const a = g.interiors.area(HOME)
  return { x: a.x + Math.floor((a.w - 6) / 2), z: a.z + Math.floor((a.d - 6) / 2) }
}

/** In the empty tent, by its door. */
const furnishable = (g: HeadlessGame) => {
  goInto(g, HOME)
  clear(g)
  const c = corner(g)
  Object.assign(playerOf(g).transform!, { x: c.x + 3.5, z: c.z + 4.5 })
  return c
}

describe('a tent furnished before it had slopes', () => {
  it('opens with every thing in it: moved, or put away', async () => {
    const g = await headlessIsland(7)
    run(g, 'level', '0')
    const c = furnishable(g)
    // a wardrobe-high shelf by the west wall, a chest and a stool, pictures on three walls
    put(g, 'decor:bookshelf', 'dark', c.x + 1.5, c.z + 2.5)
    put(g, 'decor:stool', 'natural', c.x + 4.5, c.z + 3.5)
    put(g, 'decor:painting', 'oak', c.x + 0.5, c.z + 2.5, { y: 10.1, rotY: Math.PI / 2 })
    put(g, 'decor:painting', 'gold', c.x + 5.5, c.z + 2.5, { y: 10.1, rotY: -Math.PI / 2 })
    put(g, 'decor:wall_clock', 'default', c.x + 1.5, c.z + 0.5, { y: 10.1 })
    // a lamp on a table under the slope
    put(g, 'decor:table', 'natural', c.x + 1.5, c.z + 3.5)
    put(g, 'decor:table_lamp', 'mint', c.x + 1.5, c.z + 3.5, { y: 9.69 })
    const before = inHome(g)
      .map((e) => e.decor!.piece)
      .sort()
    await reload(g)

    const now = inHome(g)
    const items = service(g, 'decor:pieces')
    const pocketed = ['decor:painting_oak', 'decor:painting_gold', 'decor:wall_clock_default'].filter((id) => carried(g, id) > 0)
    expect([...now.map((e) => e.decor!.piece), ...pocketed.map((id) => items.of(id)!.piece.id)].sort()).toEqual(before)
    expect(pocketed).toHaveLength(1)
    // what hangs, hangs on the cloth at the back; the shelf stands where the tent is high
    const hung = now.filter((e) => e.decor!.piece.startsWith('decor:painting') || e.decor!.piece === 'decor:wall_clock')
    expect(hung.map((e) => [e.transform!.x - c.x, e.transform!.z - c.z, e.transform!.rotY]).sort()).toEqual([[2.5, 0.5, 0], [3.5, 0.5, 0]]) // prettier-ignore
    const shelf = now.find((e) => e.decor!.piece === 'decor:bookshelf')!
    expect(Math.abs(shelf.transform!.x - c.x - 3)).toBeLessThanOrEqual(1)
    // the low stool never moved; the lamp is still on its table
    const stool = now.find((e) => e.decor!.piece === 'decor:stool')!
    expect([stool.transform!.x - c.x, stool.transform!.z - c.z]).toEqual([4.5, 3.5])
    const [table, lamp] = ['decor:table', 'decor:table_lamp'].map((id) => now.find((e) => e.decor!.piece === id)!.transform!)
    expect([lamp!.x, lamp!.z]).toEqual([table!.x, table!.z])

    // and nothing moves again
    const places = () => inHome(g).map((e) => [e.decor!.piece, e.transform!.x, e.transform!.z])
    const once = places()
    await reload(g)
    expect(places().sort()).toEqual(once.sort())
  }, 60_000)

  it('with full pockets and no chest leaves a picture where it hangs', async () => {
    const g = await headlessIsland(7)
    run(g, 'level', '0')
    const c = furnishable(g)
    for (const [i, z] of [1.5, 2.5, 3.5].entries()) put(g, 'decor:painting', i ? 'oak' : 'gold', c.x + 0.5, c.z + z, { y: 10.1, rotY: Math.PI / 2 })
    const inv = playerOf(g).inventory!
    inv.slots.forEach((s, i) => void (inv.slots[i] = s ?? { id: 'core:stone', count: 1 }))
    for (const s of inv.slots) if (s) s.count = 99
    await reload(g)
    expect(inHome(g).filter((e) => e.decor!.piece === 'decor:painting')).toHaveLength(3)
  }, 60_000)

  it('lets nothing tall be put under a slope, nor a picture on one', async () => {
    const g = await headlessIsland(7)
    run(g, 'level', '0')
    const c = furnishable(g)
    const pieces = service(g, 'decor:pieces')
    expect(pieces.place('decor:bookshelf', 'dark', c.x + 1, c.z + 2)).toBeNull()
    expect(pieces.place('decor:bookshelf', 'dark', c.x + 2, c.z + 2)).not.toBeNull()
    expect(pieces.place('decor:stool', 'natural', c.x + 1, c.z + 2)).not.toBeNull()
    expect(pieces.place('decor:painting', 'oak', c.x, c.z + 2, 0, undefined, 9)).toBeNull()
    expect(pieces.place('decor:painting', 'oak', c.x + 2, c.z, 0, undefined, 9)).not.toBeNull()
  }, 60_000)
})

describe('a tent becomes a hut', () => {
  it('what stood by a wall stands by it still, and what hung on it hangs there', async () => {
    const g = await headlessIsland(7)
    run(g, 'level', '0')
    const c = furnishable(g)
    const pieces = service(g, 'decor:pieces')
    const bed = pieces.place('decor:bed', 'mint', c.x + 1, c.z + 1)!
    const table = pieces.place('decor:table', 'natural', c.x + 4, c.z + 2)!
    const lamp = pieces.place('decor:table_lamp', 'mint', c.x + 4, c.z + 2)!
    const stool = pieces.place('decor:stool', 'natural', c.x + 3, c.z + 3)!
    const picture = pieces.place('decor:painting', 'oak', c.x + 2, c.z, 0, undefined, 9)!
    const at = (e: Entity) => [e.transform!.x - c.x, e.transform!.z - c.z]
    const [bed0, stool0] = [at(bed), at(stool)]
    goInto(g, null)
    // ordered, and built overnight
    expect(service(g, 'house:works').order()).toBe('ok')
    g.days(1, 20)
    expect(service(g, 'house:info').level()).toBe(1)
    expect(at(bed)).toEqual([bed0[0]! - 1, bed0[1]! - 1])
    expect(at(table)).toEqual([5.5, 2.5])
    expect(at(lamp)).toEqual([5.5, 2.5])
    expect(at(stool)).toEqual(stool0)
    expect(at(picture)).toEqual([2.5, -0.5])
  }, 60_000)
})

describe('a neighbour’s tent', () => {
  const homes = (g: HeadlessGame) => g.registries.get('villagers:homes').all() as unknown as HomeLook[]
  const residents = (g: HeadlessGame) => having(g, 'villagerHome').map((e) => e.villagerHome!.id)
  const lookOf = (g: HeadlessGame, id: string) => {
    const { personality } = g.registries.get('villagers:villagers').get(id) as unknown as { personality: string }
    return homes(g).find((h) => h.id === personality)!
  }
  const inside = (g: HeadlessGame, id: string) =>
    having(g, 'decor')
      .filter((e) => g.interiors.roomAt(e.transform!.x, e.transform!.z) === roomId(id))
      .map((e) => e.decor!.piece)
      .sort()

  it('is furnished as they are, and anew when their house is built', async () => {
    const g = await headlessIsland(7)
    const id = residents(g)[0]!
    const look = lookOf(g, id)
    expect(having(g, 'villagerHome').find((e) => e.villagerHome!.id === id)!.model!.palette).toEqual({ C: look.tent!.cloth[0], c: look.tent!.cloth[1] })
    goInto(g, roomId(id))
    expect(inside(g, id)).toEqual(look.tent!.furniture.map((f) => f.piece).sort())
    goInto(g, null)
    expect(service(g, 'villagers:office').build(id)).toBe(true)
    expect(having(g, 'villagerHome').find((e) => e.villagerHome!.id === id)!.model!.palette).toBeUndefined()
    expect(inside(g, id)).toEqual([])
    await reload(g)
    goInto(g, roomId(id))
    expect(inside(g, id)).toEqual(look.furniture.map((f) => f.piece).sort())
  }, 60_000)

  it('has room for all that every character keeps in one', async () => {
    const g = await headlessIsland(7)
    const pieces = service(g, 'decor:pieces')
    const kit = service(g, 'rooms:kit')
    const box = { x0: 0, z0: 0, w: 6, d: 6 }
    for (const { id, tent } of homes(g)) {
      expect(tent, id).toBeDefined()
      const cells = new Set<string>()
      for (const f of tent!.furniture) {
        const def = pieces.get(f.piece)!
        expect(
          def?.variants.some((v) => v.id === f.variant),
          `${id}: ${f.piece} ${f.variant}`,
        ).toBe(true)
        // the way in and the host's place stay free
        if (def.layer === 'floor') {
          for (let d = 0; d < (def.size?.[1] ?? 1); d++) {
            const cell = `${f.x},${f.z + d}`
            expect(cells.has(cell), `${id}: two things at ${cell}`).toBe(false)
            cells.add(cell)
          }
          expect(kit.underCloth(box, f.x + 1, f.x + 2), `${id}: ${f.piece} under the cloth`).toBeGreaterThanOrEqual(def.tall ?? 0)
        }
      }
      for (const free of ['2,1', '2,2', '2,3']) expect(cells.has(free), `${id}: ${free}`).toBe(false)
    }
  }, 60_000)
})
