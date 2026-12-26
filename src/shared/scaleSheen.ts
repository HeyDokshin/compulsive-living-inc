import type { PluginApi } from '../engine/plugins/PluginApi'
type Material = InstanceType<PluginApi['render']['three']['Material']>

/** How a corner of a fish answers the light, by the `gloss` of its colour: wet scales from the first to the second, the lens of an eye past the third. */
export const SHEEN_VERTEX = `vScaleSkin = smoothstep(.2, .6, gloss) * (1. - step(.78, gloss));
        vLens = step(.88, gloss);`
export const SHEEN_VARYINGS = 'varying float vScaleSkin; varying float vLens;\n'

/**
 * A restrained pearly glint on the wet skin of a fish, and the light in the lens of its eye: for the one that swims and for
 * the portrait of a catch. Fins and lips keep dull. It adds light alone: neither shape nor colour is touched.
 */
export function scaleSheen(wet: { value: number }) {
  return (shader: Parameters<Material['onBeforeCompile']>[0]) => {
    shader.uniforms.scaleWet = wet
    shader.vertexShader =
      'attribute float gloss;\n' + SHEEN_VARYINGS + shader.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>\n        ${SHEEN_VERTEX}`)
    shader.fragmentShader =
      'uniform float scaleWet;\n' +
      SHEEN_VARYINGS +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        // Shallow iridescence: the hue and amount follow the viewing angle,
        // and the underlying diffuse light bounds the reflection of dark markings.
        float scaleFacing = clamp(dot(normalize(vViewPosition), normal), 0., 1.);
        float scaleAngle = pow(1. - scaleFacing, 2.);
        float scaleFlash = 0.;
        float lensFlash = 0.;
        #if NUM_DIR_LIGHTS > 0
          vec3 scaleSum = directionalLights[0].direction + normalize(vViewPosition);
          vec3 scaleHalf = scaleSum * inversesqrt(max(dot(scaleSum, scaleSum), 1e-5));
          float scaleTurn = max(0., dot(normal, scaleHalf));
          scaleFlash = pow(scaleTurn, 18.);
          lensFlash = pow(scaleTurn, 70.);
        #endif
        vec3 scalePearl = mix(vec3(.88,.99,1.), vec3(.96,.86,1.), smoothstep(.12,.82,scaleAngle));
        vec3 scaleLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse * .25;
        outgoingLight += scaleLight * scalePearl * (.16 * scaleAngle + .3 * scaleFlash) * vScaleSkin * scaleWet;
        outgoingLight += vec3(.55) * lensFlash * vLens;
        #include <opaque_fragment>`,
      )
  }
}
