import type { SceneUniforms } from './SceneUniforms'
import type { Material } from 'three'
import { NOISE_TEXTURE_GLSL } from './ground/noise'

// Terrain, surface and swimmers must read the same live controls.
export const createWaterLightUniforms = () => ({
  uDaylight: { value: 1 },
  uSwellOffset: { value: new Float32Array(2) },
  uCaustics: { value: 0.6 },
  uCausticScale: { value: 0.8 },
  uCausticFade: { value: 0.8 },
  uIce: { value: 0 },
  uRain: { value: 0 },
  uStars: { value: 0 },
})

// Integrate speed rather than multiplying the entire session time by today's wind.
// Two bounded angles keep the phase precise even after long play sessions.
export function advanceSwell(offset: Float32Array, dt: number, wind: number) {
  const travel = Math.max(0, dt) * (0.72 + 0.56 * Math.max(0, Math.min(1, wind / 1.8)))
  offset[0] = (offset[0]! + travel * 0.96) % (2 * Math.PI)
  offset[1] = (offset[1]! + travel * 0.63) % (2 * Math.PI)
}

// Same solar arc as dayCycle. Clouds can hide the stars even at midnight.
export function waterDaylight(hour: number) {
  const a = Math.min(1, Math.max(0, Math.sin(((hour - 6) * Math.PI) / 12) * 3))
  return a * a * (3 - 2 * a)
}

export const SWELL_GLSL = `
uniform vec2 uSwellOffset;
const vec2 swellDir = vec2(0.58, 0.81);
const vec2 crossDir = vec2(-0.81, 0.58);
vec2 swellPhase(vec2 worldXZ) {
  return vec2(dot(worldXZ, swellDir), dot(worldXZ, crossDir)) * vec2(0.82, 0.59) - uSwellOffset;
}
vec2 swellSlope(vec2 phase) {
  return swellDir * (0.82 * cos(phase.x + 0.48 * sin(phase.y))) + crossDir * (0.59 * cos(phase.y));
}
`

export const CAUSTIC_GLSL = `
${SWELL_GLSL}
uniform float uDaylight;
float causticSun() {
  return uDaylight*uCaustics*(1.-uIce)*(1.-.72*clamp(uRain,0.,1.));
}
vec2 causticUV(vec2 xz) {
  return (xz+0.11*swellSlope(swellPhase(xz)))*uCausticScale;
}

/** Bright lines the waves focus on the bed: the ridges of two drifting, warped noises. */
float caustic(vec2 p, float t) {
  vec2 q = p + vec2(tNoise(p * 0.7 + t * 0.21), tNoise(p * 0.7 - t * 0.17 + 5.3)) * 1.6;
  float a = 1.0 - abs(tNoise(q * 1.9 + t * 0.13) * 2.0 - 1.0);
  float b = 1.0 - abs(tNoise(q * 2.7 - t * 0.11 + 9.1) * 2.0 - 1.0);
  return pow(a, 7.0) + pow(b, 9.0) * 0.7;
}
`

export type WaterEffect = { depth: { value: number } } | 'bedShade' | 'wake'

export function applyWaterLight(uniforms: SceneUniforms, shader: Parameters<Material['onBeforeCompile']>[0], effect: WaterEffect) {
  Object.assign(shader.uniforms, uniforms.waterLight)
  const weather = `uniform float uIce,uRain,uStars;
`
  if (typeof effect === 'string') {
    // These transparent marks are below the water pass, never on top of foam.
    const fade = effect === 'wake' ? '1.0 - smoothstep(0.,.5,uIce)' : '(1.0-uIce)*(1.0-uStars)'
    shader.fragmentShader =
      weather +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      diffuseColor.a *= (${fade}) * (1.0-.65*clamp(uRain,0.,1.));
      #include <opaque_fragment>`,
      )
    return
  }
  Object.assign(shader.uniforms, uniforms.noise, { fishDepth: effect.depth, uWaterCapture: uniforms.waterOptics.uWaterCapture })
  // Sample after deformation, before the shared curvature projection.
  shader.vertexShader =
    'varying vec3 vWaterBack;\n' +
    shader.vertexShader.replace(
      '#include <project_vertex>',
      `
    vWaterBack = vec3((modelMatrix*vec4(transformed,1.)).xz, transformDirectionByInverseViewMatrix(transformedNormal,viewMatrix).y);
    #include <project_vertex>`,
    )
  shader.fragmentShader =
    weather +
    `
    varying vec3 vWaterBack;
    uniform float fishDepth,uTime,uCaustics,uCausticScale,uCausticFade,uWaterCapture;
    ${NOISE_TEXTURE_GLSL}
    ${CAUSTIC_GLSL}
  ` +
    shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
    float sunThrough = causticSun();
    if(fishDepth>0. && sunThrough>0. && vWaterBack.z>.2){
      float focused=caustic(causticUV(vWaterBack.xy),uTime);
      outgoingLight += reflectedLight.directDiffuse * focused * smoothstep(.2,.8,vWaterBack.z)
          * sunThrough * exp(-uCausticFade*fishDepth) * .95;
    }
    #include <opaque_fragment>`,
    )
}
