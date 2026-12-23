import { describe, expect, it } from 'vitest'
import type { WebGLRenderer } from 'three'
import { buildGradeLut, gradeColor, gradeKey, NEUTRAL_GRADE, type GradeSettings } from '../../../src/engine/render/gradeLut'
import { shIrradiance, skySH, type SkyLook } from '../../../src/engine/render/skyLight'
import { HazeEffect } from '../../../src/engine/render/HazeEffect'
import { mistAt, type MistLook } from '../../../src/engine/render/mist'
import { FrameGovernor, type GovernorSettings } from '../../../src/engine/render/frameGovernor'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

const uniforms = createSceneUniforms()

describe('grade LUT', () => {
  const out: [number, number, number] = [0, 0, 0]

  it('is the identity when neutral', () => {
    const lut = buildGradeLut(5, NEUTRAL_GRADE)
    expect(lut.length).toBe(5 ** 3 * 4)
    // red fastest, then green, then blue
    const at = (r: number, g: number, b: number) => [...lut.slice((r + g * 5 + b * 25) * 4, (r + g * 5 + b * 25) * 4 + 4)]
    expect(at(0, 0, 0)).toEqual([0, 0, 0, 1])
    expect(at(4, 0, 0)).toEqual([1, 0, 0, 1])
    expect(at(0, 2, 4)).toEqual([0, 0.5, 1, 1])
  })

  it('warms, desaturates, lifts and tints', () => {
    const g = (p: Partial<GradeSettings>) => gradeColor(0.5, 0.5, 0.5, { ...NEUTRAL_GRADE, ...p }, out).slice()
    const warm = g({ warmth: 1 })
    expect(warm[0]).toBeGreaterThan(warm[2]!)
    const grey = gradeColor(0.9, 0.2, 0.1, { ...NEUTRAL_GRADE, saturation: 0 }, out)
    expect(grey[0]).toBeCloseTo(grey[1]!, 5)
    expect(grey[1]).toBeCloseTo(grey[2]!, 5)
    const lifted = gradeColor(0, 0, 0, { ...NEUTRAL_GRADE, lift: 0.1, liftColor: [1, 0.5, 1] }, out).slice()
    expect(lifted).toEqual([0.1, 0.05, 0.1])
    // shadows to blue, highlights to orange
    const split = {
      ...NEUTRAL_GRADE,
      shadowTint: [0.3, 0.4, 0.8] as [number, number, number],
      shadowAmount: 0.5,
      highlightTint: [0.9, 0.6, 0.3] as [number, number, number],
      highlightAmount: 0.5,
    }
    const dark = gradeColor(0.1, 0.1, 0.1, split, out).slice()
    const light = gradeColor(0.9, 0.9, 0.9, split, out).slice()
    expect(dark[2]).toBeGreaterThan(dark[0]!)
    expect(light[0]).toBeGreaterThan(light[2]!)
  })

  it('stays within 0..1 and keys on every setting', () => {
    const wild = { ...NEUTRAL_GRADE, saturation: 2, contrast: 1.5, warmth: 1, lift: 0.2 }
    for (const v of buildGradeLut(4, wild)) expect(v >= 0 && v <= 1).toBe(true)
    expect(gradeKey(wild)).not.toBe(gradeKey(NEUTRAL_GRADE))
    expect(gradeKey({ ...NEUTRAL_GRADE })).toBe(gradeKey(NEUTRAL_GRADE))
  })
})

describe('sky light', () => {
  const look = (p: Partial<SkyLook> = {}): SkyLook => ({
    zenith: [0.6, 0.7, 1],
    horizon: [0.6, 0.7, 1],
    ground: [0.6, 0.7, 1],
    sun: [1, 0.6, 0.3],
    sunDir: [1, 0, 0],
    intensity: 1.5,
    horizonFalloff: 0.5,
    glow: 0,
    glowPower: 4,
    ...p,
  })

  it('lights like a hemisphere light: one colour C at strength k gives C·k', () => {
    const sh = skySH(look())
    for (const n of [
      [0, 1, 0],
      [0, -1, 0],
      [1, 0, 0],
      [0, 0, -1],
    ] as const) {
      const e = shIrradiance(sh, n[0], n[1], n[2])
      expect(e[0]).toBeCloseTo(0.9, 1)
      expect(e[2]).toBeCloseTo(1.5, 1)
    }
  })

  it('is brighter from above than below, and warm on the side facing a low sun', () => {
    const sh = skySH(look({ ground: [0.2, 0.15, 0.1], glow: 2, sunDir: [1, 0.1, 0] }))
    const up = shIrradiance(sh, 0, 1, 0)
    const down = shIrradiance(sh, 0, -1, 0)
    expect(up[1]).toBeGreaterThan(down[1]! * 1.5)
    const toSun = shIrradiance(sh, 1, 0, 0)
    const away = shIrradiance(sh, -1, 0, 0)
    expect(toSun[0]).toBeGreaterThan(away[0]! * 1.3)
    expect(toSun[0] / toSun[2]!).toBeGreaterThan(away[0]! / away[2]!)
  })

  it('reuses the output array', () => {
    const out = new Float32Array(27)
    expect(skySH(look(), out)).toBe(out)
  })
})

