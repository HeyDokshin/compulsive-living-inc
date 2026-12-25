import { Group, Mesh, Quaternion, type Object3D } from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { SkinnedLibrary } from '../../../src/engine/models/SkinnedLibrary'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { LAYS, type SkinnedAnim } from '../../../src/engine/models/skinnedTypes'

const uniforms = createSceneUniforms()

const open: SkinnedLibrary[] = []
afterEach(() => {
  for (const lib of open.splice(0)) lib.dispose()
})

/** A library whose files arrive when the test says so. */
function library(attachment?: unknown) {
  const arrive: Array<() => void> = []
  const lib = new SkinnedLibrary(uniforms, { get: () => ({ skinned: { attachment } }) } as never)
  const template = () => {
    const scene = new Group()
    const joint = new Group()
    joint.name = 'joint'
    joint.position.y = 1
    joint.rotation.x = Math.PI / 2
    scene.add(new Mesh(), joint)
    const lays = Object.fromEntries(LAYS.map((name) => [name, []]))
    const none = { lays, soft: [], idleRise: 0 }
    return { scene, scale: 1, clips: new Map(), roles: {}, hits: {}, grip: new Quaternion(), ...none }
  }
  Object.assign(lib, { load: () => new Promise((done) => arrive.push(() => done(template()))) })
  open.push(lib)
  return { lib, arrive }
}
/** Lets what was promised so far come true: for what must NOT happen after it (what must is waited for by `expect.poll`). */
const flushPromises = () => new Promise((done) => setTimeout(done))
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
    // the file that came is of the dropped models: it is asked for again, and nothing is shown yet
    await expect.poll(() => arrive.length).toBe(2)
    expect(meshes(view)).toBe(0)
    arrive[1]!()
    await expect.poll(() => meshes(view)).toBe(1)
  })

  it('a view let go, or a library closed, asks for nothing more', async () => {
    const { lib, arrive } = library()
    const gone = lib.create('a:b')
    ;(gone.userData.skinned as { dispose(): void }).dispose()
    lib.clear()
    arrive[0]!()
    await flushPromises()
    expect(arrive).toHaveLength(1)
    const late = lib.create('a:b')
    lib.dispose()
    arrive[1]!()
    await flushPromises()
    expect(arrive).toHaveLength(2)
    expect(meshes(gone) + meshes(late)).toBe(0)
  })
})

it('attaches clothing to one clone in bind space and follows its bone', async () => {
  const { lib, arrive } = library({ slot: 'wrap', bone: 'joint', at: [0, 2, 0], scale: [1, 1, 1] })
  const wrap = new Group()
  const dressed = lib.create('a:b', (slot) => (slot === 'wrap' ? wrap : undefined))
  const plain = lib.create('a:b')
  arrive[0]!()
  await expect.poll(() => wrap.parent?.name).toBe('joint')
  const joint = dressed.getObjectByName('joint')!
  expect(wrap.parent).toBe(joint)
  expect(plain.getObjectByName('joint')!.children).toHaveLength(0)
  joint.position.y += 1
  dressed.updateMatrixWorld()
  expect(wrap.matrixWorld.elements[13]).toBeCloseTo(3)
})

it('what one wears tilts as one moves, and in other clothes one starts at rest', async () => {
  const { lib, arrive } = library({ slot: 'wrap', bone: 'joint', at: [0, 2, 0], scale: [1, 1, 1], tilt: 10 })
  const dress = async () => {
    const wrap = new Group()
    const view = lib.create('a:b', () => wrap)
    if (arrive.length) arrive.pop()!()
    await expect.poll(() => wrap.parent).not.toBeNull()
    return { view, wrap, rest: wrap.quaternion.clone(), anim: view.userData.skinned as SkinnedAnim }
  }
  const { view, wrap, rest, anim } = await dress()
  anim.update(1 / 60)
  expect(wrap.quaternion.angleTo(rest)).toBeLessThan(1e-3)
  for (let i = 0; i < 6; i++) {
    view.position.x += 0.05
    anim.update(1 / 60)
  }
  expect(wrap.quaternion.angleTo(rest)).toBeGreaterThan(0.05)
  const other = await dress()
  other.view.position.copy(view.position)
  other.anim.update(1 / 60)
  expect(other.wrap.quaternion.angleTo(other.rest)).toBeLessThan(1e-3)
})
