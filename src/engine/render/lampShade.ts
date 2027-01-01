import type { WebGLProgramParametersWithUniforms } from 'three'
import type { SceneUniforms } from './SceneUniforms'
import { LAMP_UNIFORMS, lampsOver } from './surfaceWeather'

/**
 * The island's lamps on what takes none of `surfaceWeather.ts`: people and animals (snow and rain on them: `wornWeather.ts`), what they hold, the grass and the flowers.
 * Out of doors a lamp is not a light of the scene but a few numbers the materials read, and only the ground and the
 * things standing on it (`withWeather`) used to: the lawn under a lantern was bright, every blade on it black, and
 * whoever stood there a dark figure.
 *
 * `pixel`: by the surface's own normal. `vertex`: for thin things in great numbers, once a vertex and as the ground
 * under them is lit (looking up), so that a blade is as bright as the lawn it stands in; costs the picture nothing.
 * `skin`: by the pixel, and adds up for the material what falls on its edge (`lampsEdge`, by `skinLampSide`) and all the
 * light of the lamps here (`lampsFull`) and the way to them (`lampsOutdoors`): only for one that declares them (`skinSurface.ts`).
 */
export type LampShade = 'pixel' | 'vertex' | 'skin'

/**
 * A copy of a material out in the weather (`weathered`) has this in its shader too, after the weather's own: what is
 * declared already is not declared again, and the lamps are not added twice.
 */
const DECLS = `
#ifndef LAMPS_DECLARED
#define LAMPS_ALONE
${LAMP_UNIFORMS}
uniform float uWeatherOn;
#endif
`

const lit = (color: string) => `reflectedLight.directDiffuse += diffuseColor.rgb * ${color} * (lampFade * lampFace);`
const pixel = (each: (color: string) => string) => `
#ifdef LAMPS_ALONE
if (uWeatherOn > 0.5) ${lampsOver('vGIWorld', 'inverseTransformDirection(normal, viewMatrix)', each)}
#endif
`
const PIXEL = pixel(lit)
const SKIN = pixel(
  (color) => `${lit(color)}
        lampsFull += ${color} * lampFade;
        if (uRimLamp > 0.0) lampsEdge += ${color} * (lampFade * skinLampSide(dot(lampN, lampL)));
        if (uRimLamp > 0.0) lampsOutdoors += lampL * (${color}.g * lampFade);`,
)

const VERTEX = `
vLampShade = vec3(0.0);
if (uWeatherOn > 0.5) ${lampsOver('vGIWorld', 'vec3(0.0, 1.0, 0.0)', (color) => `vLampShade += ${color} * (lampFade * lampFace);`)}
`

/** The lamps of a `pixel` material, once they are in its shader, as those of a `skin` one. */
export const skinLamps = (fragment: string): string => fragment.replace(PIXEL, () => SKIN)

/** Add the lamps to a lit shader that has the place in the world (`vGIWorld`). One that reads the lamps by itself (the ground) stays as it is. */
export function withLamps(uniforms: SceneUniforms, shader: WebGLProgramParametersWithUniforms, shade: LampShade): void {
  if (shader.fragmentShader.includes('uLampCount')) return
  Object.assign(shader.uniforms, uniforms.weather)
  if (shade !== 'vertex') {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + DECLS)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + (shade === 'skin' ? SKIN : PIXEL))
    return
  }
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vLampShade;\n' + DECLS)
    // (what `project_vertex` is followed by first works the place in the world out)
    .replace('vGIWorld = (modelMatrix * giw).xyz;\n}', '$&\n' + VERTEX)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vLampShade;')
    .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse += diffuseColor.rgb * vLampShade;')
}