describe('frame governor', () => {
  const s: GovernorSettings = { targetFps: 50, minScale: 0.7, step: 0.1, interval: 1, headroom: 0.1, calmToRaise: 2, cooldown: 10, slowToDrop: 2, hitch: 0.25 }
  /** Feed `seconds` of frames of `dt`, return the verdicts that were not 'none'. */
  const run = (g: FrameGovernor, dt: number, seconds: number) => {
    const out: string[] = []
    for (let t = 0; t < seconds; t += dt) {
      const v = g.update(dt, s)
      if (v !== 'none') out.push(v)
    }
    return out
  }

  it('keeps full resolution while frames are on time', () => {
    const g = new FrameGovernor()
    expect(run(g, 1 / 60, 10)).toEqual([])
    expect(g.scale).toBe(1)
  })

  it('steps down while late, then asks for a lower quality', () => {
    const g = new FrameGovernor()
    expect(run(g, 1 / 30, 3.2)).toEqual(['scale', 'scale', 'scale'])
    expect(g.scale).toBeCloseTo(0.7)
    expect(run(g, 1 / 30, 2)).toEqual(['drop'])
    expect(g.scale).toBe(1)
  })

  it('climbs back after a calm, but not straight into a scale that was too much', () => {
    const g = new FrameGovernor()
    run(g, 1 / 30, 1.02)
    expect(g.scale).toBeCloseTo(0.9)
    // calm: the failed scale (1) waits out its cooldown
    expect(run(g, 1 / 60, 5)).toEqual([])
    expect(run(g, 1 / 60, 8)).toEqual(['scale'])
    expect(g.scale).toBe(1)
  })

  it('ignores hitches and hidden tabs', () => {
    const g = new FrameGovernor()
    expect(run(g, 0.5, 20)).toEqual([])
    expect(g.scale).toBe(1)
  })
})

describe('sky picture for reflections', () => {
  it('is the zenith straight up, the horizon round the middle, the glow towards the sun', async () => {
    const { skyEquirect } = await import('../../../src/engine/render/skyLight')
    const W = 32
    const H = 16
    const look = {
      zenith: [0.2, 0.4, 0.9] as [number, number, number],
      horizon: [0.9, 0.7, 0.5] as [number, number, number],
      ground: [0.3, 0.3, 0.2] as [number, number, number],
      sun: [1, 0.8, 0.5] as [number, number, number],
      sunDir: [1, 0.05, 0] as const,
      intensity: 3,
      horizonFalloff: 0.5,
      glow: 1,
      glowPower: 8,
    }
    const px = skyEquirect(look, W, H, new Float32Array(W * H * 4))
    const at = (i: number, j: number, c: number) => px[(i + j * W) * 4 + c]!
    // the top row: blue as the zenith (no intensity in the picture)
    expect(at(0, H - 1, 2)).toBeGreaterThan(at(0, H - 1, 0))
    expect(at(0, H - 1, 2)).toBeLessThan(1)
    // just above the horizon, away from the sun (u = 0 looks down -x): warm like the horizon
    expect(at(0, H / 2, 0)).toBeGreaterThan(at(0, H / 2, 2))
    // towards the sun (+x is the middle column), brighter than away from it
    expect(at(W / 2, H / 2, 0)).toBeGreaterThan(at(0, H / 2, 0))
  })
})

