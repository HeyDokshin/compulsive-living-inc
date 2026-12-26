/** Drawing bubbles over heads: a picture of a feeling, or a short line of speech, dark on white. */
import { ui } from '@sdk'

const W = 512
const FONT = '800 42px Nunito, ui-rounded, "SF Pro Rounded", system-ui, sans-serif'
const INK = '#241d17'
/** Height of one row of speech, px. */
export const ROW = 54

/** Break a line into rows no wider than `max` (measured by `width`). */
export function wrapText(text: string, max: number, width: (s: string) => number): string[] {
  const rows: string[] = []
  let row = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = row ? `${row} ${word}` : word
    if (row && width(next) > max) {
      rows.push(row)
      row = word
    } else row = next
  }
  if (row) rows.push(row)
  return rows
}

/** White, with a soft edge against snow and a thin tail that grows out of it. */
function bubble(w: number, h: number, round: number): CanvasRenderingContext2D {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  const [l, t, r, b, x] = [10, 8, w - 10, h - 32, w / 2]
  const k = Math.min(round, (b - t) / 2)
  g.beginPath()
  g.moveTo(l + k, t)
  g.arcTo(r, t, r, b, k)
  g.arcTo(r, b, l, b, k)
  g.lineTo(x + 20, b)
  g.quadraticCurveTo(x + 6, b + 4, x, h - 10)
  g.quadraticCurveTo(x - 6, b + 4, x - 20, b)
  g.arcTo(l, b, l, t, k)
  g.arcTo(l, t, r, t, k)
  g.closePath()
  g.shadowColor = 'rgba(40, 32, 44, .34)'
  g.shadowBlur = 9
  g.shadowOffsetY = 3
  g.fillStyle = '#fff'
  g.fill()
  g.shadowColor = 'transparent'
  return g
}

export function glyphBubble(glyph: string): HTMLCanvasElement {
  const g = bubble(168, 184, 76)
  const own = ui.iconFor(glyph)
  if (own) ui.drawIcon(g, own, 84, 80, 100, INK)
  else {
    g.font = '88px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = INK
    g.fillText(glyph, 84, 84)
  }
  return g.canvas
}

export function textBubble(text: string): HTMLCanvasElement {
  const measure = document.createElement('canvas').getContext('2d')!
  measure.font = FONT
  const rows = wrapText(text, W - 84, (s) => measure.measureText(s).width)
  const widest = Math.max(...rows.map((r) => measure.measureText(r).width))
  const g = bubble(Math.ceil(widest) + 84, rows.length * ROW + 78, 42)
  g.font = FONT
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = INK
  rows.forEach((r, i) => g.fillText(r, g.canvas.width / 2, 24 + ROW / 2 + i * ROW))
  return g.canvas
}

/**
 * Where a bubble hangs from the head under it: 0.5 — its middle over the head; near an edge of the picture it moves
 * in, as far as its corner lets it. `at` — the head across the picture (−1…1), `half` — half the bubble's width there.
 */
export function hangsAt(at: number, half: number, edge: number): number {
  const room = 1 - edge - half
  const over = at - Math.max(-room, Math.min(room, at))
  return room <= 0 ? 0.5 : Math.max(0.1, Math.min(0.9, 0.5 + over / (2 * half)))
}
