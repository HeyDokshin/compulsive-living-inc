/** The pictures of tools/shots.mjs wait for everybody who is in them: a character without its file is a view with nothing in it. */
import { Group, Mesh, Scene } from 'three'
import { expect, it } from 'vitest'
import { SkinnedLibrary } from '../../src/engine/models/SkinnedLibrary'
import { ModelDefSchema } from '../../src/engine/models/defs'
import { Registry } from '../../src/engine/registry/Registry'
import { createSceneUniforms } from '../../src/engine/render/SceneUniforms'
import { bodiless } from '../../tools/shotBodies.mjs'

it('names those in the picture whose file is on its way, and nobody else', () => {
  const library = new SkinnedLibrary(createSceneUniforms(), new Registry('models', ModelDefSchema))
  Object.assign(library, { load: () => new Promise(() => undefined) })
  const [coming, there, away] = ['t:cat', 't:fox', 't:owl'].map((id) => library.create(id))
  there!.add(new Mesh())
  away!.visible = false
  const scene = new Scene().add(new Group().add(coming!), there!, away!, new Mesh())
  expect(bodiless(scene)).toEqual(['t:cat'])
  coming!.add(new Mesh())
  expect(bodiless(scene)).toEqual([])
})
