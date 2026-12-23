/**
 * The camera's three views (pure, tested in tests/engine/render/view-modes.test.ts): from above
 * (the usual pitch), level with the horizon (tilted as far up as it goes), and from the eyes of
 * whoever the camera follows. A view is how the island is looked at: it moves nobody.
 */
export const VIEW_MODES = ['top', 'level', 'eye'] as const
export type ViewMode = (typeof VIEW_MODES)[number]

export function nextView(mode: ViewMode): ViewMode {
  return VIEW_MODES[(VIEW_MODES.indexOf(mode) + 1) % VIEW_MODES.length]!
}

/** How far up from the usual pitch the view is tilted (degrees). */
export function viewTilt(mode: ViewMode, pitch: number, minPitch: number): number {
  return mode === 'level' ? Math.max(0, pitch - minPitch) : 0
}
