import { signal } from '@preact/signals'
import type { Game } from '../Game'
import { setLocale, type Locale } from '../i18n/i18n'
import { uiPrefs } from '../ui/prefs'
import { fitUiScale, uiScale, type UiScale } from '../ui/scale'
import { createLogger } from '../util/log'
import { CHARACTER_LIGHT } from './characterLight'
import { deviceOf, type DeviceInfo } from './device'
import { GLASS_LOOKS, type GlassChoice } from './glassLooks'
import { GRAPHICS_OPTIONS, type PresetValues } from './graphicsOptions'

export { activeChoice, GRAPHICS_OPTIONS, type GraphicsChoice, type GraphicsOption } from './graphicsOptions'

const log = createLogger('settings')
const KEY = 'cl-settings'

export type Quality = 'low' | 'medium' | 'high' | 'ultra'
/** The player's choice: a level, or 'auto' (picked for the device; with dynamic resolution, lowered if frames run late). */
export type QualityChoice = Quality | 'auto'
export const QUALITY_LEVELS: Quality[] = ['low', 'medium', 'high', 'ultra']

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
  /** The GPU that did not keep up on this device (its name), so the picture is drawn with fewer pixels (see `drawsFewer`). */
  slowGpu?: string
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
    'render.fewer': false,
    'render.fewerPixels': 2,
    'render.slow.lateMs': 24,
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
    'render.vegetation.fine': true,
    'render.vegetation.leaves.share': 1,
    'render.lamps.lights': 4,
    'render.lamps.island': 4,
    'render.lamps.shadows': 1,
    'render.characters.fur': true,
    'render.characters.maxShells': 14,
    'render.characters.fabric': true,
    'render.characters.light': false,
    ...CHARACTER_LIGHT.ultra,
    'render.characters.pictures.color': 1,
    'render.characters.pictures.relief': 1,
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
    'render.fewer': false,
    'render.fewerPixels': 1.5,
    'render.slow.lateMs': 24,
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
    'render.vegetation.fine': true,
    'render.vegetation.leaves.share': 1,
    'render.lamps.lights': 4,
    'render.lamps.island': 4,
    'render.lamps.shadows': 0,
    'render.characters.fur': true,
    'render.characters.maxShells': 14,
    'render.characters.fabric': true,
    'render.characters.light': false,
    ...CHARACTER_LIGHT.high,
    'render.characters.pictures.color': 1,
    'render.characters.pictures.relief': 1,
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
    'render.fewer': false,
    'render.fewerPixels': 1,
    // (just over a frame at 60 Hz: with all its pixels an M1 takes 23 ms here; above Medium a faster GPU may take as long, and its picture stays whole)
    'render.slow.lateMs': 18,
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
    'render.vegetation.fine': false,
    'render.vegetation.leaves.share': 0.35,
    'render.lamps.lights': 2,
    'render.lamps.island': 2,
    'render.lamps.shadows': 0,
    'render.characters.fur': true,
    'render.characters.maxShells': 8,
    'render.characters.fabric': true,
    'render.characters.light': false,
    ...CHARACTER_LIGHT.medium,
    'render.characters.pictures.color': 0.5,
    'render.characters.pictures.relief': 0.5,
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
    'render.fewer': false,
    'render.fewerPixels': 1.5,
    'render.slow.lateMs': 24,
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
    // characters from their light files, without fur; no weave, block close-ups up to 64 texels
    'render.vegetation.density': 0.3,
    'render.vegetation.grass': 1,
    'render.vegetation.fine': false,
    'render.vegetation.leaves.share': 0,
    'render.lamps.lights': 0,
    // no lamp lights in rooms (their pools are painted), but the street is lit: a few numbers the ground reads at night
    'render.lamps.island': 3,
    'render.lamps.shadows': 0,
    'render.characters.fur': false,
    'render.characters.maxShells': 6,
    'render.characters.fabric': false,
    'render.characters.light': true,
    ...CHARACTER_LIGHT.low,
    'render.characters.pictures.color': 1,
    'render.characters.pictures.relief': 1,
    'render.detail.max': 64,
    'fx.sharpen': 0,
  },
}

/** Has the player said how many pixels the picture is to have? Then the game does not decide it. */
const pixelsPicked = (graphics: Record<string, string> = {}): boolean => ['pixels', 'resolution', 'supersample'].some((id) => graphics[id])

/** Is the picture drawn with fewer pixels because this very GPU was found not to keep up (`slowGpu.ts`)? */
export function drawsFewer(s: Pick<UserSettings, 'graphics' | 'slowGpu' | 'dynamicResolution'>, device: DeviceInfo): boolean {
  return !!device.name && s.slowGpu === device.name && !s.dynamicResolution && !pixelsPicked(s.graphics)
}

/** What the settings come to on this device: the level's preset, fewer pixels for a slow GPU, the player's own choices. */
export const valuesOn = (device: DeviceInfo, s: UserSettings): PresetValues =>
  effectiveValues(resolveQuality(s, device), s.graphics ?? {}, undefined, drawsFewer(s, device))

/** What the level's preset says, with the player's own choices over it (unknown ids are ignored); `fewer`: for a slow GPU. */
export function effectiveValues(level: Quality, graphics: Record<string, string>, search = globalThis.location?.search, fewer = false): PresetValues {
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
  if (fewer) values['render.fewer'] = true
  for (const option of GRAPHICS_OPTIONS) {
    if (option.requiresHdr && values['fx.pipeline'] !== 'hdr') continue
    const picked = option.choices.find((c) => c.id === graphics[option.id])
    if (picked) Object.assign(values, picked.values)
  }
  return values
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
  if ((saved.revision ?? 0) < 3 || !Object.hasOwn(GLASS_LOOKS, saved.glass ?? '')) delete saved.glass
  return { ...DEFAULT_SETTINGS, ...saved, revision: DEFAULT_SETTINGS.revision }
}

export function loadUserSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    return readSettings(JSON.parse(raw) as Record<string, unknown>)
  } catch {
    return { ...(userSettings.peek() ?? DEFAULT_SETTINGS) } // private mode, blocked storage…
  }
}

/** The settings as they stand now, for who shows them: they also change by themselves (`onTooSlow`). Null until first changed. */
export const userSettings = signal<UserSettings | null>(null)

function store(s: UserSettings): void {
  userSettings.value = s
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // not persisted — still applied for this session
  }
}

/** Push settings into the engine config (live). */
export function applyUserSettings(game: Game, s = loadUserSettings()): void {
  try {
    const device = deviceInfo(game)
    game.config.setMany('engine', {
      ...valuesOn(device, s),
      'render.slow.watch': !game.testing && !device.software && !drawsFewer(s, device) && !pixelsPicked(s.graphics),
      ...GLASS_LOOKS[s.glass],
      // (a phone has neither the memory for them nor a screen to see them on)
      ...(device.touch ? { 'render.vegetation.fine': false, 'render.picturesKept': 60 } : {}),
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
