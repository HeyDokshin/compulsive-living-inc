import { afterEach, describe, expect, it, vi } from 'vitest'
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, ShaderLib, WebGLRenderTarget, type WebGLRenderer } from 'three'
import { WaterOptics } from '../../../src/engine/render/WaterOptics'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

const uniforms = createSceneUniforms()
const waterOptics = uniforms.waterOptics
import { createTerrainMaterial, createWaterMaterial } from '../../../src/engine/render/terrainMaterial'

function setup() {
  const scene = new Scene()
  const camera = new PerspectiveCamera(30, 2, 0.4, 200)
  const geo = new BoxGeometry()
  const opaque = new MeshBasicMaterial()
  const transparent = new MeshBasicMaterial({ transparent: true, depthWrite: false })
  const surface = transparent.clone()
  const water = new Mesh(geo, surface)
  const fish = new Mesh(geo, opaque)
  const wetLine = new Mesh(geo, transparent)
  wetLine.renderOrder = -1
  const dryLine = new Mesh(geo, transparent)
  dryLine.renderOrder = 2
  const group = new Group()
  group.add(water, fish)
  water.layers.enable(4)
  scene.add(group, wetLine, dryLine)
  const optics = new WaterOptics(waterOptics, scene, camera, surface)
  const previous = new WebGLRenderTarget(8, 8)
  let target: WebGLRenderTarget | null = previous
  const fake = {
    autoClear: false,
    autoClearDepth: false,
    autoClearColor: false,
    getRenderTarget: () => target,
    setRenderTarget: (t: WebGLRenderTarget | null) => (target = t),
    render: vi.fn(() => {
      expect(water.layers.mask).toBe(0)
      expect(dryLine.layers.mask).toBe(0)
      expect(wetLine.layers.mask).toBe(1)
      expect(fish.layers.mask).toBe(1)
      expect(group.visible).toBe(true)
      expect(waterOptics.uOpticsReady.value).toBe(0)
      expect(waterOptics.uWaterCapture.value).toBe(1)
      expect(target).not.toBe(previous)
    }),
  }
  return { optics, renderer: fake as unknown as WebGLRenderer, fake, water, fish, dryLine, previous, camera }
}
afterEach(() => {
  waterOptics.uOpticsReady.value = waterOptics.uWaterCapture.value = 0
  waterOptics.uOpticsColor.value = waterOptics.uOpticsDepth.value = null
})

describe('current frame water optics', () => {
  it('captures the bed, fish and wet marks with depth while excluding water and dry overlays', () => {
    const { optics, renderer, fake, water, dryLine, previous, camera } = setup()
    expect(optics.capture(renderer, 640, 360)).toBe(true)
    expect(fake.render).toHaveBeenCalledOnce()
    expect(water.layers.mask).toBe(17)
    expect(dryLine.layers.mask).toBe(1)
    expect(fake.getRenderTarget()).toBe(previous)
    expect(fake.autoClear).toBe(false)
    expect(fake.autoClearDepth).toBe(false)
    expect(fake.autoClearColor).toBe(false)
    expect(waterOptics.uWaterCapture.value).toBe(0)
    expect(waterOptics.uOpticsReady.value).toBe(1)
    expect(waterOptics.uOpticsSize.value.toArray()).toEqual([640, 360])
    expect(waterOptics.uOpticsInverse.value.equals(camera.projectionMatrixInverse)).toBe(true)
    expect(waterOptics.uOpticsDepth.value).not.toBeNull()
    expect(waterOptics.uOpticsColor.value).not.toBeNull()
    optics.dispose()
    expect(waterOptics.uOpticsReady.value).toBe(0)
    expect(waterOptics.uOpticsColor.value).toBeNull()
  })

  it('invalidates stale color and depth on resize, camera changes or when there is no visible water', () => {
    const { optics, renderer, fake, camera, water } = setup()
    expect(optics.capture(renderer, 320, 240)).toBe(true)
    camera.position.set(10, 7, 8)
    camera.updateMatrixWorld()
    camera.near = 5
    camera.updateProjectionMatrix()
    expect(optics.capture(renderer, 1280, 720)).toBe(true)
    expect(waterOptics.uOpticsSize.value.toArray()).toEqual([1280, 720])
    expect(waterOptics.uOpticsWorld.value.equals(camera.matrixWorld)).toBe(true)
    expect(waterOptics.uOpticsInverse.value.equals(camera.projectionMatrixInverse)).toBe(true)
    water.visible = false
    expect(optics.capture(renderer, 1280, 720)).toBe(false)
    expect(fake.render).toHaveBeenCalledTimes(2)
    expect(waterOptics.uOpticsReady.value).toBe(0)
    expect(waterOptics.uOpticsDepth.value).toBeNull()
    optics.dispose()
  })

  it('restores renderer and layer state even if a capture fails', () => {
    const { optics, renderer, fake, dryLine, previous, water } = setup()
    fake.render.mockImplementationOnce(() => {
      throw new Error('capture failed')
    })
    expect(() => optics.capture(renderer, 64, 64)).toThrow('capture failed')
    expect(water.layers.mask).toBe(17)
    expect(dryLine.layers.mask).toBe(1)
    expect(fake.getRenderTarget()).toBe(previous)
    expect(fake.autoClear).toBe(false)
    expect(waterOptics.uWaterCapture.value).toBe(0)
    expect(waterOptics.uOpticsReady.value).toBe(0)
    optics.dispose()
  })

  it('uses the same capture uniform in the bed and water shaders, and keeps the fallback tint', () => {
    const water = createWaterMaterial(uniforms)
    const bed = createTerrainMaterial(uniforms)
    const compile = (mat: typeof water | typeof bed, source: typeof ShaderLib.standard) => {
      const shader = { ...source, uniforms: {} } as Parameters<typeof mat.onBeforeCompile>[0]
      mat.onBeforeCompile(shader, {} as WebGLRenderer)
      return shader
    }
    const a = compile(water, ShaderLib.standard)
    const b = compile(bed, ShaderLib.lambert)
    expect(a.uniforms.uOpticsReady).toBe(waterOptics.uOpticsReady)
    expect(b.uniforms.uWaterCapture).toBe(waterOptics.uWaterCapture)
    expect(b.fragmentShader).toContain('uBedTint * (1.-uWaterCapture)')
    expect(a.fragmentShader).toContain('return vec4(sum+initial')
    expect(a.fragmentShader).toContain('waterCoverage-diffuseColor.a')
    expect(a.fragmentShader).toContain('#ifdef WATER_REFRACTION')
    water.dispose()
    bed.dispose()
  })

  it('a rare night glows in the sea foam, never in a river or a pond', () => {
    const water = createWaterMaterial(uniforms)
    const shader = { ...ShaderLib.standard, uniforms: {} } as Parameters<typeof water.onBeforeCompile>[0]
    water.onBeforeCompile(shader, {} as WebGLRenderer)
    expect(shader.uniforms.uSeaGlow).toBe(uniforms.water.uSeaGlow)
    expect(uniforms.water.uSeaGlow.value).toBe(0)
    // only where the foam is the sea's surf
    expect(shader.fragmentShader).toContain('uSeaGlowColor * foam * seaSurf(waterKind)')
    water.dispose()
  })
})
