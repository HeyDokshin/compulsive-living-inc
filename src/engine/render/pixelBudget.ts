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

/** The picture is sharpened in full once the screen has this many times more pixels along a side than it is drawn with. */
const SHARPEN_FULL = 1.5

/**
 * How much a picture drawn at the ratio `drawn` is sharpened on a screen of the ratio `device` (0…`amount`): not at
 * all when it has a pixel for every pixel of the screen or more, more the further the browser has to stretch it.
 */
export function upscaleSharpen(device: number, drawn: number, amount: number): number {
  if (!(drawn > 0) || device <= drawn) return 0
  return amount * Math.min(1, (device / drawn - 1) / (SHARPEN_FULL - 1))
}

/**
 * Should the canvas itself be multisampled? Only when the scene is drawn straight onto it (no post effects).
 * With them the scene goes into targets of its own, antialiased there, and the canvas gets a finished picture:
 * its samples would be memory nobody looks at — at 4 samples, five times the canvas — and a resolve every
 * frame for the interface glass that reads the picture back. A canvas keeps what it was made with: this is
 * asked once, when the game starts.
 */
export function canvasAntialias(style: { postfx: boolean }): boolean {
  return !style.postfx
}
