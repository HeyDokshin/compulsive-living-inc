/** The model library forgets what it built only when the models are not what they were. */
import { BufferGeometry } from 'three'
import { expect, it, vi } from 'vitest'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { Registry } from '../../../src/engine/registry/Registry'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

const cube = (color: string) => ({ id: 't:cube', palette: { a: color }, layers: [['a']] })

it('stays as it is when the same models are registered again, and clears when one changed or the files are new', () => {
  const models = new Registry('models', ModelDefSchema)
  const library = new ModelLibrary(createSceneUniforms(), models, new Registry('rigs', RigDefSchema))
  try {
    const clear = vi.spyOn(library, 'clear')
    models.register(cube('#ff0000') as never, 'content:t')
    expect(library.refresh(1)).toBe(true)
    // a plugin reload: the pack's entries go and come back the same
    models.removeOwner('content:t')
    models.register(cube('#ff0000') as never, 'content:t')
    expect(library.refresh(1)).toBe(false)
    expect(clear).toHaveBeenCalledTimes(1)
    // the model itself changed
    models.removeOwner('content:t')
    models.register(cube('#00ff00') as never, 'content:t')
    expect(library.refresh(1)).toBe(true)
    // the files were given anew: one may have changed behind the same address
    expect(library.refresh(2)).toBe(true)
    expect(clear).toHaveBeenCalledTimes(3)
  } finally {
    library.dispose()
  }
})

it('remembers what the models were without the files themselves: in the game an address is the whole file, tens of megabytes', () => {
  const models = new Registry('models', ModelDefSchema)
  const library = new ModelLibrary(createSceneUniforms(), models, new Registry('rigs', RigDefSchema))
  const stringify = vi.spyOn(JSON, 'stringify')
  try {
    models.register({ id: 't:file', url: `data:model/gltf-binary;base64,${'A'.repeat(1 << 20)}` } as never, 'content:t')
    expect(library.refresh(1)).toBe(true)
    expect(library.refresh(1)).toBe(false)
    const longest = Math.max(...stringify.mock.results.map((r) => String(r.value).length))
    expect(longest).toBeGreaterThan(10)
    expect(longest).toBeLessThan(10_000)
    // a model that has a file now and had none is another model
    models.removeOwner('content:t')
    models.register({ id: 't:file' } as never, 'content:t')
    expect(library.refresh(1)).toBe(true)
  } finally {
    stringify.mockRestore()
    library.dispose()
  }
})

it('the lamps and chimneys of a model are where it has them now', async () => {
  const models = new Registry('models', ModelDefSchema)
  const library = new ModelLibrary(createSceneUniforms(), models, new Registry('rigs', RigDefSchema))
  const house = (height?: number) => ({
    ...{ id: 't:house', scale: 1, palette: { a: '#8a5a33' }, layers: [['a']] },
    ...(height === undefined ? {} : { smoke: [[0, height, 0]], lights: [{ at: [0, height, 0], color: '#ffffff' }] }),
  })
  let files = 0
  const heights = async (height?: number) => {
    models.removeOwner('t')
    models.register(house(height) as never, 't')
    library.refresh(++files)
    await library.preload(['t:house'])
    return [library.lampsOf('t:house'), library.chimneysOf('t:house')].map((spots) => spots.map((s) => s.y))
  }
  try {
    expect(await heights()).toEqual([[], []])
    // built on
    const [lamps, chimneys] = await heights(1)
    expect([lamps!.length, chimneys!.length]).toEqual([1, 1])
    // and higher
    const [lampsUp, chimneysUp] = await heights(9)
    expect([lampsUp![0]! - lamps![0]!, chimneysUp![0]! - chimneys![0]!]).toEqual([8, 8])
    // and gone
    expect(await heights()).toEqual([[], []])
  } finally {
    library.dispose()
  }
})

it('a model that was on its way when the library was cleared does not come back into it', async () => {
  const models = new Registry('models', ModelDefSchema)
  const library = new ModelLibrary(createSceneUniforms(), models, new Registry('rigs', RigDefSchema))
  const arrive: Array<() => void> = []
  const shape = (size: number) => ({ size: [size, size, size], geometry: new BufferGeometry() })
  Object.assign(library.meshes, {
    load: () =>
      new Promise((done) =>
        arrive.push(
          (
            (n) => () =>
              done(shape(n))
          )(arrive.length + 1),
        ),
      ),
  })
  try {
    models.register({ id: 't:thing', mesh: { file: 't:pack', node: 'a' } } as never, 'content:t')
    const first = library.getModel('t:thing')
    library.clear()
    const second = library.getModel('t:thing')
    arrive[1]!()
    arrive[0]!()
    // whoever asked first gets the new one too
    expect([(await first)!.model.size[0], (await second)!.model.size[0]]).toEqual([2, 2])
    expect(library.loads.pending).toBe(0)
  } finally {
    library.dispose()
  }
})
