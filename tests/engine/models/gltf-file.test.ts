/** Reading a part of a .glb: the clips without the body they come with, and the body without them. */
import { readFileSync } from 'node:fs'
import type { Mesh } from 'three'
import { expect, it } from 'vitest'
import { onlyPart, readGltf } from '../../../src/engine/models/gltfFile'
import { rootBone } from '../../../src/engine/models/skinnedTemplate'

const boy = `data:model/gltf-binary;base64,${readFileSync('content/player/models/boy.glb').toString('base64')}`

it('the clips of a character are read with their bones and nothing to draw', async () => {
  // (there are no pictures to be read in Node: were they asked for, this would not come back)
  const { scene, animations } = await readGltf(boy, 'motion')
  expect(animations.map((c) => c.name)).toContain('Walking')
  const root = rootBone(scene)!
  expect(animations[0]!.tracks.map((t) => t.name)).toContain(`${root.name}.position`)
  let meshes = 0
  scene.traverse((o) => void (meshes += (o as Mesh).isMesh ? 1 : 0))
  expect(meshes).toBe(0)
})

it('a body is read without its clips, on its bones', () => {
  const json = { nodes: [{ mesh: 0, skin: 0 }], animations: [{}], meshes: [{}], skins: [{}] }
  onlyPart(json, 'body')
  expect(json).toEqual({ nodes: [{ mesh: 0, skin: 0 }], meshes: [{}], skins: [{}] })
})
