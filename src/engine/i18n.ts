/**
 * Languages. The game is written in Russian; another language is a set of files beside the content:
 * - interface texts: `content/<pack>/lang/<locale>/ui.json5` — the Russian text is the key, the
 *   translation its value: `{ "Карманы": "Pockets", "Купить: {item}": "Buy: {item}" }`;
 * - content: `content/<pack>/lang/<locale>/<registry>.json5` — per entry id, the fields to replace:
 *   `{ "core:apple": { name: "Apple", description: "…" } }` (applied as patches when it loads).
 * Anything not translated stays in Russian. The language is chosen in the settings (on this device)
 * and takes effect on the next start.
 */
import JSON5 from 'json5'

export const LOCALES = ['ru', 'en'] as const
export type Locale = (typeof LOCALES)[number]

let locale: Locale = 'ru'
const table = new Map<string, string>()

/** The language in use. */
export const currentLocale = (): Locale => locale

/** For dates and numbers (Intl): the language with its usual region. */
export const intlLocale = (): string => (locale === 'ru' ? 'ru-RU' : 'en-GB')

/** The best language for this device when the player hasn't picked one: Russian, or else English. */
export function defaultLocale(): Locale {
  const langs = typeof navigator !== 'undefined' ? (navigator.languages ?? [navigator.language]) : []
  return langs.some((l) => /^(ru|be|uk|kk)\b/i.test(l ?? '')) || !langs.length ? 'ru' : 'en'
}

/** Use a language: its interface texts are read from the content files (`lang/<locale>/ui.json5`). */
export function setLocale(next: Locale, files: Record<string, string>): void {
  locale = next
  table.clear()
  if (next === 'ru') return
  for (const [path, raw] of Object.entries(files)) {
    if (!new RegExp(`/lang/${next}/ui\\.json5$`).test(path)) continue
    try {
      const data = JSON5.parse(raw) as Record<string, unknown>
      for (const [key, value] of Object.entries(data)) if (typeof value === 'string') table.set(key, value)
    } catch (e) {
      console.warn(`${path}:`, e)
    }
  }
}

/** Add interface texts (a mod's translation). */
export function addTexts(texts: Record<string, string>): void {
  for (const [k, v] of Object.entries(texts)) table.set(k, v)
}

/**
 * A text in the player's language: `t('Карманы')`, `t('Купить: {item}', { item })`. The Russian text
 * is the key; with no translation it is shown as it is. Placeholders `{name}` are filled either way.
 */
export function t(text: string, vars?: Record<string, string | number>): string {
  const s = locale === 'ru' ? text : (table.get(text) ?? text)
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s
}

/** Content translations of a language: `{ registry: { id: fields } }` from `lang/<locale>/<registry>.json5`. */
export function contentTranslations(next: Locale, files: Record<string, string>): Array<{ pack: string; registry: string; patch: Record<string, unknown> }> {
  if (next === 'ru') return []
  const out: Array<{ pack: string; registry: string; patch: Record<string, unknown> }> = []
  for (const [path, raw] of Object.entries(files)) {
    const m = new RegExp(`content/([a-z0-9_-]+)/lang/${next}/([a-z0-9_.-]+)\\.json5$`).exec(path)
    if (!m || m[2] === 'ui') continue
    try {
      const data = JSON5.parse(raw) as Record<string, unknown>
      const patch = (data.patch ?? data) as Record<string, unknown>
      out.push({ pack: m[1]!, registry: m[2]!.replace('.', ':'), patch })
    } catch (e) {
      console.warn(`${path}:`, e)
    }
  }
  return out
}
