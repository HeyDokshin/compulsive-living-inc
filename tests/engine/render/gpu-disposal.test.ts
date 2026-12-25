import { MeshLambertMaterial, PerspectiveCamera, Scene, Texture, type WebGLRenderer } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { FabricTextures } from '../../../src/engine/render/fabric'
import { GlassPass } from '../../../src/engine/render/GlassPass'
import { HdrFX } from '../../../src/engine/render/HdrFX'
import { PostFX } from '../../../src/engine/render/PostFX'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { disposeWeathered, weathered } from '../../../src/engine/render/surfaceWeather'
import { TerrainDetail } from '../../../src/engine/render/terrainDetail'

/** A renderer the post-processing passes can be made on: a size, no extensions, nothing drawn. */
const fakeRenderer = () =>
  ({
    outputColorSpace: 'srgb',
    capabilities: { isWebGL2: true },
    extensions: { has: () => true },
    getSize: (v: { set: (x: number, y: number) => void }) => v.set(320, 200),
    getDrawingBufferSize: (v: { set: (x: number, y: number) => void }) => v.set(320, 200),
    getPixelRatio: () => 1,
    getContext: () => ({
      getExtension: () => null,
      getParameter: () => 0,
      getContextAttributes: () => ({ alpha: false }),
    }),
  }) as unknown as WebGLRenderer

