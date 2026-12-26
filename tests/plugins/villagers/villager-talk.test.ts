/** The talk window with a neighbour on a real island: what may and what may not be got out of it. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { GamePlugin } from '../../../src/engine/Game'
import { headless, type HeadlessGame } from '../../../src/engine/headless/HeadlessGame'
import type { Entity } from '../../../src/engine/types'
import type { Office } from '../../../src/plugins/villagers/office'
import type { Resident, VillagerState } from '../../../src/plugins/villagers/types'
import { mount, walk } from '../../helpers/component'

const plugins = Object.values(import.meta.glob<{ default: GamePlugin }>('../../../src/plugins/*/index.{ts,tsx}', { eager: true })).map((m) => m.default)
const contentFiles = import.meta.glob<string>('../../../content/**/*.json5', { eager: true, query: '?raw', import: 'default' })
const configFiles = import.meta.glob<string>('../../../config/*.json5', { eager: true, query: '?raw', import: 'default' })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => void vi.useRealTimers())

async function neighbour() {
  const game = await headless({ plugins, contentFiles, configFiles, island: { seed: 7 } })
  game.tick(20)
  const id = game.services.get<{ ids(): string[] }>('villagers:bond').ids()[0]!
  const office = game.services.get<Office>('villagers:office')
  return { game, id, office }
}

/** The window as the game opens it on this neighbour. */
function talk(game: HeadlessGame, id: string) {
  const all = game.entities.world.entities as Array<Entity & { villager?: { id: string } }>
  const target = all.find((e) => e.villager?.id === id)!
  const at = target.transform!
  game.interactionDefs.get('villagers:talk')!.run({ actor: all.find((e) => e.player)!, target, x: at.x, y: at.y, z: at.z } as never)
  const windows = (game.ui as unknown as { windows: { value: Map<string, { component(): never }> } }).windows.value
  const node = windows.get('villagers:talk')!.component() as { type: (p: object) => never; props: { state: { value: VillagerState } } }
  const shown = mount(node.type, node.props)
  shown.render()
  return {
    resident: node.props.state.value.residents[id]!,
    pick: (label: string) => {
      for (const v of walk(shown.render())) {
        const items = v.props.items as Array<[string, () => void] | false> | undefined
        const hit = Array.isArray(items) ? items.find((c) => c && c[0].includes(label)) : undefined
        if (hit) return hit[1]()
      }
      throw new Error(`no choice "${label}"`)
    },
    /** Give the first thing in the pockets. */
    giveFirst: () => {
      for (const v of walk(shown.render())) {
        const { things, onGive } = v.props as { things?: Array<{ id: string; index: number }>; onGive?: (id: string, index: number) => void }
        if (things?.[0] && onGive) return onGive(things[0].id, things[0].index)
      }
      throw new Error('nothing to give')
    },
  }
}

it('asked to leave at the office and then to stay, a neighbour is no closer a friend for it', async () => {
  const { game, id, office } = await neighbour()
  talk(game, id) // (the first talk of a day has points of its own)
  game.ui.close()
  let r: Resident | undefined
  let points = 0
  for (let i = 0; i < 3; i++) {
    expect(office.askToLeave(id)).toBe(true)
    const t = talk(game, id)
    points = i ? points : t.resident.points
    t.pick('Оставайся!')
    r = t.resident
    game.ui.close()
    expect(office.leaving(id)).toBe(-1)
  }
  expect(r!.points).toBe(points)
}, 30_000)

it('one who thought of leaving by themselves is glad to be asked to stay', async () => {
  const { game, id, office } = await neighbour()
  const { resident } = talk(game, id)
  game.ui.close()
  // (the office asked them once before, and they stayed)
  office.askToLeave(id)
  office.keep(id)
  resident.leaving = game.time.now().dayIndex + 2
  const was = resident.points
  talk(game, id).pick('Оставайся!')
  expect(office.leaving(id)).toBe(-1)
  expect(resident.points).toBe(was + 10)
}, 30_000)

it('what a neighbour gives back is never a thing that is only given once', async () => {
  const { game, id } = await neighbour()
  type Pieces = { all(): Array<{ id: string; price: number; unique?: boolean; given?: boolean }> }
  const decor = game.services.get<Pieces>('decor:pieces')
  const once = decor.all().filter((p) => p.price > 0 && p.given)
  expect(once.map((p) => p.id)).toContain('decor:computer')
  // (a choice of two, so that a few gifts will tell)
  const bench = decor.all().find((p) => p.id === 'decor:bench')!
  decor.all = () => [...once, bench]

  const items = game.registries.get('items' as never) as unknown as {
    get(id: string): { price?: number } | undefined
    tagged(t: string): Array<{ id: string; price?: number }>
  }
  const { of } = game.services.get<{ def(id: string): { favourite: { of: string } } }>('villagers:bond').def(id).favourite
  const gift = of.startsWith('#') ? items.tagged(of).find((i) => (i.price ?? 0) > 0)!.id : of
  const slots = game.entities.world.entities.find((e) => e.player)!.inventory!.slots
  const back = new Set<string>()
  for (let i = 0; i < 60; i++) {
    const t = talk(game, id)
    Object.assign(t.resident, { points: 60, photo: true, gifts: 0, request: null })
    slots.fill(null)
    slots[0] = { id: gift, count: 1 }
    t.pick('Подарить')
    t.giveFirst()
    game.ui.close()
    for (const s of slots) if (s && s.id !== gift) back.add(s.id.replace(/_.*$/, ''))
  }
  expect([...back]).toEqual(['decor:bench'])
}, 30_000)
