import { Registry } from '../src/engine/registry/Registry'
import { ModelLibrary } from '../src/engine/models/ModelLibrary'
import { it, expect, vi } from 'vitest'
import * as THREE from 'three'
import JSON5 from 'json5'
import { readFileSync } from 'node:fs'
import { fakeGame } from './helpers/fakeApi'
import { signal, type PluginApi } from '../src/sdk'
import { aisleOffset, hall, installRooms, layout, visit } from '../src/plugins/workshops/rooms'
import { albumSchema, display, record, tradeSchema, nextLesson } from '../src/plugins/workshops/progress'
import { ModelDefSchema, RigDefSchema } from '../src/engine/models/defs'
import { buildSdfGeometry, sdfToVoxelModel } from '../src/engine/models/sdfBody'
const file = (name: string) => JSON5.parse(readFileSync('content/workshops/' + name + '.json5', 'utf8'))
const trades = tradeSchema.array().parse(file('workshops.trades'))
it('unlocks every class without orders and counts distinct works only', () => {
  for (const b of trades) {
    let a = albumSchema.parse({})
    const known = new Set<string>()
    for (const lesson of b.lessons) {
      const next = nextLesson(b, a, (id) => known.has(id))!
      expect(next.line).toBe(lesson.line)
      expect(next.remaining).toBe(0)
      next.recipes.forEach((r) => known.add(r))
      for (const id of next.recipes) a = record(a, id, id + '_default')
    }
    expect(known.size).toBe(10)
    expect(a.orders).toEqual([])
  }
})
it('builds all three new garment meshes from their SDF definitions', () => {
  const defs = ModelDefSchema.array().parse(file('models'))
  for (const o of file('wardrobe.options')) {
    const d = defs.find((x) => x.id === o.parts.top)!
    const model = sdfToVoxelModel(d.sdf!, d.palette)
    expect(model.voxels.some(Boolean)).toBe(true)
  }
})
it('builds walkable workshops with the right speaker, a reachable exit and 30 museum exhibits after reload', () => {
  const g = fakeGame(),
    actor = g.player(20)
  for (const b of trades) g.registry('workshops:trades').register(b, 'test')
  const world = g.api.entities as { world: { with: Function } }
  const players = {
    first: actor,
    *[Symbol.iterator]() {
      yield actor
    },
  }
  world.world.with = () => players
  const draw = new THREE.Group(),
    despawn = vi.fn(),
    speak = vi.fn(),
    exit = vi.fn()
  let tick!: (arg: { dt: number }) => void
  const interiors = {
    current: null as string | null,
    area: () => ({ x: 100, z: 100, w: 16, d: 16 }),
    define: vi.fn(),
    exit,
    enter: (id: string, _actor: unknown, at: object) => {
      interiors.current = id
      Object.assign(actor.transform!, at)
      g.events.emit('interior:changed', { id })
    },
  }
  Object.assign(g.api.world as object, { setBlock: vi.fn() })
  Object.assign(g.api, {
    interiors,
    systems: { add: ({ run }: { run: typeof tick }) => (tick = run) },
    onDispose: vi.fn(),
    render: {
      three: THREE,
      add: (obj: THREE.Group) => {
        draw.add(obj)
        return obj
      },
      voxelModel: (name: string, opts: object) => Object.assign(new THREE.Group(), { name, userData: opts }),
      rigModel: (name: string) => {
        const rig = Object.assign(new THREE.Group(), { name })
        const inner = new THREE.Group()
        inner.scale.setScalar(0.0625)
        rig.add(inner)
        for (const part of ['body', 'head', 'armL', 'armR', 'work', 'beam']) inner.add(Object.assign(new THREE.Group(), { name: part }))
        return rig
      },
    },
  })
  g.services['rooms:kit'] = { build: () => ({ dispose: despawn }) }
  const api = g.api as unknown as PluginApi
  const book = signal(albumSchema.parse({}))
  installRooms(api, book, speak, { craft: { cycle: 4, settle: 0.5, headTurn: 1.1, reach: 7 } })
  g.events.emit('content:loaded', {} as never)
  expect(interiors.define).toHaveBeenCalledTimes(4)
  for (const b of trades) {
    visit(api, b.id)
    const cells = layout(trades, b.id, book.value)
    expect(new Set(cells.map((s) => s.x + ',' + s.z)).size).toBe(cells.length)
    expect(draw.getObjectByName(b.mentor)).toBeDefined()
    g.act('workshops:inspect', { actor, x: 107, z: 106 })
    expect(speak).toHaveBeenLastCalledWith(b.id)
    tick({ dt: 0.1 })
    expect(exit).not.toHaveBeenCalled()
    const mentor = draw.getObjectByName(b.mentor)!
    const advance = (seconds = 6) => {
      for (let i = 0; i < seconds * 20; i++) tick({ dt: 0.05 })
    }
    g.time.hour = 8
    advance()
    expect(mentor.position.x).toBe(105.5)
    g.act('workshops:inspect', { actor, x: 105, z: 105 })
    expect(speak).toHaveBeenCalledTimes(2)
    speak.mockClear()
    actor.transform!.z = 105.5
    actor.transform!.x = 106.5
    g.time.hour = 16
    advance()
    expect(mentor.position.x).toBe(105.5)
    actor.transform!.z = 113.5
    advance()
    expect(mentor.position.x).toBe(109.5)
    g.time.hour = 21
    advance(3)
    expect(mentor.position.x).toBe(107.5)
    advance()
    expect(mentor.position.x).toBe(105.5)
    advance(12)
    expect(mentor.position.x).toBe(107.5)
    actor.transform!.x = 108.5
    actor.transform!.z = 115.5
    tick({ dt: 0.1 })
    expect(exit).toHaveBeenCalledWith(actor)
    exit.mockClear()
    for (const id of b.recipes) {
      g.registry('items').register({ id: id + '_default', model: id } as never, 'test')
      book.value = record(book.value, id, id + '_default', { quality: 'mythical', color: '#abcdef' })
    }
    for (const [i, works] of [...b.shows.map((s) => s.works), [b.study, b.project]].entries()) book.value = display(book.value, b.id + '/' + i, works)
  }
  visit(api, hall)
  expect(despawn).toHaveBeenCalledTimes(3)
  g.events.emit('session:started', { loaded: true, slot: 'test' })
  const stands = layout(trades, hall, book.value)
  expect(stands).toHaveLength(30)
  for (const b of trades) for (const id of b.recipes) expect(draw.getObjectByName(id)?.userData.finish.color).toBe('#abcdef')
  interiors.current = null
  g.events.emit('interior:changed', { id: null })
  expect(draw.children[0]?.children).toHaveLength(0)
})

