import { describe, expect, it } from 'vitest'
import { formatProfileReport, gpuReport, percentile, summarizeNumbers, type ProfileReport } from '../../../src/engine/debug/profiler'

describe('profiler statistics', () => {
  it('computes exact interpolated percentiles and handles empty/single arrays', () => {
    expect(percentile([], 0.5)).toBe(0)
    expect(percentile([42], 0.95)).toBe(42)
    expect(percentile([10, 20, 30, 40, 50], 0.5)).toBe(30)
    expect(percentile([10, 20, 30, 40, 50], 0.95)).toBeCloseTo(48, 6)
    expect(percentile([10, 20], 0.25)).toBe(12.5)
  })

  it('summarizes unsorted samples accurately', () => {
    const s = summarizeNumbers([30, 10, 50, 20, 40])
    expect(s.count).toBe(5)
    expect(s.min).toBe(10)
    expect(s.mean).toBe(30)
    expect(s.p50).toBe(30)
    expect(s.p95).toBeCloseTo(48, 6)
    expect(s.max).toBe(50)
  })

  const base: ProfileReport = {
    version: '0.54.0',
    preset: 'medium',
    configuredQuality: 'medium',
    pipeline: 'hdr',
    dynamicResolution: true,
    renderScale: 1,
    viewport: { width: 1280, height: 760 },
    bufferSize: { width: 1280, height: 760, pixelRatio: 1 },
    gpuRenderer: 'SwiftShader',
    space: null,
    time: { dayIndex: 0, hour: 17, season: 'spring' },
    entities: 120,
    chunks: { active: 64, triangles: 12000, pending: 0, meshedBefore: 64, meshedAfter: 64, meshedDelta: 0 },
    seconds: 4,
    wallMs: 4000,
    frames: 240,
    fps: 60,
    rafMs: summarizeNumbers([16.6, 16.7]),
    hitchesOver50ms: 0,
    cpuRenderMs: summarizeNumbers([3.2, 3.4]),
    drawCalls: summarizeNumbers([180, 182]),
    triangles: summarizeNumbers([450000, 450100]),
    gpu: gpuReport(false, { frames: 0, total: [], passes: [[], [], [], []] }),
    buffers: [
      { name: 'canvas', width: 1280, height: 760, format: 'RGBA8+D', samples: 0, mb: 7.4 },
      { name: 'hdr', width: 1280, height: 760, format: 'RGBA16F+D', samples: 4, mb: 51.9 },
    ],
    memoryEstimateMB: { buffers: 59.3, textures: 120.5, geometry: 33.1, total: 212.9 },
    memory: { geometries: 100, textures: 20, programs: 12, jsHeapUsedMB: 90 },
    systemsTotalMsPerFrame: 4.5,
    systems: [{ id: 'engine:render', owner: 'engine', phase: 'render', msPerFrame: 3.3 }],
    presetDetails: {
      hdr: true,
      aoEnabled: true,
      aoHalfRes: true,
      aoQuality: 'Performance',
      bloom: true,
      haze: true,
      smaa: true,
      msaa: 0,
      waterReflections: true,
      shadows: true,
      softShadows: false,
      shadowMapSize: 1024,
      vegetationDensity: 0.6,
      fur: true,
      fabric: true,
      furShells: 8,
      maxPixels: 2.5,
      maxPixelRatio: 1.5,
    },
  }

  it('reports unsupported GPU timing honestly instead of zero', () => {
    expect(base.gpu).toMatchObject({ supported: false, status: 'unsupported', meanMs: null, frameMs: null, passes: null })
    const text = formatProfileReport(base)
    expect(text).toContain('timer queries not supported')
    expect(text).not.toContain('GPU 0.00 ms')
    expect(text).not.toMatch(/GPU p50/)
    expect(text).toContain('p50=16.65 ms')
  })

  it('says when the timers are there but gave no answer during the run', () => {
    const gpu = gpuReport(true, { frames: 0, total: [], passes: [[], [], [], []] })
    expect(gpu).toMatchObject({ supported: true, status: 'no-answer', meanMs: null, frameMs: null, passes: null })
    const text = formatProfileReport({ ...base, gpu })
    expect(text).toContain('gave no answer')
    expect(text).not.toMatch(/GPU p50/)
  })

  it('gives the median and p95 of the GPU time, of the frame and of each pass', () => {
    // 21 frames: the scene takes 1…21 ms, the shadows always 2, the full-screen passes 0.5, the glass nothing
    const scene = Array.from({ length: 21 }, (_, i) => i + 1)
    const gpu = gpuReport(true, {
      frames: 21,
      total: scene.map((ms) => ms + 2.5),
      passes: [scene.map(() => 2), scene, scene.map(() => 0.5), scene.map(() => 0)],
    })
    expect(gpu.status).toBe('ok')
    expect(gpu.frames).toBe(21)
    expect(gpu.meanMs).toBeCloseTo(13.5, 6)
    expect(gpu.frameMs).toMatchObject({ count: 21, p50: 13.5, p95: 22.5 })
    expect(gpu.passes?.scene).toMatchObject({ p50: 11, p95: 20 })
    expect(gpu.passes?.shadows).toMatchObject({ p50: 2, p95: 2 })
    expect(Object.keys(gpu.passes!)).toEqual(['shadows', 'scene', 'post', 'glass'])
    const text = formatProfileReport({ ...base, gpu })
    expect(text).toContain('GPU p50=13.50 ms, p95=22.50 ms over 21 frames')
    expect(text).toContain('shadows 2.00 / 2.00')
    expect(text).toContain('scene 11.00 / 20.00')
    expect(text).toContain('post 0.50 / 0.50')
  })

  it('gives no times by pass where the queries overlap, and says why; the frame is still timed', () => {
    const gpu = gpuReport(true, {
      frames: 3,
      total: [24, 24, 24],
      passes: [
        [8, 8],
        [20, 20],
        [130, 130],
        [0, 0],
      ],
    })
    expect(gpu).toMatchObject({ status: 'ok', passStatus: 'overlap', passes: null })
    expect(gpu.frameMs?.p50).toBe(24)
    const text = formatProfileReport({ ...base, gpu })
    expect(text).toContain('GPU p50=24.00 ms')
    expect(text).toContain('overlap')
    expect(text).not.toContain('post 130')
  })

  it('does not pass off as the cost of a frame a time longer than frames take', () => {
    // 155 frames a second, 6.4 ms from one to the next: the GPU cannot work 22 ms on each
    const times = { frames: 3, total: [22, 21, 23], passes: [[], [], [], []] }
    const gpu = gpuReport(true, times, 6.4)
    expect(gpu).toMatchObject({ status: 'overread', meanMs: 22 })
    const text = formatProfileReport({ ...base, gpu })
    expect(text).toContain('at most')
    expect(text).not.toContain('GPU p50=22.00 ms')
    expect(gpuReport(true, times, 22.5).status).toBe('ok')
    // frames held to the screen's rate: a little over is the timers' own error
    expect(gpuReport(true, times, 21.5).status).toBe('ok')
  })

  it('says when only the frame was answered, not its passes', () => {
    const gpu = gpuReport(true, { frames: 2, total: [9, 9], passes: [[], [], [], []] })
    expect(gpu).toMatchObject({ status: 'ok', passStatus: 'no-answer', passes: null })
  })

  it('lists what the frame is drawn into, largest first, and the memory estimate', () => {
    const text = formatProfileReport(base)
    expect(text).toContain('buffers ≈ 59.3 MB in 2: hdr 1280×760 RGBA16F+D ×4 51.9 MB, canvas 1280×760 RGBA8+D 7.4 MB')
    expect(text).not.toContain('more')
    // a long list is cut to the largest, the rest summed
    const small = Array.from({ length: 7 }, (_, i) => ({ name: `mip${i}`, width: 64, height: 64, format: 'RGBA8', samples: 0, mb: 0.5 }))
    const long = formatProfileReport({ ...base, buffers: [...small, ...base.buffers] })
    expect(long).toContain('in 9: hdr 1280×760')
    expect(long).toContain('mip3 64×64 RGBA8 0.5 MB, and 3 more 1.5 MB')
    expect(text).toContain('textures ≈ 120.5 MB')
    expect(text).toContain('geometry ≈ 33.1 MB')
  })
})
