/**
 * The quiet motifs behind a window's text: small shapes a shade darker than the paper, two to a
 * tile, each turned its own way. Tiny SVG tiles, so they stay sharp at any zoom.
 */

export const WINDOW_PATTERNS = ['dots', 'squares', 'triangles', 'zigzags', 'leaves', 'tools', 'butterflies', 'fish'] as const
export type WindowPattern = (typeof WINDOW_PATTERNS)[number]

/** Lines of a motif: round ends and joints, nothing sharp. */
const LINE = 'fill="none" stroke="C" stroke-linecap="round" stroke-linejoin="round"'
/** A filled shape whose corners are rounded by a stroke of its own colour. */
const SOFT = 'fill="C" stroke="C" stroke-linejoin="round"'

const TILES: Record<WindowPattern, { size: number; svg: string }> = {
  dots: { size: 40, svg: '<circle cx="10" cy="10" r="3.4" fill="C"/><circle cx="30" cy="30" r="2.3" fill="C"/>' },
  squares: {
    size: 44,
    svg:
      '<rect x="-4.6" y="-4.6" width="9.2" height="9.2" rx="1.6" fill="C" transform="translate(11 11) rotate(14)"/>' +
      '<rect x="-3.4" y="-3.4" width="6.8" height="6.8" rx="1.3" fill="C" transform="translate(33 33) rotate(-12)"/>',
  },
  triangles: {
    size: 46,
    svg:
      `<path d="M0-4.6 4.4 3.2H-4.4Z" ${SOFT} stroke-width="2.4" transform="translate(12 12) rotate(-10)"/>` +
      `<path d="M0-3.4 3.3 2.4H-3.3Z" ${SOFT} stroke-width="2" transform="translate(35 34) rotate(170)"/>`,
  },
  zigzags: {
    size: 48,
    svg: `<path d="M3 13l5.5-6 5.5 6 5.5-6 5.5 6" ${LINE} stroke-width="2.4"/><path d="M25 37l4.5-5 4.5 5 4.5-5 4.5 5" ${LINE} stroke-width="2"/>`,
  },
  leaves: {
    size: 52,
    svg:
      `<g transform="translate(13 14) rotate(-24)"><path d="M0 8C-6 4-6-4 0-9 6-4 6 4 0 8Z" fill="C"/><path d="M0 8v4" ${LINE} stroke-width="1.6"/></g>` +
      `<g transform="translate(39 39) rotate(38) scale(.74)"><path d="M0 8C-6 4-6-4 0-9 6-4 6 4 0 8Z" fill="C"/><path d="M0 8v4" ${LINE} stroke-width="1.6"/></g>`,
  },
  tools: {
    size: 56,
    svg:
      // a spade
      `<g transform="translate(14 15) rotate(38)"><path d="M0-10V2M-2.6-10H2.6" ${LINE} stroke-width="2.2"/><path d="M-3.4 2H3.4V6C3.4 8.6 0 10.6 0 10.6S-3.4 8.6-3.4 6Z" ${SOFT} stroke-width="1.4"/></g>` +
      // a mallet
      `<g transform="translate(42 42) rotate(-32)"><path d="M0-3V9" ${LINE} stroke-width="2.2"/><rect x="-5.5" y="-9" width="11" height="6" rx="2" fill="C"/></g>`,
  },
  butterflies: {
    size: 56,
    svg: ['translate(14 14) rotate(-22)', 'translate(42 41) rotate(28) scale(.76)']
      .map(
        (at) =>
          `<g transform="${at}"><path d="M0 0C1.5-7 9-8.5 9-3.4 9 .6 4 1.6 0 0ZM0 0C-1.5-7-9-8.5-9-3.4-9 .6-4 1.6 0 0ZM0 .6C4 .6 6.6 3.4 5 6 3.2 8 .8 5 0 .6ZM0 .6C-4 .6-6.6 3.4-5 6-3.2 8-.8 5 0 .6Z" fill="C"/><path d="M0-3.4V5" ${LINE} stroke-width="1.5"/></g>`,
      )
      .join(''),
  },
  fish: {
    size: 56,
    svg:
      `<g transform="translate(14 14) rotate(-14)"><path d="M-8 0C-4-5 3-5 7 0 3 5-4 5-8 0Z" fill="C"/><path d="M6.4 0 11-3.6V3.6Z" ${SOFT} stroke-width="1.4"/></g>` +
      `<g transform="translate(42 41) rotate(12) scale(-.76 .76)"><path d="M-8 0C-4-5 3-5 7 0 3 5-4 5-8 0Z" fill="C"/><path d="M6.4 0 11-3.6V3.6Z" ${SOFT} stroke-width="1.4"/></g>`,
  },
}

/** The tile as a CSS `url(...)`: every shape in one flat colour, the whole tile at this opacity (strokes and fills never double up). */
export function windowPatternUrl(p: WindowPattern, color: string, opacity: number): string {
  const t = TILES[p]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${t.size}" height="${t.size}" viewBox="0 0 ${t.size} ${t.size}"><g opacity="${opacity}">${t.svg.replaceAll('"C"', `"${color}"`)}</g></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

/** A stable pattern for a window id (each window keeps its own). */
export function windowPatternFor(id: string): WindowPattern {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return WINDOW_PATTERNS[(h >>> 0) % WINDOW_PATTERNS.length]!
}

/** `[data-pattern='<name>']` sets `--ui-pat` (the tile) and `--ui-pat-size` (its side, for the drift). */
export function windowPatternCss(color: string, opacity: number): string {
  let css = ''
  for (const p of WINDOW_PATTERNS) css += `[data-pattern='${p}'] { --ui-pat: ${windowPatternUrl(p, color, opacity)}; --ui-pat-size: ${TILES[p].size}px; }\n`
  return css
}
