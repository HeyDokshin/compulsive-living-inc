import { it, expect } from 'vitest'
import { Registry } from '../../../src/engine/registry/Registry'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

it('a preloaded model is ready at once: its lamps are known without waiting', async () => {
  const models = new Registry('models', ModelDefSchema)
  models.register(
    ModelDefSchema.parse({
      id: 'test:lamp_post',
      scale: 0.125,
      layers: [['a']],
      palette: { a: '#ffffff' },
      lights: [{ at: [0, 1, 0], color: '#ffb469', intensity: 1, reach: 3 }],
    }),
    'test',
  )
  const lib = new ModelLibrary(createSceneUniforms(), models, new Registry('rigs', RigDefSchema))
  try {
    expect(lib.lampsOf('test:lamp_post')).toEqual([])
    await lib.preload(['test:lamp_post', 'test:missing'])
    expect(lib.lampsOf('test:lamp_post')).toHaveLength(1)
  } finally {
    lib.dispose()
  }
})
