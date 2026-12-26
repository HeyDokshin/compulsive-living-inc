import type { Game } from '../Game'
import { setLocale, type Locale } from '../i18n/i18n'
import { uiPrefs } from '../ui/prefs'
import { fitUiScale, uiScale, type UiScale } from '../ui/scale'
import { createLogger } from '../util/log'

const log = createLogger('settings')
const KEY = 'cl-settings'

export type Quality = 'low' | 'medium' | 'high' | 'ultra'
/** The player's choice: a level, or 'auto' (picked for the device; with dynamic resolution, lowered if frames run late). */
export type QualityChoice = Quality | 'auto'
export const QUALITY_LEVELS: Quality[] = ['low', 'medium', 'high', 'ultra']

/** The glass of the interface: the island seen through it, only its colours, or nothing. */
export type GlassChoice = 'clear' | 'frosted' | 'solid'

/** Engine config values per choice of the glass, over those of the quality level (which may have no renderer's glass at all). */
export const GLASS_LOOKS: Record<GlassChoice, Record<string, number | boolean>> = {
  clear: { 'fx.glass.floor': 0.64, 'fx.glass.frost': 3, 'fx.glass.pane.frost': 12, 'fx.glass.pane.tintAmount': 0.3, 'fx.glass.pane.floor': 0.66 },
  frosted: { 'fx.glass.floor': 0.73, 'fx.glass.frost': 6, 'fx.glass.pane.frost': 38, 'fx.glass.pane.tintAmount': 0.5, 'fx.glass.pane.floor': 0.76 },
  solid: {
    'fx.glass.enabled': false,
    'fx.glass.floor': 1,
    'fx.glass.frost': 0,
    'fx.glass.pane.frost': 4,
    'fx.glass.pane.tintAmount': 1,
    'fx.glass.pane.floor': 1,
  },
}

/** Per-device player preferences: kept in the browser, not in save slots. */
export interface UserSettings {
  quality: QualityChoice
  /** What 'auto' settled on for this device (lowered when even the smallest render scale was too slow). */
  autoQuality?: Quality
  master: number
  sfx: number
  ui: number
  ambient: number
  music: number
  muted: boolean
  showFps: boolean
  /** Small camera shakes (a fish biting…). */
  cameraShake: boolean
  /** Size of the whole interface: 1 — as drawn, 'auto' — by the window. */
  uiScale: UiScale
  /** How much is seen through the interface's glass. */
  glass: GlassChoice
  /** Dialogue text at once instead of letter by letter. */
  instantText: boolean
  /** UI & content language (Stage 17). */
  locale: Locale
  /** Keys the player changed: action id → codes. */
  bindings: Record<string, string[]>
  /** Options of plugins: id → value. */
  options: Record<string, string | boolean>
  /** Single effects set by hand over the quality level: option id → choice id (see GRAPHICS_OPTIONS). */
  graphics: Record<string, string>
  /** The picture's size follows the frame time (lowered when frames run late, raised back when calm). */
  dynamicResolution: boolean
  /** Which defaults these were saved over (see `readSettings`). */
  revision: number
}

export const UI_SCALES: UiScale[] = ['auto', 0.85, 1, 1.15, 1.3, 1.5]

export const DEFAULT_SETTINGS: UserSettings = {
  quality: 'auto',
  master: 0.8,
  sfx: 0.9,
  ui: 0.7,
  ambient: 0.6,
  music: 0.5,
  muted: false,
  showFps: false,
  cameraShake: true,
  uiScale: 'auto',
  glass: 'frosted',
  instantText: false,
  locale: 'ru',
  bindings: {},
  options: {},
  graphics: {},
  dynamicResolution: false,
  revision: 3,
}

