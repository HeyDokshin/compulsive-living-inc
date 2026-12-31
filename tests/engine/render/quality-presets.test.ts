import { describe, expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { QUALITY_PRESETS } from '../../../src/engine/session/settings'

describe('what the quality levels switch in the picture', () => {
  it('smooths edges less and drops the glass on the lower levels', () => {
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
  })

  it('sharpens a picture stretched over a big dense screen on the upper levels only', () => {
    expect(EngineConfigSchema.parse({}).fx.sharpen).toBeGreaterThan(0)
    expect(QUALITY_PRESETS.ultra['fx.sharpen']).toBeGreaterThan(0)
    expect(QUALITY_PRESETS.high['fx.sharpen']).toBeGreaterThan(0)
    expect(QUALITY_PRESETS.medium['fx.sharpen']).toBe(0)
    expect(QUALITY_PRESETS.low['fx.sharpen']).toBe(0)
  })

  // the look the game was tuned to (HEY-81): Medium keeps all of it, Low falls back to the classic pipeline
  it('keeps the reference look on Medium and a plain pipeline on Low', () => {
    const cfg = EngineConfigSchema.parse({})
    expect(cfg.fx.toneMapping).toBe('neutral')
    expect(cfg.fx.grade.warmth).toBeGreaterThanOrEqual(0.2)
    expect(cfg.fx.grade.shadowAmount).toBeGreaterThanOrEqual(0.25)
    expect(cfg.fx.bloom.threshold).toBeLessThan(0.95)
    expect(cfg.fx.haze.start).toBeGreaterThanOrEqual(8)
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

  it('uses detailed materials on High and Ultra', () => {
    for (const [level, p] of Object.entries(QUALITY_PRESETS)) {
      expect(p['render.models.surfaceDetail'], level).toBe(level === 'high' || level === 'ultra')
    }
  })

  it('keeps the costliest effects to Ultra: wet highlights smoothed, lamps hidden by walls, bevelled voxels, trees fading between their models', () => {
    for (const [level, p] of Object.entries(QUALITY_PRESETS)) {
      for (const key of ['render.wetSpecularAA', 'render.lamps.occlusion', 'render.models.microBevel', 'render.lodTransition'])
        expect(Number(p[key]) > 0, `${level} ${key}`).toBe(level === 'ultra')
    }
  })

  it('lights the edges of characters by the sun on every level, by lamps and through their ears from Medium up, and lays the weather on them there', () => {
    const of = (knob: string) => (['low', 'medium', 'high', 'ultra'] as const).map((level) => QUALITY_PRESETS[level][`render.characters.${knob}`])
    expect(of('rimSun')).toEqual([0.5, 0.5, 0.5, 0.5])
    expect(of('fillFeet')).toEqual([0.45, 0.45, 0.45, 0.45])
    expect(of('fillDark')).toEqual([3, 3, 3, 3])
    expect(of('footShade')).toEqual([0.35, 0.35, 0.35, 0.35])
    expect(of('rimLamp')).toEqual([0, 0.4, 0.5, 0.5])
    expect(of('earGlow')).toEqual([0, 0.5, 0.6, 0.6])
    expect(of('worn')).toEqual([0, 1, 1, 1])
  })
  it('lets the wind into their ears and tails on every level, into their fur where they have any', () => {
    const of = (knob: string) => (['low', 'medium', 'high', 'ultra'] as const).map((level) => QUALITY_PRESETS[level][`render.characters.${knob}`])
    expect(of('furWind')).toEqual([0, 0.6, 1, 1])
    expect(of('softWind')).toEqual([1, 1, 1, 1])
  })
})
