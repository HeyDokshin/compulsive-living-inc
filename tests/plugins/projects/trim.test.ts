/** The trim of the star deck and the pier, and the greenhouse floor: drawn anew when something changed, and a look at them costs nothing. */
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Entity, PluginApi } from '@sdk'
import type { GamePlugin } from '../../../src/engine/Game'
import { headless } from '../../../src/engine/headless/HeadlessGame'
import type { ProjectDef, StageDef } from '../../../src/plugins/projects/defs'
import { setupGreenhouse } from '../../../src/plugins/projects/greenhouse'
import type { ProjectsConfig } from '../../../src/plugins/projects/config'
import type { Site } from '../../../src/plugins/projects/site'
import { setupDeckTrim } from '../../../src/plugins/projects/trim'

afterEach(() => vi.restoreAllMocks())

const cfg = { glassLamp: 1, glassReach: 4, glassFade: 0.2 } as ProjectsConfig

const site = (x: number, z: number, built = true): Site => ({
  built,
  entrance: { x, z: z - 1, y: 5 },
  cells: Array.from({ length: 8 }, (_, i) => ({ x: x + (i % 2), z: z + Math.floor(i / 2), y: 4, before: 'a', after: 'projects:boardwalk' as const })),
})

/** The least of the api these two ask for; `frame` runs what they put in the render phase. */
function stage(things: Partial<Entity>[] = []) {
  const scene = new THREE.Scene()
  const systems: Array<(c: { dt: number }) => void> = []
  const interiors = { current: null as string | null }
  const terrain = { style: 'round', swell: 1, swellScale: 1, hills: 1, hillScale: 1, hillCoverage: 1 }
  const lift = vi.fn(() => 0)
  const time = { sunHour: 12, season: 'summer' }
  const lamps = vi.fn()
  const dissolve = vi.fn<(thing: THREE.Object3D, share: number) => void>()
  const dryUnder = vi.fn()
  const grass = vi.fn<(id: string, cells: ReadonlySet<number> | null) => void>()
  const level = vi.fn<(id: string, cells: ReadonlySet<number> | null, over?: number) => void>()
  const snow = vi.fn<(id: string, cells: ReadonlySet<number> | null) => void>()
  const forward = { x: 0, z: -1 }
  const eye = new THREE.Vector3(10, 5, 12)
  const made = (name: string) => Object.assign(new THREE.Group(), { name })
  const api = {
    render: {
      three: THREE,
      stylize: (m: THREE.Material) => m,
      add: (o: THREE.Object3D) => (scene.add(o), o),
      remove: (o: THREE.Object3D) => void scene.remove(o),
      models: {
        voxel: (id: string, o?: { far?: boolean }) => made(o?.far ? `${id}:far` : id),
        instanced: (id: string, places: object[]) => Object.assign(made(id), { places }),
        dissolve,
      },
      lights: { add: lamps },
      weather: { dryUnder },
      ground: { lift, flatten: level, snowDepth: () => 0 },
      camera: { forwardXZ: () => forward, target: eye },
    },
    interiors,
    engineConfig: { render: { terrain, lodDistance: 18 } },
    time,
    entities: { query: (...keys: string[]) => things.filter((e) => keys.every((k) => k in e)) },
    services: { find: (name: string) => ({ 'meadow:cover': { cleared: grass }, 'snow:cover': { swept: snow, roof: () => undefined } })[name] },
    placement: { sizeX: 64 },
    systems: { add: (s: { run: (typeof systems)[number] }) => void systems.push(s.run) },
    onDispose: () => undefined,
  } as unknown as PluginApi
  return {
    api,
    scene,
    interiors,
    terrain,
    lift,
    time,
    lamps,
    dissolve,
    dryUnder,
    grass,
    snow,
    level,
    forward,
    eye,
    frame: () => systems.forEach((run) => run({ dt: 1 / 60 })),
  }
}

it('the trim follows what is built, and only then is drawn anew', () => {
  const s = stage()
  const def = (id: string, kind: string) => ({ id, site: { kind } }) as unknown as ProjectDef
  const [house, lookout, dock, trail] = [def('house', 'house'), def('lookout', 'lookout'), def('dock', 'dock'), { id: 'trail' } as unknown as ProjectDef]
  const sites: Record<string, Site | undefined> = { house: site(1, 1), trail: undefined }
  setupDeckTrim(
    s.api,
    () => [house, trail, lookout, dock],
    (p) => sites[p.id],
  )
  s.frame()
  // a house has no trim, and a deck not built yet has none
  sites.lookout = site(10, 10, false)
  s.frame()
  expect(s.scene.children).toHaveLength(0)
  sites.lookout.built = true
  s.frame()
  const mesh = s.scene.children[0] as THREE.InstancedMesh
  const deck = mesh.count
  expect(deck).toBeGreaterThan(0)
  const drawn = () => mesh.instanceMatrix.version
  const once = drawn()
  for (let i = 0; i < 5; i++) s.frame()
  expect(drawn()).toBe(once)
  // the pier as well
  sites.dock = site(20, 10)
  s.frame()
  expect(mesh.count).toBeGreaterThan(deck)
  expect(drawn()).toBe(once + 1)
  // another island: the same decks elsewhere, then none
  sites.lookout = site(12, 10)
  s.frame()
  expect(drawn()).toBe(once + 2)
  sites.lookout = sites.dock = undefined
  s.frame()
  expect(mesh.count).toBe(0)
  s.interiors.current = 'room'
  s.frame()
  expect(mesh.visible).toBe(false)
})