describe('SceneLighting (Phase 3)', async () => {
  const three = await import('three')
  const { EngineConfigSchema } = await import('../../../src/engine/engineConfig')
  const { SceneLighting } = await import('../../../src/engine/render/SceneLighting')
  const skyLightMod = await import('../../../src/engine/render/skyLight')

  it('tracks outdoors rooms, caches SH updates, disposes disabled bulb shadow maps, and cleans up', () => {
    const cfg = EngineConfigSchema.parse({})
    cfg.light.dayCycle = true
    cfg.light.time = 12
    cfg.fx.pipeline = 'hdr'
    cfg.fx.sky.enabled = true
    cfg.render.water.reflections = false
    cfg.render.lamps.lights = 1
    cfg.render.lamps.shadows = 1

    const scene = new three.Scene()
    const fakeRenderer = {
      shadowMap: { enabled: false, type: three.PCFShadowMap },
      toneMapping: 0,
      toneMappingExposure: 1,
      capabilities: { isWebGL2: false },
      extensions: { has: () => false },
    } as unknown as WebGLRenderer

    const origShadowChunk = three.ShaderChunk.shadowmap_pars_fragment
    try {
      const lighting = new SceneLighting(uniforms, scene, fakeRenderer, cfg)
      lighting.applyConfig()
      const waterMat = new three.MeshStandardMaterial()
      const target = new three.Vector3(0, 0, 0)
      const quat = new three.Quaternion()
      const cull = { x: 0, y: 0, z: 0, fx: 0, fz: -1, halfW: 10, halfH: 10, pitch: 0.7, curvature: 0, margin: 4 }

      // First outdoors update populates probe SH coefficients cleanly
      lighting.update({ dt: 0, cull, target, cameraQuat: quat, pipeline: 'hdr', hdr: null, waterMaterial: waterMat })
      expect(lighting.probe.intensity).toBe(1)
      const expected = skyLightMod.shIrradiance(new Float32Array(lighting.probe.sh.coefficients.flatMap((v) => [v.x, v.y, v.z])), 0, 1, 0)
      expect(expected[1]).toBeGreaterThan(0)

      // The same sky again: the probe is not worked out anew (what was written into it stays)…
      const first = lighting.probe.sh.coefficients[0]!
      const was = first.x
      first.x = 99
      lighting.update({ dt: 0, cull, target, cameraQuat: quat, pipeline: 'hdr', hdr: null, waterMaterial: waterMat })
      expect(first.x).toBe(99)
      // …and another hour's sky is
      cfg.light.time = 18.5
      lighting.update({ dt: 0, cull, target, cameraQuat: quat, pipeline: 'hdr', hdr: null, waterMaterial: waterMat })
      expect(first.x).not.toBe(99)
      expect(first.x).not.toBe(was)

      // Indoor room allocates 1 bulb and respects shadows; simulate a shadow map and disable outdoors
      lighting.outdoors = false
      lighting.lamps.add(1, 2, 3, 1, 0.8, 0.5, 2, 6)
      lighting.update({ dt: 0, cull, target, cameraQuat: quat, pipeline: 'hdr', hdr: null, waterMaterial: waterMat })
      expect(lighting.bulbs).toHaveLength(1)
      let shadowDisposed = 0
      ;(lighting.bulbs[0]!.shadow as unknown as { map: { dispose: () => void } | null }).map = { dispose: () => shadowDisposed++ }

      // Switching back to an open outdoor islet disposes the indoor bulb shadow map and restores outdoor mode
      lighting.outdoors = true
      lighting.update({ dt: 0, cull, target, cameraQuat: quat, pipeline: 'hdr', hdr: null, waterMaterial: waterMat })
      expect(shadowDisposed).toBe(1)
      expect(lighting.bulbs[0]!.visible).toBe(false)

      lighting.dispose()
      waterMat.dispose()
      expect(lighting.bulbs).toHaveLength(0)
    } finally {
      three.ShaderChunk.shadowmap_pars_fragment = origShadowChunk
    }
  })
})

