import { BoxGeometry, Group, InstancedMesh, Mesh, MeshLambertMaterial, Scene, type Material, type WebGLRenderer } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nothingOf, Parade } from '../../../src/engine/render/Parade'

const box = new BoxGeometry()
const [wood, oak, glass, raw] = [
  new MeshLambertMaterial(),
  new MeshLambertMaterial(),
  new MeshLambertMaterial({ transparent: true }),
  new MeshLambertMaterial(),
]
/** Two woods share a program, the raw one has none yet. */
const programs = new Map<Material, { id: number }>([
  [wood, { id: 1 }],
  [oak, { id: 1 }],
  [glass, { id: 1 }],
])
const renderer = { properties: { get: (m: Material) => ({ currentProgram: programs.get(m) }) } } as unknown as Pick<WebGLRenderer, 'properties'>

describe('what stands on the island is drawn once before the camera comes to it', () => {
  afterEach(() => void vi.unstubAllGlobals())

  it('is of no size, whatever it is, and lies in the shadow maps too', () => {
    const many = new InstancedMesh(box, wood, 50)
    many.castShadow = true
    const m = nothingOf(many) as InstancedMesh
    expect([m.count, m.instanceMatrix.count, m.castShadow, m.frustumCulled]).toEqual([1, 1, true, false])
    expect(m.scale.length()).toBe(0)
    expect(nothingOf(new Mesh(box, wood)).geometry).toBe(box)
  })

  it('one of each program, one at a time, each program once', async () => {
    let frames: Array<() => void> = []
    vi.stubGlobal('requestAnimationFrame', (fn: () => void) => frames.push(fn))
    const scene = new Scene()
    const far = new Group()
    far.visible = false
    far.add(new Mesh(box, wood), new Mesh(box, oak), new Mesh(box, glass), new Mesh(box, raw))
    scene.add(far)
    const parade = new Parade(renderer, scene)
    const seen = new Set<Material>()
    let most = 0
    const play = async (n: number) => {
      for (let i = 0; i < n; i++) {
        const drawn = scene.children.filter((o): o is Mesh<BoxGeometry, Material> => o instanceof Mesh)
        most = Math.max(most, drawn.length)
        for (const o of drawn) seen.add(o.material)
        const now = frames
        frames = []
        now.forEach((fn) => fn())
        await Promise.resolve()
        await Promise.resolve()
      }
    }
    const done = parade.run()
    void parade.run()
    await play(20)
    await done
    expect([...seen]).toEqual([wood, glass])
    expect(most).toBe(1)
    expect(scene.children).toEqual([far])
    seen.clear()
    programs.set(raw, { id: 2 })
    void parade.run()
    await play(20)
    expect([...seen], 'what has come since').toEqual([raw])
  })
})
