/** The mailbox outside: its flag follows unread letters, its door the window it opens. */
import { signal } from '@preact/signals'
import { beforeEach, describe, expect, it } from 'vitest'
import { Config } from '../../../src/plugins/house/config'
import { setupLetterbox } from '../../../src/plugins/house/letterbox'

type Run = (frame: { dt: number }) => void
const cfg = Config.parse({})
const letters = signal<Array<{ read: boolean; gift?: object }>>([])
const openId = signal<string | null>(null)
let turned: Record<string, number>
let calls: number
let frame: Run
let started: () => void
let box: ReturnType<typeof setupLetterbox>

const frames = (seconds: number, seen?: () => void) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    frame({ dt: 1 / 60 })
    seen?.()
  }
}

beforeEach(() => {
  letters.value = []
  openId.value = null
  turned = {}
  calls = 0
  box = setupLetterbox(
    {
      entities: { query: () => [{ id: 1 }] },
      services: { find: () => ({ letters }) },
      events: { on: (_: string, fn: () => void) => (started = fn) },
      systems: { add: (s: { run: Run }) => (frame = s.run) },
      ui: { openId, open: (id: string) => (openId.value = id) },
      render: { views: { turn: (_: unknown, part: string, x: number) => void (calls++, (turned[part] = x)) } },
    } as never,
    cfg,
  )
})

describe('the mailbox outside', () => {
  it('has its flag down with nothing to read, and up at once on an island entered with an unread letter', () => {
    frame({ dt: 0.016 })
    expect(turned.flag).toBeCloseTo(-Math.PI / 2, 5)
    letters.value = [{ read: false }]
    started()
    frame({ dt: 0.016 })
    expect(turned.flag).toBe(0)
  })
  it('raises it with a shake when a letter comes, and lowers it when all are read, though a present is left inside', () => {
    frame({ dt: 0.016 })
    letters.value = [{ read: false, gift: {} }]
    let most = -9
    frames(4, () => (most = Math.max(most, turned.flag!)))
    expect(most).toBeGreaterThan(0.05)
    expect(turned.flag).toBe(0)
    letters.value = [{ read: true, gift: {} }]
    frames(4)
    expect(turned.flag).toBeCloseTo(-Math.PI / 2, 5)
  })
  it('opens its door with its window, keeps it open from one of its windows to the other, and shuts it after', () => {
    frame({ dt: 0.016 })
    box.open('mail:letters')
    frames(4)
    expect(turned.door).toBeCloseTo(cfg.boxDoor, 2)
    openId.value = 'house:mailbox'
    frames(0.5)
    expect(turned.door).toBeCloseTo(cfg.boxDoor, 2)
    openId.value = null
    let least = 9
    frames(4, () => (least = Math.min(least, turned.door!)))
    expect(turned.door).toBe(0)
    expect(least).toBeGreaterThanOrEqual(0)
  })
  it('stays shut when letters are read on the phone, and asks nothing of the picture at rest', () => {
    frame({ dt: 0.016 })
    openId.value = 'mail:letters'
    calls = 0
    frames(1)
    expect(calls).toBe(0)
  })
})