describe('GPU disposal contracts (Phase 4)', async () => {
  const three = await import('three')
  const { vi } = await import('vitest')
  const { EngineConfigSchema } = await import('../../../src/engine/engineConfig')
  const { ChunkRenderer } = await import('../../../src/engine/render/ChunkRenderer')
  const { GlassPass } = await import('../../../src/engine/render/GlassPass')
  const { TerrainDetail } = await import('../../../src/engine/render/terrainDetail')
  const { FabricTextures } = await import('../../../src/engine/render/fabric')
  const { PostFX } = await import('../../../src/engine/render/PostFX')
  const { HdrFX } = await import('../../../src/engine/render/HdrFX')
  const { VoxelWorld } = await import('../../../src/engine/world/VoxelWorld')
  const { disposeWeathered, weathered } = await import('../../../src/engine/render/surfaceWeather')

  it('ChunkRenderer shares island materials into rooms without disposing shared materials on room exit', () => {
    const atlas = { texture: new three.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1) } as never
    const pool = { cancel: () => {}, request: () => {}, clear: () => {}, dispose: () => {} } as never
    const island = new ChunkRenderer(uniforms, new VoxelWorld(), atlas, pool)
    const room = new ChunkRenderer(uniforms, new VoxelWorld(), atlas, pool, island)

    expect(room.opaqueMaterial).toBe(island.opaqueMaterial)
    expect(room.transparentMaterial).toBe(island.transparentMaterial)
    expect(room.roundMaterial).toBe(island.roundMaterial)
    expect(room.roundWaterMaterial).toBe(island.roundWaterMaterial)

    const sOpaque = vi.spyOn(island.opaqueMaterial, 'dispose')
    const sRound = vi.spyOn(island.roundMaterial, 'dispose')
    const sWater = vi.spyOn(island.roundWaterMaterial, 'dispose')

    room.dispose()
    expect(sOpaque).not.toHaveBeenCalled()
    expect(sRound).not.toHaveBeenCalled()
    expect(sWater).not.toHaveBeenCalled()

    island.dispose()
    expect(sOpaque).toHaveBeenCalledTimes(1)
    expect(sRound).toHaveBeenCalledTimes(1)
    expect(sWater).toHaveBeenCalledTimes(1)
    ;(atlas as { texture: { dispose: () => void } }).texture.dispose()
  })

  it('GlassPass allocates frost target lazily, releases targets when disabled, and disposes fullscreen quad geometry', () => {
    const glass = new GlassPass()
    const cfg = EngineConfigSchema.parse({}).fx.glass
    const internals = glass as unknown as {
      frost: { dispose: () => void; width: number; height: number } | null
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
    glass.apply({ ...cfg, enabled: false })
    expect(picSpy).toHaveBeenCalledTimes(1)
    expect(frostSpy).toHaveBeenCalledTimes(1)
    expect(internals.picture).toBeNull()
    expect(internals.frost).toBeNull()
    expect(internals.glassMaterial.uniforms.uScene.value).toBeNull()
    expect(internals.glassMaterial.uniforms.uFrost.value).toBeNull()

    const frostGeoSpy = vi.spyOn(internals.frostGeo, 'dispose')
    glass.dispose()
    expect(frostGeoSpy).toHaveBeenCalledTimes(1)
  })

  it('TerrainDetail tracks and disposes placeholder blank texture plus loaded detail atlases', async () => {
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
    expect(blank).toBeTruthy()
    const blankSpy = vi.spyOn(blank, 'dispose')

    await detail.build(
      {
        materials: ['core:grass'],
        variants: new Float32Array(32),
        looks: new Float32Array(64),
        soaks: new Float32Array(16),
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

  it('FabricTextures disposes overwritten masks and drops pending async masks after dispose()', async () => {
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
    await Promise.resolve()
    await Promise.resolve()
    const firstTex = maskU.value
    const firstSpy = vi.spyOn(firstTex, 'dispose')

    // Re-invalidating replaces and disposes the previous mask texture
    fabrics.invalidate()
    resolveMask(new Uint8Array(256 * 256 * 4).fill(150))
    await Promise.resolve()
    await Promise.resolve()
    expect(firstSpy).toHaveBeenCalledTimes(1)
    const secondTex = maskU.value
    const secondSpy = vi.spyOn(secondTex, 'dispose')

    // Disposing cleans current texture and ignores subsequent invalidate resolutions
    fabrics.invalidate()
    fabrics.dispose()
    expect(secondSpy).toHaveBeenCalledTimes(1)
    expect(maskU.value).toBe(neutral)
    resolveMask(new Uint8Array(256 * 256 * 4).fill(80))
    await Promise.resolve()
    await Promise.resolve()
    // the late picture is not made into a texture nobody would dispose of
    expect(maskU.value).toBe(neutral)
  })

  it('PostFX, HdrFX (N8AO internals), and disposeWeathered clean all owned resources', () => {
    const fakeRenderer = {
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
    } as unknown as WebGLRenderer
    const scene = new three.Scene()
    const camera = new three.PerspectiveCamera()

    const post = new PostFX(fakeRenderer, scene, camera)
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

    const hdr = new HdrFX(fakeRenderer, scene, camera)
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
    expect(nWrite).toHaveBeenCalled()
    expect(nCopy).toHaveBeenCalledTimes(1)
    expect(nMip).toHaveBeenCalledTimes(1)
    expect(nNoise).toHaveBeenCalled()
    expect(hComp).toHaveBeenCalledTimes(1)

    const baseMat = new three.MeshLambertMaterial()
    const twinMat = weathered(uniforms, baseMat)
    const twinSpy = vi.spyOn(twinMat, 'dispose')
    disposeWeathered(baseMat)
    expect(twinSpy).toHaveBeenCalledTimes(1)
    baseMat.dispose()
  })

  it('exposes fx.smaaPreset and fx.glass.enabled across schema and quality presets, shader fast paths, and BlockAtlas.tableVersion', async () => {
    const { EngineConfigSchema } = await import('../../../src/engine/engineConfig')
    const { QUALITY_PRESETS } = await import('../../../src/engine/session/settings')
    const { createWaterMaterial } = await import('../../../src/engine/render/terrainMaterial')
    const { createCharacterMaterial } = await import('../../../src/engine/render/characterMaterial')
    const { BlockAtlas } = await import('../../../src/engine/render/BlockAtlas')
    const { BlockPalette } = await import('../../../src/engine/world/BlockPalette')

    const defaults = EngineConfigSchema.parse({})
    expect(defaults.fx.smaaPreset).toBe('high')
    expect(EngineConfigSchema.parse({ fx: { smaaPreset: 'medium' } }).fx.smaaPreset).toBe('medium')

    expect(QUALITY_PRESETS.ultra['fx.smaaPreset']).toBe('high')
    expect(QUALITY_PRESETS.ultra['fx.glass.enabled']).toBe(true)
    expect(QUALITY_PRESETS.high['fx.smaaPreset']).toBe('high')
    expect(QUALITY_PRESETS.high['fx.glass.enabled']).toBe(true)
    expect(QUALITY_PRESETS.medium['fx.smaaPreset']).toBe('medium')
    expect(QUALITY_PRESETS.medium['fx.glass.enabled']).toBe(true)
    expect(QUALITY_PRESETS.low['fx.smaaPreset']).toBe('low')
    expect(QUALITY_PRESETS.low['fx.glass.enabled']).toBe(false)

    const waterMat = createWaterMaterial(uniforms)
    const waterShader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>',
      fragmentShader:
        '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>\n#include <lights_fragment_maps>\n#include <fog_fragment>',
    }
    waterMat.onBeforeCompile(waterShader as never, {} as never)
    expect(waterShader.uniforms.uNoise).toBeDefined()
    expect(waterShader.fragmentShader).toContain('tNoise(')
    expect(waterShader.fragmentShader).toContain('tNoiseGrad(')
    expect(waterShader.fragmentShader).toContain('waveGrad(')
    expect(waterShader.fragmentShader).not.toContain('wNoise(')
    expect(waterShader.fragmentShader).not.toContain('waveH(')
    expect(waterShader.fragmentShader).toContain('if (uFoam > 0.0 && top > 0.5 && vShore < 0.64)')
    waterMat.dispose()

    const charMat = createCharacterMaterial(uniforms, undefined, {
      uMat0: { value: null as never },
      uMat1: { value: null as never },
      uMat2: { value: null as never },
      uMatScale: { value: 1 },
      uMatStrength: { value: 0.6 },
      uMatAlways: { value: 0 },
      uClothSlots: { value: [1, 0, 0] },
      uClothGrain: { value: [0, 1, 0] },
      uClothFolds: { value: 0.5 },
    })
    const charShader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: '#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>',
      fragmentShader:
        '#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>\n#include <lights_fragment_begin>\n#include <lights_fragment_end>\n#include <fog_fragment>',
    }
    charMat.onBeforeCompile(charShader as never, {} as never)
    expect(charShader.fragmentShader).toContain('if (matFade > 0.001)')
    expect(charShader.fragmentShader).toContain('if (fSum > 0.001)')
    expect(charShader.fragmentShader).toContain('textureGrad(')
    expect(charShader.uniforms.uClothFolds?.value).toBe(0.5)
    expect(charShader.fragmentShader).toContain('if (fabricWeight.x > 0.001)')
    expect(charShader.fragmentShader).toContain('if (fabricWeight.y > 0.001)')
    expect(charShader.fragmentShader).toContain('if (fabricWeight.z > 0.001)')
    charMat.dispose()

    const prevDoc = (globalThis as { document?: unknown }).document
    const stubCtx = {
      fillStyle: '',
      fillRect: () => {},
      clearRect: () => {},
      drawImage: () => {},
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => {},
    }
    ;(globalThis as { document?: unknown }).document = {
      createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx }),
    }
    try {
      const atlas = new BlockAtlas()
      const palette = new BlockPalette()
      const blocks = [{ id: 't:stone', color: '#888888', solid: true } as never]
      expect(atlas.tableVersion).toBe(1)
      atlas.refreshTable(blocks, palette)
      expect(atlas.tableVersion).toBe(2)
      const ok = await atlas.rebuild(blocks, () => undefined, palette)
      expect(ok).toBe(true)
      expect(atlas.tableVersion).toBe(3)
      atlas.dispose()
    } finally {
      ;(globalThis as { document?: unknown }).document = prevDoc
    }
  })

  it('packs analytical central-difference gradients into RGBA noise data and guards GI/terrain shader paths (HEY-74)', async () => {
    const { buildNoiseData, NOISE_SIZE } = await import('../../../src/engine/render/ground/noise')
    const { hash12 } = await import('../../../src/engine/render/snowCover')
    const { GI_FRAGMENT } = await import('../../../src/engine/render/gi/giShader')
    const { GROUND_NORMALS } = await import('../../../src/engine/render/ground/lights')
    const { DirectionalLight, BufferGeometry, Mesh } = await import('three')
    const { ChunkRenderer } = await import('../../../src/engine/render/ChunkRenderer')
    const { VoxelWorld } = await import('../../../src/engine/world/VoxelWorld')
    const { BlockPalette } = await import('../../../src/engine/world/BlockPalette')

    const size = 16
    const data = buildNoiseData(size)
    expect(data.length).toBe(size * size * 4)
    expect(NOISE_SIZE).toBe(128)
    for (const [x, y] of [
      [0, 0],
      [7, 11],
      [15, 15],
    ] as const) {
      const o = (y * size + x) * 4
      const xm = (x - 1 + size) % size
      const xp = (x + 1) % size
      const ym = (y - 1 + size) % size
      const yp = (y + 1) % size
      expect(data[o]).toBe(Math.round(hash12(x, y) * 255))
      expect(data[o + 1]).toBe(Math.round((0.5 + 0.5 * (hash12(xp, y) - hash12(xm, y))) * 255))
      expect(data[o + 2]).toBe(Math.round((0.5 + 0.5 * (hash12(x, yp) - hash12(x, ym))) * 255))
      expect(data[o + 3]).toBe(255)
    }

    expect(GI_FRAGMENT).toContain('uGIMix <= 0.001')
    expect(GI_FRAGMENT).toContain('uGIMix >= 0.999')
    expect(GROUND_NORMALS).toContain('snowWavesGrad(')
    expect(GROUND_NORMALS).toContain('if (abs(dh.x) + abs(dh.y) > 1e-5)')

    // ChunkRenderer.cullShadows disables shadow casting on visible chunks outside the sun shadow frustum
    const world = new VoxelWorld(new BlockPalette())
    world.reset(4, 4, 16)
    const stubAtlas = { texture: null, table: {}, tableVersion: 1 } as never
    const stubPool = { capacity: 1, stats: () => ({ workers: 0 }), mesh: () => Promise.resolve({}) } as never
    const cr = new ChunkRenderer(uniforms, world, stubAtlas, stubPool)
    const nearMesh = new Mesh(new BufferGeometry(), cr.roundMaterial)
    const farMesh = new Mesh(new BufferGeometry(), cr.roundMaterial)
    nearMesh.visible = true
    farMesh.visible = true
    nearMesh.castShadow = true
    farMesh.castShadow = true
    const meshesMap = (cr as unknown as { meshes: Map<number, { opaque?: InstanceType<typeof Mesh> }> }).meshes
    meshesMap.set(0, { opaque: nearMesh }) // chunk (0,0) center (8, 8, 8)
    meshesMap.set(15, { opaque: farMesh }) // chunk (3,3) center (56, 8, 56)

    const sun = new DirectionalLight()
    sun.castShadow = true
    sun.shadow.camera.left = sun.shadow.camera.bottom = -14
    sun.shadow.camera.right = sun.shadow.camera.top = 14
    sun.shadow.camera.near = 1
    sun.shadow.camera.far = 200
    sun.shadow.camera.updateProjectionMatrix()
    sun.target.position.set(8, 8, 8)
    sun.position.set(28, 48, 28)
    cr.cullShadows(sun)

    expect(nearMesh.castShadow).toBe(true)
    expect(farMesh.castShadow).toBe(false)
    cr.dispose()
  })
})

