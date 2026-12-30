import { Pass } from 'postprocessing'
import { NearestFilter, ShaderMaterial, Uniform, Vector2, WebGLRenderTarget, type Texture, type WebGLRenderer } from 'three'
import { GpuNumber, queriesHang, type NumberFromGpu } from './gpuNumber'
import { GpuPixel } from './gpuPixel'
import { named } from './renderStats'

/** The probe's picture: so many pixels across and up, each the mean of so many taps a side. */
const W = 16
const H = 9
const TAPS = 4
/** The brightness is told in this many bits: over 18 stops of light, steps no eye can tell apart (1/57 of a stop). */
const BITS = 10

const target = (w: number, h: number, name: string) =>
  named(new WebGLRenderTarget(w, h, { depthBuffer: false, stencilBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter }), name)

/**
 * How bright the frame is, for the eye to get used to it (`exposure.ts`): now and then the scene as drawn (linear
 * HDR, before tone mapping) is shrunk to a 16 × 9 picture of the mean log2 luminance under each pixel, encoded in
 * 8 bits (red, then green finer). The mean of that, the middle of the picture counting more than its edges, comes to
 * the page as one number, a few frames later and without ever waiting for the GPU, however far behind it is
 * (`gpuNumber.ts`; in Safari, where that can hang the page, as a pixel: `gpuPixel.ts`). Draws nothing on the screen.
 */
export class LuminanceProbe extends Pass {
  private readonly small = target(W, H, 'exposure.probe')
  /** What the bits, or the whole number, are drawn into. */
  private readonly speck = target(1, 1, 'exposure.bits')
  private readonly number: NumberFromGpu<WebGL2RenderingContext>
  private readonly shrink: ShaderMaterial
  private readonly tell: ShaderMaterial
  private due = 0
  /** Seconds between measurements (or as long as the GPU takes to answer, if that is longer). */
  every = 0.25
  /** How much more the middle of the picture counts than its edges: 0 — all alike, 1 — the edges count for nothing. */
  centre = 0
  /** What a measurement gets: the frame's mean log2 luminance. */
  onRead: ((mean: number) => void) | null = null

  constructor(
    private readonly lo: number,
    private readonly hi: number,
    asPixel = queriesHang(),
  ) {
    super('LuminanceProbe')
    this.needsSwap = false
    this.number = asPixel ? new GpuPixel() : new GpuNumber(BITS)
    this.shrink = new ShaderMaterial({
      uniforms: { map: new Uniform<Texture | null>(null), size: new Uniform(new Vector2(W, H)), range: new Uniform(new Vector2(lo, hi)) },
      vertexShader: /* glsl */ `
        void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        uniform vec2 size;
        uniform vec2 range;
        void main() {
          vec2 cell = floor(gl_FragCoord.xy);
          float sum = 0.0;
          for (int j = 0; j < ${TAPS}; j++)
            for (int i = 0; i < ${TAPS}; i++) {
              vec3 c = texture2D(map, (cell + (vec2(float(i), float(j)) + 0.5) / ${TAPS}.0) / size).rgb;
              sum += log2(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4));
            }
          float v = clamp((sum / ${TAPS * TAPS}.0 - range.x) / (range.y - range.x), 0.0, 1.0) * 255.0;
          gl_FragColor = vec4(floor(v) / 255.0, fract(v), 0.0, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    })
    // the triangle covers the pixel where the bit is set, and is nowhere where it is not (what a fragment throws away
    // is not left to a driver to count or not); a bit below 0 is the whole number, in the pixel's red and green
    this.tell = new ShaderMaterial({
      uniforms: { map: new Uniform(this.small.texture), centre: new Uniform(0), bit: new Uniform(0) },
      vertexShader: /* glsl */ `
        uniform sampler2D map;
        uniform float centre;
        uniform int bit;
        flat varying vec2 bytes;
        void main() {
          float sum = 0.0, weight = 0.0;
          for (int y = 0; y < ${H}; y++)
            for (int x = 0; x < ${W}; x++) {
              vec2 v = texelFetch(map, ivec2(x, y), 0).rg;
              float k = 1.0 - centre * min(1.0, length((vec2(x, y) + 0.5) / vec2(${W}, ${H}) - 0.5) * 2.0);
              sum += (v.r + v.g / 255.0) * k;
              weight += k;
            }
          int level = int(clamp(sum / max(weight, 1e-4), 0.0, 1.0) * ${2 ** BITS - 1}.0 + 0.5);
          bytes = vec2(float(level >> 8), float(level & 255)) / 255.0;
          gl_Position = bit < 0 || ((level >> max(bit, 0)) & 1) == 1 ? vec4(position.xy, 0.0, 1.0) : vec4(2.0, 2.0, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        flat varying vec2 bytes;
        void main() { gl_FragColor = vec4(bytes, 0.0, 1.0); }
      `,
      depthTest: false,
      depthWrite: false,
    })
    this.fullscreenMaterial = this.shrink
  }

  /** Look again at the very next frame (a new place: the eye should know it at once); a measurement on its way is of the last place, and dropped. */
  soon(): void {
    this.number.cancel()
    this.due = 0
  }

  /** Hand over a measurement that has come. Called every frame. */
  collect(): void {
    const level = this.number.take()
    if (level !== null) this.onRead?.(this.lo + (level / (2 ** BITS - 1)) * (this.hi - this.lo))
  }

  override render(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget, _out: WebGLRenderTarget, dt = 0): void {
    this.due -= dt
    if (this.due > 0 || this.number.pending || !this.onRead) return
    this.due = this.every
    this.shrink.uniforms.map!.value = inputBuffer.texture
    this.fullscreenMaterial = this.shrink
    renderer.setRenderTarget(this.small)
    renderer.render(this.scene, this.camera)
    this.tell.uniforms.centre!.value = this.centre
    this.fullscreenMaterial = this.tell
    renderer.setRenderTarget(this.speck)
    this.number.ask(renderer.getContext() as WebGL2RenderingContext, (bit) => {
      this.tell.uniforms.bit!.value = bit
      renderer.render(this.scene, this.camera)
    })
  }

  override dispose(): void {
    this.number.dispose()
    this.small.dispose()
    this.speck.dispose()
    this.shrink.dispose()
    this.tell.dispose()
    super.dispose()
  }
}
