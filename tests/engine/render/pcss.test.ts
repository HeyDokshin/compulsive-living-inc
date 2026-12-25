import { ShaderChunk } from 'three'
import { describe, expect, it } from 'vitest'
import { PCSS_MAX_TEXELS, penumbraScale, withPcss } from '../../../src/engine/render/pcss'

describe('soft shadows (PCSS)', () => {
  const chunk = ShaderChunk.shadowmap_pars_fragment

  it("fits three's shadow chunk: only the plain branch changes", () => {
    const out = withPcss(chunk)
    expect(out).not.toBeNull()
    const at = chunk.indexOf('float depth = texture2D( shadowMap, shadowCoord.xy ).r;')
    // the PCF and VSM branches before it are untouched
    expect(out!.slice(0, at)).toBe(chunk.slice(0, at))
    expect(out!.slice(at)).toContain('pcssBlockers')
    expect(out!.slice(at)).toContain(`${PCSS_MAX_TEXELS}.0`)
    // applying it twice finds nothing more to replace
    expect(withPcss(out!)).toBeNull()
  })

  it('looks for what casts the shade right at the spot too, not only around it', () => {
    // the taps go out from the middle: r = i / (n - 1), squared, so the first is the texel itself
    expect(withPcss(chunk)).toContain('float r = float( i ) /')
    expect(withPcss(chunk)).toContain('* r * r *')
  })

  it('gives up on a chunk of another shape', () => {
    expect(withPcss('void main() {}')).toBeNull()
  })

  it('penumbra scale: the sun size over a texel, across the depth range', () => {
    // a 40-block map of 2048 texels, depth 399 blocks, a sun of 0.05 rad: ~1023 texels per unit depth
    const s = penumbraScale(0.05, 1, 400, 20, 2048)
    expect(s).toBeCloseTo((0.05 * 399) / (40 / 2048), 6)
    // 4 blocks between blocker and ground (4/399 of the depth) → about 10 texels of penumbra
    expect((4 / 399) * s).toBeGreaterThan(9)
    expect((4 / 399) * s).toBeLessThan(11)
  })
})
