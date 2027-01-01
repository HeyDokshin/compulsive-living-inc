import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Vector3,
  type Material,
  type Object3D,
} from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { SkinnedLibrary } from '../../../src/engine/models/SkinnedLibrary'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { LAYS, type Coat, type EyeSlot, type SkinnedAnim } from '../../../src/engine/models/skinnedTypes'
import { furGeometry, furOf } from '../../../src/engine/models/skinFur'
import { Ghosts } from '../../../src/engine/render/ghost'
import { createSkinFace } from '../../../src/engine/render/skinFace'
import { noPictures } from '../../helpers/models'
import { skinSurface } from '../../../src/engine/render/skinSurface'

const uniforms = createSceneUniforms()

const open: SkinnedLibrary[] = []
afterEach(() => {
  for (const lib of open.splice(0)) lib.dispose()
})

/** A library whose files arrive when the test says so. */
function library(attachment?: unknown, body?: () => object, def?: object) {
  const arrive: Array<() => void> = []
  const lib = new SkinnedLibrary(uniforms, { get: () => ({ skinned: { attachment, ...def } }) } as never)
  const template = () => {
    const scene = new Group()
    const joint = new Group()
    joint.name = 'joint'
    joint.position.y = 1
    joint.rotation.x = Math.PI / 2
    scene.add(new Mesh(), joint)
    const lays = Object.fromEntries(LAYS.map((name) => [name, []]))
    const none = { lays, soft: [], idleRise: 0 }
    return { scene, pictures: noPictures(), scale: 1, clips: new Map(), roles: {}, hits: {}, grip: new Quaternion(), ...none, ...body?.() }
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
  const { lib, arrive } = library([{ slot: 'wrap', bone: 'joint', at: [0, 2, 0], scale: [1, 1, 1], turn: [0, 0, 0] }])
  const wrap = new Group()
  const dressed = lib.create('a:b', { part: (slot) => (slot === 'wrap' ? wrap : undefined) })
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

it('puts each thing where its slot is, turned as the fit says, and nothing on a slot the model has not', async () => {
  const { lib, arrive } = library([
    { slot: 'wrap', bone: 'joint', at: [0, 1, 0], scale: [1, 1, 1], turn: [0, 0, 0] },
    { slot: 'hat', bone: 'joint', at: [0, 2, 0.5], scale: [2, 1, 2], turn: [0, 90, 0] },
  ])
  const things: Record<string, Group> = { hat: new Group(), glasses: new Group() }
  const asked: string[] = []
  const view = lib.create('a:b', { part: (slot) => (asked.push(slot), things[slot]) })
  arrive[0]!()
  await expect.poll(() => things.hat!.parent?.name).toBe('joint')
  expect(asked).toEqual(['wrap', 'hat'])
  expect(things.glasses!.parent).toBeNull()
  view.updateMatrixWorld()
  // (the way it looks, one step ahead of it: turned to the side and twice as long)
  const ahead = things.hat!.localToWorld(new Vector3(0, 0, 1))
  expect(ahead.toArray().map((n) => +n.toFixed(3) + 0)).toEqual([2, 2, 0.5])
  // a hat sits still where a fit asks for no tilt
  const rest = things.hat!.quaternion.clone()
  const anim = view.userData.skinned as SkinnedAnim
  for (let i = 0; i < 6; i++) {
    view.position.x += 0.05
    anim.update(1 / 60)
  }
  expect(things.hat!.quaternion.angleTo(rest)).toBeLessThan(1e-6)
})

it('two of one kind may be of different height, and have lashes of their own', async () => {
  const faces: Array<number | undefined> = []
  const eyes = { left: [0.1, 1.5], right: [-0.1, 1.5], size: [0.04, 0.05], lashes: 0, brow: { over: 0.1, high: 0.05 } }
  const steps = { stride: 0.8 }
  const face = (as?: { eyes?: { lashes: number } }) => void faces.push(as?.eyes?.lashes)
  const { lib, arrive } = library(undefined, () => ({ scale: 2, eyeLevel: 1.5, sole: 0, walkSteps: steps, runSteps: steps, face }), { eyes })
  const views = [lib.create('a:b'), lib.create('a:b', { scale: 0.9, face: { lashes: 3 } })]
  arrive[0]!()
  await expect.poll(() => views.map(meshes)).toEqual([1, 1])
  expect(views.map((v) => v.children[0]!.scale.y)).toEqual([2, 1.8])
  expect(faces).toEqual([0, 3])
  expect(steps.stride).toBe(0.8)
})

it('what one wears tilts as one moves, and in other clothes one starts at rest', async () => {
  const { lib, arrive } = library([{ slot: 'wrap', bone: 'joint', at: [0, 2, 0], scale: [1, 1, 1], turn: [0, 0, 0], tilt: 10 }])
  const dress = async () => {
    const wrap = new Group()
    const view = lib.create('a:b', { part: () => wrap })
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

describe('two characters of one kind', () => {
  /** A furry body, its material made as the loader makes it. */
  const furry = () => {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3))
    g.setAttribute('kindA', new BufferAttribute(new Float32Array([0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0]), 4))
    g.setIndex([0, 1, 2])
    const src = new MeshStandardMaterial()
    const face = () => createSkinFace({} as never)
    const coat: Coat = { make: (f, layers) => skinSurface(uniforms, src, f, layers), fur: furGeometry(g) }
    const material = coat.make(face())
    const scene = new Group()
    const bone = new Bone()
    const skin = new SkinnedMesh(g, material)
    scene.add(bone, skin)
    skin.bind(new Skeleton([bone]))
    return { scene, face, coats: new Map([[material, coat]]) }
  }
  const pair = async () => {
    const { lib, arrive } = library(undefined, furry)
    const views = [lib.create('a:b'), lib.create('a:b')]
    arrive[0]!()
    await expect.poll(() => views.map(meshes)).toEqual([2, 2])
    const slots: EyeSlot[] = []
    lib.eachEyes((s) => slots.push(s))
    return { lib, views, slots: views.map((v) => slots.find((s) => s.root === v)!) }
  }
  const drawnWith = (m: Material) => {
    const shader = { uniforms: {} as Record<string, { value: never }>, vertexShader: '', fragmentShader: '' }
    m.onBeforeCompile(shader as never, {} as never)
    return shader.uniforms
  }
  /** What each mesh is drawn with, one after the other as three does it: uniforms are sent only when the material is another one. */
  const draw = (views: Object3D[], what: (u: Record<string, { value: never }>) => number) => {
    let last: Material | null = null
    let sent = 0
    const list: SkinnedMesh[] = []
    for (const v of views) v.traverse((o) => void (o instanceof SkinnedMesh && list.push(o)))
    return list
      .sort((a, b) => (a.material as Material).id - (b.material as Material).id)
      .map((o) => {
        ;(o.onBeforeRender as () => void)()
        if (o.material !== last) sent = what(drawnWith((last = o.material as Material)))
        return [views.findIndex((v) => v.getObjectById(o.id)), sent]
      })
  }

  it('each have a face of their own, drawn one right after the other', async () => {
    const { views, slots } = await pair()
    slots[0]!.pose.shut = 1
    slots[1]!.pose.shut = 0.25
    const shut = draw(views, (u) => (u.uEyeLids!.value as { x: number }).x)
    expect(shut).toHaveLength(4)
    for (const [who, x] of shut) expect(x).toBe(who === 0 ? 1 : 0.25)
  })

  it('and fur as long as they are near', async () => {
    const { lib, views } = await pair()
    lib.fur.layers = 5
    lib.fur.grown = 1
    furOf(views[0]!)!.at(1)
    furOf(views[1]!)!.at(6.25)
    const grown = draw(views, (u) => (u.uGrown ? u.uGrown.value : -1)).filter(([, g]) => g !== -1)
    expect(grown).toHaveLength(2)
    for (const [who, g] of grown) expect(g).toBeCloseTo(who === 0 ? 1 : 0.5)
  })

  it('share one shader, and what was made for one goes with it, its silhouette too', async () => {
    const { views } = await pair()
    const ghosts = new Ghosts(uniforms)
    const materials = (v: Object3D) => {
      const out: Material[] = []
      v.traverse((o) => void (o instanceof SkinnedMesh && !o.userData.silhouette && out.push(o.material as Material)))
      return out
    }
    const [mine, theirs] = views.map(materials)
    expect(mine!.map((m) => m.customProgramCacheKey())).toEqual(theirs!.map((m) => m.customProgramCacheKey()))
    // the silhouette needs the body to mark where it is: no copy of its material is made for that
    ghosts.frame(views[0]!, { color: '#fff', opacity: 0.5 }, 0, true)
    expect(materials(views[0]!)).toEqual(mine)
    expect(mine![0]!.stencilWrite).toBe(true)
    expect(theirs![0]!.stencilWrite).toBe(false)
    const gone: Material[] = []
    for (const m of [...mine!, ...theirs!]) m.addEventListener('dispose', () => void gone.push(m))
    ;(views[0]!.userData.skinned as SkinnedAnim).dispose()
    expect(new Set(gone)).toEqual(new Set(mine))
    ghosts.dispose()
  })
})
