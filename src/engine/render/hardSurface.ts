import { Float32BufferAttribute, Uint8BufferAttribute, type BufferGeometry, type Material } from 'three'
import { NOISE_TEXTURE_GLSL } from './ground/noise'
import { HARD_GLOSS_GLSL, HARD_SURFACE_GLSL } from './hardSurfaceGlsl'
import { SHEEN_GLSL } from './sheen'
import type { GeometryData } from '../models/voxelModel'
import type { SceneUniforms } from './SceneUniforms'

/** Tag a thing's corners with their surface and where they were in the model, in sixteenths of a block (`scale`: blocks to a voxel). */
export function setHardSurfaceAttributes(
  geometry: BufferGeometry,
  kinds: ArrayLike<number>,
  scale: number,
  data: Pick<GeometryData, 'seam' | 'own'> = {},
): void {
  geometry.setAttribute('hardSurface', new Uint8BufferAttribute(Array.from(kinds), 1))
  const at = data.own?.at ?? geometry.getAttribute('position').array
  const own = new Float32Array(at.length)
  for (let i = 0; i < own.length; i++) own[i] = at[i]! * scale * 16
  // (a batch of still things turns position and normal into the world's: these stay as they were)
  geometry.setAttribute('surfacePosition', new Float32BufferAttribute(own, 3))
  geometry.setAttribute('surfaceNormal', data.own ? new Float32BufferAttribute(data.own.normal, 3) : geometry.getAttribute('normal'))
  if (data.seam)
    geometry.setAttribute(
      'seam',
      new Uint8BufferAttribute(
        Array.from(data.seam, (v) => v * 255),
        data.seam.length / kinds.length,
        true,
      ),
    )
}

/** The relief of a surface is worked out along one line, towards the light: the sun, and so much of the sky overhead. */
const RELIEF_SKY = 0.5

/** A fire is its own light, whatever falls on it. */
const FIRE_LIGHT = `#include <emissivemap_fragment>
        if (vHardSurface > 21.5) {
          totalEmissiveRadiance += diffuseColor.rgb * 1.1;
          diffuseColor.rgb *= 0.3;
        }`

/** The light on what is polished, painted or waxed (`gloss`: how much, see sheen.ts): the sun in it, and the sky and the ground at a glancing eye. */
export const glossLight = (gloss: string) => `#include <lights_fragment_end>
        {
          float surfaceGloss = ${gloss};
          #ifdef THING_SNOW
            surfaceGloss *= 1.0 - THING_SNOW;
          #endif
          vec3 glossEye = normalize(vViewPosition);
          float glossRim = pow(1.0 - clamp(dot(normal, glossEye), 0.0, 1.0), 4.0);
          #if NUM_DIR_LIGHTS > 0
            reflectedLight.directDiffuse += directLight.color
              * (0.6 * sheenHighlight(surfaceGloss, dot(normal, normalize(directLight.direction + glossEye)), dot(normal, directLight.direction)));
          #endif
          #if NUM_HEMI_LIGHTS > 0
            float glossUp = dot(reflect(-glossEye, normal), hemisphereLights[0].direction);
            reflectedLight.indirectDiffuse += mix(hemisphereLights[0].groundColor, hemisphereLights[0].skyColor, smoothstep(-0.25, 0.4, glossUp))
              * (RECIPROCAL_PI * surfaceGloss * (0.05 * surfaceGloss + 0.42 * glossRim));
          #endif
        }`

/**
 * Add what a thing is made of. On plain voxel faces (`blocks`) the outer edges are told by `rimDistance` (microBevel.ts);
 * on `soft` ones by the rounding itself, and `seam` says where two pieces meet flush. A `made` thing (models/made.ts)
 * says in `seam` how worn an edge is as well, and its surfaces shine each in its own way.
 */
