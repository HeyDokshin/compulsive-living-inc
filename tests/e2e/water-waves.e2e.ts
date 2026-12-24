import { expect, test } from '@playwright/test'
import { LOCAL_WAVE_GLSL, WAVE_STEP_GLSL } from '../../src/engine/render/LocalWaterWaves'

test('GPU wakes move the surface normals, stop at dry cells and decay', async ({ page, browserName }) => {
  const measurements = await page.evaluate(
    ({ step, slope }) => {
      const canvas = document.createElement('canvas')
      const gl = canvas.getContext('webgl2')!
      if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null

      function program(fragment: string) {
        const program = gl.createProgram()!
        function attach(type: number, source: string) {
          const shader = gl.createShader(type)!
          gl.shaderSource(shader, source)
          gl.compileShader(shader)
          if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader failed')
          gl.attachShader(program, shader)
        }
        attach(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}')
        attach(
          gl.FRAGMENT_SHADER,
          '#version 300 es\nprecision highp float;\n#define gl_FragColor color\n#define texture2D texture\nout vec4 color;\n' + fragment,
        )
        gl.linkProgram(program)
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Program failed')
        return program
      }
      const simulate = program(step)
      const probe = program(`
        ${slope}
        uniform vec2 point;
        void main() {
          float h = texture(uLocalWaves, point/32.).r;
          vec2 normal = localWaveSlope(point);
          color = vec4(.5 + 2.*h, .5 + normal, 1.);
        }
      `)
      const target = 128
      function texture(unit: number, width: number, height: number, internal: number, type: number, data: Uint8Array | null, filter: number) {
        gl.activeTexture(gl.TEXTURE0 + unit)
        const texture = gl.createTexture()!
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, gl.RGBA, type, data)
        return texture
      }
      const state = [0, 1].map(() => texture(0, target, target, gl.RGBA16F, gl.HALF_FLOAT, null, gl.LINEAR))
      const fb = gl.createFramebuffer()!
      // The atlas assigns the dry stripe a nearby water level, but B flags actual water.
      const shore = new Uint8Array(32 * 32 * 4)
      for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) shore.set([7, 85, x === 16 ? 0 : 255, 0], (z * 32 + x) * 4)
      texture(1, 32, 32, gl.RGBA8, gl.UNSIGNED_BYTE, shore, gl.NEAREST)
      gl.useProgram(simulate)
      const loc = (name: string) => gl.getUniformLocation(simulate, name)
      gl.uniform1i(loc('uShoreMap'), 1)
      gl.uniform2f(loc('uWaterMapSize'), 32, 32)
      gl.uniform1f(loc('uHasShore'), 1)
      gl.uniform1f(loc('hasWaveMask'), 1)
      gl.uniform1f(loc('seaLevel'), 7)

      let front = 0
      function tick(first = false, x = 14.125, heading = 0, move = 0) {
        gl.useProgram(simulate)
        gl.viewport(0, 0, target, target)
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, state[front]!)
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, state[1 - front]!, 0)
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Wave framebuffer is incomplete')
        gl.uniform1f(loc('hasPrevious'), Number(!first))
        gl.uniform2f(loc('shift'), move, 0)
        gl.uniform2f(loc('waveOrigin'), move * 0.25, 0)
        gl.uniform1i(loc('impulseCount'), Number(first))
        gl.uniform4f(loc('impulses[0]'), x, 16.125, heading ? 1.5 : 0.75, 1)
        gl.uniform2f(loc('headings[0]'), 0, heading)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        front = 1 - front
      }
      function sample(x: number, z: number) {
        gl.useProgram(probe)
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.viewport(0, 0, 1, 1)
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, state[front]!)
        gl.uniform2f(gl.getUniformLocation(probe, 'point'), x, z)
        gl.uniform1f(gl.getUniformLocation(probe, 'uWaveReady'), 1)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        const pixel = new Uint8Array(4)
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
        return [pixel[0]! - 128, pixel[1]! - 128]
      }
      tick(true)
      const ringSlope = sample(14.375, 16.125)[1]
      let travel = 0
      for (let i = 0; i < 32; i++) {
        tick()
        travel = Math.max(travel, Math.abs(sample(15.875, 16.125)[0]!))
      }
      const dry = sample(16.125, 16.125)[0]
      const separated = sample(17.125, 16.125)[0]
      for (let i = 0; i < 160; i++) tick()
      const rest = sample(14.125, 16.125)[0]
      tick(true, 14.125, 1)
      const arms = [sample(13.375, 14.625)[0], sample(14.875, 14.625)[0]]
      const ahead = sample(14.875, 17.625)[0]
      tick(true)
      tick(false, 14.125, 0, 4)
      const shiftedPeak = sample(13.125, 16.125)[0]
      const oldPeak = sample(14.125, 16.125)[0]
      tick(true, 0.125)
      const border = sample(0.125, 16.125)[0]
      return { ringSlope, travel, dry, separated, rest, arms, ahead, shiftedPeak, oldPeak, border }
    },
    { step: WAVE_STEP_GLSL, slope: LOCAL_WAVE_GLSL },
  )
  // (Chromium, software GL included, has them: there a missing measurement is a failure, not a skip)
  if (browserName === 'chromium') expect(measurements, 'half-float render targets in Chromium').not.toBeNull()
  test.skip(!measurements, 'Half-float render targets are unavailable')
  const m = measurements!
  expect(Math.abs(m.ringSlope!)).toBeGreaterThan(4)
  expect(m.travel).toBeGreaterThan(3)
  expect(Math.abs(m.dry!)).toBeLessThanOrEqual(1)
  expect(Math.abs(m.separated!)).toBeLessThanOrEqual(1)
  expect(Math.abs(m.rest!)).toBeLessThanOrEqual(1)
  expect(m.arms[0]).toBeGreaterThan(10)
  expect(m.arms[1]).toBeGreaterThan(10)
  expect(Math.abs(m.ahead!)).toBeLessThanOrEqual(1)
  expect(m.shiftedPeak!).toBeGreaterThan(10)
  expect(Math.abs(m.oldPeak!)).toBeLessThanOrEqual(1)
  expect(Math.abs(m.border!)).toBeLessThanOrEqual(1)
})
