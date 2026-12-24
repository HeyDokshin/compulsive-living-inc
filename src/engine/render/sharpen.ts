/**
 * The picture sharpened when it is drawn with fewer pixels than the screen has (the budget of pixels on a big
 * dense screen, dynamic resolution): the browser stretches it, and fine things close up (leaves, fur, the weave
 * of a sweater) go soft. Contrast-adaptive: a pixel is pushed away from its four neighbours by as much as the
 * tones round it leave room for, so flat areas and edges that are sharp already are left alone and nothing rings.
 * In display values, before the grain.
 */
import { SRGBColorSpace, Uniform } from 'three'
import { Effect, EffectAttribute } from 'postprocessing'

export class SharpenEffect extends Effect {
  constructor(amount: number) {
    super(
      'SharpenEffect',
      /* glsl */ `
      uniform float uAmount;
      vec3 sharpTap(vec2 uv) { return sRGBTransferOETF(texture2D(inputBuffer, uv)).rgb; }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = inputColor.rgb;
        vec3 n = sharpTap(uv + vec2(0.0, texelSize.y));
        vec3 s = sharpTap(uv - vec2(0.0, texelSize.y));
        vec3 e = sharpTap(uv + vec2(texelSize.x, 0.0));
        vec3 w = sharpTap(uv - vec2(texelSize.x, 0.0));
        vec3 lo = min(c, min(min(n, s), min(e, w)));
        vec3 hi = max(c, max(max(n, s), max(e, w)));
        // how far the tones round the pixel are from black and from white: the room there is to push it
        vec3 room = sqrt(clamp(min(lo, 1.0 - hi) / max(hi, vec3(1e-4)), 0.0, 1.0));
        vec3 k = room * (-0.2 * uAmount);
        outputColor = vec4(clamp((c + (n + s + e + w) * k) / (1.0 + 4.0 * k), 0.0, 1.0), inputColor.a);
      }`,
      { attributes: EffectAttribute.CONVOLUTION, uniforms: new Map<string, Uniform>([['uAmount', new Uniform(amount)]]) },
    )
    // (the pass hands the pixel over in display values and knows what comes out is in them; the neighbours are
    // read off the buffer, which is linear, and brought over by `sharpTap`)
    this.inputColorSpace = SRGBColorSpace
  }

  set amount(v: number) {
    this.uniforms.get('uAmount')!.value = v
  }
}