describe('the golden hour', async () => {
  const { DEFAULT_LIGHT_KEYS, sampleLight } = await import('../../../src/engine/render/dayCycle')

  it('has a warm sun that leaves green and cream their colour, against a cool sky', () => {
    const { sun, sky } = sampleLight(DEFAULT_LIGHT_KEYS, 17.4, 35, 38)
    expect(sun.r - sun.b).toBeGreaterThan(0.3)
    expect(sun.g).toBeGreaterThan(0.6)
    expect(sky.b).toBeGreaterThan(sky.r)
  })
})

describe('lighting and post-processing reference preset (HEY-81)', async () => {
  const { EngineConfigSchema } = await import('../../../src/engine/engineConfig')
  const { QUALITY_PRESETS } = await import('../../../src/engine/session/settings')

  it('preserves the Medium M1 reference feature set and valid Low/classic fallback', () => {
    const cfg = EngineConfigSchema.parse({})
    expect(cfg.fx.toneMapping).toBe('neutral')
    expect(cfg.fx.grade.warmth).toBeGreaterThanOrEqual(0.2)
    expect(cfg.fx.grade.shadowAmount).toBeGreaterThanOrEqual(0.25)
    expect(cfg.fx.bloom.threshold).toBeLessThan(0.95)
    expect(cfg.fx.haze.start).toBeGreaterThanOrEqual(8)
    expect(cfg.fx.glass.tintAmount).toBeGreaterThanOrEqual(0.22)
    expect(cfg.render.terrain.snowEdge).toBeLessThanOrEqual(0.12)
    expect(cfg.render.terrain.snowRimShadow).toBeGreaterThanOrEqual(0.3)

    const med = QUALITY_PRESETS.medium
    expect(med['fx.pipeline']).toBe('hdr')
    expect(med['fx.ao.enabled']).toBe(true)
    expect(med['fx.ao.halfRes']).toBe(true)
    expect(med['fx.ao.quality']).toBe('Performance')
    expect(med['fx.bloom.enabled']).toBe(true)
    expect(med['fx.haze.enabled']).toBe(true)
    expect(med['fx.gi.enabled']).toBe(true)
    expect(med['render.water.reflections']).toBe(true)
    expect(med['render.maxPixels']).toBe(2.5)
    expect(med['render.maxPixelRatio']).toBe(1.5)

    const low = QUALITY_PRESETS.low
    expect(low['fx.pipeline']).toBe('classic')
    expect(low['fx.ao.enabled']).toBe(false)
    expect(low['fx.bloom.enabled']).toBe(false)
    expect(low['fx.haze.enabled']).toBe(false)
    expect(low['fx.gi.enabled']).toBe(false)
    expect(low['render.water.reflections']).toBe(false)
  })
})

