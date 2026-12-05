import { Uniform, Vector3 } from 'three'
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing'

/**
 * Aerial perspective: what lies beyond the focus fades towards the horizon's colour, the farther the
 * more, so the far bank and the hills behind it read as distant air. The sky itself (nothing drawn,
 * depth 1) is left alone. Runs on the HDR picture, before bloom and tone mapping.
 */
const FRAG = `
uniform vec3 hazeColor;
uniform float amount;
uniform float start;
uniform float range;
uniform float focusZ;
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  if (depth >= 1.0) { outputColor = inputColor; return; }
  float d = -getViewZ(depth) - focusZ - start;
  float k = amount * (1.0 - exp(-max(d, 0.0) / range));
  outputColor = vec4(mix(inputColor.rgb, hazeColor, k), inputColor.a);
}
`

export class HazeEffect extends Effect {
  constructor() {
    super('HazeEffect', FRAG, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, Uniform>([
        ['hazeColor', new Uniform(new Vector3(0.7, 0.8, 0.9))],
        ['amount', new Uniform(0.3)],
        ['start', new Uniform(4)],
        ['range', new Uniform(40)],
        ['focusZ', new Uniform(0)],
      ]),
    })
  }

  /** Haze settings: how thick at most (0…1), from how far beyond the focus (blocks), over how deep. */
  set(amount: number, start: number, range: number): void {
    this.uniforms.get('amount')!.value = amount
    this.uniforms.get('start')!.value = start
    this.uniforms.get('range')!.value = range
  }

  /** The colour of the air (linear radiance, the horizon's). */
  setColor(r: number, g: number, b: number): void {
    ;(this.uniforms.get('hazeColor')!.value as Vector3).set(r, g, b)
  }

  /** Distance of the focus from the camera along its view (view-space −z). */
  setFocusDepth(z: number): void {
    this.uniforms.get('focusZ')!.value = z
  }
}
