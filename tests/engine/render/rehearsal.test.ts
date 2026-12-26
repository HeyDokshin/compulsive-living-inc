import {
  BoxGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshLambertMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderChunk,
  type Object3D,
  type WebGLRenderer,
} from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { kindsOf, Rehearsal } from '../../../src/engine/render/Rehearsal'
import { SceneLighting } from '../../../src/engine/render/SceneLighting'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import type { ModelSpec } from '../../../src/engine/types'

const wood = new MeshLambertMaterial()
const cloth = new MeshLambertMaterial()
const box = new BoxGeometry()

/** A room of two walls of one wood and a curtain, and a stage that notes what is asked for. */
function setup() {
  const root = new Group()
  root.add(new Mesh(box, wood), new Mesh(new BoxGeometry(2, 1, 1), wood), new Mesh(new PlaneGeometry(), cloth))
  const table = new InstancedMesh(box, wood, 1)
  const asked: Array<{ what: Object3D; indoors: boolean }> = []
  const drawn: Array<{ things: number; indoors: boolean }> = []
  const state = { idle: true, indoors: false }
  const scene = new Scene()
  const rehearsal = new Rehearsal({
    renderer: {
      info: { programs: [] },
      properties: { get: () => ({ currentProgram: { id: 1, isReady: () => true } }) },
      compile: (o: Object3D) => o.traverse((what) => void asked.push({ what, indoors: state.indoors })),
    } as unknown as WebGLRenderer,
    scene,
    camera: () => new OrthographicCamera(),
    indoors: (draw) => {
      state.indoors = true
      draw()
      state.indoors = false
    },
    draw: (things) => void drawn.push({ things: things.length, indoors: state.indoors }),
    idle: () => state.idle,
    batched: () => [table],
    loaded: () => Promise.resolve(),
  })
  return { root, table, asked, drawn, state, scene, rehearsal }
}

describe('a room is made ready to be drawn while one is outside', () => {
  let frames: Array<() => void> = []
  beforeEach(() => {
    frames = []
    vi.stubGlobal('requestAnimationFrame', (fn: () => void) => frames.push(fn))
  })
  afterEach(() => void vi.unstubAllGlobals())
  const play = async (n: number) => {
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 8; k++) await Promise.resolve()
      frames.splice(0).forEach((fn) => fn())
    }
    for (let k = 0; k < 8; k++) await Promise.resolve()
  }

  it('takes one mesh of each kind of drawing, not each mesh', () => {
    const { root, table } = setup()
    expect(kindsOf([root, table])).toEqual([root.children[0], root.children[2], table])
  })

  it('asks for them one at a time, some pictures apart, as if the lamps of a room were on', async () => {
    const { root, table, asked, scene, rehearsal } = setup()
    const sparks = new InstancedMesh(new PlaneGeometry(), cloth, 1)
    sparks.userData.everywhere = true
    scene.add(sparks, new Mesh(box, cloth))
    const done = rehearsal.run([root], [{} as ModelSpec])
    const seen: number[] = []
    for (let i = 0; i < 40; i++) {
      await play(1)
      seen.push(asked.length)
    }
    expect(await done).toBe(true)
    expect(asked.map((a) => a.what)).toEqual([sparks, root.children[0], root.children[2], table])
    expect(asked.every((a) => a.indoors)).toBe(true)
    for (let i = 2; i < seen.length; i++) expect(seen[i]! - seen[i - 2]!, 'one in a while').toBeLessThanOrEqual(1)
  })

  it('waits while one is inside, and goes on after', async () => {
    const { root, asked, state, rehearsal } = setup()
    state.idle = false
    void rehearsal.run([root], [])
    await play(40)
    expect(asked).toHaveLength(0)
    state.idle = true
    await play(40)
    expect(asked).toHaveLength(2)
  })

  it('while an island loads all is asked for at once, and drawn once as well', async () => {
    const { root, asked, drawn, state, rehearsal } = setup()
    state.idle = false // (no island to be seen yet)
    void rehearsal.run([root], [{} as ModelSpec])
    let ready = false
    void rehearsal.finish(4).then(() => (ready = true))
    await play(8)
    expect(asked).toHaveLength(3)
    expect(drawn).toEqual([{ things: 3, indoors: true }])
    expect(ready, 'and the loading goes on').toBe(true)
  })

  it('a new one ends the one before', async () => {
    const { root, asked, rehearsal } = setup()
    const first = rehearsal.run([root], [])
    const second = rehearsal.run([root], [])
    await play(40)
    expect(await first).toBe(false)
    expect(await second).toBe(true)
    expect(asked).toHaveLength(2)
  })
})

describe('the lamps of a room, for a moment', () => {
  // SceneLighting writes soft shadows into three's own shader chunk, which every file of the worker shares
  const shadowChunk = ShaderChunk.shadowmap_pars_fragment
  afterEach(() => void (ShaderChunk.shadowmap_pars_fragment = shadowChunk))

  it('are on while it is rehearsed and as they were after', () => {
    const cfg = EngineConfigSchema.parse({})
    cfg.render.lamps.lights = 4
    cfg.render.lamps.shadows = 1
    const scene = new Scene()
    const renderer = { shadowMap: {}, capabilities: { isWebGL2: false }, extensions: { has: () => false } } as unknown as WebGLRenderer
    const lighting = new SceneLighting(createSceneUniforms(), scene, renderer, cfg)
    lighting.applyConfig()
    const on = () => lighting.bulbs.filter((b) => b.visible).length
    const throwing = () => lighting.bulbs.filter((b) => b.visible && b.castShadow).length
    let during = [0, 0]
    lighting.asIndoors(() => (during = [on(), throwing()]))
    expect(during).toEqual([4, 1])
    expect([on(), throwing()]).toEqual([0, 0])
    lighting.dispose()
  })
})
