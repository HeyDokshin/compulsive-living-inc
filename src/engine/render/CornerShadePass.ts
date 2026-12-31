/**
 * The corners' shade (ambient occlusion): n8ao's pass with what costs time and shows nothing taken out of it. The dear
 * part is not the samples but reading and writing textures. On an Apple M1:
 *
 * - n8ao puts the shade on in a buffer of its own, as big as the picture, and then copies that one: here it goes straight
 *   where it is wanted, and that buffer is never made;
 * - n8ao gathers coarser copies of the depth for the samples far from the pixel. With few samples at half the size, making
 *   the copies and choosing among them costs more than it saves, at any zoom (`fewSamples`).
 *
 * The samples, the blur and the way the shade comes from half the size to full stay n8ao's: taking four of its pixels for
 * each of ours and not nine would save as much again, but the shade then flickers more as the camera moves.
 */
import { N8AOPostPass } from 'n8ao'
import type { ShaderMaterial, WebGLRenderer, WebGLRenderTarget } from 'three'
import { withShare } from './cornerShade'

/** `from` → `to` in a shader of n8ao; it must be there. */
function put(shader: string, from: string, to: string): string {
  if (!shader.includes(from)) throw new Error(`n8ao: its shaders have changed, there is no “${from}”`)
  return shader.replace(from, () => to)
}

/** The occlusion's shader without the coarser copies of the depth. */
export const withoutLevels = (shader: string): string => put(shader, '#define DEPTH_MIP\n', '')

/**
 * Is the shade worked out from so few samples that the coarser copies of the depth do not pay? On an M1 they never do; on
 * an M5 64 samples, or the shade at full size, take up to twice as long without them, 16 at half the size take the same.
 */
export const fewSamples = (ao: { halfRes: boolean; aoSamples: number }): boolean => ao.halfRes && ao.aoSamples <= 16

/** Each material once (n8ao makes them anew when a setting changes). */
function once(material: ShaderMaterial, change: (shader: string) => string): void {
  if (material.userData.changed) return
  material.userData.changed = true
  material.fragmentShader = change(material.fragmentShader)
  material.needsUpdate = true
}

export class CornerShadePass extends N8AOPostPass {
  /** In place of the copies of the depth, and of the last copy of the picture. */
  private readonly noLevels = { target: { texture: null }, levels: [], update() {}, dispose() {} }
  private readonly noCopy = { material: { uniforms: { tDiffuse: { value: null } } }, render() {}, dispose() {} }

  override render(renderer: WebGLRenderer, input: WebGLRenderTarget, output: WebGLRenderTarget): void {
    once(this.effectCompositerQuad.material, withShare)
    // (without float targets n8ao leaves the copies out by itself)
    const few = this.depthMipsSupported && fewSamples(this.configuration)
    if (few) once(this.effectShaderQuad.material, withoutLevels)
    const { depthMipAtlas, outputTargetInternal, copyQuad } = this
    if (few) {
      if (depthMipAtlas.target) depthMipAtlas.dispose()
      this.depthMipAtlas = this.noLevels
    }
    if (!this.renderToScreen) {
      this.outputTargetInternal = output
      this.copyQuad = this.noCopy
    }
    try {
      super.render(renderer, input, output)
    } finally {
      this.depthMipAtlas = depthMipAtlas
      this.outputTargetInternal = outputTargetInternal
      this.copyQuad = copyQuad
    }
  }
}