describe('ground mist', () => {
  const look: MistLook = { top: 0.5, falloff: 2, near: 0.2, range: 12, most: 0.7 }

  it('is nowhere without mist', () => {
    for (const h of [-2, 0, 5]) for (const d of [-10, 0, 40]) expect(mistAt(h, d, 0, look)).toBe(0)
  })

  it('lies low: thinner with height, even below its top', () => {
    expect(mistAt(0, 10, 1, look)).toBeCloseTo(mistAt(0.4, 10, 1, look), 6)
    expect(mistAt(2, 10, 1, look)).toBeLessThan(mistAt(0.5, 10, 1, look))
    expect(mistAt(6, 10, 1, look)).toBeLessThan(mistAt(2, 10, 1, look))
  })

  it('thickens with distance, the hero stays clear', () => {
    expect(mistAt(0, 10, 1, look)).toBeGreaterThan(mistAt(0, 0, 1, look))
    expect(mistAt(0, 30, 1, look)).toBeGreaterThan(mistAt(0, 10, 1, look))
    expect(mistAt(0, -8, 1, look)).toBeCloseTo(0.2 * 0.7, 6)
  })

  it('never hides everything', () => {
    expect(mistAt(-5, 1e4, 1, look)).toBeLessThanOrEqual(0.7)
    expect(mistAt(-5, 1e4, 3, look)).toBeLessThanOrEqual(0.7)
  })

  it('does not get into a room', () => {
    const haze = new HazeEffect()
    haze.setMist(1, look, true)
    expect(haze.uniforms.get('mist')!.value).toBe(1)
    haze.setMist(1, look, false)
    expect(haze.uniforms.get('mist')!.value).toBe(0)
  })
})

