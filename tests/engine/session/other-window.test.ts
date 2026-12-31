/** What the player gets when another window has saved the island: two ways on, and the title screen knows it as well. */
import type { VNode } from 'preact'
import { afterEach, expect, it, vi } from 'vitest'
import type { Game } from '../../../src/engine/Game'
import { orQuiet } from '../../../src/engine/headless/quiet'
import { setLocale } from '../../../src/engine/i18n/i18n'
import type { SaveMeta } from '../../../src/engine/save/format'
import { OtherWindow } from '../../../src/engine/session/OtherWindow'
import { Title } from '../../../src/engine/session/Title'
import { mount, text, walk } from '../../helpers/component'

const other = { slot: 'slot1', name: 'Дом', createdAt: 1, savedAt: new Date(2026, 5, 1, 14).getTime(), playTime: 7500, seed: 1 } as SaveMeta

/** The files offered to the player: caught at the page (test files share modules, so a mocked module would not hold). */
const files: Array<{ name: string; data: Blob }> = []
const page = () => {
  let data: Blob | null = null
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => ((data = blob as Blob), 'blob:copy'))
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  const link = { href: '', download: '', click: () => void files.push({ name: link.download, data: data! }) }
  vi.stubGlobal('document', { createElement: () => link })
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
afterEach(() => setLocale('ru'))

it('says which island is stored and offers a copy of this one and the loading of that one', async () => {
  page()
  const done: string[] = []
  const game = {
    sessions: { session: { name: 'Здесь' }, exportPlayed: () => '{"here":1}' },
    title: { show: () => void done.push('show'), load: () => (done.push('load'), Promise.resolve()) },
  } as unknown as Game
  const window = mount(OtherWindow, { game, other })
  const press = (label: string) => {
    for (const v of walk(window.render()))
      if (typeof v.props.onClick === 'function' && text(v as VNode).includes(label)) return (v.props.onClick as () => void)()
    throw new Error(`no button ${label}`)
  }
  expect(text(window.render())).toMatch(/«Дом».*2 ч 5 мин/)
  press('Скачать копию')
  expect(files.map((f) => [f.name, f.data.type])).toEqual([[expect.stringMatching(/Здесь/), 'application/json']])
  expect(await files[0]!.data.text()).toBe('{"here":1}')
  expect(text(window.render())).toContain('Копия острова скачана')
  expect(done).toEqual([])
  press('Загрузить')
  expect(done).toEqual(['show', 'load'])
  setLocale('en')
  expect(text(mount(OtherWindow, { game, other }).render()).replace('Дом', '')).not.toMatch(/[а-яё]/i)
})

const onTitle = (sessions: object, loads = { pending: 0, done: 0 }) => {
  vi.stubGlobal('document', { hidden: false })
  vi.stubGlobal('requestAnimationFrame', (fn: (now: number) => void) => setTimeout(() => fn(performance.now())))
  const chunks = { terrainReady: true, meshedCount: 1, pending: 0, retryFailed() {}, recoverStalled() {} }
  const game = orQuiet({
    sessions: { begin() {}, ...sessions },
    ui: { cover: { value: null as unknown }, close() {} },
    camera: {},
    engineConfig: { title: { maxWait: 0.1, readyWait: 0 } },
    modelLibrary: { loads },
    materialTextures: { pending: 0 },
  }) as unknown as Game
  Object.assign(game, { entities: { world: { with: () => [] } }, renderer: orQuiet({ chunks }) })
  return { title: new Title(game), game }
}

it('«Continue» goes back to the island behind the title — or loads the one another window has stored', async () => {
  let mine = true
  const load = vi.fn(() => Promise.resolve())
  const { title } = onTitle({ session: { demo: false }, current: () => Promise.resolve(mine), load })
  title.show()
  await title.resume()
  expect(title.visible.value).toBe(false)
  expect(load).not.toHaveBeenCalled()
  mine = false
  title.show()
  await title.resume()
  expect(load).toHaveBeenCalledOnce()
})

it('«Continue» does not open on an island whose people and things are still on their way, and says so when they do not come', async () => {
  const loads = { pending: 1, done: 0 }
  const { title } = onTitle({ session: { demo: false }, current: () => Promise.resolve(true) }, loads)
  title.show()
  const going = title.resume()
  await expect.poll(() => title.busy.value).not.toBe('')
  expect(title.visible.value).toBe(true)
  await going
  expect(title.visible.value).toBe(true)
  expect(title.note.value).toMatch(/Не удалось подготовить остров/)
  // they came after all
  loads.pending = 0
  await title.resume()
  expect(title.visible.value).toBe(false)
  // an island that was whole is gone back to at once
  title.show()
  const again = title.resume()
  await Promise.resolve()
  await Promise.resolve()
  expect(title.busy.value).toBe('')
  await again
  expect(title.visible.value).toBe(false)
})

it('the island behind the title is late: the menu says so, and is there', async () => {
  const { title } = onTitle({ session: { demo: true } }, { pending: 1, done: 0 })
  title.show()
  await title.backdrop()
  expect(title.note.value).toMatch(/Не удалось подготовить остров/)
  expect(title.busy.value).toBe('')
})

it('leaving for the title waits while the player is asked about the other window', async () => {
  let mine = false
  const { title } = onTitle({ save: () => Promise.resolve(mine ? other : null), current: () => Promise.resolve(mine) })
  await title.leaveGame()
  expect(title.visible.value).toBe(false)
  mine = true
  await title.leaveGame()
  expect(title.visible.value).toBe(true)
})
