import { describe, expect, it } from 'vitest'
import { ConfigService } from '../../../src/engine/config/ConfigService'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import type { DeviceInfo } from '../../../src/engine/session/device'
import { GLASS_LOOKS } from '../../../src/engine/session/glassLooks'
import {
  postfxAtStart,
  activeChoice,
  DEFAULT_SETTINGS,
  effectiveValues,
  GRAPHICS_OPTIONS,
  lowerQuality,
  QUALITY_LEVELS,
  QUALITY_PRESETS,
  readSettings,
  resolveQuality,
  type UserSettings,
  valuesOn,
} from '../../../src/engine/session/settings'

describe('quality presets', () => {
  it('only set paths that exist in the engine config, with valid values', () => {
    expect(Object.keys(QUALITY_PRESETS).sort()).toEqual([...QUALITY_LEVELS].sort())
    for (const [name, preset] of Object.entries(QUALITY_PRESETS)) {
      expect(Object.keys(preset).length, name).toBeGreaterThan(0)
      const c = new ConfigService()
      const v = c.define('engine', EngineConfigSchema, 'engine')
      for (const [path, value] of Object.entries(preset)) {
        expect(() => c.set('engine', path, value), `${name}: ${path}`).not.toThrow()
        const got = path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], v)
        expect(got, `${name}: ${path}`).toBe(value)
      }
    }
  })
})

describe('every graphics option over a quality level', () => {
  it('has the level’s own value to go back to, and its choice shows as the one in force', () => {
    for (const q of QUALITY_LEVELS) {
      const values = effectiveValues(q, {}, '')
      for (const o of GRAPHICS_OPTIONS)
        for (const c of o.choices) expect(Object.keys(values), `${q}: ${o.id}`).toEqual(expect.arrayContaining(Object.keys(c.values)))
    }
  })

  it('supersampling goes with a reset and with another level', () => {
    const cfg = new ConfigService()
    const v = cfg.define('engine', EngineConfigSchema, 'engine')
    const option = GRAPHICS_OPTIONS.find((o) => o.id === 'supersample')!
    for (const level of QUALITY_LEVELS) {
      cfg.setMany('engine', effectiveValues('high', { supersample: 'ss150' }, ''))
      expect(v.render.supersample).toBe(1.5)
      cfg.setMany('engine', effectiveValues(level, {}, ''))
      expect(v.render.supersample, level).toBe(1)
      expect(activeChoice(option, effectiveValues(level, {}, '')), level).toBe('ss100')
    }
  })
})

describe('what the canvas is made for, before there is a renderer', () => {
  const gpu = { hdr: true, touch: false, software: false }
  it('expects post effects at every level but the lowest', () => {
    for (const quality of ['medium', 'high', 'ultra'] as const) expect(postfxAtStart({ quality, graphics: {} }, gpu)).toBe(true)
    expect(postfxAtStart({ quality: 'low', graphics: {} }, gpu)).toBe(false)
  })

  it("follows what 'auto' would pick for the device", () => {
    expect(postfxAtStart({ quality: 'auto', graphics: {} }, gpu)).toBe(true)
    expect(postfxAtStart({ quality: 'auto', graphics: {} }, { ...gpu, software: true })).toBe(false)
    // a phone that 'auto' brought down to the lowest level starts there; a desktop GPU is never brought that low
    expect(postfxAtStart({ quality: 'auto', autoQuality: 'low', graphics: {} }, { ...gpu, touch: true })).toBe(false)
    expect(postfxAtStart({ quality: 'auto', autoQuality: 'low', graphics: {} }, gpu)).toBe(true)
  })
})

describe('dynamic resolution', () => {
  it('is off until the player asks for it, in the settings and in the engine config', () => {
    expect(DEFAULT_SETTINGS.dynamicResolution).toBe(false)
    expect(new ConfigService().define('engine', EngineConfigSchema, 'engine').fx.dynamic.enabled).toBe(false)
  })

  it('goes off for settings saved while it was on by default, with the level it had brought the picture down to', () => {
    const s = readSettings({ quality: 'auto', autoQuality: 'medium', dynamicResolution: true, master: 0.3 })
    expect(s.dynamicResolution).toBe(false)
    expect(s.autoQuality).toBeUndefined()
    expect(s.master).toBe(0.3)
  })

  it('stays on for a player who has switched it on since', () => {
    const saved = JSON.parse(JSON.stringify({ ...readSettings({}), dynamicResolution: true, autoQuality: 'medium' })) as Record<string, unknown>
    expect(readSettings(saved)).toMatchObject({ dynamicResolution: true, autoQuality: 'medium' })
  })
})

