import { afterEach, expect, it, vi } from 'vitest'
import JSON5 from 'json5'
import type { ZodType } from 'zod'
import { locale, t, voiceBlip, voiceLine, type PluginApi } from '../../../src/sdk'
import { letterText } from '../../../src/plugins/villagers/language'
import { fill, endings } from '../../../src/plugins/villagers/talk'
import voices, { type Voices } from '../../../src/plugins/voices'

const files = import.meta.glob<string>('../../../content/{stories,villagers}/*.json5', { query: '?raw', import: 'default', eager: true })
const strings = new Set<string>()
function visit(x: unknown) {
  if (typeof x === 'string' && /[а-яё]/i.test(x)) strings.add(x)
  else if (x && typeof x === 'object') Object.values(x).forEach(visit)
}
for (const [path, raw] of Object.entries(files)) if (!path.endsWith('/models.json5')) visit(JSON5.parse(raw))
afterEach(() => {
  locale.value = 'ru'
})

it('translates all shipped story and neighbour text without losing gestures or variables', () => {
  expect(strings.size).toBeGreaterThan(1400)
  const tokens = (s: string) => s.match(/\[\w+\]|\{(?!a\}|sya\})\w+\}/g)?.sort() ?? []
  locale.value = 'en'
  for (const ru of strings) {
    const en = t(ru)
    expect(en, ru).not.toMatch(/[а-яё]/i)
    expect(en.trim(), ru).not.toBe('')
    expect(tokens(en), ru).toEqual(tokens(ru))
  }
  locale.value = 'ru'
  for (const ru of strings) expect(t(ru)).toBe(ru)
})

it('reopens saved story letters and regular mail in both languages, preserving player names and gifts', () => {
  const templates = [...strings].filter((x) => x.includes('\n\n'))
  expect(templates.length).toBeGreaterThanOrEqual(49)
  for (const she of [true, false])
    for (const key of templates) {
      const vars = { player: 'Макс', name: 'Пончик', animal: 'выдра', phrase: 'ням', level: 'друг', item: 'Яблоко', ...endings(she) }
      const raw = fill(key, vars) + '\n\nP. S. Кладу в конверт «Яблоко» — это тебе.'
      locale.value = 'en'
      const translated = letterText(raw)
      expect(translated, key).toContain('Apple')
      if (key.includes('{player}')) expect(translated).toContain('Макс')
      expect(translated.replaceAll('Макс', ''), key).not.toMatch(/[а-яё]|\{\w+\}/i)
      locale.value = 'ru'
      expect(letterText(raw)).toBe(raw)
    }
  locale.value = 'en'
  expect(letterText('Чужое письмо')).toBe('Чужое письмо')
})

it.each(['ru', 'en'] as const)('drives the local voice synthesizer and honours mute in %s', (language) => {
  locale.value = language
  let service: Voices
  let mode = 'speech'
  const audio = { ready: true, time: 0, note: vi.fn() }
  const api = {
    config: { define: (schema: ZodType) => schema.parse({}) },
    registry: () => ({ register: vi.fn() }),
    findRegistry: () => undefined,
    services: {
      provide: (_: string, v: Voices) => {
        service = v
      },
      get: () => service,
      find: () => service,
    },
    options: { get: () => mode },
    audio,
  } as unknown as PluginApi
  voices.setup!(api)
  const speak = (line: string) => {
    for (let i = 0; i < line.length; i++) {
      audio.time += 0.03
      if (/\p{L}/u.test(line[i]!)) voiceBlip(api, 320, i, line)
    }
  }
  let spoken = 0
  for (const key of strings) {
    if (!key.includes('\n\n') && !key.startsWith('[')) continue
    spoken++
    audio.note.mockClear()
    speak(t(key).replace(/^\[\w+\] /, ''))
    expect(
      audio.note.mock.calls.some(([note]) => note.filter?.type === 'bandpass'),
      key,
    ).toBe(true)
  }
  expect(spoken).toBeGreaterThan(0)
  mode = 'off'
  audio.note.mockClear()
  speak(t('Почему не спится'))
  expect(audio.note).not.toHaveBeenCalled()
})

it('uses the sender’s pitch and pace, skips expression tags and cancels playback', () => {
  vi.useFakeTimers()
  try {
    const letter = vi.fn(),
      done = vi.fn()
    const api = { services: { find: () => ({ letter }) } } as unknown as PluginApi
    const stop = voiceLine(api, 261, 0.04, '[happy] А б', done)
    vi.advanceTimersByTime(39)
    expect(letter).not.toHaveBeenCalled()
    vi.advanceTimersByTime(41)
    expect(letter).toHaveBeenCalledExactlyOnceWith(261, 0, 'А б')
    stop()
    vi.advanceTimersByTime(500)
    expect(done).not.toHaveBeenCalled()
    voiceLine(api, 408, 0.02, 'Hi!', done)
    vi.advanceTimersByTime(60)
    expect(letter).toHaveBeenLastCalledWith(408, 1, 'Hi!')
    expect(done).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})
