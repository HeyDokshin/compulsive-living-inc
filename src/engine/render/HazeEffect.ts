import { Uniform, Vector2, Vector3 } from 'three'
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing'

/**
 * Aerial perspective + soft golden-hour sun shafts: what lies beyond the focus fades towards the
 * horizon's colour, and when the sun is low outdoors, gentle warm light beams drift diagonally
 * across the far air. Runs on the HDR picture, before bloom and tone mapping.
 */
const FRAG = `
uniform vec3 hazeColor;
uniform vec3 sunColor;
uniform vec2 sunDir2D;
uniform float shaftStrength;
uniform float shaftTime;
uniform float amount;
uniform float start;
uniform float range;
uniform float focusZ;
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  if (depth >= 1.0) { outputColor = inputColor; return; }
  float d = -getViewZ(depth) - focusZ - start;
  float k = amount * (1.0 - exp(-max(d, 0.0) / range));
  vec3 col = mix(inputColor.rgb, hazeColor, k);
  if (shaftStrength > 0.001) {
    vec2 dir = normalize(sunDir2D);
    vec2 perp = vec2(-dir.y, dir.x);
    float across = dot(uv - 0.5, perp);
    float along = dot(uv - 0.5, dir);
    // Soft layered atmospheric rays drifting slowly with time
    float w1 = sin(across * 13.0 + shaftTime * 0.14) * 0.5 + 0.5;
    float w2 = sin(across * 23.0 - shaftTime * 0.09 + 1.7) * 0.5 + 0.5;
    float rays = pow(w1 * 0.62 + w2 * 0.38, 2.2);
    // Stronger towards the sun-facing side and over mid/far depth so foreground stays crisp
    float side = smoothstep(-0.65, 0.55, along);
    float depthFade = smoothstep(-4.0, 18.0, -getViewZ(depth) - focusZ);
    float beam = rays * side * (0.28 + 0.72 * depthFade) * shaftStrength;
    col += sunColor * beam;
  }
  outputColor = vec4(col, inputColor.a);
}
`

export class HazeEffect extends Effect {
  constructor() {
    super('HazeEffect', FRAG, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, Uniform>([
        ['hazeColor', new Uniform(new Vector3(0.7, 0.8, 0.9))],
        ['sunColor', new Uniform(new Vector3(1.0, 0.86, 0.62))],
        ['sunDir2D', new Uniform(new Vector2(0.7, 0.7))],
        ['shaftStrength', new Uniform(0)],
        ['shaftTime', new Uniform(0)],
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

  /** Directional sun shafts: linear sun colour, screen-space sun direction, intensity (0 indoors/night), time. */
  setSunShafts(r: number, g: number, b: number, dx: number, dy: number, strength: number, time: number): void {
    ;(this.uniforms.get('sunColor')!.value as Vector3).set(r, g, b)
    ;(this.uniforms.get('sunDir2D')!.value as Vector2).set(dx, dy)
    this.uniforms.get('shaftStrength')!.value = strength
    this.uniforms.get('shaftTime')!.value = time
  }

  /** Distance of the focus from the camera along its view (view-space −z). */
  setFocusDepth(z: number): void {
    this.uniforms.get('focusZ')!.value = z
  }
}
