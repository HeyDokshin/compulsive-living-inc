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
 * Exact organic edge contour profiles traced from the project's hand-crafted art-direction masks:
 * - `ripple` (delicate varied organic waves — windows & cards)
 * - `roll`   (wide dreamy rolling hills — dialogue clouds)
 * - `paper`  (playful hand-cut craft paper facets — toasts & badges)
 * Values are normalized in 0..1 (0 = outer crest, 1 = inner trough) and loop seamlessly (first == last).
 */
export type EdgeProfile = 'ripple' | 'roll' | 'paper'

const PROFILES: Record<EdgeProfile, { smooth: boolean; pts: readonly number[] }> = {
  // Traced from media_1796634722339_27725128.png (varied, delicate organic ripples)
  ripple: {
    smooth: true,
    pts: [0.55, 0.16, 0.44, 0.42, 0.18, 0.78, 0.2, 0.68, 0.42, 0.46, 0.7, 0.28, 0.82, 0.28, 0.56, 0.4, 0.08, 0.68, 0.18, 0.54, 0.3, 0.66, 0.32, 0.55],
  },
  // Traced from media_1796634722339_708eff3d.png (wide dreamy asymmetrical rolling waves)
  roll: {
    smooth: true,
    pts: [0.58, 0.82, 0.64, 0.45, 0.34, 0.32, 0.4, 0.54, 0.62, 0.56, 0.38, 0.18, 0.04, 0.02, 0.12, 0.34, 0.52, 0.64, 0.68, 0.56, 0.44, 0.58],
  },
  // Traced from media_1796634722339_f7d7ea7f.png (hand-cut paper craft facets)
  paper: {
    smooth: false,
    pts: [0.56, 0.06, 0.78, 0.52, 0.42, 0.32, 0.12, 0.5, 0.38, 0.68, 0.44, 0.28, 0.52, 0.44, 0.84, 0.6, 0.54, 0.48, 0.32, 0.72, 0.34, 0.66, 0.48, 0.28, 0.56],
  },
}

/** Convert periodic 1D profile samples into a smooth closed-loop Catmull-Rom → cubic Bézier SVG path (or faceted polyline). */
function edgePath(pts: readonly number[], smooth: boolean, period: number, depth: number, side: 't' | 'r' | 'b' | 'l'): string {
  const n = pts.length - 1
  const step = period / n
  // Keep the outer organic wave silky (3.2px amplitude, max trough 3.7px) while extending solid fill
  // 18px inward so concentric rounded corners (r=28 outer / inset 3 r=25 inner) are mathematically
  // 100% solid with zero corner holes and zero beveled notches.
  const amp = Math.min(3.2, depth * 0.4)
  const base = 0.5
  const coord = (i: number): [number, number] => {
    const idx = ((i % n) + n) % n
    const u = i * step
    const v = base + pts[idx]! * amp
    if (side === 't') return [u, v]
    if (side === 'b') return [u, depth - v]
    if (side === 'l') return [v, u]
    return [depth - v, u]
  }
  const f = (x: number) => Math.round(x * 100) / 100
  const [x0, y0] = coord(0)
  let d =
    side === 't'
      ? `M0 ${depth} L${f(x0)} ${f(y0)}`
      : side === 'b'
        ? `M0 0 L${f(x0)} ${f(y0)}`
        : side === 'l'
          ? `M${depth} 0 L${f(x0)} ${f(y0)}`
          : `M0 0 L${f(x0)} ${f(y0)}`

  if (!smooth) {
    for (let i = 1; i <= n; i++) {
      const [x, y] = coord(i)
      d += ` L${f(x)} ${f(y)}`
    }
  } else {
    // Periodic Catmull-Rom spline converted to cubic Bézier segments (C1-continuous across tile seam)
    for (let i = 0; i < n; i++) {
      const p0 = coord(i - 1)
      const p1 = coord(i)
      const p2 = coord(i + 1)
      const p3 = coord(i + 2)
      const c1x = p1[0] + (p2[0] - p0[0]) / 6
      const c1y = p1[1] + (p2[1] - p0[1]) / 6
      const c2x = p2[0] - (p3[0] - p1[0]) / 6
      const c2y = p2[1] - (p3[1] - p1[1]) / 6
      d += ` C${f(c1x)} ${f(c1y)} ${f(c2x)} ${f(c2y)} ${f(p2[0])} ${f(p2[1])}`
    }
  }
  return side === 't'
    ? `${d} L${period} ${depth} Z`
    : side === 'b'
      ? `${d} L${period} 0 Z`
      : side === 'l'
        ? `${d} L${depth} ${period} Z`
        : `${d} L0 ${period} Z`
}

/**
 * Smooth, organic wavy panel silhouette (9-slice mask without SVG filters, which leave color noise
 * in Safari/WebKit). Uses wide cubic Bézier inflection curves matching the `ripple` art-direction mask.
 */
export function waveMask(): string {
  const a = 5
  const w = 1.9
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
 * Seamless periodic organic wave edge strips for all 4 sides of a panel (`t`, `r`, `b`, `l`).
 * Rendered as solid filled panel cream behind the inner core so the actual outer silhouette of the
 * panel glides smoothly around all 4 edges with zero seam and one unified drop shadow.
 */
export function waveEdgeCss(
  prefix: string,
  topFill: string,
  sideFill = topFill,
  bottomFill = sideFill,
  profile: EdgeProfile = 'ripple',
  period = 160,
  depth = 8,
): string {
  const { smooth, pts } = PROFILES[profile]
  const enc = (w: number, h: number, d: string, fill: string) =>
    `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="${d}" fill="${fill}"/></svg>`)}")`
  const top = enc(period, depth, edgePath(pts, smooth, period, depth, 't'), topFill)
  const right = enc(depth, period, edgePath(pts, smooth, period, depth, 'r'), sideFill)
  const bottom = enc(period, depth, edgePath(pts, smooth, period, depth, 'b'), bottomFill)
  const left = enc(depth, period, edgePath(pts, smooth, period, depth, 'l'), sideFill)
  return `:root {
  --${prefix}-t: ${top};
  --${prefix}-r: ${right};
  --${prefix}-b: ${bottom};
  --${prefix}-l: ${left};
}\n`
}
