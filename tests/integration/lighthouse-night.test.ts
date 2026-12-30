/** The night of the lighthouse on whole islands: who comes, how it ends, and that nothing of it is lost or left behind. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { t } from '../../src/sdk'
import {
  NIGHT,
  been,
  begin,
  bodies,
  bond,
  canBegin,
  cell,
  command,
  credits,
  doorOf,
  evening,
  gather,
  left,
  lineOf,
  pass,
  put,
  saved,
  scene,
  step,
  tower,
  until,
} from '../helpers/lighthouseNight'
import { action, clock, having, playerOf, reload, reloadWith, service } from '../helpers/headlessIsland'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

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

  it('sends Капа and Мира off when there is no room at the door any more', async () => {
    const g = await evening(5, 2)
    gather(g)
    expect(having(g, 'visitor')).toHaveLength(2)
    const { x, z } = doorOf(g)
    for (let i = -3; i <= 3; i++) for (let j = 0; j <= 4; j++) if (i || j !== 1) put(g, x + i, z + j)
    const toast = vi.spyOn(g.ui, 'toast')
    action(g, 'lighthouse:night').run({ actor: playerOf(g), target: tower(g) } as never)
    await until(g, () => toast.mock.calls.length > 0, false)
    await step(g, false)
    for (const id of ['kapa', 'mira']) expect(service(g, 'visitors:people').busy(id)).toBe(false)
  }, 60_000)

  it('ends at dawn with nobody gone before the player’s eyes', async () => {
    const g = await evening(11, 3)
    gather(g)
    expect(having(g, 'visitor')).toHaveLength(2)
    g.engineConfig.light.time = 7
    gather(g)
    expect(having(g, 'visitor')).toHaveLength(2)
    for (const id of ['kapa', 'mira']) expect(service(g, 'visitors:people').busy(id)).toBe(false)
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

  it('comes in without a jump, however quickly the words are passed', async () => {
    const g = await evening(5, 0)
    await begin(g)
    const osya = () => having(g, 'visitor').find((v) => v.visitor!.id === 'osya')?.transform
    const efim = () => having(g, 'lightkeeper')[0]?.transform
    // (off the ground: in the boat)
    const aboard = () => !!efim() && !!osya() && Math.abs(efim()!.y - g.walk.floorAt(efim()!.x, efim()!.z)) > 0.01
    let last: { x: number; z: number } | null = null
    let most = 0
    let ashore = false
    for (let i = 0; i < 9000 && !ashore; i++) {
      if (i % 6) g.tick(1)
      else {
        g.scheduler.run('frame', { dt: 0.25, alpha: 1 } as never)
        const line = lineOf(g)
        if (line?.ask.length) line.answer(line.ask[0]!.goto)
        else {
          g.input.hold('player:use', true)
          g.input.hold('player:use', false)
        }
        for (let k = 0; k < 20; k++) await Promise.resolve()
      }
      const now = osya()
      if (now && last && aboard()) most = Math.max(most, Math.hypot(now.x - last.x, now.z - last.z))
      last = now && aboard() ? { x: now.x, z: now.z } : null
      ashore = !!efim() && !aboard() && Math.hypot(efim()!.x - tower(g).transform!.x, efim()!.z - tower(g).transform!.z) < 5
    }
    expect(ashore).toBe(true)
    // (the boat takes 24 blocks in 16 seconds, thrice as quick when it is awaited)
    expect(most).toBeGreaterThan(0)
    expect(most).toBeLessThan(0.6)
  }, 60_000)
})
/** The top of the sea at a corner of the island's world. */
function topOfSea(g: HeadlessGame, i: number): number {
  const [x, z] = [(i & 1) * (g.placement.sizeX - 1), (i >> 1) * (g.placement.sizeZ - 1)]
  let y = g.world.surfaceY(x, z)
  while (g.world.getBlock(x, y + 1, z).includes('water')) y++
  return y + 1
}
