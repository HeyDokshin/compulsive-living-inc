import type { Material } from 'three'
import { useLodMesh } from './lod'

export interface LodState {
  far: boolean
  blend: number
  frame: number
}

/** Resume off-screen objects at their current LOD. In view, even a reversal continues from
 * the last displayed weight. A camera cut shouldn't replay a whole forest's transitions. */
export function advanceLod(state: LodState | undefined, dist: number, threshold: number, frame: number, dt: number, duration: number): LodState {
  const fresh = !state || state.frame !== frame - 1
  const far = useLodMesh(dist, threshold, fresh ? undefined : state.far)
  const target = Number(far)
  if (!state) return { far, blend: target, frame }
  if (fresh || duration <= 0 || threshold <= 0 || Math.abs(dist - threshold) > 4) state.blend = target
  else {
    const step = Math.max(0, dt) / duration
    state.blend = far ? Math.min(1, state.blend + step) : Math.max(0, state.blend - step)
  }
  state.frame = frame
  state.far = far
  return state
}

// Identical sample in both opaque passes, independent of frame time and surface depth.
// Evaluate after lighting, so masked neighbours still participate in normal derivatives.
export const LOD_MASK = `
  float lodSample = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056,0.00583715))));
  if ((lodSample < vLod.x) != (vLod.y > 0.5)) discard;
`

export function transitionMaterial(base: Material): Material {
  const m = base.clone()
  m.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer)
    shader.vertexShader =
      'flat varying vec2 vLod;\n' +
      shader.vertexShader.replace(
        '#include <color_vertex>',
        `
     vLod = instanceColor.rg;
     // Textured trees have no vertex colours. The fragment stage still reads vColor.
     vColor = vec4(1.0);
     #undef USE_INSTANCING_COLOR
     #include <color_vertex>
     #define USE_INSTANCING_COLOR
   `,
      )
    shader.fragmentShader = 'flat varying vec2 vLod;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', LOD_MASK + '\n#include <opaque_fragment>')
  }
  m.customProgramCacheKey = () => base.customProgramCacheKey() + '|lod-transition'
  return m
}
