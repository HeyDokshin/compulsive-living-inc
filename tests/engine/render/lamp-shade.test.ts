/** The island's lamps on people, animals and the lawn: things that take no weather (lampShade.ts). */
import { MeshBasicMaterial, MeshLambertMaterial, ShaderLib, type Material, type WebGLRenderer } from 'three'
import { describe, expect, it } from 'vitest'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { stylize, type StyleOptions } from '../../../src/engine/render/style'
import { weathered } from '../../../src/engine/render/surfaceWeather'

const uniforms = createSceneUniforms()

/** The shader a material gives three, and what its `#ifdef`s about the lamps leave of it. */
function shaderOf(material: Material, lib: 'lambert' | 'basic' = 'lambert') {
  const shader = { ...ShaderLib[lib], uniforms: {} as Record<string, unknown> } as Parameters<Material['onBeforeCompile']>[0]
  material.onBeforeCompile(shader, {} as WebGLRenderer)
  return { ...shader, fragment: preprocessed(shader.fragmentShader), vertex: preprocessed(shader.vertexShader) }
}
function preprocessed(source: string): string {
  const defined = new Set<string>()
  const open: boolean[] = []
  const out: string[] = []
  for (const line of source.split('\n')) {
    const [, word, name] = /^\s*#(ifdef|ifndef|if|else|endif|define)\b\s*(\w*)/.exec(line) ?? []
    const ours = name?.startsWith('LAMPS_')
    if (word === 'ifdef') open.push(ours ? defined.has(name!) : true)
    else if (word === 'ifndef') open.push(ours ? !defined.has(name!) : true)
    else if (word === 'if') open.push(true)
    else if (word === 'endif') open.pop()
    else if (word === 'define' && ours && open.every(Boolean)) defined.add(name!)
    else if (open.every(Boolean)) out.push(line)
  }
  return out.join('\n')
}
const count = (s: string, what: string) => s.split(what).length - 1
const lambert = (o?: StyleOptions) => stylize(uniforms, new MeshLambertMaterial(), o)

describe('lamps out of doors', () => {
  it('light a person as they light the ground, out in the open only', () => {
    const { fragment, uniforms: read } = shaderOf(lambert())
    expect(fragment).toContain('if (uWeatherOn > 0.5)')
    expect(fragment).toMatch(/directDiffuse \+= diffuseColor\.rgb \* uLampColor\[i\]/)
    for (const name of ['uLampAt', 'uLampCells', 'uLampHorizon', 'uWeatherOn', 'uWeatherDetail']) {
      expect(read).toHaveProperty(name)
      expect(fragment.match(new RegExp(`uniform [^;]*\\b${name}\\b`, 'g'))).toHaveLength(1)
    }
  })

  it('are not added twice to the copy of a thing that stands in the weather', () => {
    const { fragment } = shaderOf(weathered(uniforms, lambert()))
    for (const name of ['uLampAt', 'uWeatherOn', 'uWeatherDetail']) expect(fragment.match(new RegExp(`uniform [^;]*\\b${name}\\b`, 'g'))).toHaveLength(1)
    expect(count(fragment, 'uLampColor[i] * (lampFade * lampFace)')).toBe(1)
    // (its own: with the shine of what is wet)
    expect(fragment).toContain('wetHighlight(dot(lampN, lampH)')
  })

  it('light grass once a vertex, as the lawn under it is lit: nothing for each pixel but a sum', () => {
    const { fragment, vertex } = shaderOf(lambert({ lamps: 'vertex' }))
    expect(vertex).toContain('vec3 lampN = vec3(0.0, 1.0, 0.0)')
    expect(vertex.indexOf('vGIWorld = (')).toBeLessThan(vertex.indexOf('vLampShade = vec3(0.0)'))
    expect(fragment).toContain('diffuseColor.rgb * vLampShade')
    expect(fragment).not.toContain('uLampCount')
  })

  it('light a skinned character as any other person, and tell its material what falls on the edge', () => {
    const { fragment } = shaderOf(lambert({ lamps: 'skin' }))
    expect(count(fragment, 'reflectedLight.directDiffuse += diffuseColor.rgb * uLampColor[i] * (lampFade * lampFace);')).toBe(1)
    expect(count(fragment, 'lampsFull += uLampColor[i] * lampFade;')).toBe(1)
    expect(count(fragment, 'if (uRimLamp > 0.0) lampsEdge += uLampColor[i] * (lampFade * skinLampSide(dot(lampN, lampL)));')).toBe(1)
    expect(shaderOf(lambert()).fragment).not.toContain('lampsEdge')
  })

  it('leave alone what is under water, what shines by itself and what asks for none', () => {
    expect(shaderOf(lambert({ lamps: false })).fragment).not.toContain('uLampCount')
    expect(shaderOf(lambert({ waterEffect: 'bedShade' })).fragment).not.toContain('uLampCount')
    expect(shaderOf(stylize(uniforms, new MeshBasicMaterial()), 'basic').fragment).not.toContain('uLampCount')
  })

  it('have a program for each way', () => {
    const keys = [lambert(), lambert({ lamps: 'skin' }), lambert({ lamps: 'vertex' }), lambert({ lamps: false })].map((m) => m.customProgramCacheKey())
    expect(new Set(keys).size).toBe(4)
  })
})