/** Engine config values per quality level (paths in config · engine). */
export const QUALITY_PRESETS: Record<Quality, Record<string, number | boolean | string>> = {
  // The HDR picture with everything: MSAA on top of SMAA, 64-sample AO, the finest shadows. AO stays at half resolution: full resolution costs ~17 ms a frame more and is hardly seen (the player can turn it on in the graphics page).
  ultra: {
    'render.wetSpecularAA': 1,
    'render.lamps.occlusion': 0.9,
    'render.models.microBevel': 0.14,
    'render.models.surfaceDetail': true,
    'render.maxPixelRatio': 2,
    // as High: the frame costs what its pixels cost, and at 4 megapixels it took 17 ms on an Apple M5 Pro (3 ms less at 3)
    'render.maxPixels': 3,
    'render.supersample': 1,
    'render.shadows': true,
    'render.softShadows': true,
    'fx.gi.enabled': true,
    'fx.reflections.enabled': true,
    'render.shadowMapSize': 4096,
    'render.msaa': 4,
    'style.postfx': true,
    'style.curvature': 0.02,
    'camera.pitch': 30,
    'fx.pipeline': 'hdr',
    'fx.msaa': 2,
    'fx.smaaPreset': 'high',
    'fx.ao.enabled': true,
    'fx.glass.enabled': true,
    'fx.ao.halfRes': true,
    'fx.ao.quality': 'High',
    'fx.bloom.enabled': true,
    'fx.haze.enabled': true,
    'render.water.sceneRefraction': true,
    'render.water.localWaves': true,
    'fx.sky.cloudMode': 'volume',
    'fx.sky.cloudSteps': 24,
    'fx.haze.volume': true,
    'render.water.reflections': true,
    'render.weatherDetail': 2,
    'render.terrain.detailSize': 512,
    'render.terrain.detailNormals': true,
    'render.terrain.snowGlint': 1.8,
    'render.terrain.prints.map': 1536,
    'render.terrain.prints.deep': true,
    'render.models.style': 'auto',
    'render.lodTransition': 0.22,
    'render.lodDistance': 18,
    'render.vegetation.density': 1.25,
    'render.vegetation.grass': 2.5,
    'render.vegetation.leaves.share': 1,
    'render.lamps.lights': 4,
    'render.lamps.shadows': 1,
    'render.characters.fur': true,
    'render.characters.maxShells': 14,
    'render.characters.fabric': true,
    'render.characters.light': false,
    'render.detail.max': 256,
    // a picture stretched over a big dense screen is sharpened (see render/sharpen.ts)
    'fx.sharpen': 0.6,
  },
  high: {
    'render.wetSpecularAA': 0,
    'render.lamps.occlusion': 0,
    'render.models.microBevel': 0,
    'render.models.surfaceDetail': true,
    'render.maxPixelRatio': 2,
    'render.maxPixels': 3,
    'render.supersample': 1,
    'render.shadows': true,
    'render.softShadows': true,
    'fx.gi.enabled': true,
    'fx.reflections.enabled': true,
    'render.shadowMapSize': 2048,
    'render.msaa': 4,
    'style.postfx': true,
    'style.curvature': 0.02,
    'camera.pitch': 30,
    'fx.pipeline': 'hdr',
    'fx.msaa': 0,
    'fx.smaaPreset': 'high',
    'fx.ao.enabled': true,
    'fx.glass.enabled': true,
    'fx.ao.halfRes': true,
    'fx.ao.quality': 'Medium',
    'fx.bloom.enabled': true,
    'fx.haze.enabled': true,
    'render.water.sceneRefraction': false,
    'render.water.localWaves': false,
    'fx.sky.cloudMode': 'volume',
    'fx.sky.cloudSteps': 24,
    'fx.haze.volume': true,
    'render.water.reflections': true,
    'render.weatherDetail': 2,
    'render.terrain.detailSize': 512,
    'render.terrain.detailNormals': true,
    'render.terrain.snowGlint': 1.8,
    'render.terrain.prints.map': 1536,
    'render.terrain.prints.deep': true,
    'render.models.style': 'auto',
    'render.lodTransition': 0,
    'render.lodDistance': 18,
    'render.vegetation.density': 1,
    'render.vegetation.grass': 1,
    'render.vegetation.leaves.share': 1,
    'render.lamps.lights': 4,
    'render.lamps.shadows': 0,
    'render.characters.fur': true,
    'render.characters.maxShells': 14,
    'render.characters.fabric': true,
    'render.characters.light': false,
    'render.detail.max': 256,
    'fx.sharpen': 0.6,
  },
  // HDR at phone cost: AO at half resolution. Fur thinner (fewer shells), block close-ups up to 128 texels.
  medium: {
    'render.wetSpecularAA': 0,
    'render.lamps.occlusion': 0,
    'render.models.microBevel': 0,
    'render.models.surfaceDetail': false,
    'render.maxPixelRatio': 1.5,
    'render.maxPixels': 2.5,
    'render.supersample': 1,
    'render.shadows': true,
    'render.softShadows': false,
    'fx.gi.enabled': true,
    'fx.reflections.enabled': true,
    'render.shadowMapSize': 1024,
    'render.msaa': 2,
    'style.postfx': true,
    'style.curvature': 0.02,
    'camera.pitch': 30,
    'fx.pipeline': 'hdr',
    'fx.msaa': 0,
    'fx.smaaPreset': 'medium',
    'fx.ao.enabled': true,
    'fx.glass.enabled': true,
    'fx.ao.halfRes': true,
    'fx.ao.quality': 'Performance',
    'fx.bloom.enabled': true,
    'fx.haze.enabled': true,
    'render.water.sceneRefraction': false,
    'render.water.localWaves': false,
    'fx.sky.cloudMode': 'volume',
    'fx.sky.cloudSteps': 12,
    'fx.haze.volume': false,
    'render.water.reflections': true,
    'render.weatherDetail': 1,
    'render.terrain.detailSize': 256,
    'render.terrain.detailNormals': true,
    'render.terrain.snowGlint': 1.7,
    'render.terrain.prints.map': 1024,
    'render.terrain.prints.deep': true,
    'render.models.style': 'auto',
    'render.lodTransition': 0,
    'render.lodDistance': 12,
    'render.vegetation.density': 0.6,
    'render.vegetation.grass': 1,
    'render.vegetation.leaves.share': 0.35,
    'render.lamps.lights': 2,
    'render.lamps.shadows': 0,
    'render.characters.fur': true,
    'render.characters.maxShells': 8,
    'render.characters.fabric': true,
    'render.characters.light': false,
    'render.detail.max': 128,
    'fx.sharpen': 0,
  },
  // Simple shadows (without them things look flat), no post effects, flat world (lets the mesher merge faces: ~3× fewer triangles).
  low: {
    'render.wetSpecularAA': 0,
    'render.lamps.occlusion': 0,
    'render.models.microBevel': 0,
    'render.models.surfaceDetail': false,
    'render.maxPixelRatio': 1,
    'render.maxPixels': 1.5,
    'render.supersample': 1,
    'render.shadows': true,
    'render.softShadows': false,
    'fx.gi.enabled': false,
    'fx.reflections.enabled': false,
    'render.shadowMapSize': 1024,
    'render.msaa': 0,
    'style.postfx': false,
    // a flat world lets the ground's faces merge; without the roll there is no horizon to show, so the camera keeps looking from above
    'style.curvature': 0,
    'camera.pitch': 44,
    'fx.pipeline': 'classic',
    'fx.msaa': 0,
    'fx.smaaPreset': 'low',
    'fx.ao.enabled': false,
    'fx.glass.enabled': false,
    'fx.ao.halfRes': true,
    'fx.ao.quality': 'Performance',
    'fx.bloom.enabled': false,
    'fx.haze.enabled': false,
    'render.water.sceneRefraction': false,
    'render.water.localWaves': false,
    'fx.sky.cloudMode': 'off',
    'fx.sky.cloudSteps': 12,
    'fx.haze.volume': false,
    'render.water.reflections': false,
    'render.weatherDetail': 0,
    'render.terrain.detailSize': 128,
    'render.terrain.detailNormals': false,
    'render.terrain.snowGlint': 0,
    'render.terrain.prints.map': 512,
    'render.terrain.prints.deep': false,
    // things as plain voxel faces: a few times fewer triangles
    'render.models.style': 'blocks',
    'render.lodTransition': 0,
    'render.lodDistance': 0,
    // characters stay round with drawn faces; no fur shells or weave, block close-ups up to 64 texels
    'render.vegetation.density': 0.3,
    'render.vegetation.grass': 1,
    'render.vegetation.leaves.share': 0,
    'render.lamps.lights': 0,
    'render.lamps.shadows': 0,
    'render.characters.fur': false,
    'render.characters.maxShells': 6,
    'render.characters.fabric': false,
    'render.characters.light': true,
    'render.detail.max': 64,
    'fx.sharpen': 0,
  },
}