it('builds nonempty Three.js models that fit their pedestals and the artisan aisle', async () => {
  const models = new Registry('models', ModelDefSchema)
  const rigs = new Registry('rigs', RigDefSchema)
  const library = new ModelLibrary(models, rigs)
  for (const def of file('models')) models.register(def, 'workshops')
  for (const def of file('rigs')) rigs.register(def, 'workshops')
  for (const b of trades)
    for (const id of [...b.recipes, b.mentor, b.tool]) {
      const rig = rigs.get(id)
      for (const part of rig?.parts ?? [{ model: id }]) await library.getModel(part.model!)
      const obj = rig ? library.createRig(id) : library.createVoxel(id, { finish: { quality: 'mythical', color: '#d76589' } })
      const size = new THREE.Box3().setFromObject(obj, true).getSize(new THREE.Vector3())
      expect(size.x * size.y * size.z, id).toBeGreaterThan(0)
      const scale = rig ? 1 : 0.62
      if (id === b.mentor) {
        for (let i = 0; i < 24; i++) {
          obj.rotation.y = (i * Math.PI) / 12
          const box = new THREE.Box3().setFromObject(obj, true)
          expect(box.max.z, id).toBeLessThan(0.5 + aisleOffset)
        }
      } else expect(Math.max(size.x, size.z) * scale, id).toBeLessThan(1)
      expect(size.y * scale, id).toBeLessThan(3)
    }
  library.clear()
})
it("shapes the workshops' goods smoothly, inside the room their voxels take and in all their colours", () => {
  const defs = ModelDefSchema.array().parse(file('models'))
  // (blanks are two-coloured bricks; the rest have a band, a lip, a handle)
  const plain = new Set(['clay', 'glass'])
  const smooth = [
    'vase',
    'bottle',
    'bowl',
    'urn',
    'beaker',
    'teapot',
    'lantern',
    'spire',
    'clay',
    'glass',
    'basket',
    'crib',
    'tray',
    'stool',
    'chair',
    'trunk',
    'canoe',
    'rack',
    'linen',
    'cushion',
    'banner',
    'pouf',
    'quilt',
    'tent',
    'bolster',
    'screen',
    'doll',
    'loom',
    'trellis',
    'arbor',
  ]
  for (const name of smooth) {
    const d = defs.find((x) => x.id === 'workshops:' + name)!
    expect(d.sdf, name).toBeTruthy()
    const g = buildSdfGeometry(d.sdf!, d.palette, [0, 0, 0])
    expect(g.position.length, name).toBeGreaterThan(600)
    // layers: bottom → top, rows back → front, characters left → right
    const size = [d.layers![0]![0]!.length, d.layers!.length, d.layers![0]!.length]
    for (let a = 0; a < 3; a++) {
      expect(g.min[a], `${name} min ${a}`).toBeGreaterThanOrEqual(-0.6)
      expect(g.max[a], `${name} max ${a}`).toBeLessThanOrEqual(size[a]! + 0.6)
    }
    // (more than one colour: a band, a lip, a handle)
    expect(new Set(g.colorIndex).size, name).toBeGreaterThanOrEqual(plain.has(name) ? 2 : 3)
  }
})
