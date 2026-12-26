import { Object3D, PerspectiveCamera, Scene, type WebGLRenderer } from 'three'
import { describe, expect, it } from 'vitest'
import { compileScene } from '../../../src/engine/render/framePipeline'
import { keepPrograms } from '../../../src/engine/render/programs'

const program = (usedTimes: number) => ({ usedTimes })
const withPrograms = (...programs: Array<{ usedTimes: number }>) => ({ info: { programs } }) as unknown as WebGLRenderer

describe('shader programs', () => {
  it('stay when the last thing drawn with them is gone, and are held once each', () => {
    const a = program(1)
    const b = program(3)
    keepPrograms(withPrograms(a))
    keepPrograms(withPrograms(a, b))
    keepPrograms(withPrograms(a, b))
    expect([a.usedTimes, b.usedTimes]).toEqual([2, 4])
  })

  let parades = 0
  const parade = { run: () => Promise.resolve(void parades++) }
  const host = { pipeline: 'none', hdr: null, postfx: null, rehearsal: { parade } } as unknown as Parameters<typeof compileScene>[0]
  const camera = new PerspectiveCamera() as Parameters<typeof compileScene>[3]
  const renderer = (compileAsync: (root: Object3D) => Promise<unknown>) =>
    ({ info: { programs: [] }, getRenderTarget: () => null, setRenderTarget: () => {}, compile: () => {}, compileAsync }) as unknown as WebGLRenderer

  const all = { prepare: () => Promise.resolve() }

  it('of the island wait for the models of what stands on it, a while', async () => {
    const done: string[] = []
    const r = renderer(() => Promise.resolve(done.push('compiled')))
    const late = { prepare: () => new Promise<void>((ok) => setTimeout(() => (done.push('loaded'), ok()), 20)) }
    await compileScene(host, r, new Scene(), camera, late, 1)
    expect(done).toEqual(['loaded', 'compiled'])
    await compileScene(host, r, new Scene(), camera, { prepare: () => new Promise(() => {}) }, 0.01)
    await compileScene(host, r, new Scene(), camera, { prepare: () => Promise.reject(new Error('a model that is wrong')) }, 1)
    expect(done).toHaveLength(4)
  })
  it('are compiled at every call, for what has come since: a new island, a room', async () => {
    let calls = 0
    const r = renderer(() => Promise.resolve(calls++))
    await compileScene(host, r, new Scene(), camera, all, 1)
    await compileScene(host, r, new Scene(), camera, all, 1)
    expect(calls).toBe(2)
  })
  it('of a room are those of what is shown: not of the island hidden behind it', async () => {
    const scene = new Scene()
    const [island, tree, chair] = [new Object3D(), new Object3D(), new Object3D()]
    island.visible = false
    scene.add(island.add(tree), chair)
    const seen: Object3D[] = []
    const r = renderer((root) => Promise.resolve(root.traverse((o) => seen.push(o))))
    parades = 0
    await compileScene(host, r, scene, camera, null, 1)
    expect(seen).toEqual([scene, chair])
    expect(parades, 'only what stands on the island is drawn beforehand').toBe(0)
    seen.length = 0
    await compileScene(host, r, scene, camera, all, 1)
    expect(seen).toContain(tree)
    expect(parades).toBe(1)
  })
  it('do not keep the game waiting for ever, nor stop it', async () => {
    const started = Date.now()
    await compileScene(
      host,
      renderer(() => new Promise(() => {})),
      new Scene(),
      camera,
      all,
      0.01,
    )
    await compileScene(
      host,
      renderer(() => {
        throw new Error('a shader that is wrong')
      }),
      new Scene(),
      camera,
      all,
      1,
    )
    expect(Date.now() - started).toBeLessThan(1000)
  })
})
