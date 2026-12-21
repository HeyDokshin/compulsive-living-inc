import { describe, expect, it } from 'vitest'
import { loadNotices, NOTICES_KEPT, saveNotices, type Notice } from '../../../src/engine/ui/notices'

const counter = () => {
  let n = 0
  return () => ++n
}

describe('notices in a save', () => {
  it('round-trips text, icon, time and read state (keys are fresh)', () => {
    const list: Notice[] = [
      { key: 7, text: 'Письмо от: Капа', icon: '✉️', at: 2000, read: false },
      { key: 3, text: 'Построено: мост', at: 1000, read: true },
    ]
    const saved = saveNotices(list)
    expect(saved).toEqual([
      { text: 'Письмо от: Капа', icon: '✉️', at: 2000, read: false },
      { text: 'Построено: мост', at: 1000, read: true },
    ])
    const back = loadNotices(JSON.parse(JSON.stringify(saved)), counter())
    expect(back.map(({ key: _k, ...n }) => n)).toEqual(saved)
    expect(back.map((n) => n.key)).toEqual([1, 2])
  })

  it('drops broken entries, not the whole list; nothing for a missing save', () => {
    const back = loadNotices([{ text: 'ok', at: 5, read: false }, { text: 1 }, null, { text: 'no time', read: true }], counter())
    expect(back).toHaveLength(1)
    expect(back[0]!.text).toBe('ok')
    expect(loadNotices(null, counter())).toEqual([])
    expect(loadNotices({ text: 'x' }, counter())).toEqual([])
  })

  it('keeps the newest first, at most NOTICES_KEPT', () => {
    const data = Array.from({ length: NOTICES_KEPT + 10 }, (_, i) => ({ text: `n${i}`, at: i, read: false }))
    const back = loadNotices(data, counter())
    expect(back).toHaveLength(NOTICES_KEPT)
    expect(back[0]!.text).toBe(`n${NOTICES_KEPT + 9}`)
  })
})
