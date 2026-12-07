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
      '<circle cx="25" cy="25" r="1.6" fill="F"/><circle cx="27" cy="9" r="1" fill="F"/>',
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

/** The tile as a CSS `url(...)` in this color. */
export function patternUrl(p: UiPattern, color: string): string {
  const t = TILES[p]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${t.size}" height="${t.size}" viewBox="0 0 ${t.size} ${t.size}">${t.svg.replaceAll('F', color)}</svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

/** A stable pattern for a window id (each window keeps its own). */
export function patternFor(id: string): UiPattern {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return UI_PATTERNS[(h >>> 0) % UI_PATTERNS.length]!
}

/** CSS variables for every pattern: `--ui-pat-<name>` (darker) and `--ui-pat-<name>-light` (lighter). */
export function patternCss(dark: string, light: string): string {
  let vars = ':root {\n'
  for (const p of UI_PATTERNS) vars += `  --ui-pat-${p}: ${patternUrl(p, dark)};\n  --ui-pat-${p}-light: ${patternUrl(p, light)};\n`
  vars += '  --ui-pat: var(--ui-pat-dots);\n}\n'
  for (const p of UI_PATTERNS) vars += `[data-pattern='${p}'] { --ui-pat: var(--ui-pat-${p}); }\n`
  return vars
}

/**
 * Smooth, organic wavy panel silhouette (9-slice mask without SVG filters, which leave color noise
 * in Safari/WebKit). Uses wide cubic Bézier inflection curves instead of sharp quadratic cusps so
 * corners stay pillowy and edges feel gentle and fluid.
 */
export function waveMask(): string {
  const a = 5 // inset of the edge line
  const w = 1.9 // gentle wave amplitude
  // 144×144 viewBox, 48-unit corner slices + 48-unit repeating smooth sine-like edge period
  const path =
    `M${a},48 C${a},20 20,${a} 48,${a} ` +
    `C60,${a - w} 60,${a - w} 72,${a} C84,${a + w} 84,${a + w} 96,${a} ` +
    `C124,${a} ${144 - a},20 ${144 - a},48 ` +
    `C${144 - a + w},60 ${144 - a + w},60 ${144 - a},72 C${144 - a - w},84 ${144 - a - w},84 ${144 - a},96 ` +
    `C${144 - a},124 124,${144 - a} 96,${144 - a} ` +
    `C84,${144 - a + w} 84,${144 - a + w} 72,${144 - a} C60,${144 - a - w} 60,${144 - a - w} 48,${144 - a} ` +
    `C20,${144 - a} ${a},124 ${a},96 ` +
    `C${a - w},84 ${a - w},84 ${a},72 C${a + w},60 ${a + w},60 ${a},48 Z`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144"><path d="${path}" fill="#000"/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

/**
 * Seamless 48px-period sinusoidal wave ribbon strips for all 4 edges of a panel (top, right, bottom,
 * left). Animating their `background-position` by ±48px glides smooth waves continuously clockwise
 * around the entire perimeter without stretching corners.
 */
export function waveEdgeCss(prefix: string, stroke: string, dot: string): string {
  const enc = (w: number, h: number, body: string) =>
    `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}")`
  const top = enc(
    48,
    10,
    `<path d="M0 5 C12 1.5 12 1.5 24 5 C36 8.5 36 8.5 48 5" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="3.2" r="1.2" fill="${dot}"/>`,
  )
  const bottom = enc(
    48,
    10,
    `<path d="M0 5 C12 8.5 12 8.5 24 5 C36 1.5 36 1.5 48 5" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/><circle cx="36" cy="6.8" r="1.2" fill="${dot}"/>`,
  )
  const left = enc(
    10,
    48,
    `<path d="M5 0 C1.5 12 1.5 12 5 24 C8.5 36 8.5 36 5 48" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/><circle cx="3.2" cy="12" r="1.2" fill="${dot}"/>`,
  )
  const right = enc(
    10,
    48,
    `<path d="M5 0 C8.5 12 8.5 12 5 24 C1.5 36 1.5 36 5 48" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/><circle cx="6.8" cy="36" r="1.2" fill="${dot}"/>`,
  )
  return `:root {
  --${prefix}-t: ${top};
  --${prefix}-r: ${right};
  --${prefix}-b: ${bottom};
  --${prefix}-l: ${left};
}\n`
}