export function withHardSurface<T extends Material>(uniforms: SceneUniforms, material: T, shape: 'blocks' | 'soft' | 'made'): T {
  const soft = shape !== 'blocks'
  const made = shape === 'made'
  const prepare = material.onBeforeCompile.bind(material)
  const key = material.customProgramCacheKey.bind(material)
  material.onBeforeCompile = (shader, renderer) => {
    prepare(shader, renderer)
    Object.assign(shader.uniforms, uniforms.noise)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float hardSurface; attribute vec3 surfacePosition, surfaceNormal;
        flat varying float vHardSurface; varying vec3 vSurfacePos, vSurfaceNormal;
        ${soft ? `attribute ${made ? 'vec2' : 'float'} seam; varying ${made ? 'vec2' : 'float'} vSeam;` : ''}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSurfacePos = surfacePosition; vSurfaceNormal = surfaceNormal; vHardSurface = hardSurface;
        ${soft ? 'vSeam = seam;' : ''}`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        flat varying float vHardSurface; varying vec3 vSurfacePos, vSurfaceNormal;
        ${soft ? `varying ${made ? 'vec2' : 'float'} vSeam;` : ''}
        ${NOISE_TEXTURE_GLSL}
        ${HARD_SURFACE_GLSL}
        ${made ? SHEEN_GLSL + HARD_GLOSS_GLSL : ''}
        // the thing without the relief of what it is made of: snow lies on that (surfaceWeather.ts)
        vec3 surfaceBare;
        #define SNOW_LIES_ON surfaceBare
        #define RELIEF_SKY ${RELIEF_SKY.toFixed(2)}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 surfaceDx = dFdx(vSurfacePos), surfaceDy = dFdy(vSurfacePos);
        float surfacePx = max(length(surfaceDx), length(surfaceDy));
        vec3 surfaceN = normalize(vSurfaceNormal);
        ${
          soft
            ? `float surfaceEdge = 1.0 - smoothstep(0.75, 0.99, max(abs(surfaceN.x), max(abs(surfaceN.y), abs(surfaceN.z))));
        ${made ? 'if (vSeam.y < 0.75) surfaceEdge = vSeam.y * 2.0;' : ''}
        float surfaceSeam = ${made ? 'vSeam.x' : 'vSeam'};
        vec2 surfaceSeamD = vec2(dFdx(surfaceSeam), dFdy(surfaceSeam));`
            : `float surfaceEdge = 1.0 - smoothstep(0.03, 0.4, min(min(vRimDistance.x, vRimDistance.y), min(vRimDistance.z, vRimDistance.w)));
        float surfaceSeam = 0.0;
        vec2 surfaceSeamD = vec2(0.0);`
        }
        // here, then a pixel nearer to the light: how its height changes that way is what the light shows of it (worked
        // out, not taken from the neighbours: those come in squares of four). One call in a loop: two of them would be the whole
        // of every surface twice
        vec2 surfaceHere = vec2(0.0);
        float surfaceBareness = 0.0, surfaceSlope = 0.0;
        vec3 surfaceLit = vec3(0.0), surfaceStep = vec3(0.0);
        float surfaceStepSeam = 0.0;
        int surfaceLooks = vHardSurface < 0.5 ? 0 : 1;
        if (vHardSurface > 0.5 && surfacePx < 0.6) {
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          #ifdef FLAT_SHADED
            vec3 faceN = normalize(cross(sx, sy));
          #else
            vec3 faceN = normalize(vNormal);
          #endif
          vec3 rx = cross(sy, faceN), ry = cross(faceN, sx);
          float det = dot(sx, rx);
          vec3 toLight = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz * RELIEF_SKY;
          #if NUM_DIR_LIGHTS > 0
            toLight += directionalLights[0].direction;
          #endif
          toLight -= faceN * dot(toLight, faceN);
          float along = length(toLight);
          if (abs(det) > 1e-10 && along > 0.01) {
            surfaceLit = toLight / along;
            vec2 over = vec2(dot(surfaceLit, rx), dot(surfaceLit, ry)) * (max(length(sx), length(sy)) / det);
            surfaceStep = surfaceDx * over.x + surfaceDy * over.y;
            surfaceStepSeam = dot(surfaceSeamD, over);
            surfaceLooks = 2;
          }
        }
        for (int look = 0; look < surfaceLooks; look++) {
          hardTone = look == 0;
          vec2 found = hardSurfaceDetail(look == 0 ? vSurfacePos : vSurfacePos + surfaceStep, surfaceN, vHardSurface, surfaceEdge, look == 0 ? surfaceSeam : surfaceSeam + surfaceStepSeam, surfacePx);
          if (look == 0) { surfaceHere = found; surfaceBareness = hardBare; }
          else surfaceSlope = (found.y - surfaceHere.y) / max(surfacePx, 1e-5); // (a face of one point has no pixel size: 0 / 0 blackens the picture)
        }
        ${made ? 'diffuseColor.rgb = mix(diffuseColor.rgb, WORN_THROUGH(vHardSurface), surfaceBareness);' : ''}
        diffuseColor.rgb *= max(0.0, 1.0 + surfaceHere.x);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `surfaceBare = normal;
        // its relief in the light
        if (surfaceLooks == 2) normal = normalize(normal - surfaceLit * (surfaceSlope * (1.0 - smoothstep(0.35, 0.6, surfacePx))));
        ${made ? FIRE_LIGHT : '#include <emissivemap_fragment>'}`,
      )
      .replace('#include <lights_fragment_end>', made ? glossLight('hardGloss(vHardSurface)') : '#include <lights_fragment_end>')
  }
  material.customProgramCacheKey = () => `${key()}|hard-surface:${shape}`
  return material
}
