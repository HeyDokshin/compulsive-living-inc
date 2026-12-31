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

type Vars = Record<string, string | number>

/** What the braces of a line stand for put in, as it is: a name with `$` in it is no pattern. */
function fill(line: string, vars?: Vars): string {
  let out = line
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, () => String(v))
  return out
}

/** The words of every phrase, by the Russian it is kept as. */
const phrases = new Map<string, () => string>()
/** Phrases being said right now: one whose words are its own text says that text, not itself again. */
const saying = new Set<string>()
/** A phrase is being made: its words are Russian whatever the language is. */
let making = false
const spoken = (): Locale => (making ? 'ru' : locale.value)

/**
 * A text to keep and show later (a name in a registry, a name of an entity), made of other texts or standing
 * for a key: `phrase(() => `${t(piece)} (${t(colour)})`)`. It is kept in Russian; shown through `t`, as any
 * text of the content is, it is made again in the language of the moment. A text translated before it is
 * kept would stay in the language it was made in, and one glued together is in no dictionary.
 */
export function phrase(words: () => string): string {
  const outer = making
  making = true
  try {
    const text = words()
    phrases.set(text, words)
    return text
  } finally {
    making = outer
  }
}

function sayPhrase(text: string): string | undefined {
  const words = saying.has(text) ? undefined : phrases.get(text)
  if (!words) return undefined
  saying.add(text)
  try {
    return words()
  } finally {
    saying.delete(text)
  }
}

/**
 * Translate a key in the active locale, falling back to Russian, then the key itself. A phrase says its own words
 * first: the same Russian text may stand in the dictionary with another English.
 * Supports `{name}` interpolation.
 */
export function t(key: string, vars?: Vars): string {
  const lang = spoken()
  return fill((lang === 'ru' ? undefined : sayPhrase(key)) ?? dicts[lang].get(key) ?? dicts.ru.get(key) ?? key, vars)
}

/** How each language writes numbers and dates, and which form of a word goes with a number. */
const TAGS: Record<Locale, string> = { ru: 'ru-RU', en: 'en-GB' }
const numbers = { ru: new Intl.NumberFormat(TAGS.ru), en: new Intl.NumberFormat(TAGS.en) } satisfies Record<Locale, Intl.NumberFormat>
const forms = { ru: new Intl.PluralRules(TAGS.ru), en: new Intl.PluralRules(TAGS.en) } satisfies Record<Locale, Intl.PluralRules>

/** The active language as `Intl` and `toLocale…String` want it: for dates and times. */
export function localeTag(): string {
  return TAGS[spoken()]
}

/** A number as the active language writes it: 12 500 or 12,500. */
export function formatNumber(n: number): string {
  return numbers[spoken()].format(n)
}

/**
 * A line with a number in it, in the form of the word that goes with the number: the keys are
 * `key.one`, `key.few`, `key.many`, `key.other` (Russian has three forms, English two), and `{n}` is the
 * number as the language writes it. A form nobody wrote is `key.other`; a line nobody wrote in the active
 * language is the Russian one.
 */
