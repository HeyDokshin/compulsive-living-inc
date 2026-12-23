/** What decides the picture's pixel ratio (`render` in the engine's config). */
export interface PixelBudget {
  maxPixelRatio: number
  /** Million pixels the picture has at most, before supersampling. */
  maxPixels: number
  /** Draw this many times more pixels along each side than that, and let the browser scale the picture down. */
  supersample: number
}

/**
 * The picture's pixel ratio: the device's, capped by the quality's ratio and by its budget of pixels (a big
 * Retina screen costs 4× a plain one), times the supersampling. Supersampling is on top of the caps: it is
 * asked for knowingly, to smooth edges and thin lines by drawing more than is shown.
 */
export function pixelRatio(device: number, width: number, height: number, render: PixelBudget): number {
  const ratio = Math.min(device, render.maxPixelRatio)
  const area = width * height
  return (area > 0 ? Math.min(ratio, Math.sqrt((render.maxPixels * 1e6) / area)) : ratio) * render.supersample
}
