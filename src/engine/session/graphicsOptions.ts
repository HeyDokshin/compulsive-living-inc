/** The effects a player can set one by one, over the quality level (`settings.ts`). */

/** Engine config values by path. */
export type PresetValues = Record<string, number | boolean | string>

export interface GraphicsChoice {
  id: string
  /** i18n key of the name. */
  label: string
  /** What it sets, in the same paths as the presets. */
  values: PresetValues
}

export interface GraphicsOption {
  id: string
  /** i18n key of the title. */
  label: string
  choices: GraphicsChoice[]
  requiresHdr?: boolean
}

const choice = (id: string, values: PresetValues): GraphicsChoice => ({ id, label: `graphics.${id}`, values })

/**
 * The effects a player can set one by one over the quality level, cheapest choice first. A choice's
 * `values` hold only what tells it from the others, so a preset "is" a choice when it agrees on those.
 */
export const GRAPHICS_OPTIONS: GraphicsOption[] = [
  {
    id: 'resolution',
    label: 'graphics.resolution',
    choices: [choice('res1', { 'render.maxPixelRatio': 1 }), choice('res15', { 'render.maxPixelRatio': 1.5 }), choice('res2', { 'render.maxPixelRatio': 2 })],
  },
  {
    id: 'pixels',
    label: 'graphics.pixels',
    requiresHdr: true,
    choices: [choice('pxFewer', { 'render.fewer': true }), choice('pxAll', { 'render.fewer': false })],
  },
  {
    id: 'supersample',
    label: 'graphics.supersample',
    choices: [choice('ss100', { 'render.supersample': 1 }), choice('ss125', { 'render.supersample': 1.25 }), choice('ss150', { 'render.supersample': 1.5 })],
  },
  {
    id: 'aa',
    label: 'graphics.aa',
    choices: [choice('aaSmaa', { 'fx.msaa': 0 }), choice('aaMsaa2', { 'fx.msaa': 2 }), choice('aaMsaa4', { 'fx.msaa': 4 })],
  },
  {
    id: 'shadows',
    label: 'graphics.shadows',
    choices: [
      choice('shOff', { 'render.shadows': false }),
      choice('shSimple', { 'render.shadows': true, 'render.softShadows': false, 'render.shadowMapSize': 1024 }),
      choice('shSoft', { 'render.shadows': true, 'render.softShadows': true, 'render.shadowMapSize': 2048 }),
      choice('shFine', { 'render.shadows': true, 'render.softShadows': true, 'render.shadowMapSize': 4096 }),
    ],
  },
  {
    id: 'ao',
    label: 'graphics.ao',
    choices: [
      choice('aoOff', { 'fx.ao.enabled': false }),
      choice('aoFast', { 'fx.ao.enabled': true, 'fx.ao.halfRes': true, 'fx.ao.quality': 'Performance' }),
      choice('aoHalf', { 'fx.ao.enabled': true, 'fx.ao.halfRes': true, 'fx.ao.quality': 'Medium' }),
      choice('aoFine', { 'fx.ao.enabled': true, 'fx.ao.halfRes': true, 'fx.ao.quality': 'High' }),
      choice('aoFull', { 'fx.ao.enabled': true, 'fx.ao.halfRes': false, 'fx.ao.quality': 'Medium' }),
      choice('aoMax', { 'fx.ao.enabled': true, 'fx.ao.halfRes': false, 'fx.ao.quality': 'High' }),
    ],
  },
  {
    id: 'bloom',
    label: 'graphics.bloom',
    choices: [choice('bloomOff', { 'fx.bloom.enabled': false }), choice('bloomOn', { 'fx.bloom.enabled': true })],
  },
  {
    id: 'haze',
    label: 'graphics.haze',
    choices: [choice('hazeOff', { 'fx.haze.enabled': false }), choice('hazeOn', { 'fx.haze.enabled': true })],
  },
  {
    id: 'clouds',
    label: 'graphics.clouds',
    requiresHdr: true,
    choices: [choice('cloudsOff', { 'fx.sky.cloudMode': 'off' }), choice('cloudsOn', { 'fx.sky.cloudMode': 'volume' })],
  },
  {
    id: 'water',
    label: 'graphics.water',
    choices: [choice('waterOff', { 'render.water.reflections': false }), choice('waterOn', { 'render.water.reflections': true })],
  },
  {
    id: 'weather',
    label: 'graphics.weather',
    choices: [
      choice('weatherPlain', { 'render.weatherDetail': 0 }),
      choice('weatherSheen', { 'render.weatherDetail': 1 }),
      choice('weatherFull', { 'render.weatherDetail': 2 }),
    ],
  },
  {
    id: 'vegetation',
    label: 'graphics.vegetation',
    choices: [
      choice('vegSparse', { 'render.vegetation.density': 0.3, 'render.vegetation.grass': 1, 'render.vegetation.leaves.share': 0 }),
      choice('vegMedium', { 'render.vegetation.density': 0.6, 'render.vegetation.grass': 1, 'render.vegetation.leaves.share': 0.35 }),
      choice('vegFull', { 'render.vegetation.density': 1, 'render.vegetation.grass': 1, 'render.vegetation.leaves.share': 1 }),
      choice('vegLush', { 'render.vegetation.density': 1.25, 'render.vegetation.grass': 2.5, 'render.vegetation.leaves.share': 1 }),
    ],
  },
  {
    id: 'fur',
    label: 'graphics.fur',
    choices: [
      choice('furOff', { 'render.characters.fur': false }),
      choice('furLight', { 'render.characters.fur': true, 'render.characters.maxShells': 8 }),
      choice('furFull', { 'render.characters.fur': true, 'render.characters.maxShells': 14 }),
    ],
  },
  {
    id: 'lamps',
    label: 'graphics.lamps',
    choices: [
      choice('lampsOff', { 'render.lamps.lights': 0, 'render.lamps.island': 0 }),
      choice('lampsStreet', { 'render.lamps.lights': 0, 'render.lamps.island': 3 }),
      choice('lampsFew', { 'render.lamps.lights': 2, 'render.lamps.island': 2, 'render.lamps.shadows': 0 }),
      choice('lampsAll', { 'render.lamps.lights': 4, 'render.lamps.island': 4, 'render.lamps.shadows': 0 }),
      choice('lampsShadows', { 'render.lamps.lights': 4, 'render.lamps.island': 4, 'render.lamps.shadows': 1 }),
    ],
  },
]

/** The choice of an option that a preset (or the values with overrides on it) agrees with, if any. */
export function activeChoice(option: GraphicsOption, values: PresetValues): string | undefined {
  return option.choices.find((c) => Object.entries(c.values).every(([path, v]) => values[path] === v))?.id
}
