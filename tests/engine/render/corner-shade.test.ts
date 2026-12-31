import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import {
  AddEquation,
  CustomBlending,
  DepthTexture,
  HalfFloatType,
  MeshStandardMaterial,
  NormalBlending,
  PerspectiveCamera,
  ReverseSubtractEquation,
  Scene,
  WebGLRenderTarget,
  type Mesh,
  type ShaderMaterial,
  type WebGLRenderer,
} from 'three'
import { hideShade, withShare } from '../../../src/engine/render/cornerShade'
import { CornerShadePass, fewSamples, withoutLevels } from '../../../src/engine/render/CornerShadePass'

it('n8ao still has the line the share of the corners’ shade is put after', () => {
  const lib = readFileSync('node_modules/n8ao/dist/N8AO.js', 'utf8')
  const line = 'finalAo = mix(finalAo, 1.0, fogFactor);'
  expect(lib).toContain(line)
  // the colour it lays the shade on is read before that
  expect(lib.indexOf('vec4 sceneTexel = texture2D(sceneDiffuse')).toBeLessThan(lib.indexOf(line))
  expect(() => withShare('void main() {}')).toThrow()
  expect(withShare(line).match(/sceneTexel\.a/g)).toHaveLength(2)
})

it('water takes the shade of its bed out of the picture, only while the pass reads the share', () => {
  const water = new MeshStandardMaterial({ transparent: true })
  hideShade(water, true, 2)
  expect(water.blending).toBe(CustomBlending)
  // the share under it less twice its opacity; its colour blends as before
  expect([water.blendEquation, water.blendEquationAlpha, water.blendAlpha]).toEqual([AddEquation, ReverseSubtractEquation, 2])
  const version = water.version
  // nobody puts the alpha back to 1 then: the water would come out white
  hideShade(water, false, 2)
  expect(water.blending).toBe(NormalBlending)
  hideShade(water, true, 0)
  expect(water.blending).toBe(NormalBlending)
  expect(water.version, 'no recompile').toBe(version)
})

/** What the pass draws in a frame: into which target, by which shader. */
function drawn(set: (pass: CornerShadePass) => void = () => {}) {
  const pass = new CornerShadePass(new Scene(), new PerspectiveCamera(), 64, 32)
  pass.autoDetectTransparency = false
  pass.setDepthTexture(new DepthTexture(64, 32))
  const [input, output] = [0, 1].map(() => new WebGLRenderTarget(64, 32, { type: HalfFloatType })) as [WebGLRenderTarget, WebGLRenderTarget]
  let target: WebGLRenderTarget | null = null
  const draws: { target: WebGLRenderTarget | null; shader: string }[] = []
  const renderer = {
    xr: { enabled: false },
    capabilities: {},
    extensions: { has: () => true },
    setRenderTarget: (t: WebGLRenderTarget | null) => void (target = t),
    render: (mesh: Mesh) => void draws.push({ target, shader: (mesh.material as ShaderMaterial).fragmentShader }),
  } as unknown as WebGLRenderer
  set(pass)
  const frame = () => {
    draws.length = 0
    pass.render(renderer, input, output)
    return [...draws]
  }
  return { pass, output, frame }
}

it('the shade is laid straight into the next buffer: no copy of the picture, no coarser copies of the depth', () => {
  const { output, frame } = drawn((pass) => (pass.configuration.halfRes = true))
  for (let i = 0; i < 2; i++) {
    const draws = frame()
    // the depth halved, the occlusion, two blurs, the composite
    expect(draws).toHaveLength(5)
    expect(draws.map((d) => d.target === output)).toEqual([false, false, false, false, true])
    expect(draws[1]!.shader).not.toContain('#define DEPTH_MIP\n')
    expect(draws[4]!.shader.match(/sceneTexel\.a = 1\.0;/g), 'taught once').toHaveLength(1)
  }
})

it('a setting changed in a running game makes new shaders, and those are taught too', () => {
  const { pass, frame } = drawn((p) => (p.configuration.halfRes = true))
  frame()
  // many samples: the coarser copies of the depth are drawn, and read
  pass.setQualityMode('High')
  const many = frame()
  expect(many).toHaveLength(6)
  expect(many[2]!.shader).toContain('#define SAMPLES 64')
  expect(many[2]!.shader).toContain('#define DEPTH_MIP\n')
  pass.setQualityMode('Medium')
  const few = frame()
  expect(few).toHaveLength(5)
  expect(few[1]!.shader).toContain('#define SAMPLES 16')
  expect(few[1]!.shader).not.toContain('#define DEPTH_MIP\n')
  // at full size there is no depth to halve
  pass.configuration.halfRes = false
  const full = frame()
  expect(full).toHaveLength(5)
  expect(full[1]!.shader).toContain('#define DEPTH_MIP\n')
  expect(full[4]!.shader).toContain('sceneTexel.a = 1.0;')
  pass.configuration.halfRes = true
  expect(frame()).toHaveLength(5)
  expect(fewSamples(pass.configuration)).toBe(true)
})

it('says so when n8ao’s shaders are no longer the ones it changes', () => {
  expect(() => withoutLevels('void main() {}')).toThrow(/n8ao/)
})
