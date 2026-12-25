import { Pass } from 'postprocessing'
import { NearestFilter, ShaderMaterial, Uniform, Vector2, WebGLRenderTarget, type Texture, type WebGLRenderer } from 'three'
import { PixelReadback, type ReadbackGl } from './pixelReadback'
import { named } from './renderStats'

/** The probe's picture: so many pixels across and up, each the mean of so many taps a side. */
const W = 16
const H = 9
const TAPS = 4

/**
 * How bright the frame is, for the eye to get used to it (`exposure.ts`): now and then the scene as drawn (linear
 * HDR, before tone mapping) is shrunk to a 16 × 9 picture of the mean log2 luminance under each pixel, encoded in
 * 8 bits (red, then green finer), and read back without waiting for the GPU: the pixels are asked for here and
 * taken at the start of a later frame (`collect`, see `pixelReadback.ts`), and only when the GPU has caught up with
 * the frames drawn since (`mark` at each frame's end); after `patience` seconds of a GPU that never catches up they
 * are taken anyway, at the price of one wait. Draws nothing on the screen.
 */
export class LuminanceProbe extends Pass {
  private readonly target = named(
    new WebGLRenderTarget(W, H, { depthBuffer: false, stencilBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter }),
    'exposure.probe',
  )
  private readonly readback = new PixelReadback(W, H)
  private readonly material: ShaderMaterial
  private due = 0
  /** Seconds the measurement asked for has been awaited. */
  private waited = 0
  /** Seconds between measurements. */
  every = 0.25
  /** Seconds a measurement may wait for the GPU to catch up before it is taken anyway. */
  patience = 4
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

  /** Look again at the very next frame (a new place: the eye should know it at once); a measurement on its way is of the last place, and dropped. */
  soon(): void {
    this.readback.cancel()
    this.due = this.waited = 0
  }

  /** Hand over a measurement that is ready. Called at the start of a frame, before it draws: there the GPU is not waited for. */
  collect(): void {
    const pixels = this.readback.collect(this.waited >= this.patience)
    if (pixels) this.onRead?.(pixels, W, H)
  }

  /** The frame is drawn. Called at its end. */
  mark(): void {
    this.readback.mark()
  }

  override render(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget, _out: WebGLRenderTarget, dt = 0): void {
    this.due -= dt
    if (this.readback.pending) this.waited += dt
    if (this.due > 0 || this.readback.pending || !this.onRead) return
    this.due = this.every
    this.waited = 0
    this.material.uniforms.map!.value = inputBuffer.texture
    renderer.setRenderTarget(this.target)
    renderer.render(this.scene, this.camera)
    // (the probe's target is still the bound framebuffer)
    this.readback.request(renderer.getContext() as ReadbackGl)
  }

  override dispose(): void {
    this.readback.dispose()
    this.target.dispose()
    this.material.dispose()
    super.dispose()
  }
}
