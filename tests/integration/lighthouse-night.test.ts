/** The night of the lighthouse on whole islands: who comes, how it ends, and that nothing of it is lost or left behind. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import type { Entity } from '../../src/engine/types'
import { t } from '../../src/sdk'
import type { Saved } from '../../src/plugins/lighthouse'
import type { Line } from '../../src/plugins/scenes/overlay'
import { action, clock, having, headlessIsland, playerOf, reload, reloadWith, savedOf, service } from '../helpers/headlessIsland'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

const NIGHT = 'lighthouse:f3_night'
const saved = (g: HeadlessGame) => savedOf<Saved>(g, 'lighthouse')
const command = (g: HeadlessGame, name: string, ...args: string[]) =>
  g.commands
    .all()
    .find((c) => c.name === name)!
    .run(args, g as never)
const bond = (g: HeadlessGame) => service(g, 'villagers:bond')
const cell = (e: Entity | undefined) => `${Math.floor(e!.transform!.x)},${Math.floor(e!.transform!.z)}`
const bodies = (g: HeadlessGame) =>
  bond(g)
    .ids()
    .map((id) => bond(g).body(id)!)

/** An island in the evening, all of the story told but its night, with so many neighbours. */
async function evening(seed: number, neighbours: number) {
  const g = await headlessIsland(seed)
  // (the credits give everything back when their window closes, as the game tells it)
  g.ui.onWindow = (id, open) => g.events.emit(open ? 'ui:opened' : 'ui:closed', { id })
  while (bond(g).ids().length < neighbours) command(g, 'villagers', 'add')
  command(g, 'lighthouse', 'night')
  g.engineConfig.light.time = 21
  command(g, 'lighthouse', 'go')
  return g
}
const scene = (g: HeadlessGame) => service(g, 'scenes:play').current.value
/** The line of the scene on the screen now. */
function lineOf(g: HeadlessGame): Line | null {
  const own = g.ui.inSlot('screen').find((e) => e.owner === 'scenes')!.component as () => { props: { line: { value: Line | null } } }
  return own().props.line.value
}
/** A little time; `on`: and the player presses on to the next line, or gives the first answer. */
async function step(g: HeadlessGame, on = true) {
  g.tick(5)
  g.scheduler.run('frame', { dt: 0.25, alpha: 1 } as never)
  const line = on ? lineOf(g) : null
  if (line?.ask.length) line.answer(line.ask[0]!.goto)
  else if (on) {
    g.input.hold('player:use', true)
    g.input.hold('player:use', false)
  }
  for (let i = 0; i < 20; i++) await Promise.resolve()
}
async function until(g: HeadlessGame, done: () => boolean, on = true) {
  for (let i = 0; i < 1500 && !done(); i++) await step(g, on)
  return done()
}
const tower = (g: HeadlessGame) => having(g, 'lighthouse')[0]!
const canBegin = (g: HeadlessGame) => action(g, NIGHT.replace('f3_', '')).when!({ actor: playerOf(g) } as never)
async function begin(g: HeadlessGame) {
  action(g, 'lighthouse:night').run({ actor: playerOf(g), target: tower(g) } as never)
  await until(g, () => scene(g) !== null, false)
}
const been = (g: HeadlessGame) => saved(g).story.done.includes(NIGHT)
const credits = (g: HeadlessGame) => g.ui.openId.value === 'lighthouse:credits'
/** Nothing is left of the scene: the boat, Ося, a second Efim, a hand on the player. */
const left = (g: HeadlessGame) => ({
  efims: having(g, 'lightkeeper').length,
  osya: having(g, 'visitor').filter((e) => e.visitor!.id === 'osya').length,
  held: g.ui.holds.list().map((h) => h.reason),
})

