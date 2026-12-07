import { signal } from '@preact/signals'

export type Locale = 'ru' | 'en'

export const LOCALES: Array<{ id: Locale; label: string }> = [
  { id: 'ru', label: 'Русский' },
  { id: 'en', label: 'English' },
]

/** Active UI & content locale (reactive signal: components reading `t(...)` re-render on change). */
export const locale = signal<Locale>('ru')

const dicts: Record<Locale, Map<string, string>> = {
  ru: new Map(),
  en: new Map(),
}

/** Register localized strings for a locale (plugins/mods call this on setup). */
export function registerStrings(lang: Locale, entries: Record<string, string>): void {
  const target = dicts[lang]
  for (const [k, v] of Object.entries(entries)) target.set(k, v)
}

/** Switch active locale. */
export function setLocale(lang: Locale): void {
  if (lang === 'ru' || lang === 'en') locale.value = lang
}

/**
 * Translate a key in the active locale, falling back to Russian, then the key itself.
 * Supports `{name}` interpolation.
 */
export function t(key: string, vars?: Record<string, string | number>): string {
  const lang = locale.value
  let out = dicts[lang].get(key) ?? dicts.ru.get(key) ?? key
  if (vars) {
    for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v))
  }
  return out
}

// Core engine UI strings (Russian + English)
registerStrings('ru', {
  'menu.continue': 'Продолжить',
  'menu.newIsland': 'Новый остров',
  'menu.islands': 'Острова',
  'menu.mods': 'Моды',
  'menu.settings': 'Настройки',
  'menu.resume': 'Вернуться на остров',
  'menu.save': 'Сохранить',
  'menu.title': 'Главное меню',
  'settings.picture': 'Картинка',
  'settings.sound': 'Звук',
  'settings.interface': 'Интерфейс',
  'settings.keys': 'Управление',
  'settings.island': 'Остров',
  'settings.quality': 'Качество графики',
  'settings.quality.auto': 'Авто',
  'settings.quality.auto.hint': 'по устройству; понижается, если кадры не успевают',
  'settings.quality.low': 'Низкое',
  'settings.quality.low.hint': 'без теней и эффектов, ровный мир',
  'settings.quality.medium': 'Среднее',
  'settings.quality.medium.hint': 'HDR, мягкие тени, AO в полразрешения, tilt-shift',
  'settings.quality.high': 'Высокое',
  'settings.quality.high.hint': 'HDR, AO, свечение, глубина резкости',
  'settings.quality.ultra': 'Ультра',
  'settings.quality.ultra.hint': 'всё на максимум: MSAA, тени 4K, точный AO',
  'settings.quality.now': 'сейчас: {label}',
  'settings.camera': 'Камера',
  'settings.camera.ortho': 'Изометрия',
  'settings.camera.miniature': 'Миниатюра',
  'settings.cameraShake': 'Тряска камеры',
  'settings.showFps': 'Показывать FPS',
  'settings.language': 'Язык',
  'settings.uiScale': 'Размер интерфейса',
  'settings.instantText': 'Реплики сразу целиком',
  'settings.master': 'Общая громкость',
  'settings.music': 'Музыка',
  'settings.ambient': 'Природа',
  'settings.sfx': 'Звуки',
  'settings.uiSound': 'Интерфейс',
  'settings.muted': 'Без звука',
  'photo.title': 'Фоторежим',
  'photo.snap': '📸 Снять',
  'photo.saved': 'Снимок сохранён 📸',
  'photo.failed': 'Снимок не получился',
  'photo.filter.natural': 'Естественный',
  'photo.filter.golden': 'Золотой час',
  'photo.filter.pastel': 'Пастель',
  'photo.filter.vintage': 'Плёнка',
  'photo.filter.crisp': 'Свежий',
})

registerStrings('en', {
  'menu.continue': 'Continue',
  'menu.newIsland': 'New Island',
  'menu.islands': 'Islands',
  'menu.mods': 'Mods',
  'menu.settings': 'Settings',
  'menu.resume': 'Back to Island',
  'menu.save': 'Save',
  'menu.title': 'Title Screen',
  'settings.picture': 'Graphics',
  'settings.sound': 'Sound',
  'settings.interface': 'Interface',
  'settings.keys': 'Controls',
  'settings.island': 'Island',
  'settings.quality': 'Graphics quality',
  'settings.quality.auto': 'Auto',
  'settings.quality.auto.hint': 'matched to device; steps down if frames run late',
  'settings.quality.low': 'Low',
  'settings.quality.low.hint': 'no shadows or post-effects, flat world',
  'settings.quality.medium': 'Medium',
  'settings.quality.medium.hint': 'HDR, soft shadows, half-res AO, tilt-shift',
  'settings.quality.high': 'High',
  'settings.quality.high.hint': 'HDR, AO, bloom, depth of field',
  'settings.quality.ultra': 'Ultra',
  'settings.quality.ultra.hint': 'maxed out: MSAA, 4K shadows, full-res AO',
  'settings.quality.now': 'now: {label}',
  'settings.camera': 'Camera',
  'settings.camera.ortho': 'Isometric',
  'settings.camera.miniature': 'Miniature',
  'settings.cameraShake': 'Camera shake',
  'settings.showFps': 'Show FPS',
  'settings.language': 'Language',
  'settings.uiScale': 'Interface scale',
  'settings.instantText': 'Instant dialogue text',
  'settings.master': 'Master volume',
  'settings.music': 'Music',
  'settings.ambient': 'Ambience',
  'settings.sfx': 'Sound effects',
  'settings.uiSound': 'UI sounds',
  'settings.muted': 'Mute all',
  'photo.title': 'Photo Mode',
  'photo.snap': '📸 Capture',
  'photo.saved': 'Photo saved 📸',
  'photo.failed': 'Could not capture photo',
  'photo.filter.natural': 'Natural',
  'photo.filter.golden': 'Golden Hour',
  'photo.filter.pastel': 'Pastel',
  'photo.filter.vintage': 'Vintage',
  'photo.filter.crisp': 'Crisp',
})
