/** The vertices of a land mesh as they are gathered (ground or water), and the typed buffers they end up in. */
import type { MeshBuffers } from '../mesher/mesher'

export class LandOut {
  position: number[] = []
  normal: number[] = []
  color: number[] = []
  color2: number[] = []
  detail: number[] = []
  mat2: number[] = []
  wetness: number[] = []
  bank: number[] = []
  index: number[] = []
  get count(): number {
    return this.detail.length
  }
  buffers(liquid: boolean): MeshBuffers {
    const f = (a: number[]) => new Float32Array(a)
    return {
      position: f(this.position),
      normal: f(this.normal),
      uv: f([]),
      tile: f([]),
      color: f(this.color),
      detail: f(this.detail),
      wetness: f(this.wetness),
      ...(liquid ? {} : { color2: f(this.color2), mat2: f(this.mat2), bank: f(this.bank) }),
      index: new Uint32Array(this.index),
    }
  }
}
