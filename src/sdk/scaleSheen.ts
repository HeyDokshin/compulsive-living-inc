import type { PluginApi } from '../engine/plugins/PluginApi'
type Three = PluginApi['render']['three']
type Material = InstanceType<Three['Material']>

// Body, belly, spots and the two voxel scale tones in the stock fish palettes.
// Fin, gill, eye, pupil and eye-white entries are deliberately absent.
const scaleKeys = ['b', 'w', 'd', 'h', 's', 'C', 'D'] as const
const unscaled = new Set(['octopus', 'squid', 'ray', 'river_lamprey', 'pufferfish', 'seahorse', 'eel', 'ocean_sunfish'])

export function scaleColors(id: string, palette: Record<string, string>) {
  if (unscaled.has(id.split(':').at(-1) ?? '')) return []
  const eyes = new Set(['e', 'A', 'B'].map((key) => palette[key]?.toLowerCase()).filter(Boolean))
  return [...new Set(scaleKeys.map((key) => palette[key]?.toLowerCase()).filter((c): c is string => !!c && !eyes.has(c)))]
}

/** Shared, restrained pearly glint for the swim mesh and the independent catch portrait.
 * The palette mask is evaluated on the unlit vertex color before any lighting or tint.
 * Do not alter the underlying geometry, its normal, or the eye palette. */
export function scaleSheen(T: Three, id: string, palette: Record<string, string>, wet: { value: number }) {
  const colors = scaleColors(id, palette)
  if (!colors.length) return null
  const mask = Array.from({ length: scaleKeys.length }, (_, i) => (i < colors.length ? new T.Color(colors[i]!) : new T.Color(-1, -1, -1)))
  return (shader: Parameters<Material['onBeforeCompile']>[0]) => {
    shader.uniforms.scalePalette = { value: mask }
    shader.uniforms.scaleWet = wet
    shader.vertexShader =
      'uniform vec3 scalePalette[7]; varying float vScaleSkin;\n' +
      shader.vertexShader.replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        vScaleSkin = 0.;
        #ifdef USE_COLOR
          for (int i = 0; i < 7; i++) {
            vec3 delta = color.rgb - scalePalette[i];
            vScaleSkin = max(vScaleSkin, 1. - step(.000002, dot(delta, delta)));
          }
        #endif`,
      )
    shader.fragmentShader =
      'uniform float scaleWet; varying float vScaleSkin;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        // Shallow iridescence: the hue and amount follow the viewing angle,
        // and the underlying diffuse light bounds the reflection of dark markings.
        float scaleFacing = clamp(dot(normalize(vViewPosition), normal), 0., 1.);
        float scaleAngle = pow(1. - scaleFacing, 2.);
        float scaleFlash = 0.;
        #if NUM_DIR_LIGHTS > 0
          vec3 scaleSum = directionalLights[0].direction + normalize(vViewPosition);
          vec3 scaleHalf = scaleSum * inversesqrt(max(dot(scaleSum, scaleSum), 1e-5));
          scaleFlash = pow(max(0., dot(normal, scaleHalf)), 18.);
        #endif
        vec3 scalePearl = mix(vec3(.88,.99,1.), vec3(.96,.86,1.), smoothstep(.12,.82,scaleAngle));
        vec3 scaleLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse * .25;
        outgoingLight += scaleLight * scalePearl * (.11 * scaleAngle + .19 * scaleFlash) * vScaleSkin * scaleWet;
        #include <opaque_fragment>`,
      )
  }
}
