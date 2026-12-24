/** The model library forgets what it built only when the models are not what they were. */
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
