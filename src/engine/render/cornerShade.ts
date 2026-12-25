/**
 * The corners' shade (ambient occlusion) is worked out from the picture's depth: it takes a blade of grass leaning over
 * for a ceiling and blackens what is under it. So what is opaque may say in its alpha how much of that shade it takes
 * (1, as every opaque thing writes: all of it), and the pass that lays the shade on reads it and leaves the alpha at 1.
 */
import {
  AddEquation,
  ConstantAlphaFactor,
  CustomBlending,
  NormalBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ReverseSubtractEquation,
  SrcAlphaFactor,
  type Material,
  type ShaderMaterial,
} from 'three'
import type { N8AOPostPass } from 'n8ao'

const FOGGED = 'finalAo = mix(finalAo, 1.0, fogFactor);'
const SHARE = `${FOGGED}
        finalAo = mix(1.0, finalAo, clamp(sceneTexel.a, 0.0, 1.0));
        sceneTexel.a = 1.0;`

/** The composite's shader with that share in it. */
export function withShare(fragmentShader: string): string {
  if (!fragmentShader.includes(FOGGED)) throw new Error('n8ao: its composite has changed, the share of the corners’ shade has no place in it')
  return fragmentShader.replace(FOGGED, SHARE)
}

/** Every frame before the pass (it makes its composite anew when its settings change). */
export function readShare(ao: N8AOPostPass): void {
  const { material } = (ao as unknown as { effectCompositerQuad: { material: ShaderMaterial } }).effectCompositerQuad
  if (material.userData.share) return
  material.userData.share = true
  material.fragmentShader = withShare(material.fragmentShader)
  material.needsUpdate = true
}

/**
 * Water drawn over its bed: the pass knows only the bed's depth and would lay the shade of its corners over the water.
 * So the water takes from the share under it as it covers it: × `hides` its opacity (colours blend as ever). Only while
 * the pass reads the share (`read`) — nobody else puts the picture's alpha back to 1.
 */
export function hideShade(water: Material, read: boolean, hides: number): void {
  if (!read || hides <= 0) {
    water.blending = NormalBlending
    return
  }
  water.blending = CustomBlending
  water.blendEquation = AddEquation
  water.blendSrc = SrcAlphaFactor
  water.blendDst = OneMinusSrcAlphaFactor
  water.blendEquationAlpha = ReverseSubtractEquation
  water.blendSrcAlpha = ConstantAlphaFactor
  water.blendDstAlpha = OneFactor
  water.blendAlpha = hides
}
