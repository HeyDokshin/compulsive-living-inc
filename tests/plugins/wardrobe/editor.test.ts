/** The atelier's window: a press puts a thing on, it can be taken back, somebody at random, "that's me" only for a new character. */
import { signal } from '@preact/signals'
import { h, render } from 'preact'
import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { runAction, sheetActions } from '../../../src/engine/ui/actions'
import { Editor } from '../../../src/plugins/wardrobe/editor'
import type { WardrobeOption } from '../../../src/plugins/wardrobe/options'
import type { Entity, PluginApi } from '../../../src/sdk'
import { nothing } from '../../helpers/fakeApi'
import { openPage } from '../../helpers/page'

const OPTIONS = JSON5.parse(readFileSync(new URL('../../../content/wardrobe/wardrobe.options.json5', import.meta.url), 'utf8')) as WardrobeOption[]

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

async function atelier(isNew: boolean) {
  const me = { player: {}, model: { shape: 'rig', ref: 'core:chibi', skin: 'player:boy' } } as unknown as Entity
  const page = openPage()
  const finish = vi.fn()
  const turned: number[] = []
  const near = signal(false)
  const api = {
    entities: { query: () => [me] },
    registry: () => ({ all: () => OPTIONS }),
    services: { find: () => undefined },
    session: { name: 'Проба', player: 'Аня', rename: () => {} },
    random: () => 0.999,
    render: nothing,
    ui: { portrait: () => '' },
  } as unknown as PluginApi
  render(h(Editor, { api, creating: signal(isNew), near, finish, turn: (by) => void turned.push(by) }), page.parent)
  await page.wait(50)
  const button = (name: string) => page.body.all('button').find((b) => b.text === name || b.getAttribute('aria-label') === name)
  return {
    me,
    near,
    finish,
    turned,
    can: () => sheetActions.value.map((a) => a.label),
    taken: () =>
      page.body
        .all('button')
        .filter((b) => b.getAttribute('class') === 'cl-pic' && b.getAttribute('aria-pressed') === 'true')
        .map((b) => b.getAttribute('aria-label')),
    press: async (name: string) => {
      page.send('click', button(name)!)
      await page.wait(50)
    },
    key: async (code: string) => {
      runAction(code)
      await page.wait(50)
    },
  }
}

it('a hairdo for a ready-made body: the rest stays as it was, and can be had back whole', async () => {
  const w = await atelier(false)
  expect(w.taken()).toEqual(['Путешественник'])
  await w.press('Причёска')
  expect(w.near.value).toBe(true)
  expect(w.taken()).toEqual(['Кудрявая шапка'])
  await w.press('Каре')
  expect(w.taken()).toEqual(['Каре'])
  expect(w.me.model).toMatchObject({ skin: '', parts: { head: 'core:chibi_head_bob', shoeL: 'wardrobe:shoes_boots' } })
  expect(w.can()).toContain('Отменить')
  await w.key('KeyZ')
  expect(w.me.model!.skin).toBe('player:boy')
  expect(w.can()).not.toContain('Отменить')
})

it('cloth of its own for one garment, and the one it came in again', async () => {
  const w = await atelier(false)
  await w.press('Одежда')
  await w.press('Обувь')
  await w.press('Ткань')
  await w.press('Рубчик')
  expect(w.me.model!.clothing).toMatchObject({ shoeL: { weave: 'rib' }, shoeR: { weave: 'rib' } })
  await w.press('Исходная ткань')
  expect(w.me.model!.clothing).toEqual({})
})

it('turns, dresses at random, and is done only where a character is being made', async () => {
  const made = await atelier(true)
  expect(made.can()).toEqual(['Повернуть', 'Случайно', 'Это я!'])
  await made.key('Pad14')
  await made.key('PageDown')
  expect(made.turned).toEqual([-1, 1])
  await made.key('KeyR')
  expect(made.me.model!.skin).toBe('')
  await made.key('Pad9')
  expect(made.finish).toHaveBeenCalledTimes(1)
  expect((await atelier(false)).can()).toEqual(['Повернуть', 'Случайно'])
})