it('the greenhouse floor is laid on the ground again when the ground or its place changed, and only then', () => {
  const at = { x: 10, y: 5, z: 10, rotY: 0 }
  const s = stage([{ projectProp: { project: 'projects:greenhouse', part: 'glasshouse' }, transform: at } as never])
  setupGreenhouse(
    s.api,
    cfg,
    () => 'open',
    () => undefined,
  )
  s.frame()
  const once = s.lift.mock.calls.length
  expect(once).toBeGreaterThan(0)
  for (let i = 0; i < 5; i++) s.frame()
  expect(s.lift).toHaveBeenCalledTimes(once)
  let times = 1
  const again = () => {
    s.frame()
    s.frame()
    expect(s.lift).toHaveBeenCalledTimes(once * ++times)
  }
  for (const key of ['swell', 'swellScale', 'hills', 'hillScale', 'hillCoverage'] as const) {
    s.terrain[key] = 2
    again()
  }
  s.terrain.style = 'blocks'
  again()
  at.x = 12
  again()
  at.z = 12
  again()
})

describe('the greenhouse as it is seen', () => {
  const back = { x: 10, y: 5, z: 10, rotY: 0 }
  const player = { x: 10, y: 5, z: 20, rotY: 0 }
  const house = (built: () => StageDef['build'] = () => 'open') => {
    const s = stage([
      { projectProp: { project: 'projects:greenhouse', part: 'glasshouse' }, transform: back } as never,
      { player: {}, transform: player } as never,
    ])
    setupGreenhouse(s.api, cfg, built, () => undefined)
    return s
  }
  type Bed = THREE.Group & { places: Array<{ x: number; y: number; z: number }> }
  const named = (o: THREE.Object3D, name: string) => {
    let found: Bed | undefined
    o.traverse((x) => void (x.name === name && (found = x as Bed)))
    return found
  }

  it('has the roof and the walls before the player go while they are inside, and come back', () => {
    const s = house()
    s.frame()
    expect(s.dissolve).not.toHaveBeenCalled()
    Object.assign(player, { z: 12 })
    for (let i = 0; i < 30; i++) s.frame()
    const share = new Map(s.dissolve.mock.calls.map(([thing, share]) => [thing.name + Math.sign(thing.position.x), share]))
    // the camera looks to −z: the front is before it, the back behind the player
    expect([...share]).toEqual([
      ['projects:glasshouse_front0', 0],
      ['projects:glasshouse_roof0', 0],
    ])
    const asked = s.dissolve.mock.calls.length
    s.frame()
    expect(s.dissolve).toHaveBeenCalledTimes(asked)
    Object.assign(s.forward, { x: 1, z: 0 })
    for (let i = 0; i < 30; i++) s.frame()
    const last = (name: string, x: number) => [...s.dissolve.mock.calls].reverse().find(([o]) => o.name === name && Math.sign(o.position.x) === x)?.[1]
    expect(last('projects:glasshouse_side', -1)).toBe(0)
    expect(last('projects:glasshouse_side', 1)).toBeUndefined()
    expect(last('projects:glasshouse_front', 0)).toBe(1)
    // a post goes only with both its walls
    expect(s.dissolve.mock.calls.some(([o]) => o.name === 'projects:glasshouse_post')).toBe(false)
    Object.assign(s.forward, { x: 0.7, z: -0.7 })
    for (let i = 0; i < 30; i++) s.frame()
    const gone = new Map(
      s.dissolve.mock.calls.filter(([o]) => o.name === 'projects:glasshouse_post').map(([o, share]) => [`${o.position.x},${o.position.z}`, share]),
    )
    expect([...gone]).toEqual([['-3,2', 0]])
    Object.assign(player, { z: 20 })
    for (let i = 0; i < 30; i++) s.frame()
    expect(last('projects:glasshouse_roof', 0)).toBe(1)
  })

  it('has flowers in its boxes once it is open, others in winter, and earth under every one of them', () => {
    let built: StageDef['build'] = 'furnish'
    const s = house(() => built)
    s.frame()
    const all = s.scene.children[0]!
    expect(named(all, 'projects:geranium')).toBeUndefined()
    expect(named(all, 'projects:soil')!.places).toHaveLength(12)
    built = 'open'
    s.frame()
    const flowers = named(all, 'projects:geranium')!
    // the boxes' earth: tools/models/greenhouse.py, `flower_box`
    for (const p of flowers.places) expect(p.y).toBeLessThanOrEqual((5.2 + 3.6) / 16)
    s.time.season = 'winter'
    s.frame()
    expect(named(all, 'projects:geranium')).toBeUndefined()
    expect(named(all, 'projects:fir')).toBeDefined()
  })

  it('lights its lamps at night, keeps the rain off what is in it, and is a light copy far away', () => {
    const s = house()
    s.frame()
    expect(s.lamps).not.toHaveBeenCalled()
    expect(s.dryUnder).toHaveBeenCalledTimes(1)
    const all = s.scene.children[0]!
    expect(named(all, 'projects:glasshouse_roof')!.parent!.visible).toBe(true)
    s.time.sunHour = 23
    s.eye.x = 60
    s.frame()
    expect(s.lamps).toHaveBeenCalledTimes(2)
    expect(named(all, 'projects:glasshouse_roof')!.parent!.visible).toBe(false)
    expect(named(all, 'projects:glasshouse_roof:far')!.parent!.visible).toBe(true)
    // (what is on the shelves is too small to be seen from there; the beds are not)
    const seen = (name: string) => {
      for (let o: THREE.Object3D | null = named(all, name)!; o; o = o.parent) if (!o.visible) return false
      return true
    }
    expect(['herb', 'soil', 'geranium'].filter((id) => seen(`projects:${id}`))).toEqual(['soil', 'geranium'])
    s.interiors.current = 'room'
    s.frame()
    expect(all.visible).toBe(false)
    expect(s.dryUnder).toHaveBeenLastCalledWith(null)
  })

  it('is pegged out, then begun, on the ground kept for it', () => {
    const s = stage()
    let built: StageDef['build'] | undefined
    let at: Site | undefined = site(3, 3, false)
    setupGreenhouse(
      s.api,
      cfg,
      () => built,
      () => at,
    )
    const shown = () => s.scene.children.map((c) => c.children[0]!.name)
    s.frame()
    expect(shown()).toEqual([])
    built = 'markers'
    s.frame()
    s.frame()
    expect(shown()).toEqual(['projects:glasshouse_plot'])
    built = 'deck'
    s.frame()
    expect(shown()).toEqual(['projects:glasshouse_start'])
    // it lies level, and neither grass nor snow comes through it
    const first = new Set(at.cells.map((c) => c.x + c.z * 64))
    expect(s.grass).toHaveBeenLastCalledWith('projects:plot', first)
    expect(s.snow).toHaveBeenLastCalledWith('projects:plot', first)
    expect(s.level.mock.lastCall!.slice(0, 2)).toEqual(['projects:plot', first])
    // another place was found for it
    at = site(20, 3, false)
    s.frame()
    expect(s.scene.children).toHaveLength(1)
    expect(s.scene.children[0]!.position.x).toBe(at.cells[0]!.x + 3.5)
    expect(s.grass.mock.lastCall![1]).toContain(at.cells[0]!.x + at.cells[0]!.z * 64)
    at = undefined
    s.frame()
    expect(shown()).toEqual([])
    expect(s.grass).toHaveBeenLastCalledWith('projects:plot', null)
    expect(s.snow).toHaveBeenLastCalledWith('projects:plot', null)
    expect(s.level.mock.lastCall!.slice(0, 2)).toEqual(['projects:plot', null])
  })
})

const plugins = Object.values(import.meta.glob<{ default: GamePlugin }>('../../../src/plugins/*/index.{ts,tsx}', { eager: true })).map((m) => m.default)
const contentFiles = import.meta.glob<string>('../../../content/**/*.json5', { eager: true, query: '?raw', import: 'default' })
const configFiles = import.meta.glob<string>('../../../config/*.json5', { eager: true, query: '?raw', import: 'default' })

it('on the island a frame makes no list of the projects', async () => {
  const g = await headless({ plugins, contentFiles, configFiles, island: { seed: 7 } })
  const frame = () => g.scheduler.run('render', { dt: 1 / 60 } as never)
  frame()
  let lists = 0
  for (const name of ['flatMap', 'map', 'filter'] as const) {
    const real = Array.prototype[name] as (...a: unknown[]) => unknown
    vi.spyOn(Array.prototype, name).mockImplementation(function (this: unknown[], ...a: unknown[]) {
      if (new Error().stack!.includes('src/plugins/projects/')) lists++
      return real.apply(this, a)
    } as never)
  }
  for (let i = 0; i < 5; i++) frame()
  vi.restoreAllMocks()
  expect(lists).toBe(0)
}, 60_000)
