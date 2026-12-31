import type { Quality } from './settings'

/** The light and the weather on skinned characters per quality level: a part of `QUALITY_PRESETS` (each effect has its own knob; 0 switches it off). */
export const CHARACTER_LIGHT: Record<Quality, Record<string, number>> = {
  ultra: {
    'render.characters.rimSun': 0.5,
    'render.characters.fillFeet': 0.45,
    'render.characters.fillDark': 3,
    'render.characters.footShade': 0.35,
    'render.characters.rimLamp': 0.5,
    'render.characters.earGlow': 0.6,
    'render.characters.worn': 1,
  },
  high: {
    'render.characters.rimSun': 0.5,
    'render.characters.fillFeet': 0.45,
    'render.characters.fillDark': 3,
    'render.characters.footShade': 0.35,
    'render.characters.rimLamp': 0.5,
    'render.characters.earGlow': 0.6,
    'render.characters.worn': 1,
  },
  medium: {
    'render.characters.rimSun': 0.5,
    'render.characters.fillFeet': 0.45,
    'render.characters.fillDark': 3,
    'render.characters.footShade': 0.35,
    'render.characters.rimLamp': 0.4,
    'render.characters.earGlow': 0.5,
    'render.characters.worn': 1,
  },
  low: {
    'render.characters.rimSun': 0.5,
    'render.characters.fillFeet': 0.45,
    'render.characters.fillDark': 3,
    'render.characters.footShade': 0.35,
    'render.characters.rimLamp': 0,
    'render.characters.earGlow': 0,
    'render.characters.worn': 0,
  },
}
