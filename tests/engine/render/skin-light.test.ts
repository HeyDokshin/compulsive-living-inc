/** The light at the edges of skinned characters and on their faces (skinLight.ts): seen, and never a white halo. */
import { describe, expect, it } from 'vitest'
import { SHEEN_GLSL } from '../../../src/engine/render/sheen'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { EAR_COLOR, earGlow, edgeKept, edgeLight, fillAt, fillDark, fullLight, lampRim, SKIN_LIGHT_GLSL, sunRim } from '../../../src/engine/render/skinLight'
import { QUALITY_PRESETS } from '../../../src/engine/session/settings'

/** The shader's functions, run here: the same text as JavaScript, a colour as one number (its red). */
function shaderFunctions(knobs: { rim: number; rimBack: number; rimSun: number; rimLamp: number }) {
  const js = (SHEEN_GLSL + SKIN_LIGHT_GLSL)
    .replace(/^#.*$/gm, '')
    // (it asks for a brightness of colours: not a number)
    .replace(/^float sheenFormOf[^]*?^}$/m, '')
    .replace(/vec3\(([^,()]+),[^()]*\)/g, '$1')
    .replace(/^(?:float|vec3) (\w+)\(([^)]*)\) \{/gm, (_, name: string, args: string) => `function ${name}(${args.replace(/\b(float|vec3) /g, '')}) {`)
    .replace(/\b(float|vec3) /g, 'const ')
  const smoothstep = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }
  const given = {
    smoothstep,
    clamp: (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)),
    mix: (a: number, b: number, k: number) => a + (b - a) * k,
    pow: Math.pow,
    max: Math.max,
    uRim: knobs.rim,
    uRimBack: knobs.rimBack,
    uRimSun: knobs.rimSun,
    uRimLamp: knobs.rimLamp,
  }
  const names = ['skinSunRim', 'skinRimOf', 'skinLampSide', 'skinFillAt', 'skinFillDark', 'skinFullLight', 'skinEarGlow', 'skinEdge', 'skinEdgeKept'] as const
  const made = new Function(...Object.keys(given), `${js}\nreturn { ${names.join(', ')} }`) as (
    ...of: unknown[]
  ) => Record<(typeof names)[number], (...x: number[]) => number>
  return made(...Object.values(given))
}

describe('the edge a light is on', () => {
  it('is bright where the sun stands, dark on the far side, in the shade and facing the eye', () => {
    expect(sunRim(0.1, 0.8, 1)).toBeGreaterThan(0.5)
    expect(sunRim(0.1, -0.2, 1)).toBe(0)
    expect(sunRim(0.1, 0.8, 0)).toBe(0)
    expect(sunRim(1, 1, 1)).toBeLessThan(0.01)
  })

  it('by a lamp is on the side of the lamp, a little further round: it is near and wide', () => {
    expect(lampRim(0.1, 0.8)).toBeGreaterThan(0.5)
    expect(lampRim(0.1, 0)).toBeGreaterThan(0)
    expect(lampRim(0.1, -0.5)).toBe(0)
    expect(lampRim(1, 1)).toBeLessThan(0.01)
  })
})

describe('the sun through an ear', () => {
  it('glows with the sun behind it, and nowhere else', () => {
    expect(earGlow(1, -0.6, 1)).toBeGreaterThan(0.5)
    expect(earGlow(1, 0.6, 1)).toBe(0)
    expect(earGlow(0, -0.6, 1)).toBe(0)
    expect(earGlow(0.5, -0.6, 1)).toBeCloseTo(0.5 * earGlow(1, -0.6, 1))
  })

  it('is no more than a third of that in the shade', () => {
    expect(earGlow(1, -0.6, 0)).toBeGreaterThan(0)
    expect(earGlow(1, -0.6, 0)).toBeLessThanOrEqual(0.35 * earGlow(1, -0.6, 1))
  })
})

