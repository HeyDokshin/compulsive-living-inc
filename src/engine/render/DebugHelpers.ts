/** What the debug settings show in the scene: the grid, the axes, the GPU's panel. */
import { AxesHelper, GridHelper, type Scene } from 'three'
import type { EngineConfig } from '../engineConfig'
import type { GpuStats } from './gpuStats'

export class DebugHelpers {
  private grid?: GridHelper
  private axes?: AxesHelper
  private gpuPanel: (() => void) | null = null

  apply(debug: EngineConfig['debug'], scene: Scene, gpu: GpuStats): void {
    if (debug.showGpu && !this.gpuPanel) this.gpuPanel = gpu.watch()
    if (!debug.showGpu && this.gpuPanel) (this.gpuPanel(), (this.gpuPanel = null))
    gpu.panel = debug.showGpu
    if (debug.showGrid && !this.grid) scene.add((this.grid = new GridHelper(256, 256, 0x335566, 0x557788)))
    if (!debug.showGrid && this.grid) (this.grid.removeFromParent(), this.grid.dispose(), (this.grid = undefined))
    if (debug.showAxes && !this.axes) scene.add((this.axes = new AxesHelper(4)))
    if (!debug.showAxes && this.axes) (this.axes.removeFromParent(), this.axes.dispose(), (this.axes = undefined))
  }

  /** The grid goes with the camera. */
  follow(target: { x: number; y: number; z: number }): void {
    if (this.grid) this.grid.position.set(Math.round(target.x), Math.round(target.y) + 0.01, Math.round(target.z))
  }

  dispose(): void {
    this.gpuPanel?.()
    this.gpuPanel = null
    this.grid?.removeFromParent()
    this.grid?.dispose()
    this.grid = undefined
    this.axes?.removeFromParent()
    this.axes?.dispose()
    this.axes = undefined
  }
}
