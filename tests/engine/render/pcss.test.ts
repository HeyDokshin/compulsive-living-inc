import { ShaderChunk, ShaderLib } from 'three'
import { describe, expect, it } from 'vitest'
import {
  PCSS_FILTER,
  PCSS_MAX_TEXELS,
  PCSS_ROUGH_FILTER,
  PCSS_ROUGH_SEARCH,
  PCSS_SEARCH,
  PCSS_STEP,
  keepingLoops,
  penumbraScale,
  roughly,
  withPcss,
} from '../../../src/engine/render/pcss'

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

  it('measures every tap against the plane of the lit surface, not against one depth', () => {
    const body = withPcss(chunk)!
    expect(body.match(/PCSS_PLANE\( off \)/g)).toHaveLength(4) // the macro, the search and both filters
    expect(body).toContain('abs( pcssDet ) > 1e-14') // edge-on or flat: no lean instead of a division by nothing
  })

  it('reads the texels whole at contact, with weights that add up to one', () => {
    expect(withPcss(chunk)).toContain('texelFetch( shadowMap')
    // the cubic of the shader, written out: (1-f)^3, 4-3f^2(2-f), the same mirrored, f^3, over six
    for (const f of [0, 0.3, 0.5, 0.99]) {
      const g = 1 - f
      expect((g ** 3 + (4 - 3 * f * f * (2 - f)) + (4 - 3 * g * g * (2 - g)) + f ** 3) / 6).toBeCloseTo(1, 9)
    }
  })

  it("keeps its loops where Metal's compiler breaks on them written out, and only there", () => {
    const body = withPcss(chunk)!
    expect(body).toContain('i < PCSS_COUNT( PCSS_SEARCH ); i ++')
    expect(body).toContain('i < PCSS_COUNT( PCSS_FILTER ); i ++')
    // a count the compiler does not know, or the plain number
    expect(body).toMatch(
      /#ifdef PCSS_LOOPS\s*#define PCSS_COUNT\( n \) int\( min\( float\( n \), shadowMapSize\.x \) \)\s*#else\s*#define PCSS_COUNT\( n \) n\s*#endif/,
    )
    const lambert = ShaderLib.lambert.fragmentShader
    expect(keepingLoops(lambert)).toContain('#define PCSS_LOOPS\n#include <shadowmap_pars_fragment>')
    expect(lambert).not.toContain('PCSS_LOOPS')
  })

  it('turns each sample on from the last by the golden angle, without a sine and a cosine for each', () => {
    const body = withPcss(chunk)!
    const [a, b, c, d] = body
      .match(/mat2\( ([-\d.]+), ([-\d.]+), ([-\d.]+), ([-\d.]+) \)/)!
      .slice(1)
      .map(Number) as [number, number, number, number]
    let [x, y] = [1, 0]
    for (let i = 0; i < PCSS_FILTER; i++) {
      expect(x).toBeCloseTo(Math.cos(i * PCSS_STEP), 6)
      expect(y).toBeCloseTo(Math.sin(i * PCSS_STEP), 6)
      ;[x, y] = [a * x + c * y, b * x + d * y] // (a mat2 is written by columns)
    }
    expect(body.match(/\b(?:cos|sin)\( pcssPhi \)/g)).toHaveLength(2)
    expect(body).not.toMatch(/\b(?:cos|sin)\( a \)/)
    // the filter begins its own round afresh
    expect(body.indexOf('pcssDir = pcssFirst;', body.indexOf('pcssFar = 0.0'))).toBeGreaterThan(0)
  })

  it('takes fewer samples only where a material asks for it', () => {
    expect(PCSS_ROUGH_SEARCH).toBeLessThan(PCSS_SEARCH)
    expect(PCSS_ROUGH_FILTER).toBeLessThan(PCSS_FILTER)
    const fragment = roughly(ShaderLib.lambert.fragmentShader)
    // told before three puts its chunk in, once
    expect(fragment.indexOf('#define PCSS_ROUGH')).toBeLessThan(fragment.indexOf('#include <shadowmap_pars_fragment>'))
    expect(fragment.match(/#define PCSS_ROUGH/g)).toHaveLength(1)
    expect(ShaderLib.lambert.fragmentShader).not.toContain('PCSS_ROUGH')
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
