import { BoxGeometry, BufferAttribute, BufferGeometry, Group, InstancedMesh, Line, Mesh, MeshBasicMaterial, Scene, Sprite } from 'three'
import { describe, expect, it } from 'vitest'
import { ViewCulled } from '../../../src/engine/render/ViewCulled'

/** The picture: everything that reaches under x = 20. */
const inView = (x: number, _y: number, _z: number, r: number) => x - r < 20
const box = (x: number, size = 1) => {
  const mesh = new Mesh(new BoxGeometry(size, size, size), new MeshBasicMaterial())
  mesh.position.x = x
  return mesh
}

describe('things drawn only when in the picture', () => {
  it('hides the parts out of it by layers, and leaves three out of the question', () => {
    const scene = new Scene()
    const group = new Group()
    const here = box(4)
    const away = box(40)
    scene.add(group.add(here, away))
    scene.updateMatrixWorld(true)
    const culled = new ViewCulled()
    culled.add(group)
    culled.cull(inView)
    expect([here.layers.mask, away.layers.mask]).toEqual([1, 0])
    expect([here.frustumCulled, away.frustumCulled, here.visible, away.visible]).toEqual([false, false, true, true])
  })
  it('tells the picture from the shadow maps, where it is told which', () => {
    const scene = new Scene()
    const [both, shade, away] = [box(4), box(15), box(40)]
    scene.add(both, shade, away)
    scene.updateMatrixWorld(true)
    const culled = new ViewCulled()
    for (const o of [both, shade, away]) culled.add(o)
    culled.cull(inView, (x) => (x < 10 ? 1 : 2))
    expect([both.layers.mask, shade.layers.mask, away.layers.mask]).toEqual([1, 2, 0])
  })
  it('follows what moves, and takes in what is put there later', () => {
    const scene = new Scene()
    const group = scene.add(new Group()).children[0] as Group
    const culled = new ViewCulled()
    culled.add(group)
    const bug = box(40)
    const glow = new Sprite()
    glow.position.x = 40
    group.add(bug, glow)
    scene.updateMatrixWorld(true)
    culled.cull(inView)
    expect([bug.layers.mask, glow.layers.mask]).toEqual([0, 0])
    bug.position.x = 10
    scene.updateMatrixWorld(true)
    culled.cull(inView)
    expect([bug.layers.mask, glow.layers.mask]).toEqual([1, 0])
  })
  it('measures a part by what it holds, where it stands and how large it is drawn', () => {
    const scene = new Scene()
    const rock = box(30, 2)
    rock.scale.setScalar(8)
    scene.add(rock)
    scene.updateMatrixWorld(true)
    const culled = new ViewCulled()
    culled.add(rock)
    culled.cull(inView)
    // a ball of √3 · 8 around x = 30 reaches under 20
    expect(rock.layers.mask).toBe(1)
  })
  it('leaves alone what its geometry does not measure: copies placed by matrices, and what opted out of the check itself', () => {
    const scene = new Scene()
    const group = new Group()
    const copies = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 2)
    copies.position.x = 40
    // a line whose points are rewritten in world units: three measures it once, where it was first
    const points = new BufferAttribute(new Float32Array([40, 0, 0, 41, 0, 0]), 3)
    const line = new Line(new BufferGeometry().setAttribute('position', points))
    line.frustumCulled = false
    const plain = box(40)
    scene.add(group.add(copies, line, plain))
    scene.updateMatrixWorld(true)
    const culled = new ViewCulled()
    culled.add(group)
    // (twice: what the check itself switched off is still its own to judge)
    for (let i = 0; i < 2; i++) {
      culled.cull(inView)
      expect([copies.layers.mask, line.layers.mask, plain.layers.mask]).toEqual([1, 1, 0])
    }
    expect([copies.frustumCulled, line.frustumCulled, plain.frustumCulled]).toEqual([false, false, false])
  })
  it('measures copies by the ball round them all, where one is known: fur goes with the body it grows on', () => {
    const scene = new Scene()
    const body = box(40)
    const fur = new InstancedMesh(body.geometry, new MeshBasicMaterial(), 8)
    body.geometry.computeBoundingSphere()
    fur.boundingSphere = body.geometry.boundingSphere
    fur.position.copy(body.position)
    scene.add(body, fur)
    const culled = new ViewCulled()
    culled.add(body)
    culled.add(fur)
    for (const x of [40, 4]) {
      body.position.x = fur.position.x = x
      scene.updateMatrixWorld(true)
      culled.cull(inView)
      expect([body.layers.mask, fur.layers.mask]).toEqual(x === 40 ? [0, 0] : [1, 1])
    }
  })
  it('stops when told to, and forgets what has left the scene', () => {
    const scene = new Scene()
    const a = box(40)
    const b = box(40)
    scene.add(a, b)
    scene.updateMatrixWorld(true)
    const culled = new ViewCulled()
    const stop = culled.add(a)
    culled.add(b)
    stop()
    b.removeFromParent()
    culled.cull(inView)
    expect([a.layers.mask, b.layers.mask]).toEqual([1, 1])
  })
})
