import type { Matrix4 } from 'three'
import { describe, expect, it } from 'vitest'
import { createGlowUniforms } from '../../../../src/engine/render/glow'
import { LIT_ZONES } from '../../../../src/engine/render/litZones'
import { addMicroBevel, EDGE_LEAN, LEAST_WIDTH, LOST_AT } from '../../../../src/engine/render/microBevel'
import { foursOf } from '../../../../src/engine/render/nodes/uniforms'

// (the numbers they give and what they draw are compared in a browser: tests/ci/nodes-parts.e2e.ts)

describe('a long list of the shader as nodes', () => {
  type Four = { value: Matrix4; update(frame: object): void }

  it('is one for all who ask by the same uniforms, as long as that of the shader', () => {
    const { uLitZone } = createGlowUniforms()
    const list = foursOf(uLitZone, 4, LIT_ZONES / 4)
    expect(foursOf(uLitZone, 4, LIT_ZONES / 4)).toBe(list)
    expect(list.length * 16).toBe(uLitZone.value.length)
  })

  it('is read from the array the game put there last', () => {
    const { uLitZone } = createGlowUniforms()
    const list = foursOf(uLitZone, 4, LIT_ZONES / 4) as unknown as Four[]
    // (the renderer puts the list of `LitZones` in the place of the first one)
    uLitZone.value = Float32Array.from({ length: LIT_ZONES * 4 }, (_, i) => i)
    for (const four of list) four.update({})
    expect(list.flatMap((four) => four.value.elements)).toEqual([...uLitZone.value])
  })
})

describe('the bevel in GLSL', () => {
  it('has the numbers the nodes have, written as GLSL takes them', () => {
    const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <normal_fragment_maps>' }
    addMicroBevel(shader as never)
    for (const said of [`uMicroWidth >= ${LEAST_WIDTH}`, `${LOST_AT}.*uMicroWidth`, `normal+${EDGE_LEAN}*`]) expect(shader.fragmentShader).toContain(said)
    // (a whole number where a float is meant is an error in a shader)
    for (const n of [LEAST_WIDTH, EDGE_LEAN]) expect(Number.isInteger(n)).toBe(false)
    expect(Number.isInteger(LOST_AT)).toBe(true)
  })
})
