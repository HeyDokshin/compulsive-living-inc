import { renderMaterial, renderSurface, type Surface } from './generate'
import type { MaterialDef } from './schema'

export interface MaterialRequest {
  id: number
  def: MaterialDef
  size: number
  /** Unlit, with height and normals (MaterialService.surface). */
  surface?: boolean
}
export interface MaterialResponse {
  id: number
  pixels?: Uint8ClampedArray
  surface?: Surface
  error?: string
}

self.onmessage = (e: MessageEvent<MaterialRequest>) => {
  const { id, def, size } = e.data
  try {
    if (e.data.surface) {
      const surface = renderSurface(def, size)
      ;(self as unknown as Worker).postMessage({ id, surface } satisfies MaterialResponse, [surface.color.buffer, surface.normal.buffer])
      return
    }
    const pixels = renderMaterial(def, size)
    ;(self as unknown as Worker).postMessage({ id, pixels } satisfies MaterialResponse, [pixels.buffer as ArrayBuffer])
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, error: String(err) } satisfies MaterialResponse)
  }
}
