/** What a plugin has let go of itself is let go of by the engine too: not kept, nor undone once more, when it unloads. */
import { Group, Mesh, PlaneGeometry, Scene } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { HeadlessGame } from '../../../src/engine/headless/HeadlessGame'
import { orQuiet } from '../../../src/engine/headless/quiet'
import { createPluginScope } from '../../../src/engine/plugins/createPluginApi'
import { BlockSurfaces } from '../../../src/engine/render/BlockSurfaces'
import { IsoCamera } from '../../../src/engine/render/IsoCamera'
import { DisposableStack } from '../../../src/engine/util/disposables'

/** A plugin's API over a game that draws nothing, but has a scene and a camera; `kept()` is how much waits for its unloading. */
function plugin() {
  const tracked = vi.spyOn(DisposableStack.prototype, 'add')
  const game = new HeadlessGame()
  const surfaces = new BlockSurfaces(
    { water: undefined, ground: undefined } as never,
    { table: { tiles: new Float32Array(4096) } } as never,
    { peek: () => 1 } as never,
    { render: { terrain: { swell: 0, swellScale: 1 } } } as never,
  )
  const scene = new Scene()
  const iso = new IsoCamera(game.engineConfig.camera)
  const createBlockSurface = (...a: Parameters<BlockSurfaces['create']>) => surfaces.create(...a)
  Object.assign(game, { renderer: orQuiet({ scene, iso, createBlockSurface }), camera: { follow: null, placed: false } })
  const scope = createPluginScope(orQuiet(game) as never, { id: 'probe', version: '1.0.0', setup() {} })
  // (the first thing tracked tells which stack is the plugin's)
  tracked.mockClear()
  scope.api.onDispose(() => {})
  const stack = tracked.mock.contexts[0] as unknown as { items: unknown[] }
  return { game, scene, iso, api: scope.api, unload: () => scope.dispose(), kept: () => stack.items.length - 1 }
}

describe('what a plugin let go of itself', () => {
  it('is undone once: by the plugin, and not again as it unloads', () => {
    const { game, api, kept, unload } = plugin()
    let undone = 0
    vi.spyOn(game.input, 'onGesture').mockImplementation(() => () => void undone++)
    const [a, b] = [api.input.onGesture(() => {}), api.input.onGesture(() => {})]
    expect([typeof b, kept()]).toEqual(['function', 2])
    a()
    a()
    expect([undone, kept()]).toEqual([1, 1])
    unload()
    expect(undone).toBe(2)
  })

  it('an ear for changes in a registry', () => {
    const { api, kept, unload } = plugin()
    const registry = api.createRegistry('probe:things')
    const before = kept()
    const heard: string[] = []
    for (let i = 0; i < 5; i++) registry.onChange(() => void heard.push('gone'))()
    expect(kept()).toBe(before)
    registry.onChange(({ id }) => void heard.push(id))
    registry.register({ id: 'probe:one' })
    unload()
    expect(heard).toEqual(['probe:one'])
  })

  it('a hold on the player', () => {
    const { game, api, kept, unload } = plugin()
    for (let i = 0; i < 5; i++) api.control.hold('probe:shot', { controls: true })()
    expect([game.ui.holds.locked.value, kept()]).toEqual([false, 0])
    api.control.hold('probe:shot', { controls: true })
    unload()
    expect(game.ui.holds.locked.value).toBe(false)
  })

  it('a surface taken out of the scene (the sea round an islet left behind)', () => {
    const { scene, api, kept, unload } = plugin()
    const sea = () => api.render.blockSurface('core:sand', [[0, 0, 8, 8, 1]], 1, { cull: true, depth: 3 })
    for (let i = 0; i < 5; i++) {
      const mesh = sea()
      mesh.removeFromParent()
      mesh.geometry.dispose()
    }
    expect(kept()).toBe(0)
    const left = sea()
    let freed = 0
    left.geometry.addEventListener('dispose', () => void freed++)
    unload()
    expect([scene.children.length, freed]).toEqual([0, 1])
  })

  it('an object taken away for good is the plugin’s to free; the rest is freed as it unloads', () => {
    const { scene, api, kept, unload } = plugin()
    const freed: string[] = []
    const thing = (name: string) => {
      const mesh = new Mesh(new PlaneGeometry())
      mesh.geometry.addEventListener('dispose', () => void freed.push(name))
      return api.render.add(mesh, { cull: true })
    }
    const gone = thing('gone')
    const aside = thing('aside')
    thing('there')
    api.render.remove(gone)
    expect([gone.parent, kept(), freed]).toEqual([null, 2, []])
    api.render.remove(gone) // (nothing more to take)
    // out of the scene for a while: put back, it is still looked after
    aside.removeFromParent()
    scene.add(aside)
    unload()
    expect(freed.sort()).toEqual(['aside', 'there'])
    expect(scene.children).toEqual([])
  })

  it('a shot that ended, and one that did not', () => {
    const { iso, api, kept, unload } = plugin()
    for (let i = 0; i < 5; i++) api.render.camera.shot(0.1).end(0.1)
    expect([iso.taken, kept()]).toEqual([false, 0])
    const shot = api.render.camera.shot(0.1)
    expect(iso.taken).toBe(true)
    unload()
    expect(iso.taken).toBe(false)
    shot.end()
    expect(iso.taken).toBe(false)
  })

  it('whom the camera follows, however often it changed', () => {
    const { game, api, kept, unload } = plugin()
    const camera = (game as unknown as { camera: { follow: unknown } }).camera
    for (let i = 0; i < 5; i++) api.render.follow({ view: new Group() } as never)
    expect(kept()).toBeLessThanOrEqual(1)
    unload()
    expect(camera.follow).toBeNull()
  })

  it('leaves the camera with whom another plugin gave it', () => {
    const { game, api, unload } = plugin()
    const camera = (game as unknown as { camera: { follow: unknown } }).camera
    const theirs = {}
    api.render.follow({} as never)
    camera.follow = theirs
    unload()
    expect(camera.follow).toBe(theirs)
  })
})
