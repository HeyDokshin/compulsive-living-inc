/**
 * What little plants (`plant` on a model) are drawn with: a petal has two sides and lets the light through, and it moves
 * with the wind; a fruit is solid and has a catch of light on it; the earth is crumbs, each lit from its own side.
 */
import { DoubleSide, MeshLambertMaterial, type Material } from 'three'
import { NOISE_TEXTURE_GLSL } from '../render/ground/noise'
import { glossLight } from '../render/hardSurface'
import type { SceneUniforms } from '../render/SceneUniforms'
import { SHEEN_GLSL } from '../render/sheen'
import { stylize } from '../render/style'
import { CRUMB } from './plantMesh'

/** How far one leans in a light breeze (a share of its height). */
const SWAY = 0.1

/** Loose earth, `at` (blocks) in the world: how much lighter or darker, and the slope of its crumbs (x, z). `px`: how much of a block a pixel covers. */
const EARTH_GLSL = `
vec3 looseEarth(vec3 at, float px) {
  vec2 p = at.xz + at.y * vec2(0.71, 0.43);
  vec3 lump = tNoiseGrad(p * 14.0), crumb = tNoiseGrad(p * 37.0 + 7.3), grit = tNoiseGrad(p * 83.0 + 3.1);
  float fine = 1.0 - smoothstep(0.25, 0.8, px * 37.0), finest = 1.0 - smoothstep(0.25, 0.8, px * 83.0);
  float tone = 0.16 * (lump.x - 0.5) + fine * 0.42 * (crumb.x - 0.5) + finest * 0.36 * (grit.x - 0.5);
  // (a straw or a root here and there)
  tone += finest * 0.3 * smoothstep(0.88, 0.96, grit.x);
  return vec3(tone, lump.yz * 0.4 + fine * crumb.yz * 0.75 + finest * grit.yz * 0.6);
}
`

/** Reads what each corner says of itself (attribute `living`, see `PlantGeometry`). */
function withLiving(uniforms: SceneUniforms, material: Material): Material {
  const prepare = material.onBeforeCompile.bind(material)
  const key = material.customProgramCacheKey.bind(material)
  material.onBeforeCompile = (shader, renderer) => {
    prepare(shader, renderer)
    Object.assign(shader.uniforms, uniforms.noise)
    shader.vertexShader =
      'attribute vec3 living;\nvarying vec2 vLiving;\n#define SWAYS living.z\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLiving = living.xy;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vLiving;
        // (no light comes through a fruit or a clod)
        // (snow covers a crumb whole: its bare sides would be a ring of black dots about the heap)
        #define SNOW_LIES_ON (abs(vLiving.y - ${CRUMB.toFixed(2)}) < 0.1 ? (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz : nonPerturbedNormal)
        #define THIN (1.0 - max(smoothstep(0.25, 0.4, vLiving.x), vLiving.y))
        ${NOISE_TEXTURE_GLSL}
        ${SHEEN_GLSL}
        ${EARTH_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 earth = vec3(0.0);
        if (vLiving.y > 0.5) {
          earth = looseEarth(vGIWorld, max(length(dFdx(vGIWorld)), length(dFdy(vGIWorld))));
          diffuseColor.rgb *= 1.0 + earth.x;
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `if (vLiving.y > 0.5) normal = normalize(normal - (viewMatrix * vec4(earth.y, 0.0, earth.z, 0.0)).xyz);
        #include <emissivemap_fragment>`,
      )
      .replace('#include <lights_fragment_end>', glossLight('vLiving.x'))
  }
  material.customProgramCacheKey = () => `${key()}|living`
  return material
}

/** `sways`: the wind bends it. */
export const createPlantMaterial = (uniforms: SceneUniforms, sways: boolean): Material =>
  withLiving(uniforms, stylize(uniforms, new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), { sway: sways ? SWAY : 0, thin: true }))
