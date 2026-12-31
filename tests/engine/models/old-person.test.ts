/** A mod whose people are still put together of voxels loads, and is told so once: a prefab, a model given to somebody, `models.rig`. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Entities } from '../../../src/engine/ecs/Entities'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import { createModelsApi } from '../../../src/engine/plugins/api/models'
import { Registry } from '../../../src/engine/registry/Registry'

const BODY = { size: [1, 1, 1], color: '#fff', anchor: 'bottom' }
let warned: string[]
beforeEach(() => {
  warned = []
  vi.spyOn(console, 'warn').mockImplementation((...a) => void warned.push(a.join(' ')))
})
afterEach(() => void vi.restoreAllMocks())

const entities = () => {
  const prefabs = new Registry('prefabs')
  return { prefabs, them: new Entities(prefabs as never, new EventBus() as never, new Hooks() as never) }
}

it.each<[string, object]>([
  ['t:fox', { shape: 'rig', ref: 'core:chibi', skin: 't:fox', parts: { head: 't:head' } }],
  ['core:chibi', { shape: 'rig', ref: 'core:chibi', parts: { head: 't:head' } }],
  ['t:cat', { shape: 'skinned', ref: 't:cat', parts: { hat: 't:hat' } }],
  ['t:hero', { shape: 'skinned', ref: 'player:boy', skin: 't:hero' }],
])('a prefab of %s is told of once, however many come', (who, model) => {
  const { prefabs, them } = entities()
  prefabs.register({ id: 't:one', components: { model: { ...BODY, ...model } } } as never, 't')
  for (let i = 0; i < 3; i++) them.spawn('t:one')
  expect(warned).toHaveLength(1)
  expect(warned[0]).toContain(`"${who}"`)
  expect(warned[0]).toContain("shape: 'skinned'")
})

it('…and so is a rig asked for with a skin', () => {
  const rigs: string[] = []
  const models = createModelsApi({ modelLibrary: { createRig: (id: string) => void rigs.push(id) } } as never, (undo) => undo)
  models.rig('t:clerk', { skin: 't:owl' } as never)
  models.rig('t:beetle', { parts: { wingL: 't:wing' } })
  expect(rigs).toEqual(['t:clerk', 't:beetle'])
  expect(warned).toEqual([expect.stringContaining('"t:owl"')])
})

it('characters, trees and insects are not', () => {
  const { them } = entities()
  for (const model of [
    { shape: 'skinned', ref: 'player:boy', wear: { hat: 'worn:beret' } },
    { shape: 'rig', ref: 'nature:tree', parts: { fruitA: 'nature:none' } },
    { shape: 'voxel', ref: 'core:chest' },
  ])
    them.spawn({ model: { ...BODY, ...model } } as never)
  expect(warned).toEqual([])
})
