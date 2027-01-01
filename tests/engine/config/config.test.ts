import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { ConfigService } from '../../../src/engine/config/ConfigService'
import { describeSchema } from '../../../src/engine/config/schemaInfo'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'

const Schema = z.object({
  speed: z.number().min(0).max(10).default(2).meta({ step: 0.5 }),
  nested: z.object({ on: z.boolean().default(true), color: z.string().default('#fff').meta({ color: true }) }).prefault({}),
})

describe('ConfigService', () => {
  it('merges defaults < file < live edits and keeps object identity', () => {
    const c = new ConfigService()
    c.setFileData('p', { speed: 5 })
    const v = c.define('p', Schema, 'p')
    const nested = v.nested
    expect(v).toEqual({ speed: 5, nested: { on: true, color: '#fff' } })
    c.set('p', 'nested.on', false)
    expect(v.nested.on).toBe(false)
    expect(v.nested).toBe(nested)
    expect(() => c.set('p', 'speed', 99)).toThrow()
    c.setFileData('p', { speed: 7 })
    expect(v.speed).toBe(7)
    c.resetToDefaults('p')
    expect(v.speed).toBe(2)
  })

  it('keeps live values when a plugin re-defines its config (hot reload)', () => {
    const c = new ConfigService()
    const v = c.define('p', Schema, 'p')
    c.set('p', 'speed', 9)
    const v2 = c.define('p', Schema, 'p')
    expect(v2).toBe(v)
    expect(v2.speed).toBe(9)
  })

  it('falls back to defaults on an invalid file', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const c = new ConfigService()
    c.setFileData('p', { speed: 'fast' })
    expect(c.define('p', Schema, 'p').speed).toBe(2)
  })

  it('batches setMany() into one validation/notification and isolates throwing listeners', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const c = new ConfigService()
    const v = c.define('p', Schema, 'p')
    let calls = 0
    c.onChange('p', () => {
      throw new Error('boom')
    })
    c.onChange('p', () => calls++)
    c.setMany('p', { speed: 6, 'nested.on': false, 'nested.color': '#000' })
    expect(v).toEqual({ speed: 6, nested: { on: false, color: '#000' } })
    expect(calls).toBe(1)
    expect(() => c.setMany('p', { speed: 99, 'nested.on': true })).toThrow()
    expect(v.speed).toBe(6)
    expect(v.nested.on).toBe(false)
  })
})

describe('what is told, and what a bad file costs', () => {
  it('tells nobody when nothing is different: the same value set, the same file read, the same reset', () => {
    const c = new ConfigService()
    c.setFileData('p', { speed: 5 })
    c.define('p', Schema, 'p')
    const told = vi.fn()
    const any = vi.fn()
    c.onChange('p', told)
    c.onAnyChange(any)
    c.set('p', 'speed', 5)
    c.setMany('p', { speed: 5, 'nested.on': true, nested: { on: true, color: '#fff' } })
    c.setFileData('p', { speed: 5 })
    c.resetToFile('p')
    c.define('p', Schema, 'p')
    expect(told).not.toHaveBeenCalled()
    c.set('p', 'speed', 6)
    expect(told).toHaveBeenCalledTimes(1)
    expect(any).toHaveBeenCalledWith('p')
    // (told by hand after changing a value in place, as the debug panel does: always heard)
    c.notify('p')
    expect(told).toHaveBeenCalledTimes(2)
  })

  it('a value the schema refuses falls back alone; the rest of the file stands', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const c = new ConfigService()
    c.setFileData('p', { speed: 'fast', nested: { on: false, color: 7 } })
    expect(c.define('p', Schema, 'p')).toEqual({ speed: 2, nested: { on: false, color: '#fff' } })
    expect(error.mock.calls.flat().join(' ')).toMatch(/speed.*nested\.color/s)
    // a file that is not an object at all: the defaults
    c.setFileData('p', [] as never)
    expect(c.get('p')).toEqual({ speed: 2, nested: { on: true, color: '#fff' } })
  })

  it('a value the game no longer has does not stop it: what is gone from the config is passed over', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const c = new ConfigService()
    // (the faces drawn on heads of voxels)
    c.setFileData('engine', { render: { characters: { faces: false, furFrom: 2, bump: 0.3 } } })
    const v = c.define('engine', EngineConfigSchema, 'engine')
    expect(v.render.characters.bump).toBe(0.3)
    expect(v.render.characters).not.toHaveProperty('faces')
    expect(error).not.toHaveBeenCalled()
  })

  it('what the game keeps moving is live in the config and stays out of the file', () => {
    const c = new ConfigService()
    c.setFileData('p', { nested: { color: '#abc' } })
    const v = c.define('p', Schema, 'p')
    c.transient('p', ['speed', 'nested.color'])
    v.speed = 9
    v.nested.color = '#000'
    v.nested.on = false
    // (speed was not in the file: it is left out, for its default; the colour is as the file had it)
    expect(c.forFile('p')).toEqual({ nested: { on: false, color: '#abc' } })
    expect(v.speed).toBe(9)
  })
})

describe('describeSchema', () => {
  it('extracts ranges, steps, colors and nesting for the debug panel', () => {
    const info = describeSchema(Schema)
    expect(info.kind).toBe('object')
    if (info.kind !== 'object') return
    expect(info.fields.speed).toMatchObject({ kind: 'number', min: 0, max: 10, meta: { step: 0.5 } })
    const nested = info.fields.nested!
    expect(nested.kind).toBe('object')
    if (nested.kind === 'object') expect(nested.fields.color).toMatchObject({ kind: 'string', meta: { color: true } })
  })

  it('engine config parses from an empty object: every value has a default, and the defaults are valid', () => {
    const defaults = EngineConfigSchema.parse({})
    expect(defaults.camera.zoom).toBeGreaterThan(0)
    expect(EngineConfigSchema.parse(defaults)).toEqual(defaults)
  })
})
