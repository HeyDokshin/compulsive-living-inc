import { EdgeDetectionMaterial, EdgeDetectionMode } from 'postprocessing'
import { describe, expect, it } from 'vitest'
import { withShownEdges } from '../../../src/engine/render/smaa'

describe('edges smoothed as they are seen', () => {
  it("fits the library's edge scan: every pixel it compares is brought to display-like values", () => {
    const m = new EdgeDetectionMaterial()
    m.edgeDetectionMode = EdgeDetectionMode.COLOR
    const out = withShownEdges(m.fragmentShader)
    expect(out).not.toBeNull()
    expect(out).toContain('vec3 shown(vec3 c)')
    const taps = m.fragmentShader.match(/texture2D\(inputBuffer,/g)!.length
    expect(out!.match(/shown\(texture2D\(inputBuffer,\w+\)\.rgb\)/g)).toHaveLength(taps)
    m.dispose()
  })

  it('gives up on a shader of another shape', () => {
    expect(withShownEdges('void main(){}')).toBeNull()
  })
})
