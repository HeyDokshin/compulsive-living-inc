import { Pass } from 'postprocessing'
import { NearestFilter, ShaderMaterial, Uniform, Vector2, WebGLRenderTarget, type Texture, type WebGLRenderer } from 'three'
import { named } from './renderStats'

/** The probe's picture: so many pixels across and up, each the mean of so many taps a side. */
const W = 16
const H = 9
const TAPS = 4

/**
 * How bright the frame is, for the eye to get used to it (`exposure.ts`): now and then the scene as drawn (linear
 * HDR, before tone mapping) is shrunk to a 16 × 9 picture of the mean log2 luminance under each pixel, encoded in
 * 8 bits (red, then green finer), and read back without waiting for the GPU. Draws nothing on the screen.
 */
export class LuminanceProbe extends Pass {
  private readonly target = named(
    new WebGLRenderTarget(W, H, { depthBuffer: false, stencilBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter }),
    'exposure.probe',
  )
  private readonly pixels = new Uint8Array(W * H * 4)
  private readonly material: ShaderMaterial
  private due = 0
  private pending = false
  /** Seconds between measurements. */
  every = 0.25
  /** What a measurement gets: the probe's pixels, and their size. */
  onRead: ((pixels: Uint8Array, w: number, h: number) => void) | null = null

  constructor(lo: number, hi: number) {
    super('LuminanceProbe')
    this.needsSwap = false
    this.material = new ShaderMaterial({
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
    this.fullscreenMaterial = this.material
  }

  /** Look again at the very next frame (a new place: the eye should know it at once). */
  soon(): void {
    this.due = 0
  }

  override render(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget, _out: WebGLRenderTarget, dt = 0): void {
    this.due -= dt
    if (this.due > 0 || this.pending || !this.onRead) return
    this.due = this.every
    this.material.uniforms.map!.value = inputBuffer.texture
    renderer.setRenderTarget(this.target)
    renderer.render(this.scene, this.camera)
    this.pending = true
    renderer
      .readRenderTargetPixelsAsync(this.target, 0, 0, W, H, this.pixels)
      .then(() => this.onRead?.(this.pixels, W, H))
      .catch(() => (this.onRead = null))
      .finally(() => (this.pending = false))
  }

  override dispose(): void {
    this.target.dispose()
    this.material.dispose()
    super.dispose()
  }
}
