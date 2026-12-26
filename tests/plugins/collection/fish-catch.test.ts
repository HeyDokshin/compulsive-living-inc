import { expect, it, vi } from 'vitest'
import type { ComponentChildren } from 'preact'
import { locale, signal, type Services } from '../../../src/sdk'
import items from '../../../src/plugins/items'
import collection from '../../../src/plugins/collection'
import { type CatchFlow, type Shot, windowId } from '../../../src/plugins/collection/catchFlow'
import { catchActions } from '../../../src/plugins/collection/catchWindow'
import { type fakeControl, fakeGame, nothing } from '../../helpers/fakeApi'
import { mount, text, walk } from '../../helpers/component'

const fish = 'collection:koi'
function game() {
  vi.stubGlobal('document', nothing) // (put back after the test, as the language is: vite.config.ts, tests/setup.ts)
  const g = fakeGame()
  const openId = signal<string | null>(null)
  let win!: { id: string; closable: () => boolean; closeOnBackdrop: boolean; onBack: () => boolean; component: () => ComponentChildren }
  let saver!: { save(): unknown; load(data: unknown): void }
  let resume!: () => void
  const events: boolean[] = []
  g.events.on('collection:caught', ({ isNew }) => events.push(isNew))
  Object.assign(g.api.ui as object, {
    openId,
    window: (w: typeof win) => {
      if (w.id === windowId) win = w
    },
    open: (id: string) => {
      openId.value = id
      g.events.emit('ui:opened', { id })
    },
    close: () => {
      openId.value = null
      g.events.emit('ui:closed', { id: windowId })
    },
  })
  g.api.save = {
    register: (s: typeof saver, key: string) => {
      if (key === 'pendingCatch') saver = s
    },
  }
  g.api.systems = {
    add: (s: { id: string; run: () => void }) => {
      if (s.id === 'pendingCatch') resume = s.run
    },
  }
  // pockets of one cell and no quick bar, as the fake player has: a started session lays none out anew
  Object.assign(g.api.config as object, { define: (schema: { parse(v: unknown): unknown }) => schema.parse({ hotbarSize: 0, pocketSize: 1 }) })
  g.load(items)
  g.load(collection)
  g.registry('collection:species').register({ id: fish, name: 'Кои', kind: 'fish', place: ['pond'] } as never, 'test')
  g.events.emit('content:loaded', { packs: [] })
  const actor = g.player(1)
  const cat = g.services['collection:catalog'] as Services['collection:catalog']
  const bag = actor.inventory!
  const shoot = () => cat.celebrate(actor, fish)
  /** What is written under the sheet, and the things of the pockets one may choose. */
  const press = (name: string) => action(name)()
  const action = (name: string): (() => void) => {
    const child = [...walk(win.component())].find((v) => v.props.flow)!
    const { flow, s } = child.props as unknown as { flow: CatchFlow; s: Shot }
    const named = catchActions(flow, s).find((a) => a.run && a.label.startsWith(name))
    if (named) return named.run!
    const choice = mount(child.type as (p: Record<string, unknown>) => ComponentChildren, child.props).render()
    const thing = [...walk(choice)].find((v) => String(v.props.name ?? '').startsWith(name))
    if (!thing || s.page !== 'pockets') throw new Error(`nothing to press: ${name}`)
    return () => flow.select(s, thing.key as number)
  }
  const fill = () => {
    g.items({ id: 'test:shell', name: 'Ракушка' })
    bag.equipped = 0
    bag.slots[0] = { id: 'test:shell', count: 4, finish: { color: '#df795e', quality: 'mythical' } }
  }
  return {
    g,
    cat,
    actor,
    shoot,
    action,
    press,
    fill,
    win,
    saver,
    resume,
    events,
    bag,
    openId,
    cinema: (g.api.control as ReturnType<typeof fakeControl>).holds.cinema,
  }
}
it('shows a named discovery before storing exactly one fish; repeats with space go straight to pockets', () => {
  const f = game()
  expect(f.shoot()).toBe(true)
  expect(f.openId.value).toBe(windowId)
  expect(f.cinema.value).toBe(true)
  expect(text(f.win.component())).toContain('Новый вид!')
  expect(text(f.win.component())).toContain('Кои')
  expect(f.bag.slots[0]).toBeNull()
  expect(f.events).toEqual([])
  const next = f.action('Дальше')
  next()
  next()
  expect(f.bag.slots[0]).toEqual({ id: fish, count: 1 })
  expect(f.events).toEqual([true])
  expect(f.cinema.value).toBe(false)
  f.bag.slots[0] = null
  expect(f.shoot()).toBe(false)
  expect(f.openId.value).toBeNull()
  expect(f.bag.slots[0]).toEqual({ id: fish, count: 1 })
  expect(f.events).toEqual([true, false])
})
it('cannot skip full pockets, asks before swapping and drops the exact selected stack', () => {
  const f = game()
  f.fill()
  f.shoot()
  f.press('Дальше')
  expect(text(f.win.component())).toContain('Карманы полны')
  expect(f.win.closable()).toBe(false)
  expect(f.win.closeOnBackdrop).toBe(false)
  expect(f.win.onBack()).toBe(true)
  expect(f.openId.value).toBe(windowId)
  expect(f.g.drops()).toHaveLength(0)
  f.press('Оставить')
  f.press('Ракушка')
  const swap = f.action('Заменить')
  expect(f.bag.slots[0]?.count).toBe(4)
  swap()
  swap()
  expect(f.bag.equipped).toBeNull()
  expect(f.bag.slots[0]).toEqual({ id: fish, count: 1 })
  expect([...f.g.entities].filter((e) => e.item).map((e) => e.item)).toEqual([
    { id: 'test:shell', count: 4, dropped: true, finish: { color: '#df795e', quality: 'mythical' } },
  ])
  expect(f.events).toEqual([true])
})
it('keeps the discovery on release and still requires a decision for a repeat catch', () => {
  locale.value = 'en'
  const f = game()
  f.fill()
  f.shoot()
  expect(text(f.win.component())).toContain('Koi')
  f.press('Next')
  f.press('Release fish')
  f.win.onBack()
  expect(f.events).toEqual([])
  f.press('Release fish')
  f.press('Release')
  expect(f.cat.has(fish)).toBe(true)
  f.shoot()
  expect(text(f.win.component())).toContain('Your pockets are full')
  f.press('Release fish')
  f.press('Release')
  expect(f.events).toEqual([true, false])
  expect(f.g.drops()).toHaveLength(0)
  expect(f.bag.slots[0]?.count).toBe(4)
})
it('resumes a pending choice after loading and guards against stale inventory selection', () => {
  const f = game()
  f.fill()
  f.shoot()
  f.press('Дальше')
  const data = f.saver.save()
  const g = game()
  g.fill()
  g.saver.load(data)
  g.g.events.emit('session:started', { slot: 'test', loaded: true })
  g.resume()
  expect(g.openId.value).toBe(windowId)
  g.press('Оставить')
  g.press('Ракушка')
  g.bag.slots[0] = { id: 'test:shell', count: 5 }
  g.press('Заменить')
  expect(g.bag.slots[0].count).toBe(5)
  expect(g.g.drops()).toHaveLength(0)
  expect(g.events).toEqual([])
})

it('fills a compatible stack even when there are no empty slots', () => {
  const f = game()
  f.cat.record(fish)
  f.bag.slots[0] = { id: fish, count: 1 }
  const item = f.g.registry('items').get(fish)!
  Object.assign(item, { stack: 2 })
  f.shoot()
  expect(f.bag.slots[0].count).toBe(2)
  expect(f.openId.value).toBeNull()
})
it('restores the reveal before issuing a fish from an interrupted discovery', () => {
  const f = game()
  f.shoot()
  const g = game()
  g.saver.load(f.saver.save())
  g.g.events.emit('session:started', { slot: 'test', loaded: true })
  g.resume()
  expect(g.bag.slots[0]).toBeNull()
  expect(text(g.win.component())).toContain('Новый вид!')
  g.press('Дальше')
  expect(g.bag.slots[0]).toEqual({ id: fish, count: 1 })
  expect(g.saver.save()).toBeNull()
})