describe('the light on the face', () => {
  it('is whole at the face and less at the feet', () => {
    expect(fillAt(1.5, 0.45)).toBe(1)
    expect(fillAt(0, 0.45)).toBeCloseTo(0.45)
    expect(fillAt(0.85, 0.45)).toBeGreaterThan(0.45)
    expect(fillAt(0.85, 0.45)).toBeLessThan(1)
  })

  it('begins at their own mouth: a low face has all of it, and under a high one it is dimmer already', () => {
    for (const mouth of [1.036, 1.2, 1.369]) {
      expect(fillAt(mouth, 0.45, mouth), `${mouth}`).toBe(1)
      expect(fillAt(mouth - 0.1, 0.45, mouth), `${mouth}`).toBeLessThan(1)
      expect(fillAt(mouth - 0.7, 0.45, mouth), `${mouth}`).toBeCloseTo(0.45)
    }
    expect(fillAt(1.1, 0.45, 0)).toBe(fillAt(1.1, 0.45, 1.2))
  })

  it('leaves dark paws no darker than they were, wherever they are, and the rest alone', () => {
    // (Bruno's and Bublik's paws)
    for (const paws of [0.01, 0.03]) for (const sun of [0, 1.3, 2.7]) expect(fillAt(0, 0.45) + fillDark(paws, sun, 3)).toBeGreaterThan(1)
    // (in rain and at night they need it, under the sun they would turn grey)
    expect(fillDark(0.01, 1.3, 3)).toBe(fillDark(0.01, 0, 3))
    expect(fillDark(0.01, 1.3, 3)).toBeGreaterThan(3 * fillDark(0.01, 2.7, 3))
    expect(fillDark(0.3, 0, 3)).toBe(0)
  })

  it('gives dark things as much as the knob says, and nothing at 0', () => {
    expect(EngineConfigSchema.parse({}).render.characters.fillDark).toBe(3)
    expect(fillDark(0.01, 0, 3)).toBe(3)
    expect(fillDark(0.01, 0, 1.5)).toBe(1.5)
    for (const paws of [0, 0.01, 0.05]) for (const sun of [0, 1.3, 2.7]) expect(fillDark(paws, sun, 0)).toBe(0)
  })
})