describe('experimental sun volume', () => {
  it('leaves the base shader free of the march and its extra sampler', () => {
    const effect = new HazeEffect()
    expect(effect.getFragmentShader()).not.toContain('scatterSun')
    expect(effect.uniforms.has('volumeDepth')).toBe(false)
  })

  it('binds the current raw depth only while available, including after a resize', async () => {
    const { DirectionalLight, DepthTexture, WebGLRenderTarget, LessEqualCompare } = await import('three')
    const sun = new DirectionalLight()
    sun.castShadow = true
    const effect = new HazeEffect(sun)
    const depth = effect.uniforms.get('volumeDepth')!
    effect.update()
    expect(depth.value).toBeNull()
    sun.shadow.map = new WebGLRenderTarget(16, 16)
    sun.shadow.map.depthTexture = new DepthTexture(16, 16)
    effect.update()
    expect(depth.value).toBe(sun.shadow.map.depthTexture)
    sun.shadow.map.depthTexture.compareFunction = LessEqualCompare
    effect.update()
    expect(depth.value).toBeNull()
    sun.shadow.map.depthTexture = new DepthTexture(32, 32)
    effect.update()
    expect(depth.value).toBe(sun.shadow.map.depthTexture)
    sun.castShadow = false
    effect.update()
    expect(depth.value).toBeNull()
    sun.dispose()
  })
})

