/**
 * Edges smoothed as they are seen. The SMAA pass looks for them in the picture before the tone curve, in linear
 * light, with a threshold made for display values: there a dark trunk on dark grass differs by a few hundredths
 * and no edge was found at all in shade, at dusk and at night. The neighbours are compared on a curve near the
 * display's instead.
 */
import { SMAAEffect, type SMAAPreset } from 'postprocessing'

/** How the scan reads a pixel in the library's shader. */
const TAP = /texture2D\(inputBuffer,(\w+)\)\.rgb/g

/** The edge scan reading display-like values; null if the library's shader no longer has the expected shape. */
export function withShownEdges(fragment: string): string | null {
  if (!fragment.match(TAP) || !fragment.includes('void main(){')) return null
  return fragment
    .replace(TAP, 'shown(texture2D(inputBuffer,$1).rgb)')
    .replace('void main(){', 'vec3 shown(vec3 c){return sqrt(clamp(c,0.0,1.0));}\nvoid main(){')
}

export function smaa(preset: SMAAPreset): SMAAEffect {
  const effect = new SMAAEffect({ preset })
  const material = effect.edgeDetectionMaterial
  material.fragmentShader = withShownEdges(material.fragmentShader) ?? material.fragmentShader
  return effect
}