describe('the night of the lighthouse', () => {
  it('can be begun in the evening, when the story has come to it', async () => {
    const g = await evening(5, 2)
    expect(canBegin(g)).toBe(true)
    g.engineConfig.light.time = 12
    expect(canBegin(g)).toBe(false)
  })

  it.each([
    [5, 0],
    [11, 2],
    [9009, 10],
    [606, 10],
    [23, 16],
  ])(
    'is seen to its end (island %i, %i neighbours): each in a place of their own, and all is put back',
    async (seed, n) => {
      const g = await evening(seed, n)
      const here = bond(g).ids()
      await begin(g)
      expect(scene(g)).toBe(NIGHT)
      const places = [...bodies(g), ...having(g, 'visitor').filter((e) => e.visitor!.id !== 'osya'), playerOf(g)].map(cell)
      expect(new Set(places).size).toBe(places.length)
      for (const e of bodies(g)) expect(Math.hypot(e.transform!.x - tower(g).transform!.x, e.transform!.z - tower(g).transform!.z)).toBeLessThan(13)
      expect(having(g, 'lightkeeper')).toHaveLength(1)
      expect(been(g)).toBe(false)
      expect(await until(g, () => credits(g))).toBe(true)
      expect(been(g)).toBe(true)
      expect(left(g)).toEqual({ efims: 1, osya: 0, held: ['lighthouse:credits'] })
      expect(Object.keys(saved(g).guests).sort()).toEqual([...here].sort())
      g.ui.close()
      expect(left(g).held).toEqual([])
    },
    60_000,
  )

  // (on these the cape is a cell or two wide at the door)
  it.each([13, 23, 45, 56, 606, 5001, 5017])(
    'finds a place for everybody on a narrow cape (island %i)',
    async (seed) => {
      const g = await evening(seed, 16)
      await begin(g)
      const places = [...bodies(g), ...having(g, 'visitor').filter((e) => e.visitor!.id !== 'osya'), playerOf(g)].map(cell)
      expect(places).toHaveLength(16 + 2 + 1)
      expect(new Set(places).size).toBe(places.length)
      for (const c of places) {
        const [x, z] = c.split(',').map(Number) as [number, number]
        expect(g.walk.stand(x, z)).not.toBeNull()
      }
      service(g, 'scenes:play').skip()
      expect(await until(g, () => credits(g), false)).toBe(true)
    },
    60_000,
  )

  it('stands still behind the menu', async () => {
    const g = await evening(5, 2)
    await begin(g)
    const osya = having(g, 'visitor').find((e) => e.visitor!.id === 'osya')!
    const at = { ...osya.transform! }
    // (out at sea and unseen till the boat sets off)
    expect(await until(g, () => osya.transform!.x !== at.x)).toBe(true)
    const was = { ...osya.transform! }
    g.ui.open('lighthouse:credits')
    for (let i = 0; i < 40; i++) await step(g, false)
    expect(osya.transform).toEqual(was)
    g.ui.close()
    await step(g, false)
    expect(osya.transform).not.toEqual(was)
  }, 60_000)

  it('goes on past midnight, and without a neighbour who moves away then', async () => {
    const g = await evening(11, 4)
    await begin(g)
    for (let i = 0; i < 10; i++) await step(g)
    const gone = bond(g).ids()[0]!
    command(g, 'villagers', 'leave', gone)
    g.days(1)
    expect(bond(g).ids()).not.toContain(gone)
    expect(await until(g, () => credits(g))).toBe(true)
    expect(been(g)).toBe(true)
  }, 60_000)

  it('does not count when it breaks, and gives everything back', async () => {
    const g = await evening(5, 2)
    const scenes = service(g, 'scenes:play')
    vi.spyOn(scenes, 'play').mockRejectedValueOnce(new Error('a broken scene'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    action(g, 'lighthouse:night').run({ actor: playerOf(g), target: tower(g) } as never)
    await until(g, () => g.ui.holds.list().length > 0, false)
    expect(await until(g, () => g.ui.holds.list().length === 0, false)).toBe(true)
    expect(been(g)).toBe(false)
    expect(left(g)).toEqual({ efims: 0, osya: 0, held: [] })
    expect(canBegin(g)).toBe(true)
  }, 60_000)

  it('gives a neighbour who speaks a name and a voice of their own, and what they promised to bring', async () => {
    const g = await evening(606, 10)
    await begin(g)
    const said = new Map<string, { voice: number; text: string }>()
    await until(g, () => {
      const line = lineOf(g)
      if (line) said.set(line.speaker, { voice: line.cast.voice, text: line.text })
      return credits(g)
    })
    const speakers = bond(g)
      .ids()
      .filter((id) => said.has(t(bond(g).def(id)!.name)))
    expect(speakers).toHaveLength(3)
    for (const id of speakers) {
      const line = said.get(t(bond(g).def(id)!.name))!
      expect(line.voice).toBe(bond(g).voice(id).voice)
      expect(line.text).toBe(t(`lh.n.${id.split(':')[1]}`))
    }
  }, 60_000)

  it('skipped at any step ends the same, and is rewarded once', async () => {
    const g = await evening(11, 3)
    const wallet = service(g, 'economy:wallet')
    const had = wallet.bells.value
    for (const steps of [0, 12, 40, 75]) {
      const first = !been(g)
      if (first) await begin(g)
      else {
        action(g, 'lighthouse:again').run({ actor: playerOf(g), target: tower(g) } as never)
        await until(g, () => scene(g) !== null, false)
      }
      for (let i = 0; i < steps; i++) await step(g)
      expect(scene(g)).toBe(NIGHT)
      service(g, 'scenes:play').skip()
      expect(await until(g, () => credits(g), false)).toBe(true)
      expect(been(g)).toBe(true)
      expect(left(g)).toEqual({ efims: 1, osya: 0, held: ['lighthouse:credits'] })
      expect(wallet.bells.value - had).toBe(10000)
      g.ui.close()
    }
  }, 60_000)

  it('cut short by another scene, or by the game being closed, has not been, and can be begun again', async () => {
    const g = await evening(5, 3)
    await begin(g)
    for (let i = 0; i < 30; i++) await step(g)
    void service(g, 'scenes:play').play('lighthouse:f3_start', { interrupt: true })
    await until(g, () => scene(g) !== NIGHT, false)
    service(g, 'scenes:play').skip()
    await until(g, () => scene(g) === null, false)
    expect(been(g)).toBe(false)
    expect(credits(g)).toBe(false)
    expect(left(g)).toEqual({ efims: 0, osya: 0, held: [] })

    await begin(g)
    for (let i = 0; i < 30; i++) await step(g)
    await reload(g)
    expect(been(g)).toBe(false)
    expect(left(g)).toEqual({ efims: 0, osya: 0, held: [] })
    expect(canBegin(g)).toBe(true)
  }, 60_000)

  it('has the neighbours come as the player does, and go home when he leaves', async () => {
    const g = await evening(11, 4)
    const far = () => bodies(g).map((e) => Math.hypot(e.transform!.x - tower(g).transform!.x, e.transform!.z - tower(g).transform!.z))
    const before = far()
    // (a minute and a half of their walk)
    for (let i = 0; i < 90; i++) {
      g.scheduler.run('frame', { dt: 1, alpha: 1 } as never)
      g.tick(20)
    }
    expect(Math.max(...far())).toBeLessThan(14)
    expect(Math.max(...before)).toBeGreaterThan(20)
    expect(having(g, 'visitor')).toHaveLength(2)
    const p = playerOf(g).transform!
    Object.assign(p, { x: g.placement.sizeX / 2 + 0.5, z: g.placement.sizeZ / 2 + 6.5 })
    for (let i = 0; i < 3; i++) g.scheduler.run('frame', { dt: 1, alpha: 1 } as never)
    expect(having(g, 'visitor')).toHaveLength(0)
    for (let i = 0; i < 40; i++) g.tick(20)
    expect(Math.min(...far())).toBeGreaterThan(14)
  }, 60_000)

  it('is what they talk of afterwards, only those who were there, and nobody is called to it any more', async () => {
    const g = await evening(11, 3)
    const flags = (id: string) => g.hooks.run('villagers:flags', [] as string[], { id })
    const invite = (id: string) => g.hooks.run('villagers:choices', [] as Array<[string, () => void]>, { id, npc: bond(g).body(id)! }).length
    const [one] = bond(g).ids() as [string]
    const asked = invite(one)
    await begin(g)
    service(g, 'scenes:play').skip()
    await until(g, () => credits(g), false)
    g.ui.close()
    command(g, 'villagers', 'add')
    const late = bond(g)
      .ids()
      .find((id) => !saved(g).guests[id])!
    expect(flags(one)).toContain('lighthouse:was')
    expect(flags(one)).not.toContain('lighthouse:comes')
    expect(flags(late)).not.toContain('lighthouse:was')
    expect(invite(one)).toBe(asked - 1)
  }, 60_000)
})

/** The night skipped, up to its credits. */
async function pass(g: HeadlessGame) {
  await begin(g)
  service(g, 'scenes:play').skip()
  return until(g, () => credits(g), false)
}
/** The neighbours have been given their places (the player is at the cape). */
const gather = (g: HeadlessGame) => {
  g.scheduler.run('frame', { dt: 1, alpha: 1 } as never)
  g.scheduler.run('frame', { dt: 1, alpha: 1 } as never)
}
const put = (g: HeadlessGame, x: number, z: number) =>
  g.entities.spawn({ transform: { x: x + 0.5, y: g.world.surfaceY(x, z), z: z + 0.5, rotY: 0 }, blocker: { w: 1, d: 1, h: 1 } })
const doorOf = (g: HeadlessGame) => ({ x: Math.floor(tower(g).transform!.x), z: Math.floor(tower(g).transform!.z + (tower(g).blocker?.d ?? 1) / 2) })

describe('who is at the night, and where', () => {
  it.each([1, 5, 23, 45, 606])(
    'leaves Efim a cell of his own by the door (island %i)',
    async (seed) => {
      const g = await evening(seed, 6)
      expect(await pass(g)).toBe(true)
      const others = [...bodies(g), ...having(g, 'visitor'), playerOf(g)].map(cell)
      expect(others).not.toContain(cell(having(g, 'lightkeeper')[0]))
    },
    60_000,
  )

  it('has a neighbour who moves in that very evening, and not one who has moved away', async () => {
    const g = await evening(11, 4)
    const gone = bond(g).ids()[0]!
    await reloadWith(g, 'lighthouse', { guests: { [gone]: 'comes' } })
    g.engineConfig.light.time = 21
    gather(g)
    command(g, 'villagers', 'leave', gone)
    g.days(1)
    g.engineConfig.light.time = 21
    command(g, 'villagers', 'add', 'villagers:khlyastik')
    const here = bond(g).ids()
    expect(here).toContain('villagers:khlyastik')
    expect(here).not.toContain(gone)
    await begin(g)
    const far = Math.max(...bodies(g).map((e) => Math.hypot(e.transform!.x - tower(g).transform!.x, e.transform!.z - tower(g).transform!.z)))
    expect(far).toBeLessThan(13)
    service(g, 'scenes:play').skip()
    await until(g, () => credits(g), false)
    expect(saved(g).guests).toEqual({ ...Object.fromEntries(here.map((id) => [id, 'comes'])), [gone]: 'writes' })
  }, 60_000)

  it('puts nobody into what was put down before the door since they gathered', async () => {
    const g = await evening(11, 4)
    gather(g)
    const { x, z } = doorOf(g)
    put(g, x, z + 1)
    await begin(g)
    const cells = [...bodies(g), ...having(g, 'visitor').filter((e) => e.visitor!.id !== 'osya'), playerOf(g)].map(cell)
    expect(cells).not.toContain(`${x},${z + 1}`)
  }, 60_000)

  it('counts those there was no room for: they live here', async () => {
    const g = await evening(11, 10)
    const { x, z } = doorOf(g)
    for (let i = -2; i <= 2; i++)
      for (const [cx, cz] of [
        [x + i, z + 4],
        [x - 2, z + i + 2],
        [x + 2, z + i + 2],
      ] as const)
        if (cz >= z) put(g, cx, cz)
    expect(await pass(g)).toBe(true)
    expect(Object.values(saved(g).guests)).toEqual(Array.from({ length: 10 }, () => 'comes'))
  }, 60_000)

  it('does not begin where there is no room at the door at all, and says so', async () => {
    const g = await evening(5, 2)
    const { x, z } = doorOf(g)
    for (let i = -3; i <= 3; i++) for (let j = 0; j <= 4; j++) if (i || j !== 1) put(g, x + i, z + j)
    const toast = vi.spyOn(g.ui, 'toast')
    action(g, 'lighthouse:night').run({ actor: playerOf(g), target: tower(g) } as never)
    await until(g, () => toast.mock.calls.length > 0, false)
    expect(toast.mock.calls[0]![0]).toBe(t('lh.night.room'))
    await step(g, false)
    expect(been(g)).toBe(false)
    expect(left(g)).toEqual({ efims: 0, osya: 0, held: [] })
  }, 60_000)

  it('remembered later, is of those who were there', async () => {
    const g = await evening(11, 3)
    const [first] = bond(g).ids() as [string]
    expect(await pass(g)).toBe(true)
    g.ui.close()
    command(g, 'villagers', 'add', 'villagers:khlyastik')
    // (another evening: they have all gone home meanwhile)
    Object.assign(playerOf(g).transform!, { x: g.placement.sizeX / 2 + 0.5, z: g.placement.sizeZ / 2 + 6.5 })
    gather(g)
    expect(having(g, 'visitor')).toEqual([])
    command(g, 'lighthouse', 'go')
    const said = new Set<string>()
    action(g, 'lighthouse:again').run({ actor: playerOf(g), target: tower(g) } as never)
    await until(g, () => {
      const line = lineOf(g)
      if (line) said.add(line.speaker)
      return credits(g)
    })
    expect(said).toContain(t(bond(g).def(first)!.name))
    expect(said).not.toContain(t(bond(g).def('villagers:khlyastik')!.name))
    expect(saved(g).guests['villagers:khlyastik']).toBeUndefined()
  }, 60_000)

  it('waits until Капа has said that the garland is up', async () => {
    const g = await evening(11, 2)
    await reloadWith(g, 'lighthouse', { story: { ...saved(g).story, scenes: ['lighthouse:f3_garland'] } })
    g.engineConfig.light.time = 21
    expect(canBegin(g)).toBe(false)
    expect(await until(g, () => scene(g) !== null, false)).toBe(true)
    await until(g, () => scene(g) === null)
    expect(canBegin(g)).toBe(true)
  }, 60_000)
})

/** How the boat lies in the water, all the way in. */
describe('Ося’s boat', () => {
  it.each([5, 9009, 606, 45])(
    'goes on the sea, not under it, and Efim steps ashore from it (island %i)',
    async (seed) => {
      const g = await evening(seed, 0)
      await begin(g)
      const efim = () => having(g, 'lightkeeper')[0]!.transform!
      // (two blocks of the shore's water at most, the top one)
      const sea = Math.min(...[0, 1, 2, 3].map((i) => topOfSea(g, i)))
      const heights: number[] = []
      let ashore = false
      await until(g, () => {
        const e = having(g, 'visitor').find((v) => v.visitor!.id === 'osya')
        if (e && efim().y !== g.walk.floorAt(efim().x, efim().z) && !ashore) heights.push(e.transform!.y)
        ashore ||= Math.hypot(efim().x - tower(g).transform!.x, efim().z - tower(g).transform!.z) < 5
        return ashore
      })
      expect(ashore).toBe(true)
      expect(heights.length).toBeGreaterThan(20)
      for (const y of heights.slice(5)) expect(Math.abs(y - sea)).toBeLessThan(0.8)
    },
    60_000,
  )
})
/** The top of the sea at a corner of the island's world. */
function topOfSea(g: HeadlessGame, i: number): number {
  const [x, z] = [(i & 1) * (g.placement.sizeX - 1), (i >> 1) * (g.placement.sizeZ - 1)]
  let y = g.world.surfaceY(x, z)
  while (g.world.getBlock(x, y + 1, z).includes('water')) y++
  return y + 1
}
