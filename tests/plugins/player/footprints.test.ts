import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NodeKit } from '../../../src/engine/render/nodes/kit'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { stylize } from '../../../src/engine/render/style'
import { Footprints } from '../../../src/plugins/player/footprints'
import { Shoes } from '../../../src/plugins/player/shoes'
import type { PluginApi } from '../../../src/sdk'

describe('wet shoes', () => {
  it('are dry until they step in a puddle, then leave fainter and fainter prints', () => {
    const s = new Shoes()
    expect(s.step(0, false, 4)).toBe(0)
    expect(s.step(1, false, 4)).toBe(0) // no print under the water
    expect([1, 2, 3, 4, 5].map(() => s.step(0, false, 4))).toEqual([1, 0.75, 0.5, 0.25, 0])
  })
  it('get wet again at the next puddle, and are wiped by snow', () => {
    const s = new Shoes()
    s.step(1, false, 4)
    s.step(0, false, 4)
    s.step(0.9, false, 4)
    expect(s.step(0.1, false, 4)).toBe(1) // the rim of a puddle wets nothing
    expect(s.step(0, true, 4)).toBe(0)
    expect(s.step(0, false, 4)).toBe(0)
  })
  it('may be told to dry, or never to get wet', () => {
    const s = new Shoes()
    s.step(1, false, 4)
    s.dry()
    expect(s.step(0, false, 4)).toBe(0)
    s.step(1, false, 0)
    expect(s.step(0, false, 0)).toBe(0)
  })
})

describe('what wet prints are drawn by', () => {
  afterEach(() => vi.unstubAllGlobals())

  /** Somebody with wet shoes; `now.kit`: what the family `prints` is drawn by. */
  const walking = () => {
    const pen = new Proxy({}, { get: () => () => ({ addColorStop: () => {} }), set: () => true })
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) })
    const uniforms = createSceneUniforms()
    const now = { kit: null as NodeKit | null, puddle: 1 }
    const [scene, gone] = [new THREE.Scene(), [] as (() => void)[]]
    const api = {
      render: {
        three: THREE,
        stylize: (m: THREE.Material) => stylize(uniforms, m),
        nodesFor: (family: string) => (family === 'prints' ? now.kit : null),
        add: (o: THREE.Object3D) => scene.add(o),
        ground: { lift: () => 0, puddleAt: () => now.puddle, snowDepth: () => 0 },
      },
      interiors: { outdoors: true },
      events: { on: () => () => {} },
      onDispose: (f: () => void) => void gone.push(f),
    }
    const prints = new Footprints(api as unknown as PluginApi, { wetStay: 10, wetFade: 4, wetSteps: 9 })
    prints.step(0, 0, 0, 0)
    now.puddle = 0
    prints.step(0.3, 0, 0, 0)
    const renderer = { compile: () => {}, setNodesHandler: () => {}, getContext: () => ({}), extensions: {} }
    const kit = new NodeKit(renderer as never, uniforms)
    return {
      now,
      kit,
      prints,
      mesh: scene.children[0] as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>,
      dispose: () => gone.forEach((f) => f()),
    }
  }

  it('goes by the family `prints` while one plays, and the prints stay', () => {
    const { now, kit, prints, mesh, dispose } = walking()
    prints.update(0.1)
    const glsl = mesh.material
    expect(glsl).toBeInstanceOf(THREE.MeshBasicMaterial)
    expect(mesh.visible).toBe(true)
    const shown = [...mesh.geometry.getAttribute('shown').array]

    now.kit = kit
    prints.update(0.1)
    const made = mesh.material
    expect((made as { isNodeMaterial?: boolean }).isNodeMaterial).toBe(true)
    for (const key of ['map', 'transparent', 'depthWrite', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'forceSinglePass'] as const)
      expect(made[key], key).toBe(glsl[key])
    prints.update(0.1)
    expect(mesh.material, 'made once').toBe(made)
    const [gone, left] = [vi.fn(), vi.fn()]
    made.addEventListener('dispose', gone)

    now.kit = null
    prints.update(0.1)
    expect(mesh.material).toBe(glsl)
    expect(gone).toHaveBeenCalledTimes(1)
    expect([...mesh.geometry.getAttribute('shown').array]).toEqual(shown)

    now.kit = kit
    prints.update(0.1)
    expect(mesh.material.customProgramCacheKey(), 'and the same shader again').toBe(made.customProgramCacheKey())
    for (const m of [mesh.material, glsl]) m.addEventListener('dispose', left)
    dispose()
    expect(left).toHaveBeenCalledTimes(2)
  })
})
