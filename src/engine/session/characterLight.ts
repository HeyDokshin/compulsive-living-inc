import type { Quality } from './settings'

/** The light on skinned characters, the weather and the wind on them, per quality level: a part of `QUALITY_PRESETS` (each effect has its own knob; 0 switches it off, but for `fillFeet`: the share of the fill light left at the feet, 1 for no falloff). */
export const CHARACTER_LIGHT: Record<Quality, Record<string, number>> = {
  ultra: {
    'render.characters.rimSun': 0.5,
    'render.characters.fillFeet': 0.45,
    'render.characters.fillDark': 3,
    'render.characters.footShade': 0.35,
    'render.characters.rimLamp': 0.5,
    'render.characters.earGlow': 0.6,
    'render.characters.furWind': 1,
    'render.characters.softWind': 1,
    'render.characters.worn': 1,
  },
  high: {
    'render.characters.rimSun': 0.5,
    'render.characters.fillFeet': 0.45,
    'render.characters.fillDark': 3,
    'render.characters.footShade': 0.35,
    'render.characters.rimLamp': 0.5,
    'render.characters.earGlow': 0.6,
    'render.characters.furWind': 1,
    'render.characters.softWind': 1,
    'render.characters.worn': 1,
  },
  medium: {
    'render.characters.rimSun': 0.5,
    'render.characters.fillFeet': 0.45,
    'render.characters.fillDark': 3,
    'render.characters.footShade': 0.35,
    'render.characters.rimLamp': 0.4,
    'render.characters.earGlow': 0.5,
    'render.characters.furWind': 0.6,
    'render.characters.softWind': 1,
    'render.characters.worn': 1,
  },
  low: {
    'render.characters.rimSun': 0.5,
    'render.characters.fillFeet': 0.45,
    'render.characters.fillDark': 3,
    'render.characters.footShade': 0.35,
    'render.characters.rimLamp': 0,
    'render.characters.earGlow': 0,
    'render.characters.furWind': 0,
    'render.characters.softWind': 1,
    'render.characters.worn': 0,
  },
}
