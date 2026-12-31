import type { Quality } from './settings'

/** The light on skinned characters per quality level: a part of `QUALITY_PRESETS` (each effect has its own knob; 0 switches it off). */
export const CHARACTER_LIGHT: Record<Quality, Record<string, number>> = {
  ultra: {
    'render.characters.rimSun': 0.5,
    'render.characters.fillFeet': 0.45,
    'render.characters.fillDark': 3,
    'render.characters.rimLamp': 0.5,
    'render.characters.earGlow': 0.6,
  },
  high: {
    'render.characters.rimSun': 0.5,
    'render.characters.fillFeet': 0.45,
    'render.characters.fillDark': 3,
    'render.characters.rimLamp': 0.5,
    'render.characters.earGlow': 0.6,
  },
  medium: {
    'render.characters.rimSun': 0.5,
    'render.characters.fillFeet': 0.45,
    'render.characters.fillDark': 3,
    'render.characters.rimLamp': 0.4,
    'render.characters.earGlow': 0.5,
  },
  low: {
    'render.characters.rimSun': 0.5,
    'render.characters.fillFeet': 0.45,
    'render.characters.fillDark': 3,
    'render.characters.rimLamp': 0,
    'render.characters.earGlow': 0,
  },
}