describe('graphics options', () => {
  it('only set valid config paths and values', () => {
    expect(GRAPHICS_OPTIONS.length).toBeGreaterThan(0)
    for (const o of GRAPHICS_OPTIONS) {
      expect(o.choices.length, o.id).toBeGreaterThan(1)
      for (const c of o.choices) {
        const cfg = new ConfigService()
        const v = cfg.define('engine', EngineConfigSchema, 'engine')
        for (const [path, value] of Object.entries(c.values)) {
          expect(() => cfg.set('engine', path, value), `${c.id}: ${path}`).not.toThrow()
          expect(
            path.split('.').reduce<unknown>((x, k) => (x as Record<string, unknown>)[k], v),
            `${c.id}: ${path}`,
          ).toBe(value)
        }
      }
    }
  })
  it("lights the preset's own choice and puts the player's over it", () => {
    const ao = GRAPHICS_OPTIONS.find((o) => o.id === 'ao')!
    expect(activeChoice(ao, effectiveValues('ultra', {}))).toBe('aoFine')
    expect(activeChoice(ao, effectiveValues('high', {}))).toBe('aoHalf')
    const mine = effectiveValues('ultra', { ao: 'aoFast', bloom: 'bloomOff', nope: 'x' })
    expect(activeChoice(ao, mine)).toBe('aoFast')
    expect(mine['fx.bloom.enabled']).toBe(false)
    expect(mine['render.shadowMapSize']).toBe(QUALITY_PRESETS.ultra['render.shadowMapSize'])
  })
  it('draws clouds on every level with the HDR picture unless the player or the launch flag says no', () => {
    const option = GRAPHICS_OPTIONS.find((o) => o.id === 'clouds')!
    for (const quality of ['medium', 'high', 'ultra'] as const) {
      expect(activeChoice(option, effectiveValues(quality, {}, ''))).toBe('cloudsOn')
      expect(activeChoice(option, effectiveValues(quality, { clouds: 'cloudsOff' }, ''))).toBe('cloudsOff')
      expect(activeChoice(option, effectiveValues(quality, {}, '?clouds=0'))).toBe('cloudsOff')
    }
    for (const search of ['', '?clouds=layers']) expect(activeChoice(option, effectiveValues('low', { clouds: 'cloudsOn' }, search))).toBe('cloudsOff')
    expect(activeChoice(option, effectiveValues('ultra', { clouds: 'cloudsOff' }, '?living=1'))).toBe('cloudsOff')
  })
})

describe('a GPU that does not keep up', () => {
  const m1 = { hdr: true, touch: false, software: false, name: 'Apple M1' }
  const slow = { ...DEFAULT_SETTINGS, slowGpu: 'Apple M1' }
  const fewer = (s: UserSettings, device: DeviceInfo = m1) => valuesOn(device, s)['render.fewer']

  it('draws fewer pixels at every level, on that GPU alone', () => {
    expect(fewer(DEFAULT_SETTINGS)).toBe(false)
    expect(fewer(slow)).toBe(true)
    expect(fewer({ ...slow, quality: 'medium' })).toBe(true)
    expect(fewer(slow, { ...m1, name: 'Apple M5 Pro' })).toBe(false)
    expect(fewer(slow, { ...m1, name: '' })).toBe(false)
    for (const level of ['ultra', 'high', 'medium'] as const)
      expect(QUALITY_PRESETS[level]['render.fewerPixels'], level).toBeLessThan(QUALITY_PRESETS[level]['render.maxPixels'] as number)
  })

  it('leaves it to the player who has chosen, and to dynamic resolution', () => {
    expect(fewer({ ...slow, graphics: { pixels: 'pxAll' } })).toBe(false)
    expect(fewer({ ...slow, graphics: { resolution: 'res2' } })).toBe(false)
    expect(fewer({ ...slow, dynamicResolution: true })).toBe(false)
    expect(fewer({ ...slow, graphics: { bloom: 'bloomOff' } })).toBe(true)
    expect(fewer({ ...DEFAULT_SETTINGS, graphics: { pixels: 'pxFewer' } })).toBe(true)
  })
})

