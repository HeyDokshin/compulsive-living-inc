/** Numbers about the drawing, for the debug panel and the `profile` command. */
import type { WebGLRenderer } from 'three'

/** Live WebGL memory counters from Three.js. */
export function memoryStats(renderer: WebGLRenderer): { geometries: number; textures: number; programs: number } {
  const info = renderer.info
  return { geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length ?? 0 }
}

export interface CanvasSize {
  cssWidth: number
  cssHeight: number
  bufferWidth: number
  bufferHeight: number
  pixelRatio: number
  renderScale: number
}

/** Current CSS viewport, backing buffer size, effective pixel ratio, and dynamic render scale. */
export function canvasSize(renderer: WebGLRenderer, renderScale: number): CanvasSize {
  const el = renderer.domElement
  return {
    cssWidth: el.clientWidth,
    cssHeight: el.clientHeight,
    bufferWidth: el.width,
    bufferHeight: el.height,
    pixelRatio: renderer.getPixelRatio(),
    renderScale,
  }
}

/** Unmasked WebGL renderer string when exposed by the browser, else RENDERER. */
export function gpuRendererInfo(renderer: WebGLRenderer): string {
  try {
    const gl = renderer.getContext()
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  } catch {
    return 'unknown'
  }
}
