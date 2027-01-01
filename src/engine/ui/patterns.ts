/**
 * Quiet patterns behind UI text: small motifs a shade darker (or, on colored buttons, lighter)
 * than the panel, tiled under the content. Each is a tiny SVG tile, so they stay sharp at any zoom.
 */

export const UI_PATTERNS = ['dots', 'stars', 'hearts', 'flowers', 'waves', 'checks', 'sprinkles', 'leaves'] as const
export type UiPattern = (typeof UI_PATTERNS)[number]

/** One tile's shapes (24×24 units) in `currentColor`-free form: `F` is replaced by the fill. */
const TILES: Record<UiPattern, { size: number; svg: string }> = {
  dots: { size: 22, svg: '<circle cx="5.5" cy="5.5" r="1.9" fill="F"/><circle cx="16.5" cy="16.5" r="1.9" fill="F"/>' },
  stars: {
    size: 34,
    svg:
      '<path d="M8 3.2l1.5 3.1 3.4.5-2.5 2.4.6 3.4L8 11l-3 1.6.6-3.4-2.5-2.4 3.4-.5z" fill="F"/>' +
      '<path d="M25 20.8l1.2 2.5 2.7.4-2 1.9.5 2.7L25 27l-2.4 1.3.5-2.7-2-1.9 2.7-.4z" fill="F"/><path d="M26.5 6.1l.8 1.7 1.9.3-1.4 1.3.3 1.9-1.6-.9-1.6.9.3-1.9-1.4-1.3 1.9-.3z" fill="F"/>',
  },
  hearts: {
    size: 30,
    svg:
      '<path d="M7.5 12.5s-5-3-5-6.2A2.6 2.6 0 0 1 7.5 5a2.6 2.6 0 0 1 5 1.3c0 3.2-5 6.2-5 6.2z" fill="F"/>' +
      '<path d="M22.5 27.5s-4-2.4-4-5a2.1 2.1 0 0 1 4-1 2.1 2.1 0 0 1 4 1c0 2.6-4 5-4 5z" fill="F"/>',
  },
  flowers: {
    size: 36,
    svg:
      '<g fill="F"><circle cx="9" cy="5.6" r="2.6"/><circle cx="12.4" cy="9" r="2.6"/><circle cx="9" cy="12.4" r="2.6"/><circle cx="5.6" cy="9" r="2.6"/></g>' +
      '<circle cx="27" cy="27" r="1.8" fill="F"/>',
  },
  waves: {
    size: 28,
    svg: '<path d="M0 8q3.5-4 7 0t7 0 7 0 7 0M0 22q3.5-4 7 0t7 0 7 0 7 0" fill="none" stroke="F" stroke-width="1.6" stroke-linecap="round"/>',
  },
  checks: { size: 28, svg: '<rect x="0" y="0" width="14" height="14" rx="3" fill="F"/><rect x="14" y="14" width="14" height="14" rx="3" fill="F"/>' },
  sprinkles: {
    size: 32,
    svg:
      '<g stroke="F" stroke-width="2" stroke-linecap="round"><path d="M5 6l3 2"/><path d="M20 4l-1 3.5"/><path d="M26 17l3 1"/>' +
      '<path d="M11 19l-2 3"/><path d="M18 27l3-1.5"/><path d="M3 28l1.5 1"/></g>',
  },
  leaves: {
    size: 34,
    svg: '<path d="M6 13C6 7 10 4 14 4c0 5-3 9-8 9z" fill="F"/><path d="M24 30c-1-4 1-7 5-8 1 4-1 7-5 8z" fill="F"/>',
  },
}

/**
 * A pattern of the player's own: a square grid of cells, filled in or not. Its id is the drawing
 * itself (`own:` and the cells as hex, four to a digit), so a thing carries its pattern with it
 * and nothing else has to be remembered to draw it.
 */
export const PATTERN_GRID = 12
const OWN = /^own:[0-9a-f]{36}$/
export type OwnPattern = `own:${string}`
export type Pattern = UiPattern | OwnPattern

export function isOwnPattern(id: string): id is OwnPattern {
  return OWN.test(id)
}

export function encodePattern(cells: readonly boolean[]): OwnPattern {
  let hex = ''
  for (let i = 0; i < PATTERN_GRID * PATTERN_GRID; i += 4)
    hex += ((cells[i] ? 8 : 0) | (cells[i + 1] ? 4 : 0) | (cells[i + 2] ? 2 : 0) | (cells[i + 3] ? 1 : 0)).toString(16)
  return `own:${hex}`
}

/** The cells of a pattern of one's own, row by row (null: not such an id). */
export function decodePattern(id: string): boolean[] | null {
  if (!isOwnPattern(id)) return null
  const cells: boolean[] = []
  for (const digit of id.slice(4)) {
    const n = parseInt(digit, 16)
    cells.push(!!(n & 8), !!(n & 4), !!(n & 2), !!(n & 1))
  }
  return cells
}

/** (a drawing's tile is two pixels to a cell, about the size of the ready-made ones) */
function tileOf(p: string): { size: number; view?: number; svg: string } {
  const cells = decodePattern(p)
  if (!cells) return TILES[p as UiPattern] ?? { size: PATTERN_GRID, svg: '' }
  let svg = ''
  cells.forEach((on, i) => {
    if (on) svg += `<rect x="${i % PATTERN_GRID}" y="${Math.floor(i / PATTERN_GRID)}" width="1" height="1" fill="F"/>`
  })
  return { size: PATTERN_GRID * 2, view: PATTERN_GRID, svg }
}

/** The tile as a CSS `url(...)` in this color. */
export function patternUrl(p: Pattern, color: string): string {
  const t = tileOf(p)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${t.size}" height="${t.size}" viewBox="0 0 ${t.view ?? t.size} ${t.view ?? t.size}">${t.svg.replaceAll('F', color)}</svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}
