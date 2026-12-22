/** The light of the day as the config writes it down (plain data: the engine's config reads it, the renderer blends it). */
export interface LightKey {
  /** Hour 0..24. */
  t: number
  sun: string
  sunIntensity: number
  sky: string
  ground: string
  ambient: number
  background: string
}

/** Soft, warm storybook day: lavender nights, peach mornings, sunlit noon, warm golden-hour sunset with cool sky-blue shadow fill. */
export const DEFAULT_LIGHT_KEYS: LightKey[] = [
  { t: 0, sun: '#b3c0ff', sunIntensity: 0.55, sky: '#9eaaf0', ground: '#5d5880', ambient: 1.4, background: '#36407a' },
  { t: 4.5, sun: '#bfc8ff', sunIntensity: 0.5, sky: '#a6b0f0', ground: '#625c84', ambient: 1.4, background: '#46508a' },
  { t: 6.3, sun: '#ffcca8', sunIntensity: 1.15, sky: '#e2dfff', ground: '#bfa792', ambient: 1.45, background: '#ffd4c4' },
  { t: 8.5, sun: '#ffebd0', sunIntensity: 1.75, sky: '#cde4ff', ground: '#c2b299', ambient: 1.45, background: '#b5e2f4' },
  { t: 12, sun: '#ffeed6', sunIntensity: 1.9, sky: '#d0e7ff', ground: '#c6b69d', ambient: 1.5, background: '#aee0f4' },
  { t: 16, sun: '#ffdfa8', sunIntensity: 2.05, sky: '#cfe0ff', ground: '#c4b196', ambient: 1.45, background: '#c4e0f0' },
  // golden hour: warm low sun against a clean cool-periwinkle sky fill so snow & grass shadows stay crisp and blue, never muddy grey
  { t: 17.4, sun: '#ffd9a6', sunIntensity: 2.4, sky: '#cad6ff', ground: '#c9ad93', ambient: 1.42, background: '#ffd4b5' },
  { t: 18.2, sun: '#ffc294', sunIntensity: 1.75, sky: '#d8cef2', ground: '#c2a0a8', ambient: 1.4, background: '#ffbec2' },
  { t: 19.6, sun: '#c9b0ff', sunIntensity: 0.65, sky: '#a596e0', ground: '#625878', ambient: 1.25, background: '#7468b8' },
]