type PresetValues = Record<string, number | boolean | string>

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
      choice('lampsOff', { 'render.lamps.lights': 0 }),
      choice('lampsFew', { 'render.lamps.lights': 2, 'render.lamps.shadows': 0 }),
      choice('lampsAll', { 'render.lamps.lights': 4, 'render.lamps.shadows': 0 }),
      choice('lampsShadows', { 'render.lamps.lights': 4, 'render.lamps.shadows': 1 }),
    ],
  },
]

/** The choice of an option that a preset (or the values with overrides on it) agrees with, if any. */
export function activeChoice(option: GraphicsOption, values: PresetValues): string | undefined {
  return option.choices.find((c) => Object.entries(c.values).every(([path, v]) => values[path] === v))?.id
}

/** What the level's preset says, with the player's own choices over it (unknown ids are ignored). */
export function effectiveValues(level: Quality, graphics: Record<string, string>, search = globalThis.location?.search): PresetValues {
  const values: PresetValues = { ...QUALITY_PRESETS[level] }
  const query = new URLSearchParams(search)
  const living = level === 'ultra' && query.get('living') === '1'
  // the sun's light in the air belongs to High and Ultra; `?volume=0` is the way out of it on a machine it does not suit
  if (query.get('volume') === '0') values['fx.haze.volume'] = false
  const clouds = query.get('clouds')
  if (clouds === '0') values['fx.sky.cloudMode'] = 'off'
  else if (clouds === 'layers' && values['fx.sky.cloudMode'] === 'volume') values['fx.sky.cloudMode'] = 'layers'
  values['render.water.sceneReflections'] = living && query.get('water') !== '0'
  values['render.water.sceneRefraction'] = level === 'ultra' && query.get('water') !== '0' && query.get('refraction') !== '0'
  values['render.water.localWaves'] = level === 'ultra' && query.get('water') !== '0' && query.get('waves') !== '0'
  values['render.vegetation.foliageLight'] = level === 'ultra' && query.get('leaves') !== '0' ? (living ? 1 : 0.78) : 0
  // Reset the governor when switching away from the experimental Ultra profile.
  if (query.get('living') === '1') values['fx.dynamic.targetFps'] = living ? 60 : 55
  if (living) {
    values['render.maxPixels'] = 1.3
    values['fx.msaa'] = 0
  }
  for (const option of GRAPHICS_OPTIONS) {
    if (option.requiresHdr && values['fx.pipeline'] !== 'hdr') continue
    const picked = option.choices.find((c) => c.id === graphics[option.id])
    if (picked) Object.assign(values, picked.values)
  }
  return values
}

