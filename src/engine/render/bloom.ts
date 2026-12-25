/** The glow round what is bright, laid on the picture before tone mapping. */
import { BloomEffect } from 'postprocessing'

/**
 * As the library's `screen` up to 1. Over 1, where the HDR picture goes, that one takes away more than it adds: the
 * middle of a bright thing (the sun, a lamp, a glint) came out darker than its rim, with a contour round it.
 */
const BLEND = `vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=dst.rgb+src.rgb*(1.0-min(dst.rgb,1.0));return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}`

export function hdrBloom(threshold: number, intensity: number): BloomEffect {
  const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: threshold, intensity })
  bloom.blendMode.getShaderCode = () => BLEND
  return bloom
}
