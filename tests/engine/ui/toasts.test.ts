/** Short messages: a few at a time, the rest in turn. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TOASTS_SHOWN, toastParts, Toasts } from '../../../src/engine/ui/toasts'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

function toasts() {
  let key = 0
  let shown = 0
  const t = new Toasts(
    () => ++key,
    200,
    () => void shown++,
  )
  const out = () => t.list.value.filter((x) => x.since !== undefined).map((x) => x.text)
  return { t, out, shown: () => shown }
}

it('shows a few, and the rest as those go; with others waiting they go sooner', async () => {
  const { t, out, shown } = toasts()
  for (const word of ['a', 'b', 'c']) t.say(word, { ms: 5000 })
  expect(out()).toEqual(['a', 'b'])
  expect(TOASTS_SHOWN).toBe(2)
  expect(shown()).toBe(2)
  await vi.advanceTimersByTimeAsync(1200)
  expect(out()).toEqual(['c'])
  await vi.advanceTimersByTimeAsync(4000)
  expect(out()).toEqual(['c']) // alone: its whole time
  await vi.advanceTimersByTimeAsync(1200)
  expect(t.list.value).toEqual([])
})

it('the same words again start their time anew and do not stack up', async () => {
  const { t, out, shown } = toasts()
  t.say('saved')
  await vi.advanceTimersByTimeAsync(1500)
  t.say('saved')
  expect(out()).toEqual(['saved'])
  expect(shown()).toBe(1)
  await vi.advanceTimersByTimeAsync(1500)
  expect(out()).toEqual(['saved'])
  await vi.advanceTimersByTimeAsync(1000)
  expect(out()).toEqual([])
})

it('a flood lets the oldest of the waiting go', () => {
  const { t } = toasts()
  for (let i = 0; i < 20; i++) t.say(String(i))
  expect(t.list.value.map((x) => x.text)).toEqual(['0', '1', '15', '16', '17', '18', '19'])
  t.clear()
  expect(t.list.value).toEqual([])
})

it('a picture the words begin with stands before them', () => {
  expect(toastParts({ text: '🍎 Яблоко' })).toEqual({ words: 'Яблоко', icon: 'apple' })
  expect(toastParts({ text: '🍎 Яблоко', icon: 'gift' })).toEqual({ words: '🍎 Яблоко', icon: 'gift' })
  expect(toastParts({ text: 'Яблоко 🍎' })).toEqual({ words: 'Яблоко 🍎', icon: undefined })
})
