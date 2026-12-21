/** Liquid glass under the HUD (`ui.useGlass`), drawn over the finished picture. */
import type { WebGLRenderer } from 'three'
import type { EngineConfig } from '../engineConfig'
import { collectGlass, glassLook, glassVars, liquidGlass } from '../ui/glass'
import { GlassPass } from './GlassPass'
import type { GlassView } from './glassShapes'

export class HudGlass {
  private readonly pass = new GlassPass()
  private readonly view: GlassView = { left: 0, top: 0, scaleX: 1, scaleY: 1, width: 1, height: 1 }

  apply(glass: EngineConfig['fx']['glass']): void {
    this.pass.apply(glass)
    liquidGlass.value = glass.enabled
    glassLook.value = glassVars(glass)
  }

  /** The canvas was sized (or moved): where it is on the page. */
  place(canvas: HTMLCanvasElement): void {
    const at = canvas.getBoundingClientRect()
    this.view.left = at.left
    this.view.top = at.top
  }

  draw(renderer: WebGLRenderer): void {
    const canvas = renderer.domElement
    const v = this.view
    if (canvas.clientWidth <= 0 || canvas.clientHeight <= 0) return
    v.width = canvas.width
    v.height = canvas.height
    v.scaleX = canvas.width / canvas.clientWidth
    v.scaleY = canvas.height / canvas.clientHeight
    this.pass.render(renderer, collectGlass(this.pass.shapes, v), v.scaleX)
  }

  dispose(): void {
    this.pass.dispose()
    liquidGlass.value = false
  }
}
