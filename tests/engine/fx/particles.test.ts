/** Particles: what goes to the graphics card a frame is what there is to draw. */
import { type InstancedMesh, Scene } from 'three'
import { expect, it } from 'vitest'
import { ParticleDefSchema } from '../../../src/engine/fx/defs'
import { Particles } from '../../../src/engine/fx/Particles'
import { Registry } from '../../../src/engine/registry/Registry'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

const DT = 1 / 60

function stage() {
  const presets = new Registry('particles', ParticleDefSchema)
  presets.register({ id: 't:chips', count: 10, life: [0.3, 0.4] } as never, 't')
  presets.register({ id: 't:sparks', count: 5, life: [0.3, 0.4], glow: true } as never, 't')
  const scene = new Scene()
  const particles = new Particles(createSceneUniforms(), scene, presets)
  const [lit, glow] = scene.children as [InstancedMesh, InstancedMesh]
  const uploads = (m: InstancedMesh) => m.instanceMatrix.version + m.instanceColor!.version
  /** Uploads of the two meshes in so many frames. */
  const frames = (n: number) => {
    const was = [uploads(lit), uploads(glow)]
    for (let i = 0; i < n; i++) particles.update(DT)
    return [uploads(lit) - was[0]!, uploads(glow) - was[1]!]
  }
  return { particles, frames, lit, glow }
}

it('nothing is uploaded while there is nothing', () => {
  const { particles, frames, lit, glow } = stage()
  expect(frames(60)).toEqual([0, 0])
  // still in the scene for the renderer: hidden, its shader would be made at the first burst
  expect([lit.visible, glow.visible, lit.count, glow.count]).toEqual([true, true, 0, 0])
  particles.dispose()
})

it('a burst is uploaded each frame it lives, by the mesh that draws it, and no longer', () => {
  const { particles, frames, lit, glow } = stage()
  particles.burst('t:chips', { x: 0, y: 0, z: 0 })
  expect(frames(5)).toEqual([10, 0])
  expect([lit.count, glow.count]).toEqual([10, 0])
  particles.burst('t:sparks', { x: 0, y: 0, z: 0 })
  expect(frames(1)).toEqual([2, 2])
  expect([lit.count, glow.count]).toEqual([10, 5])
  frames(60)
  expect([particles.count, lit.count, glow.count]).toEqual([0, 0, 0])
  expect(frames(60)).toEqual([0, 0])
  particles.dispose()
})
