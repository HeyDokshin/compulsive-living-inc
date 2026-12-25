import { describe, expect, it, vi } from 'vitest'
import {
  BoxGeometry,
  type BufferGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  ShaderLib,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three'
import { WaterOptics } from '../../../src/engine/render/WaterOptics'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

import { createTerrainMaterial, createWaterMaterial } from '../../../src/engine/render/terrainMaterial'

type Uniforms = ReturnType<typeof createSceneUniforms>

function setup() {
  const uniforms = createSceneUniforms()
  const waterOptics = uniforms.waterOptics
  const scene = new Scene()
  const camera = new PerspectiveCamera(30, 2, 0.4, 200)
  const geo = new BoxGeometry()
  const opaque = new MeshBasicMaterial()
  const transparent = new MeshBasicMaterial({ transparent: true, depthWrite: false })
  const surface = transparent.clone()
  const water = new Mesh<BufferGeometry>(geo, surface)
  const fish = new Mesh(geo, opaque)
  const wetLine = new Mesh(geo, transparent)
  wetLine.renderOrder = -1
  const dryLine = new Mesh(geo, transparent)
  dryLine.renderOrder = 2
  const group = new Group()
  group.add(water, fish)
  water.layers.enable(4)
  scene.add(group, wetLine, dryLine)
  const optics = new WaterOptics(waterOptics, scene, camera, surface, uniforms.style)
  const previous = new WebGLRenderTarget(8, 8)
  let target: WebGLRenderTarget | null = previous
  const fake = {
    autoClear: false,
    autoClearDepth: false,
    autoClearColor: false,
    getRenderTarget: () => target,
    setRenderTarget: (t: WebGLRenderTarget | null) => (target = t),
    clear: vi.fn(() => {
      // the whole of it is emptied, not the water's part alone
      expect(target).not.toBe(previous)
      expect(target!.scissorTest).toBe(false)
    }),
    /** The part of the picture each capture drew: x, y, width, height. */
    drawn: [] as number[][],
    render: vi.fn(() => {
      expect(fake.clear).toHaveBeenCalled()
      expect(target!.scissorTest).toBe(true)
      fake.drawn.push(target!.scissor.toArray())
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
  return { optics, renderer: fake as unknown as WebGLRenderer, fake, scene, surface, water, dryLine, previous, camera, uniforms, waterOptics }
}
/** Bend the world away along -z from the origin, as for a camera that looks that way. */
const roll = (uniforms: Uniforms, curve: number) => {
  uniforms.style.uCurve.value = curve
  uniforms.style.uCurveDir.value.set(0, -1)
}

describe('current frame water optics', () => {
  it('captures the bed, fish and wet marks with depth while excluding water and dry overlays', () => {
    const { optics, renderer, fake, water, dryLine, previous, camera, waterOptics } = setup()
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
    const { optics, renderer, fake, camera, water, waterOptics } = setup()
    expect(optics.capture(renderer, 320, 240)).toBe(true)
    camera.position.set(10, 7, 8)
    camera.lookAt(0, 0, 0)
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

  it('does not draw the island a second time when all water is outside the picture', () => {
    const { optics, renderer, fake, water, dryLine, camera, waterOptics } = setup()
    camera.position.set(0, 10, 10)
    camera.lookAt(0, 0, 0)
    // moved, as the camera was, without anybody having updated the matrices yet
    water.position.x = 100
    expect(optics.capture(renderer, 640, 360)).toBe(false)
    expect(fake.render).not.toHaveBeenCalled()
    expect(waterOptics.uOpticsReady.value).toBe(0)
    expect(waterOptics.uOpticsColor.value).toBeNull()
    expect(water.layers.mask).toBe(17)
    expect(dryLine.layers.mask).toBe(1)
    water.position.x = 0
    expect(optics.capture(renderer, 640, 360)).toBe(true)
    optics.dispose()
  })

  it('draws only the part of the picture the water is in, with room round it for refraction', () => {
    const { optics, renderer, fake, water, camera } = setup()
    camera.position.set(0, 10, 10)
    camera.lookAt(0, 0, 0)
    // a small pond off to the right
    water.position.x = 4
    expect(optics.capture(renderer, 640, 360)).toBe(true)
    const [x, y, w, h] = fake.drawn[0] as [number, number, number, number]
    expect(x).toBeGreaterThan(320)
    expect(w * h).toBeLessThan(640 * 360 * 0.25)
    // the pond's middle is inside it, and so is a margin round the pond
    camera.updateMatrixWorld()
    const mid = water.position.clone().project(camera)
    const mx = (mid.x * 0.5 + 0.5) * 640
    const my = (mid.y * 0.5 + 0.5) * 360
    expect(mx).toBeGreaterThan(x + 24)
    expect(mx).toBeLessThan(x + w - 24)
    expect(my).toBeGreaterThan(y + 24)
    expect(my).toBeLessThan(y + h - 24)
    // water all over the picture: all of it is drawn
    water.position.x = 0
    water.scale.set(60, 1, 60)
    expect(optics.capture(renderer, 640, 360)).toBe(true)
    expect(fake.drawn[1]).toEqual([0, 0, 640, 360])
    optics.dispose()
  })

  it('captures while any one of the water meshes is in the picture', () => {
    const { optics, renderer, scene, surface, water, camera } = setup()
    camera.position.set(0, 10, 10)
    camera.lookAt(0, 0, 0)
    const pond = new Mesh(new BoxGeometry(), surface)
    pond.position.x = 100
    scene.add(pond)
    expect(optics.capture(renderer, 640, 360)).toBe(true)
    water.position.x = -100
    expect(optics.capture(renderer, 640, 360)).toBe(false)
    pond.position.x = 0
    expect(optics.capture(renderer, 640, 360)).toBe(true)
    optics.dispose()
  })

  it('looks for water where the rolling world draws it, not where it lies flat', () => {
    const { optics, renderer, water, uniforms } = setup()
    // above the picture while flat, rolled down into it
    water.position.set(0, 20, -40)
    expect(optics.capture(renderer, 640, 360)).toBe(false)
    roll(uniforms, 0.0125)
    expect(optics.capture(renderer, 640, 360)).toBe(true)
    // and in the picture while flat, rolled away below it
    water.position.set(0, 0, -40)
    expect(optics.capture(renderer, 640, 360)).toBe(false)
    uniforms.style.uCurve.value = 0
    expect(optics.capture(renderer, 640, 360)).toBe(true)
    optics.dispose()
  })

  it('keeps a long stretch of water whose ends are rolled away while its middle is in sight', () => {
    const { optics, renderer, water, uniforms } = setup()
    water.position.y = -2
    water.scale.z = 200
    roll(uniforms, 0.05)
    expect(optics.capture(renderer, 640, 360)).toBe(true)
    optics.dispose()
  })

  it('looks past the box round a whole mesh: water on both sides of the picture is not water in it', () => {
    const { optics, renderer, water, camera } = setup()
    camera.position.set(0, 10, 10)
    camera.lookAt(0, 0, 0)
    // one mesh, a pool far to each side
    water.geometry = mergeGeometries([new BoxGeometry().translate(-100, 0, 0), new BoxGeometry().translate(100, 0, 0)])
    expect(optics.capture(renderer, 640, 360)).toBe(false)
    water.position.x = 100
    expect(optics.capture(renderer, 640, 360)).toBe(true)
    optics.dispose()
  })

  it('restores renderer and layer state even if a capture fails', () => {
    const { optics, renderer, fake, dryLine, previous, water, waterOptics } = setup()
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
    const uniforms = createSceneUniforms()
    const water = createWaterMaterial(uniforms)
    const bed = createTerrainMaterial(uniforms)
    const compile = (mat: typeof water | typeof bed, source: typeof ShaderLib.standard) => {
      const shader = { ...source, uniforms: {} } as Parameters<typeof mat.onBeforeCompile>[0]
      mat.onBeforeCompile(shader, {} as WebGLRenderer)
      return shader
    }
    const a = compile(water, ShaderLib.standard)
    const b = compile(bed, ShaderLib.lambert)
    expect(a.uniforms.uOpticsReady).toBe(uniforms.waterOptics.uOpticsReady)
    expect(b.uniforms.uWaterCapture).toBe(uniforms.waterOptics.uWaterCapture)
    expect(b.fragmentShader).toContain('uBedTint * (1.-uWaterCapture)')
    expect(a.fragmentShader).toContain('return vec4(sum+initial')
    expect(a.fragmentShader).toContain('waterCoverage-diffuseColor.a')
    expect(a.fragmentShader).toContain('#ifdef WATER_REFRACTION')
    water.dispose()
    bed.dispose()
  })

  it('a rare night glows in the sea foam, never in a river or a pond', () => {
    const uniforms = createSceneUniforms()
    const water = createWaterMaterial(uniforms)
    const shader = { ...ShaderLib.standard, uniforms: {} } as Parameters<typeof water.onBeforeCompile>[0]
    water.onBeforeCompile(shader, {} as WebGLRenderer)
    expect(shader.uniforms.uSeaGlow).toBe(uniforms.water.uSeaGlow)
    expect(uniforms.water.uSeaGlow.value).toBe(0)
    // only where the foam is the sea's surf
    expect(shader.fragmentShader).toContain('uSeaGlowColor * foam * seaSurf(waterKind)')
    water.dispose()
  })
  it('does not draw the island again for water behind a hill, nor its part of the picture', () => {
    const { renderer, scene, camera, surface, uniforms, water, waterOptics } = setup()
    camera.position.z = 5
    water.geometry = mergeGeometries([new BoxGeometry(), new BoxGeometry().translate(1, 0, -20)])
    const behind: number[] = []
    const optics = new WaterOptics(waterOptics, scene, camera, surface, uniforms.style, { hides: (_x, z) => (behind.push(z), z < -10) })
    expect(optics.capture(renderer, 640, 360)).toBe(true)
    expect(behind).toEqual(expect.arrayContaining([0, -20]))
    const all = new WaterOptics(waterOptics, scene, camera, surface, uniforms.style, { hides: () => true })
    expect(all.capture(renderer, 640, 360)).toBe(false)
    optics.dispose()
    all.dispose()
  })
})
