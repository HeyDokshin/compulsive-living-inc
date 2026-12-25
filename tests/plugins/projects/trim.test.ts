/** The trim of the star deck and the pier, and the greenhouse floor: drawn anew when something changed, and a look at them costs nothing. */
import * as THREE from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import type { Entity, PluginApi } from '@sdk'
import type { GamePlugin } from '../../../src/engine/Game'
import { headless } from '../../../src/engine/headless/HeadlessGame'
import type { ProjectDef } from '../../../src/plugins/projects/defs'
import { setupGreenhouse } from '../../../src/plugins/projects/greenhouse'
import type { Site } from '../../../src/plugins/projects/site'
import { setupDeckTrim } from '../../../src/plugins/projects/trim'

afterEach(() => vi.restoreAllMocks())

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
  const api = {
    render: {
      three: THREE,
      stylize: (m: THREE.Material) => m,
      add: (o: THREE.Object3D) => (scene.add(o), o),
      ground: { lift, snowDepth: () => 0 },
      camera: { forwardXZ: () => ({ x: 0, z: -1 }) },
    },
    interiors,
    engineConfig: { render: { terrain } },
    entities: { query: (...keys: string[]) => things.filter((e) => keys.every((k) => k in e)) },
    services: { find: () => undefined },
    systems: { add: (s: { run: (typeof systems)[number] }) => void systems.push(s.run) },
    onDispose: () => undefined,
  } as unknown as PluginApi
  return { api, scene, interiors, terrain, lift, frame: () => systems.forEach((run) => run({ dt: 1 / 60 })) }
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
  setupGreenhouse(s.api)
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
