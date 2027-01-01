/**
 * What a skinned character has put on (a scarf: a model of its own, on a bone): out in the same weather as its wearer and
 * lit at the edge as they are. The thing's own material, with the wearer's snow and water in it.
 */
import type { Material, Vector2 } from 'three'
import { skinLamps } from './lampShade'
import type { SceneUniforms } from './SceneUniforms'
import { SKIN_LAMPS, SKIN_LIGHT_GLSL } from './skinLight'
import { THING_WORN, WORN_GLSL } from './wornShader'

/** After its own edge (the sky's, the nap's): the sun's and the lamps', held down as a character's is. */
const EDGE = /* glsl */ `
  {
    const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
    float ndv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
    float full = dot(sunFull, LUMA);
    float reached = full > 0.0001 ? clamp(dot(sunCol, LUMA) / full, 0.0, 1.0) : 1.0;
    vec3 rim = diffuseColor.rgb * (sunFull * (skinSunRim(ndv, dot(normal, sunDir), reached) * uRimSun) + lampsEdge * (skinRimOf(ndv) * uRimLamp));
    float lit = skinFullLight(dot(diffuseColor.rgb * (sunFull * RECIPROCAL_PI + lampsFull), LUMA), dot(reflectedLight.indirectDiffuse, LUMA), uFill, 1.0);
    outgoingLight += rim * skinEdgeKept(dot(outgoingLight, LUMA), dot(rim, LUMA), lit);
  }
`

/** A material for this one wearer (free it with them): `base` stays as it is, for whoever else has such a thing. `worn`: how much snow and water is on them. */
export function wornThing(uniforms: SceneUniforms, base: Material, worn: { value: Vector2 }): Material {
  const m = base.clone()
  // (three does not copy them for every kind of material)
  if (base.defines) m.defines = { ...base.defines }
  m.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer)
    // (a thing of the `characterMaterial` kind knows its sun, and has the knobs of its edge)
    const edged = shader.fragmentShader.includes('vec3 sunFull')
    Object.assign(shader.uniforms, { uWorn: worn, uThingSnowColor: uniforms.weather.uThingSnowColor }, edged && uniforms.plush)
    shader.vertexShader =
      'varying vec3 vWornAt;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWornAt = position * length(modelMatrix[0].xyz);')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `varying vec3 vWornAt;\n${WORN_GLSL}${edged ? `uniform float uFill, uRimSun, uRimLamp;\n${SKIN_LIGHT_GLSL}` : ''}\nvoid main() {`,
      )
      // (after its own relief, before the lights)
      .replace('#include <emissivemap_fragment>', THING_WORN + '#include <emissivemap_fragment>')
    if (!edged) return
    shader.fragmentShader = skinLamps(shader.fragmentShader)
      .replace('#include <lights_fragment_end>', SKIN_LAMPS + '#include <lights_fragment_end>')
      .replace('#include <opaque_fragment>', EDGE + '#include <opaque_fragment>')
  }
  m.customProgramCacheKey = () => base.customProgramCacheKey() + '|worn'
  return m
}
