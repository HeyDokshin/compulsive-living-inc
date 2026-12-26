/**
 * Shapes of the liquid glass, packed for the GPU. Pure: no DOM, no three.js.
 *
 * Each shape is a rounded box measured on screen (CSS px of the viewport) and stored in the
 * drawing buffer's pixels, origin bottom-left (as `gl_FragCoord`): centre, half size, corner
 * radius, opacity and turn. `GlassPass` draws one quad per shape.
 */

/** Floats per shape: centre x, y, half width, half height | radius, opacity, turn (radians, counter-clockwise in the buffer), pane (1: a window's, 0: a drop of the HUD). */
export const GLASS_STRIDE = 8
/** The most shapes drawn in one frame. */
export const GLASS_MAX = 32

/** Where the canvas lies on screen and how many buffer pixels make one CSS px. */
export interface GlassView {
  /** The canvas's top-left on screen (CSS px). */
  left: number
  top: number
  /** Drawing-buffer pixels per CSS px. */
  scaleX: number
  scaleY: number
  /** The drawing buffer's size (px). */
  width: number
  height: number
}

/**
 * Writes shape `i` from a screen rectangle (CSS px; `x`, `y` its top-left before it is turned) and
 * the CSS rotation `turn` (radians, clockwise on screen) about its centre. Returns false (nothing
 * written) when the shape shows nothing: empty, transparent or wholly off the canvas.
 */
export function packGlass(
  out: Float32Array,
  i: number,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  opacity: number,
  turn: number,
  v: GlassView,
  pane = false,
): boolean {
  if (w <= 0 || h <= 0 || !(opacity > 0.003)) return false
  const hx = (w * v.scaleX) / 2
  const hy = (h * v.scaleY) / 2
  const cx = (x - v.left) * v.scaleX + hx
  const cy = v.height - ((y - v.top) * v.scaleY + hy)
  // the turned box's reach
  const c = Math.abs(Math.cos(turn))
  const sn = Math.abs(Math.sin(turn))
  const rx = hx * c + hy * sn
  const ry = hx * sn + hy * c
  if (cx + rx < 0 || cx - rx > v.width || cy + ry < 0 || cy - ry > v.height) return false
  const o = i * GLASS_STRIDE
  out[o] = cx
  out[o + 1] = cy
  out[o + 2] = hx
  out[o + 3] = hy
  out[o + 4] = Math.max(0, Math.min(radius * Math.min(v.scaleX, v.scaleY), hx, hy))
  out[o + 5] = Math.min(1, opacity)
  // the buffer's y runs up: a turn clockwise on screen is clockwise there too, a negative angle
  out[o + 6] = -turn
  out[o + 7] = pane ? 1 : 0
  return true
}

/** A computed `border-radius` corner ("24px", "50%", "999px") in px of a box `size` px across. */
export function cssRadius(value: string, size: number): number {
  const n = parseFloat(value)
  if (!(n > 0)) return 0
  return value.endsWith('%') ? (size * n) / 100 : n
}

/**
 * When the shapes must be measured again. The page is read only after something that can move or
 * fade them — a change in the UI's DOM, a resize, a shape added — and on every frame while a CSS
 * transition or animation runs on a shape or around it; otherwise the last measures are reused.
 */
export class GlassMotion {
  /** Transitions and animations started and not yet ended. */
  private running = 0
  private last = -Infinity
  private dirty = true

  /** Something changed: measure once more. */
  touch(): void {
    this.dirty = true
  }

  /** A transition or animation began (time in ms). */
  start(now: number): void {
    this.running++
    this.last = now
    this.dirty = true
  }

  /** One ended or was cancelled: measure its last frame too. */
  end(now: number): void {
    this.running = Math.max(0, this.running - 1)
    this.last = now
    this.dirty = true
  }

  /**
   * Whether to measure this frame; clears the one-off request. A count left up by a motion whose
   * end never came (its element removed mid-way) is forgotten after `staleMs` without news.
   */
  due(now: number, staleMs: number): boolean {
    if (this.running > 0 && now - this.last > staleMs) this.running = 0
    const due = this.dirty || this.running > 0
    this.dirty = false
    return due
  }
}
