/** The shape of a plugin's API: services that may be missing, queries of entities, and what unloads with the plugin. */
import { RandomStreams } from '../../../src/engine/util/RandomStreams'
import { describe, expect, it } from 'vitest'
import { Entities } from '../../../src/engine/ecs/Entities'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import { ownName, type ApiContext } from '../../../src/engine/plugins/api/context'
import { createContentApi } from '../../../src/engine/plugins/api/content'
import { createCoreApi } from '../../../src/engine/plugins/api/core'
import { createRenderApi } from '../../../src/engine/plugins/api/render'
import { createUiApi } from '../../../src/engine/plugins/api/ui'
import { Holds } from '../../../src/engine/control/Holds'
import { createWeatherLook } from '../../../src/engine/plugins/api/weatherLook'
import { ServiceRegistry } from '../../../src/engine/plugins/ServiceRegistry'
import { Registry } from '../../../src/engine/registry/Registry'
import { RegistryHub } from '../../../src/engine/registry/RegistryHub'

/** A plugin's context over a game made of `parts`; `unload()` runs what it tracked, last first. */
function plugin(owner: string, parts: object) {
  const undo: (() => void)[] = []
  const took: string[] = []
  const ctx: ApiContext = {
    game: { random: new RandomStreams(), ...parts } as never,
    owner,
    track: (fn) => (undo.push(fn), fn),
    ns: (name) => (name.includes(':') ? name : `${owner}:${name}`),
    mine: (what, name) => ownName(owner, what, name),
    builtIn: true,
    took: (name) => void took.push(name),
  }
  return {
    ctx,
    took,
    unload: () =>
      undo
        .splice(0)
        .reverse()
        .forEach((fn) => fn()),
  }
}
const entities = () => new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)

describe('services', () => {
  it('find gives a service or undefined; get throws for one that is not there', () => {
    const services = new ServiceRegistry()
    const bees = createCoreApi(plugin('bees', { services }).ctx)
    const bears = createCoreApi(plugin('bears', { services }).ctx)
    expect(bears.services.find('bees:hives' as never)).toBeUndefined()
    expect(() => bears.services.get('bees:hives' as never)).toThrow('is not available')
    const hives = { count: () => 3 }
    bees.services.provide('bees:hives' as never, hives as never)
    expect(bears.services.find('bees:hives' as never)).toBe(hives)
  })
})

describe('registries of plugins that may be missing', () => {
  it('findRegistry gives the registry or undefined, and what is added through it is the plugin’s', () => {
    const registries = new RegistryHub()
    const p = plugin('bees', { registries, plugins: { get: () => undefined } })
    const api = createContentApi(p.ctx)
    expect(api.findRegistry('daily:sections' as never)).toBeUndefined()
    expect(() => api.registry('daily:sections' as never)).toThrow('Unknown registry')
    const sections = registries.create<{ id: string }>('daily:sections', undefined, 'daily')
    api.findRegistry('daily:sections' as never)?.register({ id: 'bees:honey' } as never)
    expect(sections.ownerOf('bees:honey')).toBe('bees')
  })
})

describe('queries of entities', () => {
  it('follow what is spawned, changed and despawned', () => {
    const ents = entities()
    const api = createCoreApi(plugin('bees', { entities: ents }).ctx)
    const solid = api.entities.query('blocker', 'transform')
    expect(solid.size).toBe(0)
    expect(solid.first).toBeUndefined()
    const rock = api.entities.spawn({ transform: { x: 1, y: 0, z: 1, rotY: 0 }, blocker: { w: 1, d: 1 } })
    api.entities.spawn({ transform: { x: 2, y: 0, z: 2, rotY: 0 } })
    expect([...solid]).toEqual([rock])
    expect(solid.first).toBe(rock)
    expect(api.entities.has(rock)).toBe(true)
    api.entities.unset(rock, 'blocker')
    expect(solid.size).toBe(0)
    api.entities.set(rock, 'blocker', { w: 2, d: 2 })
    expect(solid.size).toBe(1)
    api.entities.despawn(rock)
    expect(api.entities.has(rock)).toBe(false)
    expect(solid.size).toBe(0)
  })

  it('are one view however often asked, and stop telling an unloaded plugin', () => {
    const ents = entities()
    const p = plugin('bees', { entities: ents })
    const api = createCoreApi(p.ctx)
    expect(api.entities.query('blocker', 'transform')).toBe(api.entities.query('blocker', 'transform'))
    const seen: string[] = []
    api.entities.query('blocker').onAdded(() => seen.push('in'))
    const off = api.entities.query('blocker').onRemoved(() => seen.push('out'))
    const rock = ents.spawn({ blocker: { w: 1, d: 1 } })
    ents.despawn(rock)
    expect(seen).toEqual(['in', 'out'])
    off()
    ents.despawn(ents.spawn({ blocker: { w: 1, d: 1 } }))
    expect(seen).toEqual(['in', 'out', 'in'])
    p.unload()
    ents.spawn({ blocker: { w: 1, d: 1 } })
    expect(seen).toEqual(['in', 'out', 'in'])
  })
})