/** What the device can do, for picking a level on 'auto'. */
export interface DeviceInfo {
  /** Half-float render targets (the HDR picture). */
  hdr: boolean
  /** A coarse pointer (a phone, a tablet). */
  touch: boolean
  /** A software renderer (no GPU). */
  software: boolean
}

/** The least 'auto' goes down to on this device: without a GPU or HDR anything, otherwise a picture with light and shadows. */
export function autoFloor(device: DeviceInfo): Quality {
  return !device.hdr || device.software || device.touch ? 'low' : 'medium'
}

/** The level to draw at: the player's, or what 'auto' settled on, or a guess for the device. */
export function resolveQuality(s: Pick<UserSettings, 'quality' | 'autoQuality'>, device: DeviceInfo): Quality {
  if (s.quality !== 'auto') return QUALITY_LEVELS.includes(s.quality) ? s.quality : 'high'
  if (s.autoQuality && QUALITY_LEVELS.includes(s.autoQuality)) {
    const floor = autoFloor(device)
    return QUALITY_LEVELS.indexOf(s.autoQuality) < QUALITY_LEVELS.indexOf(floor) ? floor : s.autoQuality
  }
  if (!device.hdr || device.software) return 'low'
  return device.touch ? 'medium' : 'high'
}

/** One level down (null at the bottom). */
export function lowerQuality(q: Quality): Quality | null {
  const i = QUALITY_LEVELS.indexOf(q)
  return i > 0 ? QUALITY_LEVELS[i - 1]! : null
}