describe('what is held on the graphics card is freed with its owner', () => {
  it('the glass makes its frost with the first shape drawn, frees its targets when switched off, and its quad with itself', () => {
    const glass = new GlassPass()
    const cfg = EngineConfigSchema.parse({}).fx.glass
    const internals = glass as unknown as {
      frost: { dispose: () => void; width: number; height: number } | null
      small: { dispose: () => void } | null
      frostGeo: { dispose: () => void }
      picture: { dispose: () => void } | null
      glassMaterial: { uniforms: { uScene: { value: unknown }; uFrost: { value: unknown } } }
    }
    expect(internals.frost).toBeNull()

    // nothing to draw, nothing made; the first shape drawn makes the frost, four times smaller than the canvas
    const renderer = {
      domElement: { width: 400, height: 200 },
      autoClear: true,
      getRenderTarget: () => null,
      setRenderTarget: () => {},
      copyFramebufferToTexture: () => {},
      render: () => {},
    } as unknown as WebGLRenderer
    glass.apply({ ...cfg, enabled: true })
    glass.render(renderer, 0, 1)
    expect(internals.frost).toBeNull()
    glass.render(renderer, 1, 1)
    expect(internals.frost).toMatchObject({ width: 100, height: 50 })
    expect(internals.glassMaterial.uniforms.uScene.value).toBe(internals.picture)

    const picSpy = vi.spyOn(internals.picture!, 'dispose')
    const frostSpy = vi.spyOn(internals.frost!, 'dispose')
    const smallSpy = vi.spyOn(internals.small!, 'dispose')
    glass.apply({ ...cfg, enabled: false })
    expect(picSpy).toHaveBeenCalledTimes(1)
    expect(frostSpy).toHaveBeenCalledTimes(1)
    expect(smallSpy).toHaveBeenCalledTimes(1)
    expect(internals.picture).toBeNull()
    expect(internals.frost).toBeNull()
    expect(internals.glassMaterial.uniforms.uScene.value).toBeNull()
    expect(internals.glassMaterial.uniforms.uFrost.value).toBeNull()

    const frostGeoSpy = vi.spyOn(internals.frostGeo, 'dispose')
    glass.dispose()
    expect(frostGeoSpy).toHaveBeenCalledTimes(1)
  })

  it('the detail of the ground frees its blank placeholder and the atlases loaded in its place', async () => {
    const uniforms = createSceneUniforms()
    const mats = {
      has: () => true,
      tagged: () => undefined,
      surface: async (_id: string, size: number) => ({
        color: new Uint8Array(size * size * 4).fill(100),
        normal: new Uint8Array(size * size * 4).fill(128),
      }),
    }
    const detail = new TerrainDetail(uniforms, mats as never)
    const blank = uniforms.terrain.uDetailAtlas.value!
    expect(blank).toBeInstanceOf(Texture)
    const blankSpy = vi.spyOn(blank, 'dispose')

    await detail.build(
      {
        materials: ['core:grass'],
        variants: new Float32Array(32),
        looks: new Float32Array(64),
        soaks: new Float32Array(16),
        laid: new Float32Array(16),
      },
      { size: 4, anisotropy: 1, normals: true },
    )
    const colorTex = uniforms.terrain.uDetailAtlas.value!
    const normalTex = uniforms.terrain.uDetailNormals.value!
    expect(colorTex).not.toBe(blank)
    const colorSpy = vi.spyOn(colorTex, 'dispose')
    const normalSpy = vi.spyOn(normalTex, 'dispose')

    detail.dispose()
    expect(blankSpy).toHaveBeenCalledTimes(1)
    expect(colorSpy).toHaveBeenCalledTimes(1)
    expect(normalSpy).toHaveBeenCalledTimes(1)
    expect(uniforms.terrain.uDetailAtlas.value).toBeNull()
    expect(uniforms.terrain.uDetailNormals.value).toBeNull()
  })

  it('fabric masks: one drawn again frees the one before, and one that arrives after the end is dropped', async () => {
    let resolveMask!: (v: Uint8Array | null) => void
    const mats = {
      has: () => true,
      render: (_id: string, size: number) =>
        size === 256
          ? new Promise<Uint8Array | null>((r) => {
              resolveMask = r
            })
          : Promise.resolve(new Uint8Array(size * size * 4).fill(90)),
    }
    const fabrics = new FabricTextures(mats as never)
    const maskU = fabrics.mask('core:knit')
    // until its picture is drawn, a mask is the neutral texture
    const neutral = maskU.value
    resolveMask(new Uint8Array(256 * 256 * 4).fill(200))
    await vi.waitFor(() => expect(maskU.value).not.toBe(neutral))
    const firstTex = maskU.value
    const firstSpy = vi.spyOn(firstTex, 'dispose')

    // Re-invalidating replaces and disposes the previous mask texture
    fabrics.invalidate()
    resolveMask(new Uint8Array(256 * 256 * 4).fill(150))
    await vi.waitFor(() => expect(maskU.value).not.toBe(firstTex))
    expect(firstSpy).toHaveBeenCalledTimes(1)
    const secondTex = maskU.value
    const secondSpy = vi.spyOn(secondTex, 'dispose')

    // Disposing cleans current texture and ignores subsequent invalidate resolutions
    fabrics.invalidate()
    fabrics.dispose()
    expect(secondSpy).toHaveBeenCalledTimes(1)
    expect(maskU.value).toBe(neutral)
    resolveMask(new Uint8Array(256 * 256 * 4).fill(80))
    // (a macrotask later every promise that hung on the picture has run)
    await new Promise((done) => setTimeout(done, 0))
    // the late picture is not made into a texture nobody would dispose of
    expect(maskU.value).toBe(neutral)
  })

  it('the classic pipeline frees its passes and its composer', () => {
    const post = new PostFX(fakeRenderer(), new Scene(), new PerspectiveCamera())
    const postInternal = post as unknown as {
      scenePass: { dispose: () => void }
      grade: { dispose: () => void }
      outputPass: { dispose: () => void }
      composer: { dispose: () => void }
    }
    const pScene = vi.spyOn(postInternal.scenePass, 'dispose')
    const pGrade = vi.spyOn(postInternal.grade, 'dispose')
    const pOut = vi.spyOn(postInternal.outputPass, 'dispose')
    const pComp = vi.spyOn(postInternal.composer, 'dispose')
    post.dispose()
    expect(pScene).toHaveBeenCalledTimes(1)
    expect(pGrade).toHaveBeenCalledTimes(1)
    expect(pOut).toHaveBeenCalledTimes(1)
    expect(pComp).toHaveBeenCalledTimes(1)
  })

  it('the HDR pipeline frees the targets of its ambient occlusion and its composer', () => {
    const hdr = new HdrFX(fakeRenderer(), new Scene(), new PerspectiveCamera())
    const hdrInternal = hdr as unknown as {
      ao: {
        writeTargetInternal: { dispose: () => void }
        readTargetInternal: { dispose: () => void }
        outputTargetInternal: { dispose: () => void }
        accumulationRenderTarget: { dispose: () => void }
        copyQuad: { dispose: () => void }
        depthMipAtlas: { dispose: () => void }
        bluenoise: { dispose: () => void }
      }
      composer: { dispose: () => void }
    }
    const nWrite = vi.spyOn(hdrInternal.ao.writeTargetInternal, 'dispose')
    const nCopy = vi.spyOn(hdrInternal.ao.copyQuad, 'dispose')
    const nMip = vi.spyOn(hdrInternal.ao.depthMipAtlas, 'dispose')
    const nNoise = vi.spyOn(hdrInternal.ao.bluenoise, 'dispose')
    const hComp = vi.spyOn(hdrInternal.composer, 'dispose')
    hdr.dispose()
    // (the pass frees these two itself as well: twice is no harm, never would be a leak)
    expect(nWrite).toHaveBeenCalled()
    expect(nCopy).toHaveBeenCalledTimes(1)
    expect(nMip).toHaveBeenCalledTimes(1)
    expect(nNoise).toHaveBeenCalled()
    expect(hComp).toHaveBeenCalledTimes(1)
  })

  it('a material’s weathered twin is freed when asked for the material', () => {
    const baseMat = new MeshLambertMaterial()
    const twinMat = weathered(createSceneUniforms(), baseMat)
    const twinSpy = vi.spyOn(twinMat, 'dispose')
    disposeWeathered(baseMat)
    expect(twinSpy).toHaveBeenCalledTimes(1)
    baseMat.dispose()
  })
})
