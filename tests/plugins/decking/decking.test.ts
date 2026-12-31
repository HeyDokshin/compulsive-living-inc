/** Boards on the island: drawn where blocks of boards lie, stood on and swept there; one taken up draws the pieces near it anew and no others. */
import * as THREE from 'three'
import { expect, it } from 'vitest'
import type { Finish } from '../../../src/engine/items/finish'
import decking from '../../../src/plugins/decking'
import { fakeGame, STAND } from '../../helpers/fakeApi'

function withDecking() {
  const g = fakeGame()
  const laid = new Map<string, string>()
  let root!: THREE.Group
  const flat: Array<{ cells: ReadonlySet<number> | null; over?: number }> = []
  const swept: Array<ReadonlySet<number> | null> = []
  const asked: string[] = []
  let frame = () => {}
  g.registry('blocks').register({ id: 'test:boards', color: '#d9a56c', decking: { boards: 3 } } as never, 'test')
  Object.assign(g.api.world!, {
    getBlock: (x: number, y: number, z: number) => (y < STAND ? (y === STAND - 1 && laid.get(`${x},${z}`)) || 'core:grass' : 'air'),
  })
  g.services['snow:cover'] = { swept: (_id: string, cells: ReadonlySet<number> | null) => void swept.push(cells) }
  Object.assign(g.api, {
    config: { define: (schema: { parse(v: unknown): unknown }) => schema.parse({}), onChange: () => {} },
    onDispose: () => {},
    systems: { add: (s: { run(): void }) => void (frame = () => s.run()) },
    render: {
      three: THREE,
      material: (id: string) => (asked.push(id), new THREE.Texture()),
      stylize: <T>(m: T) => m,
      add: (o: THREE.Group) => (root = o),
      ground: { flatten: (_id: string, cells: ReadonlySet<number> | null, over?: number) => void flat.push({ cells, over }) },
    },
  })
  g.load(decking)
  const lay = (x: number, z: number, boards = true) => {
    const from = laid.get(`${x},${z}`) ?? 'core:grass'
    if (boards) laid.set(`${x},${z}`, 'test:boards')
    else laid.delete(`${x},${z}`)
    g.events.emit('world:blockChanged', { x, y: STAND - 1, z, from, to: boards ? 'test:boards' : 'core:grass' })
  }
  return { ...g, lay, frame: () => frame(), pieces: () => [...root.children], flat, swept, asked }
}

it('blocks of boards are drawn, stood on and kept swept, also those laid later', () => {
  const g = withDecking()
  g.frame()
  expect(g.pieces()).toHaveLength(0)
  for (let x = 2; x < 8; x++) g.lay(x, 4)
  g.frame()
  expect(g.pieces()).toHaveLength(1)
  const { cells, over } = g.flat.at(-1)!
  expect([...cells!].sort((a, b) => a - b)).toEqual([2, 3, 4, 5, 6, 7].map((x) => x + 4 * 64))
  expect(over).toBeGreaterThan(0.05)
  expect(g.swept.at(-1)).toEqual(cells)
})

it('their grain is asked for with the first boards: the game has no materials yet when the plugin starts', () => {
  const g = withDecking()
  g.frame()
  expect(g.asked).toEqual([])
  for (let x = 2; x < 8; x++) g.lay(x, 4)
  g.frame()
  expect(new Set(g.asked)).toEqual(new Set(['decking:grain']))
  const boards = g.pieces()[0]!.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>
  expect(boards.material.map).toBeInstanceOf(THREE.Texture)
})

it('one taken up draws the pieces near it anew and no others; other blocks change nothing', () => {
  const g = withDecking()
  g.frame()
  for (let x = 0; x < 64; x++) g.lay(x, 8)
  g.frame()
  const before = g.pieces()
  expect(before).toHaveLength(4)
  g.lay(4, 8, false)
  g.frame()
  const kept = g.pieces().filter((p) => before.includes(p))
  expect(kept).toHaveLength(3)
  expect(g.flat.at(-1)!.cells!.has(4 + 8 * 64)).toBe(false)
  const now = g.pieces()
  const times = g.flat.length
  g.lay(30, 30, false)
  g.frame()
  expect(g.pieces()).toEqual(now)
  expect(g.flat).toHaveLength(times)
  // but the ground right beside them: their shade lies on it
  g.lay(30, 9, false)
  g.frame()
  expect(g.pieces().filter((p) => now.includes(p))).toHaveLength(3)
})

it('a dyed cell is a wood of its own, and only a change of the dye draws it anew', () => {
  const g = withDecking()
  const dyes = new Map<string, Finish>()
  const boards = g.services['decking:boards'] as { dyes(of: (x: number, z: number) => Finish | undefined): void; dyed(): void }
  boards.dyes((x, z) => dyes.get(`${x},${z}`))
  for (const x of [4, 5]) g.lay(x, 4)
  g.frame()
  const meshes = () => g.pieces()[0]!.children.length
  const plain = meshes()
  dyes.set('5,4', { quality: 'normal', color: '#3366cc' })
  boards.dyed()
  g.frame()
  expect(meshes()).toBe(plain + 1)
  const now = g.pieces()
  boards.dyed()
  g.frame()
  expect(g.pieces()).toEqual(now)
})

it('back from a room nothing is drawn or swept anew unless boards were laid meanwhile', () => {
  const g = withDecking()
  for (const x of [4, 5]) g.lay(x, 4)
  g.frame()
  const now = g.pieces()
  const times = g.swept.length
  g.events.emit('interior:changed', {} as never)
  g.frame()
  expect(g.pieces()).toEqual(now)
  expect(g.swept).toHaveLength(times)
})