/** The device as the renderer sees it. */
export function deviceInfo(game: Game): DeviceInfo {
  return deviceOf(game.renderer.renderer.getContext())
}

/** The device as a WebGL context sees it. */
function deviceOf(gl: WebGLRenderingContext | WebGL2RenderingContext): DeviceInfo {
  let name = ''
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  } catch {
    // no name: assume a GPU
  }
  return {
    hdr: !!(gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float')),
    touch: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
    software: /swiftshader|llvmpipe|softpipe|basic render/i.test(name),
  }
}

/** Will the game start with post effects, at the level these settings give on this device? */
export function postfxAtStart(s: Pick<UserSettings, 'quality' | 'autoQuality' | 'graphics'>, device: DeviceInfo): boolean {
  return effectiveValues(resolveQuality(s, device), s.graphics ?? {})['style.postfx'] !== false
}

/**
 * The same before there is a renderer: a canvas keeps the antialiasing it was made with, so what the scene
 * will be drawn through has to be known first (`canvasAntialias`). The device is read off a context made for
 * the question and let go at once. Without WebGL 2, or without the settings, the answer is the lowest level's.
 */
export function startsWithPostfx(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return false
    const device = deviceOf(gl)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return postfxAtStart(loadUserSettings(), device)
  } catch {
    return false
  }
}

/** Settings as they were stored, brought up to date. */
export function readSettings(stored: Record<string, unknown>): UserSettings {
  // `cameraMode` (isometric or miniature) is gone: the camera is the miniature one now
  const { cameraMode: _gone, ...saved } = stored as Partial<UserSettings> & { cameraMode?: unknown }
  // All settings are stored together, so before revision 1 dynamic resolution was written down as on for everyone
  // who changed anything, and the level it had brought 'auto' down to with it: neither was the player's choice.
  if (!saved.revision) {
    delete saved.dynamicResolution
    delete saved.autoQuality
  }
  // …and before revision 2 the interface's size was 1 for everyone who had not chosen another
  if ((saved.revision ?? 0) < 2 && saved.uiScale === 1) delete saved.uiScale
  // …and before revision 3 there was one glass for all: what may stand under that name was not chosen here
  if ((saved.revision ?? 0) < 3 || !(saved.glass! in GLASS_LOOKS)) delete saved.glass
  return { ...DEFAULT_SETTINGS, ...saved, revision: DEFAULT_SETTINGS.revision }
}

export function loadUserSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    return readSettings(JSON.parse(raw) as Record<string, unknown>)
  } catch {
    return { ...DEFAULT_SETTINGS } // private mode, blocked storage…
  }
}

function store(s: UserSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // not persisted — still applied for this session
  }
}

/** Push settings into the engine config (live). */
export function applyUserSettings(game: Game, s = loadUserSettings()): void {
  try {
    const level = resolveQuality(s, deviceInfo(game))
    game.config.setMany('engine', {
      ...effectiveValues(level, s.graphics ?? {}),
      ...GLASS_LOOKS[s.glass],
      'fx.dynamic.enabled': s.dynamicResolution,
      'audio.master': s.master,
      'audio.sfx': s.sfx,
      'audio.ui': s.ui,
      'audio.ambient': s.ambient,
      'audio.music': s.music,
      'audio.muted': s.muted,
      'debug.showFps': s.showFps,
      'camera.shake': s.cameraShake ? 1 : 0,
    })
    uiPrefs.instantText.value = s.instantText
    setLocale(s.locale)
    uiScale.value = s.uiScale
    fitUiScale(game.engineConfig.ui.autoScale)
    game.input.setBindings(s.bindings)
    game.options.values.value = s.options
  } catch (e) {
    log.warn('could not apply settings:', e)
  }
}

export function updateUserSettings(game: Game, patch: Partial<UserSettings>): UserSettings {
  const next = { ...loadUserSettings(), ...patch }
  store(next)
  applyUserSettings(game, next)
  return next
}
