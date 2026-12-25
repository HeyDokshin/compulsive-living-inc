import { type Material, Vector4 } from 'three'
import { fadeNoise } from './ditherNoise'
import { useLodMesh } from './lod'

export interface LodState {
  far: boolean
  blend: number
  frame: number
  /** How many of its crown's single leaves are out (0…1). */
  leaves: number
}

/** Resume off-screen objects at their current LOD. In view, even a reversal continues from
 * the last displayed weight. A camera cut shouldn't replay a whole forest's transitions. */
export function advanceLod(state: LodState | undefined, dist: number, threshold: number, frame: number, dt: number, duration: number): LodState {
  const fresh = !state || state.frame !== frame - 1
  const far = useLodMesh(dist, threshold, fresh ? undefined : state.far)
  const target = Number(far)
  if (!state) return { far, blend: target, frame, leaves: -1 }
  if (fresh || duration <= 0 || threshold <= 0 || Math.abs(dist - threshold) > 4) state.blend = target
  else {
    const step = Math.max(0, dt) / duration
    state.blend = far ? Math.min(1, state.blend + step) : Math.max(0, state.blend - step)
  }
  if (fresh) state.leaves = -1
  state.frame = frame
  state.far = far
  return state
}

/** A crown keeps its single leaves till it is this share farther off than where it got them, so that they don't come and go at the line. */
const LEAVES_STAY = 1.08

/**
 * The single leaves of a crown as it comes within `reach` of the view (0: none are shown now), after `advanceLod`: they
 * come out one after another in `duration` seconds and are all out then, wherever the camera stops. What has just
 * come into the picture has them already.
 */
export function advanceLeaves(state: LodState, dist: number, reach: number, dt: number, duration: number): number {
  const was = state.leaves
  const target = dist < reach * (was > 0.5 ? LEAVES_STAY : 1) ? 1 : 0
  const step = was < 0 || duration <= 0 ? 1 : Math.max(0, dt) / duration
  return (state.leaves = target ? Math.min(1, Math.max(0, was) + step) : Math.max(0, was - step))
}

/** `lodSample` (0…1): when this point of the picture goes, as a thing goes out of it bit by bit. */
export const LOD_SAMPLE = `
  float lodSample = uFadeNoiseSize > 0.0
    ? texture2D(uFadeNoise, floor(gl_FragCoord.xy) / uFadeNoiseSize + 0.5 / uFadeNoiseSize).r * (255.0 / 256.0)
    : fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056,0.00583715))));
`

// Identical sample in both opaque passes, independent of frame time and surface depth.
// Evaluate after lighting, so masked neighbours still participate in normal derivatives.
// Blue noise when there is some (ditherNoise.ts): its holes keep apart, so a half-faded crown reads as a tone,
// not as a weave. The plain pattern otherwise. A level of the noise is below 1, as the plain sample is.
export const LOD_MASK = `${LOD_SAMPLE}
  if ((lodSample < vLod.x) != (vLod.y > 0.5)) discard;
`

/** Where in the picture who is followed is seen (x, y: −1…1), the picture's width by its height, and how many blocks are half its height. */
export const sightWindow = { value: new Vector4(0, 0, 1, 1) }

/** How much of a crown goes at a place in the picture (0…1): it opens round who is followed, softly, and stands whole further out. */
export const SIGHT_GLSL = `
uniform vec4 uSight;
float sightOpen(vec4 seen) {
  return 1.0 - smoothstep(0.85, 1.9, length((seen.xy / seen.w - uSight.xy) * vec2(uSight.z, 1.0) * uSight.w));
}
`

// (`vLod.x`: how far the crown is open)
const WINDOW_MASK = `${LOD_SAMPLE}
  if (lodSample < vLod.x * sightOpen(vSight)) discard;
`

/** The look with holes: half-way to another copy, or (`window`) opened round who is followed. */
export function transitionMaterial(base: Material, window = false): Material {
  const m = base.clone()
  m.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer)
    Object.assign(shader.uniforms, fadeNoise)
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
    if (window) {
      Object.assign(shader.uniforms, { uSight: sightWindow })
      shader.vertexShader =
        '#define SIGHT_WINDOW\nvarying vec4 vSight;\n' + shader.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\nvSight = gl_Position;')
    }
    shader.fragmentShader =
      (window ? 'varying vec4 vSight;\n' + SIGHT_GLSL : '') +
      'flat varying vec2 vLod;\nuniform sampler2D uFadeNoise;\nuniform float uFadeNoiseSize;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', (window ? WINDOW_MASK : LOD_MASK) + '\n#include <opaque_fragment>')
  }
  m.customProgramCacheKey = () => base.customProgramCacheKey() + (window ? '|sight-window' : '|lod-transition')
  return m
}