/** The parts of the renderer the weather's look is kept in. */
function renderer() {
  const level = (value = 0) => ({ value })
  return {
    clouds: 0,
    cloudCover: 0,
    overcast: 0,
    mist: 0,
    mistPools: { amount: 0 },
    uniforms: {
      terrain: {
        uSnow: level(),
        uIce: level(),
        uLitter: level(),
        uStars: level(),
        uWetness: level(),
        uWetOpen: level(),
        uWetShade: level(),
        uRain: level(),
        uLawnTint: { value: [1, 1, 1] as [number, number, number] },
        uLitterA: { value: [0.85, 0.35, 0.1] as [number, number, number] },
        uLitterB: { value: [0.95, 0.6, 0.15] as [number, number, number] },
      },
      style: { uFrost: level(), uWind: level(1) },
      water: { uSeaGlow: level() },
    },
  }
}

describe('the weather’s look', () => {
  it('is set within its limits', () => {
    const r = renderer()
    const look = createWeatherLook({ renderer: r } as never, () => {})
    look.set({ snow: 2, rain: 3, mist: -1, clouds: 0.4, frost: 0.5, lawn: '#ff0000', litterColors: ['#000000', '#ffffff'], pools: 0.6, seaGlow: 1.5 })
    expect(r.mistPools.amount).toBe(0.6)
    expect(r.uniforms.water.uSeaGlow.value).toBe(1)
    expect(r.uniforms.terrain.uSnow.value).toBe(1)
    expect(r.uniforms.terrain.uRain.value).toBe(3)
    expect(r.mist).toBe(0)
    expect(r.clouds).toBe(0.4)
    expect(r.uniforms.style.uFrost.value).toBe(0.5)
    expect(r.uniforms.terrain.uLawnTint.value).toEqual([1, 0, 0])
    expect(r.uniforms.terrain.uLitterA.value).toEqual([0, 0, 0])
    expect(r.uniforms.terrain.uLitterB.value).toEqual([1, 1, 1])
  })

  it('goes back to what it was before the plugin, and only in what the plugin changed', () => {
    const r = renderer()
    const seasons = plugin('seasons', {})
    const sky = plugin('sky', {})
    const a = createWeatherLook({ renderer: r } as never, seasons.ctx.track)
    const b = createWeatherLook({ renderer: r } as never, sky.ctx.track)
    a.set({ snow: 0.3 })
    a.set({ snow: 0.9, lawn: '#00ff00', litterColors: ['#000000', '#000000'] })
    a.wind(2.5)
    b.set({ clouds: 0.7, seaGlow: 0.5, pools: 0.4 })
    seasons.unload()
    expect(r.uniforms.terrain.uSnow.value).toBe(0)
    expect(r.uniforms.terrain.uLawnTint.value).toEqual([1, 1, 1])
    expect(r.uniforms.terrain.uLitterA.value).toEqual([0.85, 0.35, 0.1])
    expect(r.uniforms.style.uWind.value).toBe(1)
    expect(r.clouds).toBe(0.7)
    expect(r.uniforms.water.uSeaGlow.value).toBe(0.5)
    sky.unload()
    expect(r.clouds).toBe(0)
    expect(r.uniforms.water.uSeaGlow.value).toBe(0)
    expect(r.mistPools.amount).toBe(0)
  })
})

