import type { Game } from '../Game'
import { setLocale, type Locale } from '../i18n/i18n'
import { uiPrefs } from '../ui/prefs'
import { createLogger } from '../util/log'

const log = createLogger('settings')
const KEY = 'cl-settings'

export type Quality = 'low' | 'medium' | 'high' | 'ultra'
/** The player's choice: a level, or 'auto' (picked for the device, lowered if frames run late). */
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
  /** Camera projection: classic orthographic isometry or telephoto miniature perspective (B6). */
  cameraMode: 'ortho' | 'miniature'
  /** Size of the whole interface (1 = normal). */
  uiScale: number
  /** Dialogue text at once instead of letter by letter. */
  instantText: boolean
  /** UI & content language (Stage 17). */
  locale: Locale
  /** Keys the player changed: action id → codes. */
  bindings: Record<string, string[]>
  /** Options of plugins: id → value. */
  options: Record<string, string | boolean>
}

export const UI_SCALES = [0.85, 1, 1.15, 1.3, 1.5]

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
  cameraMode: 'ortho',
  uiScale: 1,
  instantText: false,
  locale: 'ru',
  bindings: {},
  options: {},
}

/** Engine config values per quality level (paths in config · engine). */
export const QUALITY_PRESETS: Record<Quality, Record<string, number | boolean | string>> = {
  // The HDR picture with everything: MSAA on top of SMAA, the finest AO and shadows.
  ultra: {
    'render.maxPixelRatio': 2,
    'render.shadows': true,
    'render.softShadows': true,
    'fx.gi.enabled': true,
    'render.shadowMapSize': 4096,
    'render.msaa': 4,
    'style.postfx': true,
    'style.tiltShift': 0.9,
    'style.curvature': 0.0025,
    'fx.pipeline': 'hdr',
    'fx.msaa': 4,
    'fx.ao.enabled': true,
    'fx.ao.halfRes': false,
    'fx.ao.quality': 'High',
    'fx.bloom.enabled': true,
    'fx.focus.mode': 'depth',
    'fx.haze.enabled': true,
    'render.water.reflections': true,
    'render.terrain.detailSize': 512,
    'render.terrain.snowGlint': 1.8,
    'render.models.style': 'auto',
    'render.vegetation.density': 1.25,
    'render.lamps.lights': 4,
    'render.lamps.shadows': 1,
    'render.characters.fur': true,
    'render.characters.maxShells': 14,
    'render.characters.fabric': true,
    'render.detail.max': 256,
  },
  high: {
    'render.maxPixelRatio': 2,
    'render.shadows': true,
    'render.softShadows': true,
    'fx.gi.enabled': true,
    'render.shadowMapSize': 2048,
    'render.msaa': 4,
    'style.postfx': true,
    'style.tiltShift': 0.9,
    'style.curvature': 0.0025,
    'fx.pipeline': 'hdr',
    'fx.msaa': 0,
    'fx.ao.enabled': true,
    'fx.ao.halfRes': true,
    'fx.ao.quality': 'High',
    'fx.bloom.enabled': true,
    'fx.focus.mode': 'depth',
    'fx.haze.enabled': true,
    'render.water.reflections': true,
    'render.terrain.detailSize': 512,
    'render.terrain.snowGlint': 1.8,
    'render.models.style': 'auto',
    'render.vegetation.density': 1,
    'render.lamps.lights': 4,
    'render.lamps.shadows': 0,
    'render.characters.fur': true,
    'render.characters.maxShells': 14,
    'render.characters.fabric': true,
    'render.detail.max': 256,
  },
  // HDR at phone cost: AO at half resolution, tilt-shift instead of depth of field. Fur thinner (fewer shells), block close-ups up to 128 texels.
  medium: {
    'render.maxPixelRatio': 1.5,
    'render.shadows': true,
    'render.softShadows': false,
    'fx.gi.enabled': true,
    'render.shadowMapSize': 1024,
    'render.msaa': 2,
    'style.postfx': true,
    'style.tiltShift': 0.9,
    'style.curvature': 0.0025,
    'fx.pipeline': 'hdr',
    'fx.msaa': 0,
    'fx.ao.enabled': true,
    'fx.ao.halfRes': true,
    'fx.ao.quality': 'Performance',
    'fx.bloom.enabled': true,
    'fx.focus.mode': 'tilt',
    'fx.haze.enabled': true,
    'render.water.reflections': true,
    'render.terrain.detailSize': 256,
    'render.terrain.snowGlint': 1.4,
    'render.models.style': 'auto',
    'render.vegetation.density': 0.6,
    'render.lamps.lights': 2,
    'render.lamps.shadows': 0,
    'render.characters.fur': true,
    'render.characters.maxShells': 8,
    'render.characters.fabric': true,
    'render.detail.max': 128,
  },
  // No shadows or post effects, flat world (lets the mesher merge faces: ~3× fewer triangles).
  low: {
    'render.maxPixelRatio': 1,
    'render.shadows': false,
    'render.softShadows': false,
    'fx.gi.enabled': false,
    'render.shadowMapSize': 512,
    'render.msaa': 0,
    'style.postfx': false,
    'style.tiltShift': 0,
    'style.curvature': 0,
    'fx.pipeline': 'classic',
    'fx.msaa': 0,
    'fx.ao.enabled': false,
    'fx.ao.halfRes': true,
    'fx.ao.quality': 'Performance',
    'fx.bloom.enabled': false,
    'fx.focus.mode': 'off',
    'fx.haze.enabled': false,
    'render.water.reflections': false,
    'render.terrain.detailSize': 128,
    'render.terrain.snowGlint': 0,
    // things as plain voxel faces: a few times fewer triangles
    'render.models.style': 'blocks',
    // characters stay round with drawn faces; no fur shells or weave, block close-ups up to 64 texels
    'render.vegetation.density': 0.3,
    'render.lamps.lights': 0,
    'render.lamps.shadows': 0,
    'render.characters.fur': false,
    'render.characters.maxShells': 6,
    'render.characters.fabric': false,
    'render.detail.max': 64,
  },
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

/** The level to draw at: the player's, or what 'auto' settled on, or a guess for the device. */
export function resolveQuality(s: Pick<UserSettings, 'quality' | 'autoQuality'>, device: DeviceInfo): Quality {
  if (s.quality !== 'auto') return QUALITY_LEVELS.includes(s.quality) ? s.quality : 'high'
  if (s.autoQuality && QUALITY_LEVELS.includes(s.autoQuality)) return s.autoQuality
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
  const r = game.renderer.renderer
  let name = ''
  try {
    const gl = r.getContext()
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  } catch {
    // no name: assume a GPU
  }
  const ext = r.extensions
  return {
    hdr: ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float'),
    touch: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
    software: /swiftshader|llvmpipe|softpipe|basic render/i.test(name),
  }
}

export function loadUserSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<UserSettings>) } : { ...DEFAULT_SETTINGS }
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
    for (const [path, value] of Object.entries(QUALITY_PRESETS[resolveQuality(s, deviceInfo(game))])) game.config.set('engine', path, value)
    game.config.set('engine', 'audio.master', s.master)
    game.config.set('engine', 'audio.sfx', s.sfx)
    game.config.set('engine', 'audio.ui', s.ui)
    game.config.set('engine', 'audio.ambient', s.ambient)
    game.config.set('engine', 'audio.music', s.music)
    game.config.set('engine', 'audio.muted', s.muted)
    game.config.set('engine', 'debug.showFps', s.showFps)
    game.config.set('engine', 'camera.shake', s.cameraShake ? 1 : 0)
    game.config.set('engine', 'camera.mode', s.cameraMode === 'miniature' ? 'miniature' : 'ortho')
    uiPrefs.instantText.value = s.instantText
    setLocale(s.locale)
    document.documentElement.style.setProperty('--ui-zoom', String(s.uiScale))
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
