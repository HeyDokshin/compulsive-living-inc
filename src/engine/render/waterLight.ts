import type { Material } from 'three'
import { noiseUniforms, NOISE_TEXTURE_GLSL } from './ground/noise'

// Terrain, surface and swimmers must read the same live controls.
export const waterLightUniforms = {
  uCaustics: { value: 0.6 },
  uCausticScale: { value: 0.8 },
  uCausticFade: { value: 0.8 },
  uIce: { value: 0 },
  uRain: { value: 0 },
  uStars: { value: 0 },
}

export const CAUSTIC_GLSL = `
/** Bright lines the waves focus on the bed: the ridges of two drifting, warped noises. */
float caustic(vec2 p, float t) {
  vec2 q = p + vec2(tNoise(p * 0.7 + t * 0.21), tNoise(p * 0.7 - t * 0.17 + 5.3)) * 1.6;
  float a = 1.0 - abs(tNoise(q * 1.9 + t * 0.13) * 2.0 - 1.0);
  float b = 1.0 - abs(tNoise(q * 2.7 - t * 0.11 + 9.1) * 2.0 - 1.0);
  return pow(a, 7.0) + pow(b, 9.0) * 0.7;
}
`

export type WaterEffect = { depth: { value: number } } | 'bedShade' | 'wake'

export function applyWaterLight(shader: Parameters<Material['onBeforeCompile']>[0], effect: WaterEffect) {
  Object.assign(shader.uniforms, waterLightUniforms)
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
  Object.assign(shader.uniforms, noiseUniforms, { fishDepth: effect.depth })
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
    uniform float fishDepth,uTime,uCaustics,uCausticScale,uCausticFade;
    ${NOISE_TEXTURE_GLSL}
    ${CAUSTIC_GLSL}
  ` +
    shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
    float sunThrough = uCaustics*(1.-uIce)*(1.-uStars)*(1.-.72*clamp(uRain,0.,1.));
    if(fishDepth>0. && sunThrough>0. && vWaterBack.z>.2){
      float focused=caustic(vWaterBack.xy*uCausticScale,uTime);
      outgoingLight += reflectedLight.directDiffuse * focused * smoothstep(.2,.8,vWaterBack.z)
          * sunThrough * exp(-uCausticFade*fishDepth) * .95;
    }
    #include <opaque_fragment>`,
    )
}
