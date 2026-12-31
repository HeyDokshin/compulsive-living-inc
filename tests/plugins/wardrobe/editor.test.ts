/** The atelier's window: a body, its colours and cloths, things put on; it can be taken back; somebody at random; "that's me" only for a new character. */
import { signal } from '@preact/signals'
import { h, render } from 'preact'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { runAction, sheetActions } from '../../../src/engine/ui/actions'
import { Editor } from '../../../src/plugins/wardrobe/editor'
import { encodePattern, PATTERN_GRID, type Entity, type PluginApi } from '../../../src/sdk'
import { nothing } from '../../helpers/fakeApi'
import { openPage } from '../../helpers/page'
import { MODELS, OPTIONS } from './choices'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

/** A pattern the player drew. */
const OWN = encodePattern(Array.from({ length: PATTERN_GRID ** 2 }, (_, i) => i % 3 === 0))

async function atelier(isNew: boolean, model: object = { skin: 'player:boy' }) {
  const me = { player: {}, model: { shape: 'rig', ref: 'core:chibi', ...model } } as unknown as Entity
  const page = openPage()
  const finish = vi.fn()
  const turned: number[] = []
  const near = signal(false)
  const api = {
    entities: { query: () => [me] },
    registry: (name: string) => (name === 'models' ? MODELS : { all: () => OPTIONS }),
    services: { find: (id: string) => (id === 'patterns:saved' ? { saved: { value: [{ id: OWN, name: 'Мой узор' }] } } : undefined) },
    session: { name: 'Проба', player: 'Аня', rename: () => {} },
    random: () => 0.999,
    render: nothing,
    ui: { portrait: () => '' },
  } as unknown as PluginApi
  render(h(Editor, { api, creating: signal(isNew), near, things: 0.5, finish, turn: (by) => void turned.push(by) }), page.parent)
  await page.wait(50)
  const button = (name: string) => page.body.all('button').find((b) => b.text === name || b.getAttribute('aria-label') === name)
  return {
    me,
    near,
    finish,
    turned,
    sees: (name: string) => !!button(name),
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

it('the bodies are the first page; another one can be had, and the one before again with all it had', async () => {
  const w = await atelier(false, { skin: 'player:boy', palette: { h: '#8fd3c0' }, wear: { hat: 'worn:beret' } })
  expect(w.taken()).toEqual(['Путник'])
  await w.press('Садовница')
  expect(w.taken()).toEqual(['Садовница'])
  expect(w.me.model).toMatchObject({ skin: 'player:curly', palette: {}, wear: {} })
  expect(w.can()).toContain('Отменить')
  await w.key('KeyZ')
  expect(w.me.model).toMatchObject({ skin: 'player:boy', palette: { h: '#8fd3c0' }, wear: { hat: 'worn:beret' } })
  expect(w.can()).not.toContain('Отменить')
})

it('hair, skin and eyes in one page of colours, the camera near; the first colour is one’s own', async () => {
  const w = await atelier(false)
  await w.press('Лицо')
  expect(w.near.value).toBe(true)
  await w.press('Волосы: #8fd3c0')
  await w.press('Глаза: #3f6fa8')
  expect(w.me.model!.palette).toEqual({ h: '#8fd3c0', e: '#3f6fa8' })
  await w.press(`Волосы: ${MODELS.get('player:boy')!.skinned!.surfaces!.find((s) => s.dye === 'h')!.color}`)
  expect(w.me.model!.palette).toEqual({ e: '#3f6fa8' })
})

it('a garment of another colour, woven another way, with a pattern of one’s own, and as it was again', async () => {
  const w = await atelier(false)
  await w.press('Одежда')
  expect(w.near.value).toBe(false)
  expect(w.sees('Верх')).toBe(false) // (he has no coat)
  await w.press('Обувь')
  await w.press('#c8504a')
  expect(w.me.model).toMatchObject({ skin: 'player:boy', palette: { o: '#c8504a' }, clothing: {} })
  await w.press('Рубчик')
  await w.press('Узор')
  await w.press('Мой узор')
  expect(w.me.model!.clothing).toEqual({ o: { quality: 'patterned', color: '#c8504a', weave: 'rib', pattern: OWN } })
  await w.press('Как было')
  expect(w.me.model).toMatchObject({ palette: {}, clothing: {} })
})

it('things are put on by pictures, then coloured; only where the body has a place', async () => {
  const w = await atelier(false)
  await w.press('Вещи')
  expect(w.near.value).toBe(true)
  expect(w.taken()).toEqual(['Без убора'])
  expect(w.sees('Ткань')).toBe(false) // (nothing on: nothing to colour)
  await w.press('Берет')
  await w.press('Головной убор: #394968')
  expect(w.taken()).toEqual(['Берет'])
  expect(w.me.model).toMatchObject({ wear: { hat: 'worn:beret' }, palette: { H: '#394968' } })
  await w.press('Ткань')
  await w.press('Саржа')
  await w.press('Ткань')
  await w.press('Головной убор: #b8322c')
  expect(w.me.model!.clothing).toEqual({ hat: { quality: 'normal', color: '#b8322c', weave: 'twill' } }) // (the cloth stays with another colour)
  await w.press('На шее')
  await w.press('Косынка красильщицы')
  await w.press('Тёплый шарф')
  expect(w.me.model!.wear).toEqual({ hat: 'worn:beret', wrap: 'wardrobe:neck_scarf_cozy' })
  const curly = await atelier(false, { skin: 'player:curly' })
  await curly.press('Вещи')
  expect(curly.sees('На шее')).toBe(false) // (a scarf of her own)
})

it('turns, dresses at random, and is done only where a character is being made', async () => {
  const made = await atelier(true)
  expect(made.can()).toEqual(['Повернуть', 'Случайно', 'Это я!'])
  await made.key('Pad14')
  await made.key('PageDown')
  expect(made.turned).toEqual([-1, 1])
  await made.key('KeyR')
  expect(made.me.model!.skin).toBe('player:curly')
  await made.key('Pad9')
  expect(made.finish).toHaveBeenCalledTimes(1)
  expect((await atelier(false)).can()).toEqual(['Повернуть', 'Случайно'])
})
