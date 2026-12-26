import { DataTexture, FloatType, NearestFilter, RGBAFormat, UnsignedByteType } from 'three'
import { GRID_LAMPS, LampGrid } from './lampGrid'
import type { LampList } from './lamps'
import type { createWeatherUniforms } from './surfaceWeather'

export interface LampCellsSettings {
  /** top: the four lamps that matter most; all: every lamp for every pixel (a yardstick); clustered: the lamps of the pixel's cell. */
  mode: 'top' | 'all' | 'clustered'
  /** Lamps that shine at once (all, clustered). */
  most: number
  /** Cells along a side of the grid, and the blocks it spans. */
  cells: number
  span: number
  /** The graphics setting for lamps' light on the island: 0 switches it off, whichever way lamps are chosen. */
  island: number
}

/** The island's lamps as textures its materials read: which lamps reach each cell of ground, and the lamps themselves (see lampGrid.ts). */
export class LampCells {
  grid: LampGrid | null = null

  constructor(private uniforms: ReturnType<typeof createWeatherUniforms>) {}

  update(lamps: LampList, focus: { x: number; y: number; z: number }, s: LampCellsSettings, brightness: number, outdoors: boolean): void {
    const u = this.uniforms
    if (!outdoors || s.mode === 'top' || s.island <= 0) {
      u.uLampGrid.value.w = 0
      return
    }
    if (!this.grid || this.grid.size !== s.cells || this.grid.span !== s.span) this.make(s.cells, s.span)
    const grid = this.grid!
    grid.build(lamps, focus.x, focus.y, focus.z, s.most, brightness)
    u.uLampCells.value!.needsUpdate = true
    u.uLampData.value!.needsUpdate = true
    u.uLampGridCount.value = grid.count
    // no lamp is on (the day): the materials do not even look at the grid
    u.uLampGrid.value.set(grid.originX, grid.originZ, 1 / grid.span, grid.count === 0 ? 0 : s.mode === 'all' ? 1 : 2)
  }

  private make(size: number, span: number): void {
    this.dispose()
    this.grid = new LampGrid(size, span)
    const cells = new DataTexture(this.grid.cells, size, size, RGBAFormat, UnsignedByteType)
    const data = new DataTexture(this.grid.texels, GRID_LAMPS, 2, RGBAFormat, FloatType)
    for (const t of [cells, data]) t.minFilter = t.magFilter = NearestFilter
    this.uniforms.uLampCells.value = cells
    this.uniforms.uLampData.value = data
  }

  dispose(): void {
    this.uniforms.uLampCells.value?.dispose()
    this.uniforms.uLampData.value?.dispose()
    this.uniforms.uLampCells.value = this.uniforms.uLampData.value = null
    this.uniforms.uLampGrid.value.w = 0
    this.grid = null
  }
}