describe('who plays', () => {
  it('is the entity with a player and a place, asked of the engine once; none before an island is entered', () => {
    const first = { value: undefined as unknown }
    const asked: string[][] = []
    const world = {
      with: (...keys: string[]) => (
        asked.push(keys),
        {
          get first() {
            return first.value
          },
        }
      ),
    }
    const api = createCoreApi(plugin('hud', { entities: { world } }).ctx)
    expect(asked).toEqual([])
    expect(api.entities.player()).toBeUndefined()
    const me = { player: {}, transform: { x: 1, y: 2, z: 3, rotY: 0 } }
    first.value = me
    expect(api.entities.player()).toBe(me)
    expect(api.entities.player()).toBe(me)
    expect(asked).toEqual([['player', 'transform']])
  })
})

describe('what a plugin switched on in the picture', () => {
  it('a ground layer and the water’s character are taken away with the plugin, once', () => {
    const calls: string[] = []
    const game = {
      blocks: { resolve: () => [] },
      renderer: {
        cover: { setLayer: (id: string, layer: unknown) => calls.push(`${id}:${layer ? 'on' : 'off'}`), layerChanged: () => {} },
        water: {
          setCharacter: (map: unknown) => calls.push(`character:${map ? 'on' : 'off'}`),
          setContact: (c: unknown) => calls.push(`contact:${c ? 'on' : 'off'}`),
        },
      },
    }
    const p = plugin('trails', game)
    const api = createRenderApi(p.ctx)
    const map = { sizeX: 2, sizeZ: 2, data: new Uint8Array(4) }
    api.render.ground.layer('trails:wear', { map })
    api.render.ground.layer('trails:wear', { map, bare: true })
    api.render.water.setCharacter({} as never)
    api.render.water.setContact(null)
    expect(() => api.render.ground.layer('wear', { map })).toThrow('must be named "trails:…"')
    calls.length = 0
    p.unload()
    expect(calls.sort()).toEqual(['character:off', 'trails:wear:off'])
  })
})

describe('a hold on the player', () => {
  const game = () => ({ ui: { holds: new Holds(() => false) } })
  it("is under the plugin's own name", () => {
    const p = plugin('ladder', game())
    const control = createUiApi(p.ctx).control
    expect(() => control.hold('player:walk')).toThrow(/ladder/)
    control.hold('ladder:climb', { freeze: true })
    expect([control.free, control.locked, control.frozen]).toEqual([false, true, true])
  })
  it('ends with the plugin that took it, and leaves the others', () => {
    const g = game()
    const scenes = plugin('scenes', g)
    const photo = plugin('hud', g)
    createUiApi(scenes.ctx).control.hold('scenes:stage', { controls: true, hideHud: true })
    createUiApi(photo.ctx).control.hold('hud:photo', { hideHud: true })
    scenes.unload()
    expect([g.ui.holds.locked.value, g.ui.holds.cinema.value]).toEqual([false, true])
    photo.unload()
    expect(g.ui.holds.free).toBe(true)
  })
})

describe("what a plugin takes of another's", () => {
  it('is noted for a service, a registry that is missing, and what a registry holds, but not for adding to one', () => {
    const registries = new RegistryHub()
    registries.create<{ id: string }>('daily:sections', undefined, 'daily')
    registries.create<{ id: string }>('blocks', undefined, 'engine')
    // (the phone is in the game and loads after the garden; nobody has a minimap)
    const plugins = { get: (id: string) => (id === 'phone' ? { id } : undefined) }
    const p = plugin('garden', { registries, services: new ServiceRegistry(), plugins })
    const content = createContentApi(p.ctx) as unknown as {
      registry(name: string): { register(e: { id: string }): unknown; ids(): string[] }
      findRegistry(name: string): { register(e: { id: string }): unknown; ids(): string[] } | undefined
    }
    content.findRegistry('daily:sections')?.register({ id: 'garden:harvest' })
    content.registry('blocks').ids()
    expect(p.took).toEqual([])
    content.findRegistry('daily:sections')?.ids()
    content.findRegistry('minimap:marks')
    content.findRegistry('phone:apps')?.register({ id: 'garden:app' })
    ;(createCoreApi(p.ctx).services.find as (name: string) => unknown)('weather:forecast')
    expect(p.took).toEqual(['daily:sections', 'minimap:marks', 'weather:forecast'])
    // what went into the phone's registry ahead of the phone is there when the phone makes it
    expect(registries.has('phone:apps')).toBe(false)
    expect(registries.create('phone:apps', undefined, 'phone').ids()).toEqual(['garden:app'])
  })
})
