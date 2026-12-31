import { EffectComposer, type Pass } from 'postprocessing'
import { Vector2, type WebGLRenderTarget } from 'three'

/** A composer whose buffers have a size of their own: the scene may be drawn with fewer pixels than the canvas has. */
export class PictureComposer extends EffectComposer {
  private readonly size = new Vector2(1, 1)

  /** Draw everything before the canvas with so many pixels. */
  draw(width: number, height: number): void {
    this.size.set(width, height)
    this.inputBuffer.setSize(width, height)
    this.outputBuffer.setSize(width, height)
    ;(this as unknown as { depthRenderTarget: WebGLRenderTarget | null }).depthRenderTarget?.setSize(width, height)
    for (const pass of this.passes) pass.setSize(width, height)
  }

  // (the composer's own takes the canvas's size)
  override addPass(pass: Pass, index?: number): void {
    super.addPass(pass, index)
    pass.setSize(this.size.x, this.size.y)
  }
}
