import { expect, test } from '@playwright/test'
import { WATER_OPTICS_GLSL } from '../../src/engine/render/WaterOptics'
import { WATER_FIELD_GLSL } from '../../src/engine/render/waterField'

test('water optics reject dry geometry and attenuate light by distance and water type', async ({ page }) => {
  const samples = await page.evaluate(
    ({ field, optics }) => {
      const gl = document.createElement('canvas').getContext('webgl2')!
      const program = gl.createProgram()!
      function attach(type: number, source: string) {
        const shader = gl.createShader(type)!
        gl.shaderSource(shader, '#version 300 es\n' + source)
        gl.compileShader(shader)
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader failed')
        gl.attachShader(program, shader)
      }
      attach(gl.VERTEX_SHADER, 'void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}')
      attach(
        gl.FRAGMENT_SHADER,
        `precision highp float;
        #define WATER_REFRACTION
        #define texture2D texture
        uniform float uIce,uRain,uClarity,waterY,kind;
        uniform vec3 uWaterShallow,uWaterDeep;
        uniform mat4 viewMatrix;
        ${field}
        ${optics}
        out vec4 color;
        void main(){
          OpticalHit hit=opticalHit(vec2(.5),vec3(0.),waterY);
          color=vec4(opticalTransmission(vec3(1.),hit.path,kind),hit.valid);
        }`,
      )
      gl.linkProgram(program)
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Program failed')
      gl.useProgram(program)
      gl.viewport(0, 0, 1, 1)

      const loc = (name: string) => gl.getUniformLocation(program, name)
      const float = (name: string, value: number) => gl.uniform1f(loc(name), value)
      const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
      gl.uniformMatrix4fv(loc('uOpticsInverse'), false, identity)
      gl.uniformMatrix4fv(loc('uOpticsWorld'), false, identity)
      gl.uniform2f(loc('uOpticsSize'), 1, 1)
      gl.uniform2f(loc('uWaterMapOrigin'), -1, -1)
      gl.uniform2f(loc('uWaterMapSize'), 2, 2)
      float('uBedTint', 1)
      float('uWaterMapOn', 1)

      function texture(name: string, unit: number) {
        gl.activeTexture(gl.TEXTURE0 + unit)
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
        gl.uniform1i(loc(name), unit)
        return (data: number[]) => {
          gl.activeTexture(gl.TEXTURE0 + unit)
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(data))
        }
      }
      const depth = texture('uOpticsDepth', 0)
      const shore = texture('uShoreMap', 1)
      const pixel = new Uint8Array(4)
      function sample(surfaceY: number, sceneDepth: number, kind: number, cell?: { level: number; kind: number }) {
        float('waterY', surfaceY)
        float('kind', kind)
        float('uHasShore', Number(cell !== undefined))
        depth([sceneDepth, 0, 0, 1])
        shore(cell ? [(cell.level + 0.125) / 255, cell.kind, 0, 1] : [0, 0, 0, 1])
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
        return [...pixel] as [number, number, number, number]
      }
      return {
        dryFloat: sample(-0.01, 0.25, 1),
        dryBank: sample(0.08, 0.25, 1, { level: 0.08, kind: 0 }),
        aboveLocalWater: sample(0.08, 0.25, 1, { level: -0.01, kind: 1 }),
        shallowSea: sample(0.08, 0.38, 1),
        deepSea: sample(0.08, 0.05, 1),
        deepRiver: sample(0.08, 0.05, 0.6667),
        deepPond: sample(0.08, 0.05, 0.3333),
      }
    },
    { field: WATER_FIELD_GLSL, optics: WATER_OPTICS_GLSL },
  )
  expect(samples.dryFloat[3]).toBe(0)
  expect(samples.dryBank[3]).toBe(0)
  expect(samples.aboveLocalWater[3]).toBe(0)
  expect(samples.shallowSea[3]).toBe(255)
  expect(samples.deepSea[3]).toBe(255)
  expect(samples.deepSea[0]).toBeLessThan(samples.shallowSea[0])
  expect(samples.deepSea[0]).toBeLessThan(samples.deepSea[1])
  expect(samples.deepSea[1]).toBeLessThan(samples.deepSea[2])
  expect(samples.deepPond[0]).toBeLessThan(samples.deepRiver[0])
  expect(samples.deepRiver[0]).toBeLessThan(samples.deepSea[0])
})
