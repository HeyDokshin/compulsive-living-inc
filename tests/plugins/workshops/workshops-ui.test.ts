import { supplies } from '../../../src/plugins/workshops/supplies'
import { test, vi, expect } from 'vitest'
import { h, render, type FunctionComponent } from 'preact'
import { act } from 'preact/test-utils'
import { fakeGame, nothing } from '../../helpers/fakeApi'
import economy from '../../../src/plugins/economy'
import { UI_PATTERNS, locale, t, type PluginApi, type Services } from '../../../src/sdk'
import { uiPrefs } from '../../../src/engine/ui/prefs'
import JSON5 from 'json5'
import voices from '../../../src/plugins/voices'
import workshops, { config } from '../../../src/plugins/workshops'
import { tradeSchema, type Album } from '../../../src/plugins/workshops/progress'
import items from '../../../src/plugins/items'
import crafting from '../../../src/plugins/crafting'
import decor from '../../../src/plugins/decor'
import '../../../src/plugins/villagers/language'
import { repoText } from '../../helpers/content'
import { stubLayout } from '../../helpers/page'
// Minimal Preact host: actual components, state, DOM event callbacks and typewriter timers.
class El {
  childNodes: El[] = []
  style = { setProperty() {} }
  dataset: Record<string, string> = {}
  classList = { contains: () => false }
  attrs: Record<string, string> = {}
  handlers: Record<string, (e: unknown) => void> = {}
  parentNode: El | null = null
  namespaceURI = 'http://www.w3.org/1999/xhtml'
  constructor(
    public localName: string,
    public data = '',
    public nodeType = 1,
  ) {}
  get parentElement(): El | null {
    return this.parentNode
  }
  get children(): El[] {
    return this.childNodes.filter((c) => c.nodeType === 1)
  }
  closest(): null {
    return null
  }
  querySelector(): null {
    return null
  }
  get firstChild(): El | null {
    return this.childNodes[0] ?? null
  }
  get nextSibling(): El | null {
    return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null
  }
  insertBefore(e: El, ref: El | null) {
    if (e === ref) return e
    e.remove()
    this.childNodes.splice(ref ? this.childNodes.indexOf(ref) : this.childNodes.length, 0, e)
    e.parentNode = this
    return e
  }
  appendChild(e: El) {
    return this.insertBefore(e, null)
  }
  removeChild(e: El) {
    this.childNodes.splice(this.childNodes.indexOf(e), 1)
    e.parentNode = null
  }
  remove() {
    this.parentNode?.removeChild(this)
  }
  setAttribute(k: string, v: string) {
    this.attrs[k] = v
  }
  removeAttribute(k: string) {
    delete this.attrs[k]
  }
  addEventListener(k: string, v: (e: unknown) => void) {
    this.handlers[k] = v
  }
  removeEventListener(k: string) {
    delete this.handlers[k]
  }
  get text(): string {
    return this.data + this.childNodes.map((n) => n.text).join('')
  }
  get buttons(): El[] {
    return this.localName === 'button' || this.attrs.role === 'button' ? [this] : this.childNodes.flatMap((n) => n.buttons)
  }
}
const data = (file: string) => JSON5.parse(repoText('content/workshops/' + file + '.json5'))
const trades = tradeSchema.array().parse(data('workshops.trades'))
const rewards = config.parse({})
for (const lang of ['ru', 'en'] as const)
  for (const lean of [true, false])
    for (const b of trades)
      test((lean ? 'minimum ' : 'full ') + lang + ' ' + b.id + ' from lesson to exhibition', async () => {
        const g = fakeGame(),
          notes: { wave: string }[] = []
        const windows: Record<string, FunctionComponent> = {}
        const root = new El('div') as El & HTMLElement
        const old = uiPrefs.instantText.value
        try {
          vi.useFakeTimers()
          vi.stubGlobal('document', nothing)
          vi.stubGlobal('window', globalThis)
          for (const name of ['addEventListener', 'removeEventListener']) vi.stubGlobal(name, () => {})
          Object.assign(g.api.ui as object, {
            window: (w: { id: string; component: FunctionComponent }) => (windows[w.id] = w.component),
            hasWindow: (id: string) => !!windows[id],
            itemIcon: () => Promise.resolve(''),
          })
          g.api.options = { get: () => 'speech' }
          g.api.audio = {
            ready: true,
            get time() {
              return Date.now() / 1000
            },
            play: () => {},
            note: (n: { wave: string }) => notes.push(n),
          }
          g.load(voices)
          g.load(items)
          g.load(decor)
          g.load(crafting)
          g.load(economy)
          let saved!: { save: () => Album; load: (a: Album) => void }
          g.api.save = {
            register: (s: typeof saved) => {
              saved = s
            },
          }
          g.load(workshops)
          for (const name of ['decor.pieces', 'crafting.recipes', 'workshops.trades'])
            for (const entry of data(name)) g.registry(name.replace('.', ':')).register(entry, 'workshops')
          const { bells } = (g.services as unknown as Services)['economy:wallet']
          expect(bells.value).toBe(0)
          const actor = g.player(20),
            inv = (g.services as unknown as Services)['items:inventory']
          for (const tool of ['shovel', 'axe', 'net', 'fishing_rod', 'watering_can', 'big_shovel', 'slingshot']) {
            g.items({ id: 'kit:' + tool })
            inv.give(actor, 'kit:' + tool, 1, { quiet: true })
          }
          const plan = supplies(g.api as unknown as PluginApi, b, saved.save())
          expect([...plan.missing.values()].reduce((x, y) => x + y, 0)).toBe(b.id === 'workshops:grove' ? 23 : b.id === 'workshops:loom' ? 15 : 12)
          for (const [id, tag] of [
            ['core:stick', ''],
            ['core:wood', ''],
            ['core:shell', ''],
            ['core:stone', ''],
            ['core:apple', 'core:fruits'],
            ['garden:rose_red', 'garden:flowers'],
          ] as const) {
            g.items({ id, tags: tag ? [tag] : [], stack: 50 })
            const n = lean ? (plan.missing.get(tag ? '#' + tag : id) ?? 0) : 20
            if (n) inv.give(actor, id, n, { quiet: true })
          }
          stubLayout()
          vi.stubGlobal('document', {
            createElementNS: (_: unknown, n: string) => new El(n),
            createElement: (n: string) => new El(n),
            createTextNode: (v: string) => new El('#text', String(v), 3),
          })
          locale.value = lang
          uiPrefs.instantText.value = false
          const click = async (q: string | RegExp | El) => {
            const el = q instanceof El ? q : root.buttons.find((e) => (typeof q === 'string' ? e.text === q : q.test(e.text)))
            if (!el || (el.attrs.disabled !== null && el.attrs.disabled !== undefined)) throw Error('Cannot click ' + q + ' in ' + root.text)
            await act(() => el.handlers.click!.call(el, { type: 'click', currentTarget: el, target: el }))
          }
          const slots = () => root.buttons.filter((e) => e.attrs.role === 'button')
          const styled = (cls: string) => root.buttons.filter((e) => e.attrs.class === cls)
          const nameOf = (id: string) => t(String((g.registry('decor:pieces').get(id) as { name?: string } | undefined)?.name))
          /** A tile or a row pointed at: it is the chosen one now. */
          const choose = async (cls: 'cl-tile' | 'cl-cells', name: string) => {
            const el = () => styled(cls).find((e) => e.text.includes(name))!
            await act(() => (el().handlers.Focus ?? el().handlers.focus)!.call(el(), { type: 'focus', currentTarget: el(), target: el() }))
            return el()
          }
          const show = (id: string) => act(() => render(h(windows[id]!, {}), root))
          await show('workshops:studio')
          await click(t(b.name))
          // the artisan greets in a talk of their own
          await show('workshops:talk')
          await act(() => {
            vi.advanceTimersByTime(8000)
          })
          expect(root.text).toContain(t(b.intro))
          expect(notes.some((n) => n.wave === 'sawtooth')).toBe(true)
          await show('workshops:studio')
          uiPrefs.instantText.value = true

          for (const [i, id] of b.recipes.entries()) {
            if (b.lessons.some((lesson) => lesson.after === i)) {
              // (the artisan tells about it in the talk, and one comes back to the bench)
              await click(/Начать урок|Start lesson/)
              await show('workshops:talk')
              expect(root.text).toContain(t(b.lessons.find((lesson) => lesson.after === i)!.line).slice(0, 20))
              await show('workshops:studio')
            }
            const tile = await choose('cl-tile', nameOf(id))
            if (lang === 'en') expect(root.text).not.toMatch(/[а-яё]/i)
            const count = lean ? (plan.batches.get(id) ?? 1) : ['workshops:linen', 'workshops:glass', 'workshops:clay'].includes(id) ? 4 : 1
            for (let j = 0; j < count; j++) await click(tile)
            expect(saved.save().works[id]?.item).toBe(id + '_default')
          }
          const exhibit = async () => {
            await click(/^Выставки|^Exhibitions/)
            // (each show, and the study with the project)
            for (const name of [...b.shows.map((s) => t(s.name)), lang === 'en' ? 'Display case' : 'Витрина']) {
              await choose('cl-cells', name)
              await click(/^Открыть выставку|^Open museum display/)
            }
            expect(Object.keys(saved.save().displays)).toHaveLength(b.shows.length + 1)
          }
          if (lean) {
            await click(/^Заказы|^Orders/)
            await click(/^Показать работу|^Submit work/)
            expect(bells.value).toBe(rewards.orderReward)
          } else await exhibit()
          for (const o of b.orders.slice(1)) {
            await click(/^Отделка|^Finish$/)
            const index = actor.inventory!.slots.filter(Boolean).findIndex((s) => s?.id === o.recipe + '_default')
            await click(slots()[index]!)
            if (o.quality === 'patterned') await click(/^(Узор|Patterned)$/)
            if (o.quality === 'whimsical') await click(/^(Сияние|Whimsical)$/)
            if (o.quality === 'mythical') await click(/^(Перелив|Mythical)$/)
            if (o.pattern) await click(styled('cl-swatch').filter((e) => !e.attrs.title!.startsWith('#'))[UI_PATTERNS.indexOf(o.pattern)]!)
            if (o.color) await click(root.buttons.find((e) => e.attrs.title === o.color)!)
            await click(/^Нанести|^Apply/)
          }
          await click(/^Заказы|^Orders/)
          for (const o of b.orders.slice(lean ? 1 : 0)) {
            await choose('cl-cells', nameOf(o.recipe))
            await click(/^Показать работу|^Submit work/)
          }
          expect(saved.save().orders).toHaveLength(b.orders.length)
          if (lean) await exhibit()
          // every reward, less what the finishes the orders ask for cost
          expect(bells.value).toBe(b.id === 'workshops:loom' ? 1210 : 1240)
          expect(g.drops()).toHaveLength(0)
          if (!lean && b.id === 'workshops:kiln') expect(saved.save().shelf.length).toBeGreaterThan(0)
          await act(() => render(null, root))
          const snapshot = JSON.parse(JSON.stringify(saved.save()))
          saved.load(snapshot)
          const first = saved.save().shelf[0]
          if (first) {
            inv.take(actor, 0, 1)
            const before = inv.count(actor, first.id)
            await show('workshops:studio')
            await click(/^Полка|^Shelf/)
            await click(styled('cl-tile')[0]!)
            expect(inv.count(actor, first.id)).toBe(before + first.count)
            expect(saved.save().shelf).toEqual(snapshot.shelf.slice(1))
            await act(() => render(null, root))
          }
          await show('workshops:gallery')
          expect(styled('cl-tile').filter((e) => !e.attrs['data-dim'])).toHaveLength(b.recipes.length)
        } finally {
          // (what an effect took hold of the window for is let go of while that is still there)
          await act(() => render(null, root))
          locale.value = 'ru'
          uiPrefs.instantText.value = old
          vi.unstubAllGlobals()
          vi.useRealTimers()
        }
      })
