import { BoxGeometry, CubeTexture, DirectionalLight, Material, Mesh, MeshLambertMaterial, PointLight, Scene, Vector3 } from 'three'
import { float } from 'three/tsl'
import { describe, expect, it, vi } from 'vitest'
import { EngineConfigSchema } from '../../../../src/engine/engineConfig'
import { keepShadows, NodesBridge, noHook } from '../../../../src/engine/render/nodes/bridge'
import { IslandBasicMaterial, IslandLambertMaterial, IslandPhysicalMaterial, stylizeNodes, type NodeStyle } from '../../../../src/engine/render/nodes/material'
import { floatOf, numbersOf, vec3Of } from '../../../../src/engine/render/nodes/uniforms'
import { NodeMaterials } from '../../../../src/engine/render/nodeMaterials'
import { reflectsRoom, showRoom } from '../../../../src/engine/render/RoomReflections'
import { createSceneUniforms } from '../../../../src/engine/render/SceneUniforms'
import { stylize } from '../../../../src/engine/render/style'
import { weathered } from '../../../../src/engine/render/surfaceWeather'

// (what they draw is compared with the GLSL ones in a browser: tests/ci/nodes.e2e.ts)

describe('the shared uniforms as nodes', () => {
  it('are the same node, whoever asks', () => {
    const { style } = createSceneUniforms()
    expect(floatOf(style.uCurve)).toBe(floatOf(style.uCurve))
    expect(floatOf(style.uCurve)).not.toBe(floatOf(style.uTime))
    expect(numbersOf(style.uGust)).toBe(numbersOf(style.uGust))
  })

  it('follows the value, one put in its place too', () => {
    const shared = { value: new Vector3(1, 2, 3) }
    const node = vec3Of(shared) as unknown as { updateValue(): void; node: { value: Vector3 } }
    node.updateValue()
    shared.value = new Vector3(4, 5, 6)
    node.updateValue()
    expect(node.node.value).toBe(shared.value)
  })
})

describe('node materials', () => {
  it('a copy goes with the world as the first one does', () => {
    const uniforms = createSceneUniforms()
    const copy = stylizeNodes(uniforms, new IslandLambertMaterial({ color: 0x123456 }), { sway: 0.2, roughShade: true }).clone()
    expect(copy).toBeInstanceOf(IslandLambertMaterial)
    expect(copy.style).toBe(uniforms.style)
    expect([copy.sway, copy.roughShade, copy.color.getHex()]).toEqual([0.2, true, 0x123456])
  })

  it('has in its key what is built into its shader: the style, the sway, the samples', () => {
    const { uniforms, key } = { uniforms: createSceneUniforms(), key: (m: IslandLambertMaterial) => m.customProgramCacheKey() }
    const styled = (style: NodeStyle) => key(stylizeNodes(uniforms, new IslandLambertMaterial(), style))
    const styles: NodeStyle[] = [
      {},
      { sway: 0.1 },
      { sway: 0.3 },
      { roughShade: true },
      { shadeLoops: true },
      { thin: true },
      { lamps: false },
      { lamps: 'vertex' },
      { weather: true },
      { hideUnderSnow: true },
      { rooted: true },
      { rooted: true, hideUnderSnow: true },
    ]
    const keys = [key(new IslandLambertMaterial()), ...styles.map(styled)]
    expect(new Set(keys).size).toBe(keys.length)
    expect(styled({ sway: 0.1 })).toBe(keys[2])
    // (what a thing says of its snow is made of nodes: they are in the key by themselves)
    const swept = stylizeNodes(uniforms, new IslandLambertMaterial(), { weather: true })
    swept.snowStays = float(0.5)
    expect(keys).not.toContain(key(swept))
  })

  it('goes out in the weather as a copy that is told so; an unlit one takes none', () => {
    const uniforms = createSceneUniforms()
    const [lit, unlit] = [stylizeNodes(uniforms, new IslandLambertMaterial()), stylizeNodes(uniforms, new IslandBasicMaterial())]
    const [out, plain] = [weathered(uniforms, lit), weathered(uniforms, unlit)]
    expect([lit.weather, (out as IslandLambertMaterial).weather, 'weather' in plain]).toEqual([false, true, false])
    for (const m of [out, plain]) expect(m.onBeforeCompile).toBe(Material.prototype.onBeforeCompile)
  })

  it('a shared number in it does not change its key as the first shader is made: that would be made twice', () => {
    const { style } = createSceneUniforms()
    const material = new IslandLambertMaterial()
    material.opacityNode = floatOf(style.uTime)
    const before = material.customProgramCacheKey()
    ;(floatOf(style.uTime) as unknown as { updateValue(): void }).updateValue()
    expect(material.customProgramCacheKey()).toBe(before)
  })

  it('a glossy one gets the picture of the room it is in, its copies too, and is forgotten when it goes', () => {
    const uniforms = createSceneUniforms()
    const vase = stylizeNodes(uniforms, new IslandPhysicalMaterial({ clearcoat: 1 }))
    reflectsRoom(uniforms.probe, vase)
    const copy = vase.clone()
    const room = new CubeTexture()
    showRoom(uniforms.probe, room, 0.7)
    for (const m of [vase, copy]) expect([m.envMap, m.envMapIntensity]).toEqual([room, 0.7])
    copy.dispose()
    expect([...uniforms.probe.materials]).toEqual([vase])
  })

  it('GLSL put on one is an error, not silence', () => {
    const m = new IslandLambertMaterial()
    expect(() => noHook(m)).not.toThrow()
    expect(() => stylize(createSceneUniforms(), m)).toThrow('node material')
    m.onBeforeCompile = () => {}
    expect(() => noHook(m)).toThrow('onBeforeCompile')
  })
})

