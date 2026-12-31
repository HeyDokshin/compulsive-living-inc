import * as THREE from 'three'
import { Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, ShaderMaterial, Vector3, type Material, type Mesh } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { EngineConfigSchema } from '../../../../src/engine/engineConfig'
import { IslandSky, type SkyView } from '../../../../src/engine/render/frameSky'
import { NodeMaterials } from '../../../../src/engine/render/nodeMaterials'
import { createSceneUniforms } from '../../../../src/engine/render/SceneUniforms'
import { stylize } from '../../../../src/engine/render/style'
import { buildWindowSun, type SunLook } from '../../../../src/plugins/rooms/windowSun'
import type { PluginApi } from '../../../../src/sdk'

// (what they draw is compared with the GLSL ones in a browser: tests/ci/nodes-sky.e2e.ts)

const off = EngineConfigSchema.parse({}).render.nodes
const make = () => {
  const uniforms = createSceneUniforms()
  const renderer = { compile: () => {}, setNodesHandler: vi.fn(), getContext: () => ({}), extensions: {} }
  return { uniforms, nodes: new NodeMaterials(renderer as never, uniforms) }
}
const isNode = (m: Material) => (m as { isNodeMaterial?: boolean }).isNodeMaterial === true

describe('render.nodes.sky', () => {
  it('the kit is there at once for a family that is on, and for no other', async () => {
    const { nodes } = make()
    nodes.applyConfig({ ...off, sky: true })
    expect(nodes.kitFor('sky'), 'still being loaded').toBeNull()
    const kit = await nodes.want()
    expect(nodes.kitFor('sky')).toBe(kit)
    expect(nodes.kitFor('leaves')).toBeNull()
    nodes.applyConfig(off)
    expect(nodes.kitFor('sky')).toBeNull()
  })

  it('switched off while it loads, it stays off', async () => {
    const { nodes } = make()
    nodes.applyConfig({ ...off, sky: true })
    nodes.applyConfig(off)
    await nodes.want()
    await import('../../../../src/engine/render/nodes/sky')
    await new Promise((done) => setTimeout(done))
    expect(nodes.sky).toBeNull()
  })

  it('the quads at the back take nodes and give them back, and let go of them', async () => {
    const { uniforms, nodes } = make()
    const scene = new Scene()
    scene.background = new Color(0.4, 0.7, 0.9)
    const sky = new IslandSky(uniforms, scene)
    const cfg = EngineConfigSchema.parse({})
    sky.configure(cfg.fx.sky, false)
    const camera = new PerspectiveCamera(22, 1.6, 0.5, 600)
    camera.position.set(0, 20, 30)
    camera.lookAt(0, 10, 0)
    const lighting = { sunDir: new Vector3(0.5, 0.7, 0.5), sun: new DirectionalLight(), ambient: new HemisphereLight(), gloom: 0, nodes }
    const view = {
      resolution: { drawn: { width: 1440, height: 900 } },
      scene,
      iso: { camera },
      lighting,
      cloudGround: 8,
      cloudCover: 0,
      overcast: 0,
      mist: 0,
      sea: null,
    }
    const drawn = (outdoors = true) => {
      sky.draw(outdoors, view as unknown as SkyView, cfg)
      return scene.children.map((o) => (o as Mesh<never, Material>).material)
    }
    const glsl = drawn()
    expect(glsl).toHaveLength(2)
    expect(glsl.every((m) => m instanceof ShaderMaterial)).toBe(true)

    nodes.applyConfig({ ...off, sky: true })
    await vi.waitFor(() => expect(nodes.sky).not.toBeNull())
    const made = drawn(false)
    expect(made.map(isNode), 'in a room too').toEqual([true, true])
    expect(drawn(), 'made once').toEqual(made)
    const gone = vi.fn()
    for (const m of made) m.addEventListener('dispose', gone)

    nodes.applyConfig(off)
    expect(drawn()).toEqual(glsl)
    expect(gone).toHaveBeenCalledTimes(2)

    nodes.applyConfig({ ...off, sky: true })
    await vi.waitFor(() => expect(nodes.sky).not.toBeNull())
    for (const m of [...drawn(), ...glsl]) m.addEventListener('dispose', gone)
    sky.dispose()
    expect(gone).toHaveBeenCalledTimes(6)
  })
})

describe("the sun's patch in a room", () => {
  const look: SunLook = {
    light: 0.6,
    pool: 0.4,
    panesX: 3,
    panesY: 2,
    bar: 0.07,
    soft: 0.02,
    fade: 0.08,
    margin: 0.3,
    leaves: 0.2,
    leafSize: 1,
    leafSpeed: 0.1,
  }
  const room = ({ uniforms, nodes }: ReturnType<typeof make>, blinds: number) => {
    const render = { three: THREE, stylize: (m: Material) => stylize(uniforms, m), nodesFor: (family: 'sky') => nodes.kitFor(family) }
    const run = { side: 'north', plane: 1, out: [0, -1] } as never
    const sun = buildWindowSun({ render } as unknown as PluginApi, [{ run, a: 2, b: 4 }], { x0: 0, z0: 0, w: 9, d: 9 } as never, 0, 0.8, 2.6, blinds)
    sun.update([0, 0.7, -0.7], new Color(1, 0.9, 0.7), 0.5, 1, new Set(), 0, look)
    return sun.mesh.material as THREE.MeshBasicMaterial
  }

  it('is made the way the family is drawn when the room is built', async () => {
    const made = make()
    expect(isNode(room(made, 0))).toBe(false)
    made.nodes.applyConfig({ ...off, sky: true })
    await made.nodes.want()
    const m = room(made, 4)
    expect(isNode(m)).toBe(true)
    expect([m.opacity, m.color.g, m.transparent, m.depthWrite]).toEqual([0.5, 0.9, true, false])
    expect(m.userData.uWlPanes.value.toArray()).toEqual([3, 2])
    expect(m.userData.uWlShape.value.w).toBe(4)
  })

  it('a room built anew asks for no shader of its own', async () => {
    const made = make()
    made.nodes.applyConfig({ ...off, sky: true })
    await made.nodes.want()
    const [a, b] = [room(made, 0), room(made, 4)]
    expect(a).not.toBe(b)
    expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey())
    const plain = (await made.nodes.want()).basic({ transparent: true })
    expect(plain.customProgramCacheKey()).not.toBe(a.customProgramCacheKey())
    expect(a.userData.uWlShape, 'its numbers are its own').not.toBe(b.userData.uWlShape)
  })
})
