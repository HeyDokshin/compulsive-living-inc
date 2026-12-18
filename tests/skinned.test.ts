import { Group, Mesh, Quaternion, type Object3D } from 'three'
import { describe, expect, it } from 'vitest'
import { SkinnedLibrary } from '../src/engine/models/SkinnedLibrary'

/** A library whose files arrive when the test says so. */
function library() {
  const arrive: Array<() => void> = []
  const lib = new SkinnedLibrary({ get: () => ({ skinned: {} }) } as never)
  const template = () => {
    const scene = new Group()
    scene.add(new Mesh())
    const none = { hold: [], grab: [], breath: [], lean: [], pitch: [], glance: [], sway: [] }
    return { scene, scale: 1, clips: new Map(), roles: {}, hits: {}, grip: new Quaternion(), ...none }
  }
  Object.assign(lib, { load: () => new Promise((done) => arrive.push(() => done(template()))) })
  return { lib, arrive }
}
const settle = () => new Promise((done) => setTimeout(done))
const meshes = (o: Object3D) => {
  let n = 0
  o.traverse((c) => void (n += c instanceof Mesh ? 1 : 0))
  return n
}

describe('skinned characters', () => {
  it('asked for before the models were dropped, one still gets its body', async () => {
    const { lib, arrive } = library()
    const view = lib.create('a:b')
    lib.clear()
    arrive[0]!()
    await settle()
    expect(meshes(view)).toBe(0)
    arrive[1]!()
    await settle()
    expect(meshes(view)).toBe(1)
  })

  it('a view let go, or a library closed, asks for nothing more', async () => {
    const { lib, arrive } = library()
    const gone = lib.create('a:b')
    ;(gone.userData.skinned as { dispose(): void }).dispose()
    lib.clear()
    arrive[0]!()
    await settle()
    expect(arrive).toHaveLength(1)
    const late = lib.create('a:b')
    lib.dispose()
    arrive[1]!()
    await settle()
    expect(arrive).toHaveLength(2)
    expect(meshes(gone) + meshes(late)).toBe(0)
  })
})
