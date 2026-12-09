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
  'menu.islands': 'Мой остров',
  'island.save': 'Сохранить',
  'island.saved': 'Сохранено',
  'island.play': 'Играть',
  'island.download': 'Скачать копию',
  'island.downloaded': 'Копия острова скачана',
  'island.replace': 'Заменить из файла',
  'island.replaceAsk': 'Остров «{name}» заменится островом из файла. Если он ещё нужен — сначала скачайте копию.',
  'island.replaced': 'Остров загружен из файла',
  'island.fromFile': 'Остров из файла',
  'island.none': 'Острова пока нет — начните новый или загрузите файл.',
  'island.autosave': 'Игра сохраняется сама каждые пару минут.',
  'island.extras': 'Острова из прошлых версий',
  'island.extrasHint':
    'Раньше можно было держать несколько островов, теперь остров один. Эти острова лежат отдельно, пока вы не решите: скачать файл, сыграть одним из них вместо текущего (острова поменяются местами) или удалить.',
  'island.swap': 'Играть им',
  'island.swapAsk': 'Поменять местами с «{name}»? Ваш остров сохранится и останется в этом списке.',
  'island.swapped': 'Теперь ваш остров — «{name}»',
  'island.delete': 'Удалить',
  'island.deleteAsk': 'Удалить навсегда? Без скачанной копии его не вернуть.',
  'island.deleted': 'Удалено',
  'island.yes': 'Да',
  'island.no': 'Нет',
  'island.error': 'Ошибка: {msg}',
  'island.missingMods': 'нет модов: {mods}',
  'island.seed': 'сид {seed}',
  'island.hours': '{h} ч {m} мин',
  'island.minutes': '{m} мин',
  'island.dateLocale': 'ru-RU',
  'newIsland.replaces': 'Новый остров займёт место острова «{name}». Скачайте его копию, если хотите вернуться к нему.',
  'newIsland.sure': 'Остров «{name}» исчезнет, если вы не скачали его копию. Точно начать новый?',
  'newIsland.yes': 'Да, начать новый',
  'newIsland.go': 'В путь!',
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
  'settings.date': 'Дата на острове',
  'settings.date.today': 'Как на устройстве',
  'settings.date.hint':
    'Перевод даты в любую сторону начинает выбранный день. Постройки, вещи, дружба и сюжет не откатываются, а награды не выдаются дважды. Часы устройства не меняются.',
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
  'menu.islands': 'My Island',
  'island.save': 'Save',
  'island.saved': 'Saved',
  'island.play': 'Play',
  'island.download': 'Download a copy',
  'island.downloaded': 'A copy of the island was downloaded',
  'island.replace': 'Replace from file',
  'island.replaceAsk': '“{name}” will be replaced by the island in the file. If you still want it, download a copy first.',
  'island.replaced': 'Island loaded from the file',
  'island.fromFile': 'Island from a file',
  'island.none': 'No island yet: start a new one or load a file.',
  'island.autosave': 'The game saves itself every couple of minutes.',
  'island.extras': 'Islands from older versions',
  'island.extrasHint':
    'You used to be able to keep several islands; now there is one. These are kept aside until you decide: download a file, play one instead of the current island (they trade places) or delete it.',
  'island.swap': 'Play this one',
  'island.swapAsk': 'Trade places with “{name}”? Your island is saved and stays in this list.',
  'island.swapped': 'Your island is now “{name}”',
  'island.delete': 'Delete',
  'island.deleteAsk': 'Delete forever? Without a downloaded copy it cannot come back.',
  'island.deleted': 'Deleted',
  'island.yes': 'Yes',
  'island.no': 'No',
  'island.error': 'Error: {msg}',
  'island.missingMods': 'missing mods: {mods}',
  'island.seed': 'seed {seed}',
  'island.hours': '{h} h {m} min',
  'island.minutes': '{m} min',
  'island.dateLocale': 'en-GB',
  'newIsland.replaces': 'A new island takes the place of “{name}”. Download a copy if you want to come back to it.',
  'newIsland.sure': '“{name}” will be gone unless you downloaded a copy. Start a new island anyway?',
  'newIsland.yes': 'Yes, start a new one',
  'newIsland.go': "Let's go!",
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
  'settings.date': 'Island date',
  'settings.date.today': 'Same as device',
  'settings.date.hint':
    'Moving the date either way starts the chosen day. Buildings, items, friendships and the story are never rolled back, and rewards are never paid twice. The device clock is not changed.',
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