describe('the bridge to the WebGL renderer', () => {
  const renderer = { getRenderTarget: () => null }

  it('keeps the buffers of a geometry nothing was added to: the game has let go of its own copy by then', async () => {
    const geometry = new BoxGeometry()
    const gone = vi.fn()
    geometry.addEventListener('dispose', gone)
    new NodesBridge(renderer as never).updateGeometryAttributes({ bufferAttributes: [] }, geometry)
    await Promise.resolve()
    expect(gone).not.toHaveBeenCalled()
  })

  it('leaves the places of the attributes to the renderer: a matrix among them takes four', () => {
    const parameters = { vertexShader: '', fragmentShader: '' }
    const builder = {
      vertexShader:
        '#version 300 es\nlayout( location = 0 ) in vec3 position;\nlayout( location = 1 ) in mat4 instanceMatrix;\nlayout( location = 2 ) in vec3 normal;\n',
      fragmentShader: 'layout( location = 0 ) out vec4 fragColor;',
      uniforms: { vertex: [], fragment: [] },
    }
    new NodesBridge(renderer as never).updateShaderParameters(builder, parameters as never)
    expect(parameters.vertexShader).toContain('\nin mat4 instanceMatrix;\nin vec3 normal;')
    expect(parameters.vertexShader).not.toContain('layout')
    expect(parameters.fragmentShader).toContain('layout( location = 0 ) out')
  })
})

describe('compiling with the bridge in', () => {
  const drawn = (material: Material, map: object | null) => {
    const sun = new DirectionalLight()
    sun.castShadow = true
    sun.shadow.map = map as never
    const shadowMap = { autoUpdate: true, needsUpdate: false }
    const renderer = { shadowMap, compile: vi.fn(() => (shadowMap.autoUpdate ? new Set([material]) : new Set<Material>())) }
    keepShadows(renderer as never)
    const shadows =
      (renderer.compile as unknown as (...a: unknown[]) => Set<Material>)(new Mesh(new BoxGeometry(), material), null, new Scene().add(sun)).size > 0
    expect(shadowMap).toEqual({ autoUpdate: true, needsUpdate: false })
    return shadows
  }

  it('draws no shadow maps for GLSL, nor where they are there: things are compiled one by one while one plays', () => {
    expect(drawn(new MeshLambertMaterial(), null)).toBe(false)
    expect(drawn(new IslandLambertMaterial(), {})).toBe(false)
  })

  it('draws them for a node material when one is missing: its shader is made for them', () => {
    expect(drawn(new IslandLambertMaterial(), null)).toBe(true)
  })

  it('and only that one: a lamp lit for a rehearsal does not have the whole island drawn for the sun again', () => {
    const [sun, lamp] = [new DirectionalLight(), new PointLight()]
    sun.castShadow = lamp.castShadow = true
    sun.shadow.map = {} as never
    let during: boolean[] = []
    const renderer = {
      shadowMap: { autoUpdate: true, needsUpdate: false },
      compile: () => void (during = [sun.shadow.autoUpdate, lamp.shadow.autoUpdate]),
    }
    keepShadows(renderer as never)
    ;(renderer.compile as (...a: unknown[]) => void)(new Mesh(new BoxGeometry(), new IslandLambertMaterial()), null, new Scene().add(sun, lamp))
    expect(during).toEqual([false, true])
    expect(sun.shadow.autoUpdate).toBe(true)
  })
})

describe('render.nodes', () => {
  const made = () => {
    const renderer = { compile: () => {}, setNodesHandler: vi.fn(), getContext: () => ({}), extensions: {} }
    return { renderer, nodes: new NodeMaterials(renderer as never, createSceneUniforms()) }
  }
  const off = EngineConfigSchema.parse({}).render.nodes

  it('all are off at first, and the renderer is left as it was', async () => {
    expect(Object.values(off).some(Boolean)).toBe(false)
    const { renderer, nodes } = made()
    nodes.applyConfig(off)
    await new Promise((done) => setTimeout(done, 20))
    expect(renderer.setNodesHandler).not.toHaveBeenCalled()
  })

  it('one family on loads it, once', async () => {
    const { renderer, nodes } = made()
    nodes.applyConfig({ ...off, leaves: true })
    const kit = await nodes.want()
    expect(await nodes.want()).toBe(kit)
    expect(renderer.setNodesHandler).toHaveBeenCalledTimes(1)
    expect(kit.lambert({}, { sway: 0.1 })).not.toBeInstanceOf(MeshLambertMaterial)
  })
})