describe('auto quality', () => {
  const gpu = { hdr: true, touch: false, software: false }
  it('guesses by device: desktop high, phone medium, no half-float or no GPU low', () => {
    expect(resolveQuality({ quality: 'auto' }, gpu)).toBe('high')
    expect(resolveQuality({ quality: 'auto' }, { ...gpu, touch: true })).toBe('medium')
    expect(resolveQuality({ quality: 'auto' }, { ...gpu, hdr: false })).toBe('low')
    expect(resolveQuality({ quality: 'auto' }, { ...gpu, software: true })).toBe('low')
  })
  it("keeps what it settled on, and the player's own choice over it", () => {
    expect(resolveQuality({ quality: 'auto', autoQuality: 'medium' }, gpu)).toBe('medium')
    expect(resolveQuality({ quality: 'auto', autoQuality: 'low' }, gpu)).toBe('medium') // a computer keeps its shadows
    expect(resolveQuality({ quality: 'auto', autoQuality: 'low' }, { ...gpu, touch: true })).toBe('low')
    expect(resolveQuality({ quality: 'low' }, gpu)).toBe('low')
    expect(resolveQuality({ quality: 'ultra', autoQuality: 'low' }, { ...gpu, software: true })).toBe('ultra')
  })
  it('steps down one level at a time, stopping at low', () => {
    expect(lowerQuality('ultra')).toBe('high')
    expect(lowerQuality('medium')).toBe('low')
    expect(lowerQuality('low')).toBeNull()
  })
  it('lights the street at every level, also where rooms have no lamp lights of their own', () => {
    expect(QUALITY_PRESETS.low['render.lamps.lights']).toBe(0)
    for (const q of QUALITY_LEVELS) expect(QUALITY_PRESETS[q]['render.lamps.island'], q).toBeGreaterThan(0)
  })
  it('has a preset for every level, all setting the same paths', () => {
    const keys = Object.keys(QUALITY_PRESETS.high).sort()
    for (const q of QUALITY_LEVELS) expect(Object.keys(QUALITY_PRESETS[q]).sort(), q).toEqual(keys)
  })
})

