/**
 * Small things in the air drawn as points (dust, seeds on their fluff, fireflies), at the size they would have
 * there: in blocks, larger near the camera and smaller far from it, but never more than a share of the picture's
 * height. A speck is a speck at any zoom: without the limit the closest one turns them into discs over the
 * whole view. Near the lens, and right before whoever the camera looks at, they fade away.
 */
import type { PluginApi } from '../engine/plugins/PluginApi'

type Render = Pick<PluginApi['render'], 'camera' | 'pixelsPerBlock'>
type Points = InstanceType<PluginApi['render']['three']['PointsMaterial']>
type Shader = Parameters<Points['onBeforeCompile']>[0]

export interface AirDots {
  /** x: size (blocks), y: the most of it (a share of the picture's height), z: the picture's height (pixels), w: blocks from the camera to its focus. */
  uAirDot: { value: { set(x: number, y: number, z: number, w: number): unknown } }
}

const DECLS = `
uniform vec4 uAirDot;
varying float vAirClear;
`

/** How far a point is from the lens, and from the line between it and the face it looks at. */
const SIZE = `
  float airAway = max(0.05, -mvPosition.z);
  gl_PointSize = clamp(uAirDot.x * projectionMatrix[1][1] * 0.5 * uAirDot.z / airAway, 1.5, max(1.5, uAirDot.y * uAirDot.z));
  float airNear = airAway / max(0.05, uAirDot.w);
  // (the focus is at the chest: the face is a little over it)
  float airAside = length(mvPosition.xy / airNear - vec2(0.0, 0.3));
  vAirClear = smoothstep(0.25, 0.6, airNear) * max(smoothstep(0.55, 1.0, airAside), smoothstep(1.0, 1.06, airNear));
`

/**
 * Give the shader of a `PointsMaterial` its size in blocks. True if it could (three's own line was there to replace).
 * `clear`: they fade away near the lens and before a face; not so for lamps that hang in their place.
 */
export function sizeAirDots(shader: Shader, dots: AirDots, clear = true): boolean {
  Object.assign(shader.uniforms, dots)
  const before = shader.vertexShader
  shader.vertexShader = before.replace('#include <common>', '#include <common>\n' + DECLS).replace('gl_PointSize = size;', SIZE)
  if (clear)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAirClear;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vAirClear;')
  return shader.vertexShader.includes('airAway')
}

/** Every frame: how big they are (blocks), and at most what share of the picture's height. */
export function aimAirDots(dots: AirDots, render: Render, size: number, most: number): void {
  const { camera, pixelsPerBlock } = render
  // half the picture's height over its half height in blocks at the focus is the lens: the focus is that far off
  dots.uAirDot.value.set(size, most, 2 * camera.halfHeight * pixelsPerBlock, camera.halfHeight * camera.camera.projectionMatrix.elements[5]!)
}

/** For its fragment shader, after `color_fragment`: a small bright lantern, nearly white in the middle, in a wide faint glow of its own colour. */
export const GLOWING = `{
  float d = 2.0 * length(gl_PointCoord - 0.5);
  float core = 1.0 - smoothstep(0.06, 0.22, d);
  float halo = pow(max(0.0, 1.0 - d), 2.6);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.1) * max(diffuseColor.r, diffuseColor.g), 0.55 * core);
  diffuseColor.a *= min(1.0, core + 0.3 * halo);
}`
