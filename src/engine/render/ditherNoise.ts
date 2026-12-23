import { DataTexture, NearestFilter, RedFormat, RepeatWrapping, SRGBColorSpace, Uniform, UnsignedByteType, Vector2, type Texture } from 'three'
import { Effect } from 'postprocessing'
import { blueNoise } from './blueNoise'

const made = new Map<number, DataTexture>()

/** The square of blue noise as a texture that tiles, one for each size asked for (made once: it takes a moment). */
export function blueNoiseTexture(size: number): DataTexture {
  let tex = made.get(size)
  if (!tex) {
    tex = new DataTexture(blueNoise(size), size, size, RedFormat, UnsignedByteType)
    tex.wrapS = tex.wrapT = RepeatWrapping
    tex.minFilter = tex.magFilter = NearestFilter
    tex.needsUpdate = true
    made.set(size, tex)
  }
  return tex
}

/**
 * What a fade through a screen of holes (the change of a tree's level of detail) is cut by: blue noise when
 * `uFadeNoiseSize` is not zero, else the plain pattern. Shared by every material that fades so.
 */
export const fadeNoise: { uFadeNoise: { value: Texture | null }; uFadeNoiseSize: { value: number } } = {
  uFadeNoise: { value: null },
  uFadeNoiseSize: { value: 0 },
}

export function setFadeNoise(on: boolean, size = 0): void {
  fadeNoise.uFadeNoise.value = on ? blueNoiseTexture(size) : null
  fadeNoise.uFadeNoiseSize.value = on ? size : 0
}

/**
 * The last step before the picture becomes 8 bits a channel: a grain of at most `amount` steps of those 8 bits,
 * by blue noise, so a slow gradient (fog, the sky at dusk, a vignette) breaks into grain too fine to see
 * instead of bands. The grain is laid in display values, after the tone curve, and does not move from frame to
 * frame: nothing shimmers, and two pictures of the same view are the same.
 */
export class DitherEffect extends Effect {
  private size: number

  constructor(size: number, amount: number) {
    super(
      'DitherEffect',
      /* glsl */ `
      uniform sampler2D uNoise;
      uniform vec2 uCells;
      uniform float uAmount;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        float n = texture2D(uNoise, uv * uCells).r * 2.0 - 1.0;
        // even noise into noise that is mostly small (triangular): the grain's strength then does not depend on the tone under it
        n = sign(n) * (1.0 - sqrt(1.0 - abs(n)));
        outputColor = vec4(inputColor.rgb + n * uAmount / 255.0, inputColor.a);
      }`,
      {
        uniforms: new Map<string, Uniform>([
          ['uNoise', new Uniform(blueNoiseTexture(size))],
          ['uCells', new Uniform(new Vector2(1, 1))],
          ['uAmount', new Uniform(amount)],
        ]),
      },
    )
    this.size = size
    this.inputColorSpace = SRGBColorSpace
  }

  set amount(steps: number) {
    this.uniforms.get('uAmount')!.value = steps
  }

  /** One cell of noise a pixel: the picture is `width` × `height` pixels. */
  override setSize(width: number, height: number): void {
    ;(this.uniforms.get('uCells')!.value as Vector2).set(width / this.size, height / this.size)
  }
}