export function tn(key: string, n: number, vars?: Vars): string {
  const lang = spoken()
  const line =
    dicts[lang].get(`${key}.${forms[lang].select(n)}`) ??
    dicts[lang].get(`${key}.other`) ??
    dicts.ru.get(`${key}.${forms.ru.select(n)}`) ??
    dicts.ru.get(`${key}.other`) ??
    key
  return fill(line.replaceAll('{n}', formatNumber(n)), vars)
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
  'island.copyName': '{name} (копия до загрузки)',
  'island.swap': 'Играть им',
  'island.swapAsk': 'Поменять местами с «{name}»? Ваш остров сохранится и останется в этом списке.',
  'island.swapped': 'Теперь ваш остров — «{name}»',
  'island.delete': 'Удалить',
  'island.deleteAsk': 'Удалить навсегда? Без скачанной копии его не вернуть.',
  'island.deleted': 'Удалено',
  'island.listChanged': 'этот остров с тех пор сменился в другом окне игры — посмотрите список ещё раз',
  'otherWindow.title': 'Остров сохранён в другом окне',
  'otherWindow.stored': 'В другом окне или вкладке сохранён остров «{name}»: {date}, сыграно {time}.',
  'otherWindow.here':
    'Чтобы его не стереть, это окно больше ничего не сохраняет. Загрузите сохранённый остров и играйте в одном окне. Если здесь осталось что-то нужное, сначала скачайте копию.',
  'otherWindow.download': 'Скачать копию отсюда',
  'otherWindow.load': 'Загрузить сохранённый',
  'island.yes': 'Да',
  'island.no': 'Нет',
  'island.error': 'Ошибка: {msg}',
  'island.missingMods': 'нет модов: {mods}',
  'island.seed': 'сид {seed}',
  'island.hours': '{h} ч {m} мин',
  'island.minutes': '{m} мин',
  'island.dateLocale': 'ru-RU',
  'save.unread':
    'Часть сохранения не загрузилась ({what}). В файле она осталась как была, копия острова лежит рядом — обновите игру или моды и загрузите остров снова.',
  'save.unread.data': 'не прочитались данные: {plugins}',
  'save.unread.stopped': 'не запустились: {plugins}',
  'save.unread.lost': 'не восстановилось предметов и жителей: {count}',
  'save.unread.held': 'Пока это не исправлено, новое в этих частях игры не сохраняется.',
  'newIsland.replaces': 'Новый остров займёт место острова «{name}». Скачайте его копию, если хотите вернуться к нему.',
  'newIsland.sure': 'Остров «{name}» исчезнет, если вы не скачали его копию. Точно начать новый?',
  'newIsland.yes': 'Да, начать новый',
  'newIsland.go': 'В путь!',
  'menu.mods': 'Моды',
  'menu.settings': 'Настройки',
  'menu.title': 'Главное меню',
  'settings.picture': 'Картинка',
  'settings.sound': 'Звук',
  'settings.interface': 'Интерфейс',
  'settings.keys': 'Управление',
  'settings.island': 'Остров',
  'settings.date': 'Дата на острове',
  'settings.date.today': 'Как на устройстве',
  'settings.date.hint':
    'Новая дата наступает, когда вы выйдете из поля или нажмёте Enter. Перевод даты в любую сторону начинает выбранный день. Постройки, вещи, дружба и сюжет не откатываются, а награды не выдаются дважды. Часы устройства не меняются.',
  'settings.quality': 'Качество графики',
  'settings.quality.auto': 'Авто',
  'settings.quality.auto.hint': 'по устройству',
  'settings.quality.low': 'Низкое',
  'settings.quality.low.hint': 'без теней и эффектов, ровный мир',
  'settings.quality.medium': 'Среднее',
  'settings.quality.medium.hint': 'HDR, мягкие тени, AO в полразрешения',
  'settings.quality.high': 'Высокое',
  'settings.quality.high.hint': 'HDR, AO, свечение',
  'settings.quality.ultra': 'Ультра',
  'settings.quality.ultra.hint': 'максимум: точный AO, тени 4K, MSAA',
  'settings.quality.now': 'сейчас: {label}',
  'settings.graphics': 'Графика',
  'graphics.hint': 'Каждый эффект можно задать отдельно поверх уровня качества. Дорогие — справа.',
  'graphics.reset': 'Как в уровне качества',
  'graphics.dynamic': 'Динамическое разрешение',
  'graphics.dynamic.hint':
    'Картинка становится чуть мягче, когда кадры не успевают, и возвращается, когда всё спокойно. Если и это не помогает, качество «Авто» понижается.',
  'graphics.resolution': 'Разрешение',
  'graphics.res1': '1×',
  'graphics.res15': '1.5×',
  'graphics.res2': 'Retina 2×',
  'graphics.pixels': 'Чёткость картинки',
  'graphics.pxFewer': 'Быстрее',
  'graphics.pxAll': 'Чётче',
  'graphics.supersample': 'Суперсэмплинг',
  'graphics.ss100': 'Выкл',
  'graphics.ss125': '125%',
  'graphics.ss150': '150%',
  'graphics.aa': 'Сглаживание',
  'graphics.aaSmaa': 'SMAA',
  'graphics.aaMsaa2': '+ MSAA 2×',
  'graphics.aaMsaa4': '+ MSAA 4×',
  'graphics.shadows': 'Тени',
  'graphics.shOff': 'Нет',
  'graphics.shSimple': 'Простые',
  'graphics.shSoft': 'Мягкие',
  'graphics.shFine': 'Тонкие 4K',
  'graphics.ao': 'Тени в складках (AO)',
  'graphics.aoOff': 'Нет',
  'graphics.aoFast': 'Быстрые',
  'graphics.aoHalf': 'Среднее',
  'graphics.aoFine': 'Точное',
  'graphics.aoFull': 'Полное разрешение',
  'graphics.aoMax': 'Макс',
  'graphics.bloom': 'Свечение',
  'graphics.bloomOff': 'Выкл',
  'graphics.bloomOn': 'Вкл',
  'graphics.clouds': 'Объёмные облака и тени',
  'graphics.cloudsOff': 'Выкл',
  'graphics.cloudsOn': 'Вкл',
  'graphics.haze': 'Дымка и лучи',
  'graphics.hazeOff': 'Выкл',
  'graphics.hazeOn': 'Вкл',
  'graphics.water': 'Отражения в воде',
  'graphics.waterOff': 'Выкл',
  'graphics.waterOn': 'Вкл',
  'graphics.weather': 'Погода на предметах',
  'graphics.weatherPlain': 'Снег',
  'graphics.weatherSheen': 'Снег, блеск и свет ламп',
  'graphics.weatherFull': 'Всё и сухие навесы',
  'graphics.vegetation': 'Трава и цветы',
  'graphics.vegSparse': 'Редкая',
  'graphics.vegMedium': 'Средняя',
  'graphics.vegFull': 'Густая',
  'graphics.vegLush': 'Пышная',
  'graphics.fur': 'Мех персонажей',
  'graphics.furOff': 'Нет',
  'graphics.furLight': 'Лёгкий',
  'graphics.furFull': 'Полный',
  'graphics.lamps': 'Свет фонарей',
  'graphics.lampsOff': 'Нет',
  'graphics.lampsStreet': 'На улице',
  'graphics.lampsFew': 'Два',
  'graphics.lampsAll': 'Четыре',
  'graphics.lampsShadows': 'С тенями',
  'settings.cameraShake': 'Тряска камеры',
  'settings.showFps': 'Показывать FPS',
  'settings.language': 'Язык',
  'settings.uiScale': 'Размер интерфейса',
  'settings.uiScale.auto': 'По окну',
  'settings.glass': 'Стекло',
  'settings.glass.clear': 'Прозрачное',
  'settings.glass.frosted': 'Матовое',
  'settings.glass.solid': 'Без прозрачности',
  'settings.instantText': 'Реплики сразу целиком',
  'settings.master': 'Общая громкость',
  'settings.music': 'Музыка',
  'settings.ambient': 'Природа',
  'settings.sfx': 'Звуки',
  'settings.uiSound': 'Интерфейс',
  'settings.muted': 'Без звука',
  'pad.done': 'Готово',
  'settings.kept': 'Настройки хранятся в этом браузере и не зависят от сохранений.',
  'settings.keys.taken': '«{key}» была у «{action}» — там её больше нет.',
  'settings.keys.press': 'Нажмите клавишу или кнопку… (Esc, Start — отмена)',
  'settings.keys.none': 'нет клавиши',
  'settings.keys.hint': 'Выберите действие, потом нажмите новую клавишу или кнопку контроллера.',
  'settings.keys.reset': 'Сбросить',
  'photo.snap': 'Снять',
  'photo.further': 'Дальше',
  'photo.saved': 'Снимок сохранён',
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
  'island.copyName': '{name} (copy before loading)',
  'island.swap': 'Play this one',
  'island.swapAsk': 'Trade places with “{name}”? Your island is saved and stays in this list.',
  'island.swapped': 'Your island is now “{name}”',
  'island.delete': 'Delete',
  'island.deleteAsk': 'Delete forever? Without a downloaded copy it cannot come back.',
  'island.deleted': 'Deleted',
  'island.listChanged': 'this island has changed since in another window of the game: look at the list again',
  'otherWindow.title': 'The island was saved in another window',
  'otherWindow.stored': 'Another window or tab has saved the island “{name}”: {date}, {time} played.',
  'otherWindow.here':
    'So as not to erase it, this window saves nothing any more. Load the saved island and play in one window. If something here is still needed, download a copy first.',
  'otherWindow.download': 'Download a copy from here',
  'otherWindow.load': 'Load the saved one',
  'island.yes': 'Yes',
  'island.no': 'No',
  'island.error': 'Error: {msg}',
  'island.missingMods': 'missing mods: {mods}',
  'island.seed': 'seed {seed}',
  'island.hours': '{h} h {m} min',
  'island.minutes': '{m} min',
  'island.dateLocale': 'en-GB',
  'save.unread':
    'Part of the save did not load ({what}). It is still in the file as it was, and a copy of the island is kept beside it: update the game or the mods and load the island again.',
  'save.unread.data': 'data not read: {plugins}',
  'save.unread.stopped': 'did not start: {plugins}',
  'save.unread.lost': 'things and residents not restored: {count}',
  'save.unread.held': 'Until this is put right, new progress in these parts of the game is not saved.',
  'newIsland.replaces': 'A new island takes the place of “{name}”. Download a copy if you want to come back to it.',
  'newIsland.sure': '“{name}” will be gone unless you downloaded a copy. Start a new island anyway?',
  'newIsland.yes': 'Yes, start a new one',
  'newIsland.go': "Let's go!",
  'menu.mods': 'Mods',
  'menu.settings': 'Settings',
  'menu.title': 'Title Screen',
  'settings.picture': 'Picture',
  'settings.sound': 'Sound',
  'settings.interface': 'Interface',
  'settings.keys': 'Controls',
  'settings.island': 'Island',
  'settings.date': 'Island date',
  'settings.date.today': 'Same as device',
  'settings.date.hint':
    'A new date comes when you leave the field or press Enter. Moving the date either way starts the chosen day. Buildings, items, friendships and the story are never rolled back, and rewards are never paid twice. The device clock is not changed.',
  'settings.quality': 'Graphics quality',
  'settings.quality.auto': 'Auto',
  'settings.quality.auto.hint': 'matched to device',
  'settings.quality.low': 'Low',
  'settings.quality.low.hint': 'no shadows or post-effects, flat world',
  'settings.quality.medium': 'Medium',
  'settings.quality.medium.hint': 'HDR, soft shadows, half-res AO',
  'settings.quality.high': 'High',
  'settings.quality.high.hint': 'HDR, AO, bloom',
  'settings.quality.ultra': 'Ultra',
  'settings.quality.ultra.hint': 'maxed out: fine AO, 4K shadows, MSAA',
  'settings.quality.now': 'now: {label}',
  'settings.graphics': 'Graphics',
  'graphics.hint': 'Every effect can be set on its own over the quality level. The costly ones are on the right.',
  'graphics.reset': 'As in the quality level',
  'graphics.dynamic': 'Dynamic resolution',
  'graphics.dynamic.hint':
    'The picture gets a little softer when frames run late and comes back when all is calm. If that is not enough, Auto quality steps down.',
  'graphics.resolution': 'Resolution',
  'graphics.res1': '1×',
  'graphics.res15': '1.5×',
  'graphics.res2': 'Retina 2×',
  'graphics.pixels': 'Picture sharpness',
  'graphics.pxFewer': 'Faster',
  'graphics.pxAll': 'Sharper',
  'graphics.supersample': 'Supersampling',
  'graphics.ss100': 'Off',
  'graphics.ss125': '125%',
  'graphics.ss150': '150%',
  'graphics.aa': 'Anti-aliasing',
  'graphics.aaSmaa': 'SMAA',
  'graphics.aaMsaa2': '+ MSAA 2×',
  'graphics.aaMsaa4': '+ MSAA 4×',
  'graphics.shadows': 'Shadows',
  'graphics.shOff': 'Off',
  'graphics.shSimple': 'Simple',
  'graphics.shSoft': 'Soft',
  'graphics.shFine': 'Fine 4K',
  'graphics.ao': 'Contact shadows (AO)',
  'graphics.aoOff': 'Off',
  'graphics.aoFast': 'Fast',
  'graphics.aoHalf': 'Medium',
  'graphics.aoFine': 'Fine',
  'graphics.aoFull': 'Full resolution',
  'graphics.aoMax': 'Max',
  'graphics.bloom': 'Glow',
  'graphics.bloomOff': 'Off',
  'graphics.bloomOn': 'On',
  'graphics.clouds': 'Volumetric clouds and shadows',
  'graphics.cloudsOff': 'Off',
  'graphics.cloudsOn': 'On',
  'graphics.haze': 'Haze and rays',
  'graphics.hazeOff': 'Off',
  'graphics.hazeOn': 'On',
  'graphics.water': 'Water reflections',
  'graphics.waterOff': 'Off',
  'graphics.waterOn': 'On',
  'graphics.weather': 'Weather on things',
  'graphics.weatherPlain': 'Snow',
  'graphics.weatherSheen': 'Snow, shine and lamplight',
  'graphics.weatherFull': 'All and dry eaves',
  'graphics.vegetation': 'Grass and flowers',
  'graphics.vegSparse': 'Sparse',
  'graphics.vegMedium': 'Medium',
  'graphics.vegFull': 'Dense',
  'graphics.vegLush': 'Lush',
  'graphics.fur': 'Character fur',
  'graphics.furOff': 'Off',
  'graphics.furLight': 'Light',
  'graphics.furFull': 'Full',
  'graphics.lamps': 'Lamp light',
  'graphics.lampsOff': 'Off',
  'graphics.lampsStreet': 'Outdoors',
  'graphics.lampsFew': 'Two',
  'graphics.lampsAll': 'Four',
  'graphics.lampsShadows': 'With shadows',
  'settings.cameraShake': 'Camera shake',
  'settings.showFps': 'Show FPS',
  'settings.language': 'Language',
  'settings.uiScale': 'Interface scale',
  'settings.uiScale.auto': 'By the window',
  'settings.glass': 'Glass',
  'settings.glass.clear': 'Clear',
  'settings.glass.frosted': 'Frosted',
  'settings.glass.solid': 'Not see-through',
  'settings.instantText': 'Instant dialogue text',
  'settings.master': 'Master volume',
  'settings.music': 'Music',
  'settings.ambient': 'Ambience',
  'settings.sfx': 'Sound effects',
  'settings.uiSound': 'UI sounds',
  'settings.muted': 'Mute all',
  'pad.done': 'Done',
  'settings.kept': 'Settings are kept in this browser, apart from your saves.',
  'settings.keys.taken': '“{key}” was used for “{action}”, which no longer has it.',
  'settings.keys.press': 'Press a key or a button… (Esc or Start to cancel)',
  'settings.keys.none': 'no key',
  'settings.keys.hint': 'Choose an action, then press its new key or controller button.',
  'settings.keys.reset': 'Reset',
  'photo.snap': 'Capture',
  'photo.further': 'Further',
  'photo.saved': 'Photo saved',
  'photo.failed': 'Could not capture photo',
  'photo.filter.natural': 'Natural',
  'photo.filter.golden': 'Golden Hour',
  'photo.filter.pastel': 'Pastel',
  'photo.filter.vintage': 'Vintage',
  'photo.filter.crisp': 'Crisp',
})

// English under the Russian text: the engine's words on buttons, hints and keys
registerStrings('en', {
  Меню: 'Menu',
  Закрыть: 'Close',
  выбрать: 'choose',
  назад: 'back',
  стереть: 'erase',
  готово: 'done',
  вкладки: 'tabs',
  Клавиатура: 'Keyboard',
  Стереть: 'Erase',
  Пробел: 'Space',
  ё: '`',
  ЛКМ: 'LMB',
  СКМ: 'MMB',
  ПКМ: 'RMB',
  Помещение: 'Room',
  Остров: 'Island',
  'Контроллер отключился': 'The controller was disconnected',
  'Камера: повернуть влево': 'Camera: turn left',
  'Камера: повернуть вправо': 'Camera: turn right',
  'Камера: выше, к небу': 'Camera: up, to the sky',
  'Камера: ниже, к земле': 'Camera: down, to the ground',
})
