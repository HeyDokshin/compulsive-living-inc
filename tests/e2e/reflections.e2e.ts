import { expect, test } from '@playwright/test'
import { WATER_TRACE } from '../../src/engine/render/WaterHistory'
test('real water shader rejects disjoint depths and fades previous-frame edges', async ({ page }) => {
  const result = await page.evaluate((trace) => {
    const gl = document.createElement('canvas').getContext('webgl2')!
    gl.getExtension('OES_texture_float_linear')
    const p = gl.createProgram()!
    function shader(type: number, s: string) {
      const o = gl.createShader(type)!
      gl.shaderSource(o, '#version 300 es\n' + s)
      gl.compileShader(o)
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o) ?? 'Shader failed')
      gl.attachShader(p, o)
    }
    shader(gl.VERTEX_SHADER, 'void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}')
    shader(
      gl.FRAGMENT_SHADER,
      'precision highp float;\n#define SCENE_WATER\n' +
        trace +
        '\nuniform float x;out vec4 color; void main(){color=traceBank(vec3(x,0.,-10.), vec3(1.,0.,0.));}',
    )
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p) ?? 'Program failed')
    gl.useProgram(p)
    gl.uniformMatrix4fv(gl.getUniformLocation(p, 'uPreviousClip'), false, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, -1, 0, 0, -1, 0])
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST)
    function run(depth: number, x = -2, edge = 32) {
      const data = new Float32Array(64 * 4)
      for (let i = 0; i < 64; i++) data.set(i < edge ? [0, 0, 1, 15] : [1, 0, 0, depth], 4 * i)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 64, 1, 0, gl.RGBA, gl.FLOAT, data)
      gl.uniform1f(gl.getUniformLocation(p, 'x'), x)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      const px = new Uint8Array(4)
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
      return [...px]
    }
    return { occluder: run(5), bank: run(9.9), edge: [-10.01, -9.95, -9.5, -9, -8].map((x) => run(9.9, x, 12)[3]), miss: run(15) }
  }, WATER_TRACE)
  expect(result.bank).toEqual([255, 0, 0, 255])
  expect(result.occluder[3]).toBe(0)
  expect(result.miss[3]).toBe(0)
  expect(result.edge[0]).toBe(0)
  expect(result.edge.at(-1)).toBe(255)
  expect(result.edge).toEqual([...result.edge].sort((a, b) => a! - b!))
})