describe('no halo', () => {
  const look = EngineConfigSchema.parse({}).render.characters
  // white fur at noon: the sun of `lightKeys.ts` and the sky of `fx.sky`, as they come to a surface
  const WHITE = 0.9
  const sun = WHITE * 1.9 * 1.65
  const ambient = (WHITE * 0.95) / Math.PI
  const soft = 1
  const EAR_BRIGHT = 0.2126 * EAR_COLOR[0] + 0.7152 * EAR_COLOR[1] + 0.0722 * EAR_COLOR[2]
  const lit = fullLight(sun / Math.PI, ambient, look.fill, 1)
  const steps = Array.from({ length: 41 }, (_, i) => i / 40)

  /** How bright the fur is before its edge is lit, and the light at the edge. */
  const at = (ndv: number, ndl: number, reached: number, rimSun = look.rimSun, toSun = 0) => {
    const round = Math.max(0, (ndl + 0.36) / 1.36) - Math.max(0, ndl)
    const now = (sun / Math.PI) * Math.max(0, ndl) * reached + ambient * (1 + look.fill * (0.55 + 0.45 * ndv)) + sun * reached * round * 0.34
    const edge = edgeLight({ ambient, sun, reached, lamps: 0, ndv, ndl, toSun, soft }, { ...look, rimSun })
    return { now, edge, shown: now + edge * edgeKept(now, edge, lit) }
  }

  it('white fur at noon has no edge brighter than 1.15 of its side in the sun, whichever way it faces', () => {
    for (const ndv of steps)
      for (const up of steps)
        for (const reached of [0, 0.5, 1]) {
          const ndl = up * 2 - 1
          // (the most the sun can be behind it with these two angles)
          const toSun = Math.max(0, -Math.cos(Math.min(Math.PI, Math.acos(ndv) + Math.acos(ndl))))
          const { now, edge, shown } = at(ndv, ndl, reached, look.rimSun, toSun)
          expect(edge * edgeKept(now, edge, lit), `the edge alone at ${ndv}, ${ndl}`).toBeLessThanOrEqual(1.15 * lit)
          expect(shown, `all of it at ${ndv}, ${ndl}`).toBeLessThanOrEqual(Math.max(now, 1.15 * lit) + 1e-9)
          expect(now, `without the edge at ${ndv}, ${ndl}`).toBeLessThan(1.15 * lit)
        }
  })

  it('nor is a white ear with the sun behind it brighter than that, on any level', () => {
    for (const level of Object.values(QUALITY_PRESETS)) {
      const much = Number(level['render.characters.earGlow'])
      for (const ndl of steps)
        for (const ndv of steps) expect(at(ndv, -ndl, 1).now + sun * earGlow(1, -ndl, 1) * much * EAR_BRIGHT).toBeLessThanOrEqual(1.15 * lit)
    }
  })

  it('and still the side of the sun has an edge that is seen', () => {
    expect(at(0.15, 0.4, 1).shown).toBeGreaterThan(1.1 * at(0.15, 0.4, 1, 0).shown)
    // under a shadow it is what it was
    expect(at(0.15, 0.4, 0).shown).toBe(at(0.15, 0.4, 0, 0).shown)
  })

  it('nearly black fur keeps an edge without the sun: what it gets over the rest counts as its full light too', () => {
    const dark = 0.01
    const ambient = (dark * 0.95) / Math.PI
    for (const y of [0, 1.5]) {
      const share = fillAt(y, look.fillFeet) + fillDark(dark, 0, look.fillDark)
      const now = ambient * (1 + look.fill * 0.55 * share)
      const edge = edgeLight({ ambient, sun: 0, reached: 1, lamps: 0, ndv: 0, ndl: 0, toSun: 0, soft: 1 }, look)
      expect(edge).toBeGreaterThan(0)
      expect(edgeKept(now, edge, fullLight(0, ambient, look.fill, share)), `at the height of ${y}`).toBeGreaterThan(0)
    }
    // (what gets less than the face is held to what the face would be)
    expect(fullLight(2, 1, 0.6, 0.45)).toBe(fullLight(2, 1, 0.6, 1))
  })

  it('each light at the edge has its own knob, and 0 puts it out', () => {
    const l = { ambient: 0, sun: 1, reached: 1, lamps: 1, ndv: 0.1, ndl: 0.8, toSun: 0.5, soft: 0 }
    const off = { rim: 0, rimBack: 0, rimSun: 0, rimLamp: 0 }
    expect(edgeLight(l, off)).toBe(0)
    expect(edgeLight(l, { ...off, rimSun: 0.5 })).toBeCloseTo(0.5 * sunRim(0.1, 0.8, 1))
    expect(edgeLight(l, { ...off, rimLamp: 0.5 })).toBeCloseTo(0.5 * lampRim(0.1, 1))
  })

  it('the shader has the same functions', () => {
    const knobs = { rim: 0.4, rimBack: 0.7, rimSun: 0.55, rimLamp: 0.3 }
    const gl = shaderFunctions(knobs)
    const some = [-1, -0.3, 0, 0.02, 0.1, 0.45, 0.8, 1, 1.3, 2.7]
    for (const a of some)
      for (const b of some)
        for (const c of [0, 0.4, 1]) {
          const same = (theirs: number, ours: number, what: string) => expect(theirs, `${what} of ${a}, ${b}, ${c}`).toBeCloseTo(ours, 9)
          same(gl.skinSunRim(a, b, c), sunRim(a, b, c), 'the edge by the sun')
          same(gl.skinRimOf(a) * gl.skinLampSide(b), lampRim(a, b), 'the edge by a lamp')
          same(gl.skinEarGlow(c, a, b), EAR_COLOR[0] * earGlow(c, a, b), 'an ear')
          same(gl.skinFillAt(a, c, b), fillAt(a, c, b), 'the light on the face')
          same(gl.skinFillDark(a, b, c), fillDark(a, b, c), 'the light on dark things')
          same(gl.skinFullLight(a, b, c, 1.4), fullLight(a, b, c, 1.4), 'the full light')
          same(gl.skinEdgeKept(a, b, c), edgeKept(a, b, c), 'what is kept')
          const l = { ambient: 0.3, sun: 1.7, reached: c, lamps: 0.6, ndv: a, ndl: b, toSun: 1 - c / 2, soft: 0.8 }
          same(gl.skinEdge(l.ambient, l.sun * c, l.sun, l.lamps, c, a, b, l.toSun, l.soft), edgeLight(l, knobs), 'all of an edge')
        }
    expect(SKIN_LIGHT_GLSL).not.toMatch(/[^.\d\w]\d+[,)]/) // no bare ints where floats are meant
  })
})
