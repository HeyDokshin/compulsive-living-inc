import { Group, Mesh, Vector3, type DataTexture, type Object3D, type SkinnedMesh } from 'three'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { Registry } from '../../../src/engine/registry/Registry'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { repoJson5 } from '../../helpers/content'

const KEPT = ['peacock_eye', 'swallowtail', 'dragonfly', 'ladybug', 'stag_beetle']
const wanted = (id: string) => KEPT.some((k) => id.startsWith(`collection:${k}`))
let lib: ModelLibrary

beforeAll(() => {
  const models = new Registry('models', ModelDefSchema)
  const rigs = new Registry('rigs', RigDefSchema)
  for (const d of repoJson5<Array<{ id: string }>>('content/collection/models.json5')) if (wanted(d.id)) models.register(ModelDefSchema.parse(d), 'test')
  for (const d of repoJson5<Array<{ id: string }>>('content/collection/rigs.json5')) if (wanted(d.id)) rigs.register(RigDefSchema.parse(d), 'test')
  lib = new ModelLibrary(createSceneUniforms(), models, rigs)
})
afterAll(() => lib.dispose())

/** Insects in a scene of their own, each a block farther on, and what draws them. */
async function hall(paint?: string) {
  const scene = new Group()
  const rigs = KEPT.map((id, i) => {
    const rig = lib.createRig(`collection:${id}`)
    rig.position.set(i, 1, 2)
    scene.add(rig)
    return rig
  })
  const all = lib.createTogether(rigs.map((object, i) => ({ object, paint: i ? undefined : paint })))
  scene.add(all)
  await lib.settled()
  await Promise.resolve()
  scene.updateMatrixWorld(true)
  const drawn = all.children as SkinnedMesh[]
  for (const m of drawn) m.skeleton.update()
  return { scene, rigs, all, drawn }
}
/** Where a corner is drawn. */
const placed = (m: SkinnedMesh, i: number) => m.applyBoneTransform(i, new Vector3().fromBufferAttribute(m.geometry.getAttribute('position'), i))
const spread = (m: SkinnedMesh) => {
  const xs = Array.from({ length: m.geometry.getAttribute('position').count }, (_, i) => placed(m, i).x)
  return [Math.min(...xs), Math.max(...xs)] as const
}

describe('many insects drawn together', () => {
  it('takes a draw for their bodies and one for each kind of wing, where each of them stands', async () => {
    const { rigs, drawn } = await hall()
    expect(drawn.length).toBeLessThanOrEqual(3)
    const body = drawn.find((m) => !m.geometry.userData.wing)!
    const [from, to] = spread(body)
    expect(from).toBeLessThan(0.3)
    expect(to).toBeGreaterThan(KEPT.length - 1.3)
    // nobody draws himself any more
    for (const r of rigs) r.traverse((o) => void (o instanceof Mesh && expect(o.layers.mask).toBe(0)))
  })

  it('follows whoever moves them, and leaves out what is hidden', async () => {
    const { scene, rigs, drawn } = await hall()
    const last = rigs.at(-1)!
    last.position.x = 40
    rigs[0]!.visible = false
    scene.updateMatrixWorld(true)
    const body = drawn.find((m) => !m.geometry.userData.wing)!
    body.skeleton.update()
    expect(spread(body)[1]).toBeGreaterThan(39)
    // (the bones of the hidden one lead nowhere)
    expect([...body.skeleton.boneMatrices!.slice(0, 16)]).toEqual(Array(16).fill(0))
  })

  it('lays the pictures of all the wings into one, the shape alone of one that is painted over', async () => {
    const { drawn } = await hall('#334455')
    const wings = drawn.find((m) => m.geometry.userData.wing === 'painted')!
    const uv = wings.geometry.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) for (const v of [uv.getX(i), uv.getY(i)]) expect(v >= 0 && v <= 1).toBe(true)
    const map = wings.geometry.userData.map as DataTexture
    expect(map.image.width).toBeLessThanOrEqual(1024)
    const color = wings.geometry.getAttribute('color')
    expect(color.getX(0)).toBeLessThan(0.1) // the first one's wings: in its paint
    expect(color.getX(color.count - 1)).toBe(1)
  })

  it('gives them back when it is freed', async () => {
    const { rigs, all } = await hall()
    ;(all.userData.dispose as () => void)()
    expect(all.children).toHaveLength(0)
    rigs[0]!.traverse((o: Object3D) => expect(o.layers.mask).toBe(1))
  })
})
