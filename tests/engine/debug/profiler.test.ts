import { describe, expect, it } from 'vitest'
import { formatProfileReport, percentile, summarizeNumbers, type ProfileReport } from '../../../src/engine/debug/profiler'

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

  it('reports unsupported GPU timing honestly instead of zero', () => {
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
      gpu: { supported: false, meanMs: null },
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
    const text = formatProfileReport(base)
    expect(text).toContain('timer queries not supported')
    expect(text).not.toContain('GPU 0.00 ms')
    expect(text).toContain('p50=16.65 ms')
  })
})