describe('experimental rendering profile', () => {
  it('cannot turn on the extra effects below Ultra, including after a quality downgrade', () => {
    for (const q of ['low', 'medium', 'high'] as const) {
      const values = effectiveValues(q, {}, '?living=1&volume=1')
      expect(values['fx.haze.volume']).toBe(q === 'high')
      expect(values['fx.sky.cloudMode']).toBe(QUALITY_PRESETS[q]['fx.sky.cloudMode'])
      expect(values['render.vegetation.foliageLight']).toBe(0)
      expect(values['render.water.sceneReflections']).toBe(false)
      expect(values['render.water.sceneRefraction']).toBe(false)
      expect(values['render.water.localWaves']).toBe(false)
      expect(values['render.maxPixels']).toBe(QUALITY_PRESETS[q]['render.maxPixels'])
      expect(values['fx.dynamic.targetFps']).toBe(55)
    }
  })
  it('keeps standard Ultra and explicit AA choices, and isolates the experiments', () => {
    const base = effectiveValues('ultra', {}, '')
    expect(base['render.maxPixels']).toBe(QUALITY_PRESETS.ultra['render.maxPixels'])
    expect(base['render.vegetation.foliageLight']).toBe(0.78)
    expect(effectiveValues('ultra', {}, '?leaves=0')['render.vegetation.foliageLight']).toBe(0)
    expect(base['render.water.sceneRefraction']).toBe(true)
    expect(effectiveValues('ultra', {}, '?refraction=0')['render.water.sceneRefraction']).toBe(false)
    expect(base['render.water.localWaves']).toBe(true)
    expect(effectiveValues('ultra', {}, '?waves=0')['render.water.localWaves']).toBe(false)
    expect(base['fx.haze.volume']).toBe(true)
    expect(effectiveValues('high', {}, '')['fx.haze.volume']).toBe(true)
    expect(effectiveValues('ultra', {}, '?volume=0')['fx.haze.volume']).toBe(false)
    const on = effectiveValues('ultra', {}, '?living=1')
    expect(on['fx.haze.volume']).toBe(true)
    expect(base['fx.sky.cloudMode']).toBe('volume')
    expect(on['fx.sky.cloudMode']).toBe('volume')
    expect(effectiveValues('ultra', {}, '?living=1&clouds=layers')['fx.sky.cloudMode']).toBe('layers')
    expect(effectiveValues('ultra', {}, '?living=1&clouds=0')['fx.sky.cloudMode']).toBe('off')
    expect(on['render.water.sceneReflections']).toBe(true)
    expect(on['render.vegetation.foliageLight']).toBe(1)
    expect(on['fx.msaa']).toBe(0)
    expect(on['fx.dynamic.targetFps']).toBe(60)
    expect(on['render.maxPixels']).toBe(1.3)
    const override = effectiveValues('ultra', { aa: 'aaMsaa2' }, '?living=1&water=0&leaves=0')
    expect(override['fx.msaa']).toBe(2)
    expect(override['render.water.sceneReflections']).toBe(false)
    expect(override['render.water.sceneRefraction']).toBe(false)
    expect(override['render.water.localWaves']).toBe(false)
    expect(override['render.vegetation.foliageLight']).toBe(0)
    const cfg = new ConfigService()
    cfg.define('engine', EngineConfigSchema, 'engine')
    expect(() => cfg.setMany('engine', on)).not.toThrow()
  })
})

describe('the glass of the interface', () => {
  it('is frosted for settings saved before there was a choice', () => {
    expect(readSettings({ revision: 2, master: 0.3 })).toMatchObject({ glass: 'frosted', master: 0.3, revision: DEFAULT_SETTINGS.revision })
    expect(readSettings({ revision: 2, glass: 'solid' }).glass).toBe('frosted')
  })

  it('stays as the player chose it, unless there is no such glass', () => {
    for (const glass of ['clear', 'frosted', 'solid']) expect(readSettings({ revision: 3, glass }).glass).toBe(glass)
    expect(readSettings({ revision: 3, glass: 'smoked' }).glass).toBe('frosted')
  })

  it('is set in the engine whatever was chosen before it', () => {
    const cfg = new ConfigService()
    cfg.define('engine', EngineConfigSchema, 'engine')
    for (const look of Object.values(GLASS_LOOKS)) expect(() => cfg.setMany('engine', look)).not.toThrow()
    // (each names all that another one changes; only 'solid' turns off what the quality level turns on)
    const names = (look: object) => Object.keys(look).filter((k) => k !== 'fx.glass.enabled')
    expect(names(GLASS_LOOKS.clear)).toEqual(names(GLASS_LOOKS.solid))
    expect(names(GLASS_LOOKS.frosted)).toEqual(names(GLASS_LOOKS.solid))
  })
})

describe('the size of the interface', () => {
  it('goes by the window for whoever never chose one', () => {
    expect(DEFAULT_SETTINGS.uiScale).toBe('auto')
    // the old default, written down with every other setting
    expect(readSettings({ uiScale: 1 }).uiScale).toBe('auto')
    expect(readSettings({ uiScale: 1, revision: 1 }).uiScale).toBe('auto')
    expect(readSettings({ master: 0.3 }).uiScale).toBe('auto')
  })

  it('stays as the player chose it', () => {
    for (const uiScale of [0.85, 1.15, 1.3, 1.5]) {
      expect(readSettings({ uiScale }).uiScale).toBe(uiScale)
      expect(readSettings({ uiScale, revision: 1 }).uiScale).toBe(uiScale)
    }
    // 100% picked by hand since there is a choice of 'auto'
    expect(readSettings({ uiScale: 1, revision: DEFAULT_SETTINGS.revision }).uiScale).toBe(1)
  })
})