it('clears the local scattering volume on room exit or when the light goes dark', async () => {
  const { DirectionalLight, PointLight } = await import('three')
  const effect = new HazeEffect(new DirectionalLight())
  const lamp = new PointLight(0xffcc88, 1, 4)
  const sphere = effect.uniforms.get('lampSphere')!.value
  effect.setLamp(lamp, 0.01)
  expect(sphere.w).toBe(2)
  effect.setLamp(undefined, 0.01)
  expect(sphere.w).toBe(0)
  lamp.intensity = 0
  effect.setLamp(lamp, 0.01)
  expect(sphere.w).toBe(0)
})

describe('half resolution light buffers', () => {
  it('rounds odd dimensions up and does not draw a sun pass at night', async () => {
    const { DirectionalLight, DepthTexture, WebGLRenderTarget } = await import('three')
    const sun = new DirectionalLight()
    sun.castShadow = true
    sun.shadow.map = new WebGLRenderTarget(16, 16)
    sun.shadow.map.depthTexture = new DepthTexture(16, 16)
    const haze = new HazeEffect(sun)
    const target = new WebGLRenderTarget(901, 603)
    const sizes: number[][] = []
    const renderer = { setRenderTarget: (t: typeof target) => sizes.push([t.width, t.height]), render: () => {} } as unknown as WebGLRenderer
    haze.setDepthTexture(new DepthTexture(901, 603))
    haze.update(renderer, target)
    expect(sizes).toHaveLength(0)
    haze.setSunShafts(1, 1, 1, 1, 0, 0.1, 0)
    haze.update(renderer, target)
    expect(sizes).toEqual([[451, 302]])
    haze.dispose()
    sun.dispose()
    target.dispose()
  })
  it('invalidates reflection history on a resize, room change or disposal', async () => {
    const { WaterHistory, reflections } = await import('../../../src/engine/render/WaterHistory')
    const { PerspectiveCamera, WebGLRenderTarget, DepthTexture, NearestFilter } = await import('three')
    const pass = new WaterHistory(new PerspectiveCamera())
    const input = new WebGLRenderTarget(64, 32)
    const renderer = { setRenderTarget: () => {}, render: () => {} } as unknown as WebGLRenderer
    pass.setDepthTexture(new DepthTexture(64, 32))
    pass.setSize(64, 32)
    pass.render(renderer, input)
    expect(reflections.uSceneReflection.value).toBe(1)
    expect((reflections.uPreviousScene.value?.image as { width: number } | undefined)?.width).toBe(32)
    expect(reflections.uPreviousScene.value?.minFilter).toBe(NearestFilter)
    expect(reflections.uPreviousScene.value?.magFilter).toBe(NearestFilter)
    pass.setSize(100, 100)
    expect(reflections.uPreviousScene.value).toBeNull()
    pass.render(renderer, input)
    pass.resetHistory()
    expect(reflections.uSceneReflection.value).toBe(0)
    pass.render(renderer, input)
    pass.dispose()
    expect(reflections.uPreviousScene.value).toBeNull()
    input.dispose()
  })
})
