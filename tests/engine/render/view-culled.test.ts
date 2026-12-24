import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Scene, Sprite } from 'three'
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
