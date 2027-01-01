/**
 * The atelier's window: a body, its colours and cloths, things put on; it can be taken back and made again; somebody at
 * random, but for what is locked; outfits kept, sent as a code, tried on; "that's me" only for a new character.
 */
import { signal } from '@preact/signals'
import { h, render } from 'preact'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { runAction, sheetActions } from '../../../src/engine/ui/actions'
import { ClosetSchema, mixed, type Kept } from '../../../src/plugins/wardrobe/closet'
import { encode } from '../../../src/plugins/wardrobe/code'
import { Editor } from '../../../src/plugins/wardrobe/editor'
import { outfitOf } from '../../../src/plugins/wardrobe/outfit'
import type { Part } from '../../../src/plugins/wardrobe/pages'
import type { Mood, Trying } from '../../../src/plugins/wardrobe/trying'
import { encodePattern, PATTERN_GRID, type Entity, type PluginApi } from '../../../src/sdk'
import { openPage } from '../../helpers/page'
import { buildLimits, faceAllows, headsFor, MARKS, MODELS, OPTIONS } from './choices'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** A pattern the player drew. */
const OWN = encodePattern(Array.from({ length: PATTERN_GRID ** 2 }, (_, i) => i % 3 === 0))

async function atelier(isNew: boolean, model: object = { ref: 'player:boy' }, kept: readonly Kept[] = [], light: Trying['light'] = 'studio') {
  const me = { player: {}, biped: {}, model: { shape: 'skinned', ...model } } as unknown as Entity
  const page = openPage()
  const finish = vi.fn()
  const turned: number[] = []
  const near = signal(false)
  /** The game is put together anew under the window. */
  const gone = signal(false)
  const behind = signal(false)
  const outfits = signal(kept)
  const colors = signal<readonly string[]>([])
  const trying = { mood: signal<Mood>('neutral'), walking: signal(false), evening: signal(false), light }
  const toasts: string[] = []
  /** Who comes first at random: Curly with her own head, in the last of all colours. */
  const luck = [0.34, 0]
  /** Pictures asked for that were not there yet. */
  const drawn = new Set<string>()
  let news = 0
  const portrait = (look: object, of: object) => {
    const key = JSON.stringify([look, of])
    if (!drawn.has(key)) news++
    drawn.add(key)
    return ''
  }
  const closet = { outfits, colors, max: 3, mix: (color: string) => void (colors.value = mixed(colors.value, color, 2)) }
  const api = {
    entities: { query: () => [me] },
    registry: (name: string) => (name === 'models' ? MODELS : { all: () => MARKS }),
    findRegistry: (name: string) => (name === 'wardrobe:options' && !gone.value ? { all: () => OPTIONS } : undefined),
    services: { find: (id: string) => (id === 'patterns:saved' ? { saved: { value: [{ id: OWN, name: 'Мой узор' }] } } : undefined) },
    session: { name: 'Проба', player: 'Аня', rename: () => {} },
    random: () => luck.shift() ?? 0.999,
    render: { models: { headsFor, faceAllows, buildLimits }, views: { refresh: () => {} } },
    ui: { portrait, toast: (text: string) => void toasts.push(text) },
  } as unknown as PluginApi
  const locks = signal<ReadonlySet<Part>>(new Set())
  const props = {
    api,
    closet,
    trying,
    locks,
    creating: signal(isNew),
    near,
    behind,
    things: 0.5,
    own: 0.5,
    coat: 0.2,
    finish,
    turn: (by: number) => void turned.push(by),
  }
  render(h(Editor, props), page.parent)
  await page.wait(50)
  const field = (name: string) => page.body.all('input').find((b) => b.getAttribute('aria-label') === name || b.getAttribute('placeholder') === name)!
  const button = (name: string) => page.body.all('button').find((b) => b.text === name || b.getAttribute('aria-label') === name)
  return {
    me,
    near,
    behind,
    finish,
    turned,
    outfits,
    colors,
    trying,
    toasts,
    gone,
    let: async (name: string) => {
      page.send('change', field(name))
      await page.wait(10)
    },
    field,
    says: () => page.body.text,
    shown: (name: string) => field(name).getAttribute('value') ?? (field(name) as unknown as { value?: string }).value,
    /** Pictures that had to be drawn while `fn` ran. */
    pictures: async (fn: () => Promise<void>) => {
      const before = news
      await fn()
      return news - before
    },
    /** Something set in a field, or a slider moved. */
    set: async (name: string, value: string, ms = 50) => {
      const el = Object.assign(field(name), { value })
      page.send('input', el, { currentTarget: el })
      await page.wait(ms)
    },
    wait: (ms: number) => page.wait(ms),
    leave: () => render(null, page.parent),
    button,
    sees: (name: string) => !!button(name),
    can: () => sheetActions.value.map((a) => a.label),
    chosen: () =>
      page.body
        .all('button')
        .filter((b) => b.getAttribute('class') === 'cl-swatch' && b.getAttribute('aria-pressed') === 'true')
        .map((b) => b.getAttribute('aria-label')),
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
  const w = await atelier(false, { ref: 'player:boy', palette: { h: '#8fd3c0' }, wear: { hat: 'worn:beret' } })
  expect(w.taken()).toEqual(['Путник'])
  await w.press('Садовница')
  expect(w.taken()).toEqual(['Садовница'])
  expect(w.me.model).toMatchObject({ ref: 'player:curly', palette: {}, wear: {} })
  expect(w.can()).toContain('Отменить')
  await w.key('KeyZ')
  expect(w.me.model).toMatchObject({ ref: 'player:boy', palette: { h: '#8fd3c0' }, wear: { hat: 'worn:beret' } })
  expect(w.can()).not.toContain('Отменить')
})

it('hair, skin and eyes in one page of colours, the camera near; the first colour is one’s own', async () => {
  const w = await atelier(false)
  await w.press('Лицо')
  await w.press('Цвет')
  expect(w.near.value).toBe(true)
  await w.press('Волосы: #8fd3c0')
  await w.press('Глаза: #3f6fa8')
  expect(w.me.model!.palette).toEqual({ h: '#8fd3c0', e: '#3f6fa8' })
  await w.press(`Волосы: ${MODELS.get('player:boy')!.skinned!.surfaces!.find((s) => s.dye === 'h')!.color}`)
  expect(w.me.model!.palette).toEqual({ e: '#3f6fa8' })
})

it('a head and clothes are chosen apart, by pictures of the result; the lock of each keeps it', async () => {
  const w = await atelier(false, { ref: 'player:boy', palette: { h: '#8fd3c0', t: '#112233' } })
  await w.press('Лицо')
  expect(w.taken()).toEqual(['Путник'])
  expect(w.sees('Лис')).toBe(false) // (people have the heads of people)
  await w.press('Профессор')
  expect(w.me.model).toMatchObject({ ref: 'player:boy', head: 'player:professor', palette: { h: '#8fd3c0', t: '#112233' } })
  expect(w.taken()).toEqual(['Профессор'])
  await w.press('Одежда')
  expect(w.taken()).toEqual(['Путник'])
  await w.press('Садовница')
  expect(w.me.model).toMatchObject({ ref: 'player:curly', head: 'player:professor', palette: { h: '#8fd3c0' } })
  expect(w.me.model!.palette!.t).toBeUndefined()
  await w.press('Не менять случайно')
  await w.key('KeyR')
  expect(w.me.model!.ref).toBe('player:curly')
  await w.key('KeyZ')
  await w.key('KeyZ')
  expect(w.me.model).toMatchObject({ ref: 'player:boy', head: 'player:professor' })
  await w.press('Облик')
  expect(w.taken()).toEqual([])
  await w.press('Снять всё, вернуть свои цвета')
  expect(w.me.model).toMatchObject({ ref: 'player:boy', head: 'player:professor', palette: {} })
})

it('an animal comes in colours of its own and gets others; only animals share heads with it', async () => {
  const w = await atelier(false)
  expect([w.sees('Путник'), w.sees('Лис')]).toEqual([true, false])
  await w.press('Звери')
  await w.press('Лис')
  expect(w.me.model).toMatchObject({ ref: 'villagers:iriska', palette: { s: '#f3e6d6' } })
  await w.press('Лицо')
  expect([w.sees('Барсук'), w.sees('Путник')]).toEqual([true, false])
  await w.press('Цвет')
  expect([w.sees('Окрас: #4d4650'), w.sees('Волосы: #8fd3c0'), w.sees('Окрас: #ffe6d6')]).toEqual([true, false, false])
  await w.press('Окрас: #4d4650')
  await w.press('Голова')
  await w.press('Медведь')
  // (the coat chosen stays, the paws are still the fox's)
  expect(w.me.model).toMatchObject({ ref: 'villagers:iriska', head: 'villagers:gvozdik', palette: { s: '#4d4650', S: '#cbb9a8', d: '#8a6a5a' } })
  await w.press('Одежда')
  expect([w.sees('Шарф'), w.sees('Рубашка')]).toEqual([true, false])
  await w.press('Вещи')
  await w.press('Головной убор')
  expect([w.sees('Соломенная шляпа'), w.sees('Ободок с ушками')]).toEqual([true, false])
})

it('a pattern is small or large where it is one, and of its own size nothing is said of it', async () => {
  const w = await atelier(false)
  await w.press('Одежда')
  await w.press('Рубашка')
  expect(w.sees('Крупный')).toBe(false)
  await w.press('Узор')
  await w.press('Крупный')
  await w.press('Рубчик')
  expect(w.me.model!.clothing!.t).toMatchObject({ quality: 'patterned', size: 'large', weave: 'rib' })
  await w.press('Средний')
  expect(Object.values(w.me.model!.clothing!.t!)).not.toContain('large')
  await w.press('Мелкий')
  await w.press('Сияние')
  expect(w.me.model!.clothing!.t).not.toHaveProperty('size')
})

it('a step taken back right after a slider was moved stays taken back', async () => {
  const w = await atelier(false)
  await w.press('Лицо')
  await w.press('Цвет')
  await w.press('Волосы: #8fd3c0')
  await w.press('Свой цвет')
  // (the second colour is on its way for what is left of a tenth of a second, whenever that ends)
  for (const ms of [10, 50, 89]) {
    await w.set('Насыщенность', '100', 10)
    await w.set('Тон', '300', ms)
    await w.key('KeyZ')
    await w.wait(300)
    expect(w.me.model!.palette, `${ms} ms`).toEqual({ h: '#8fd3c0' })
  }
  expect(w.can()).toContain('Вернуть')
})

it('each opening of the sliders is a step of its own', async () => {
  const w = await atelier(false)
  await w.press('Лицо')
  await w.press('Цвет')
  await w.press('Свой цвет')
  await w.set('Насыщенность', '100', 200)
  const first = w.me.model!.palette!.h
  await w.press('Свой цвет')
  await w.press('Свой цвет')
  await w.set('Светлота', '80', 200)
  expect(w.me.model!.palette!.h).not.toBe(first)
  await w.key('KeyZ')
  expect(w.me.model!.palette!.h).toBe(first)
  await w.key('KeyZ')
  expect(w.me.model!.palette ?? {}).toEqual({})
})

it('a colour just mixed is remembered when somebody comes at random', async () => {
  const w = await atelier(false)
  await w.press('Лицо')
  await w.press('Цвет')
  await w.press('Свой цвет')
  await w.set('Насыщенность', '100', 10)
  await w.set('Тон', '300', 10)
  await w.key('KeyR')
  const mixed = w.colors.value[0]!
  expect(mixed).toBeDefined()
  expect(w.sees(`Волосы: ${mixed}`)).toBe(true)
  await w.key('KeyZ')
  expect(w.me.model!.palette!.h).toBe(mixed)
})

it('a garment of another colour, woven another way, with a pattern of one’s own, and as it was again', async () => {
  const w = await atelier(false)
  await w.press('Одежда')
  expect(w.near.value).toBe(false)
  expect(w.sees('Верх')).toBe(false) // (he has no coat)
  await w.press('Обувь')
  await w.press('#c8504a')
  expect(w.me.model).toMatchObject({ ref: 'player:boy', palette: { o: '#c8504a' }, clothing: {} })
  await w.press('Рубчик')
  await w.press('Узор')
  await w.press('Мой узор')
  expect(w.me.model!.clothing).toEqual({ o: { quality: 'patterned', color: '#c8504a', weave: 'rib', pattern: OWN } })
  await w.press('Как было')
  expect(w.me.model).toMatchObject({ palette: {}, clothing: {} })
})

it('a patch of one’s own pattern is sewn on the chest, another on the back; the character turns round for that one', async () => {
  const w = await atelier(false)
  await w.press('Одежда')
  await w.press('Нашивка')
  expect([w.chosen(), w.sees('Сияние'), w.behind.value]).toEqual([[], false, false])
  // (a colour alone sews one on, with a pattern of one's own)
  await w.press('#a8323c')
  const chestPatch = { quality: 'patterned', color: '#a8323c', pattern: OWN }
  expect(w.me.model!.clothing).toEqual({ chestPatch })
  expect(w.chosen()).toEqual(['#a8323c', 'Мой узор'])
  await w.press('На спине')
  expect([w.chosen(), w.behind.value]).toEqual([[], true])
  await w.press('Сердца')
  expect(w.me.model!.clothing).toEqual({ chestPatch, backPatch: { quality: 'patterned', color: '#2d3f6e', pattern: 'hearts' } })
  await w.press('Свой цвет')
  await w.set('Тон', '0', 200)
  expect(w.me.model!.clothing!.backPatch!.color).not.toBe('#2d3f6e')
  await w.key('KeyZ')
  expect(w.me.model!.clothing!.backPatch!.color).toBe('#2d3f6e')
  await w.press('Без нашивки')
  expect(w.me.model!.clothing).toEqual({ chestPatch })
  await w.press('Наряд')
  expect(w.behind.value).toBe(false)
})

it('where the back is bare there is a patch on the chest alone', async () => {
  const w = await atelier(false, { ref: 'villagers:iriska' })
  await w.press('Одежда')
  await w.press('Нашивка')
  expect([w.sees('На груди'), w.sees('На спине')]).toEqual([false, false])
  await w.press('Звёзды')
  expect(Object.keys(w.me.model!.clothing!)).toEqual(['chestPatch'])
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
  const curly = await atelier(false, { ref: 'player:curly' })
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
  expect(made.me.model!.ref).toBe('player:curly')
  await made.key('Pad9')
  expect(made.finish).toHaveBeenCalledTimes(1)
  expect((await atelier(false)).can()).toEqual(['Повернуть', 'Случайно'])
})

it('what was taken back is made again, until something new is done', async () => {
  const w = await atelier(false)
  await w.press('Садовница')
  await w.press('Моряк в дождевике')
  expect(w.can()).not.toContain('Вернуть')
  await w.key('KeyZ')
  await w.key('KeyZ')
  expect(w.me.model!.ref).toBe('player:boy')
  await w.key('KeyY')
  await w.key('Pad7')
  expect(w.me.model!.ref).toBe('player:sailor')
  expect(w.can()).not.toContain('Вернуть')
  await w.key('KeyZ')
  await w.press('Профессор')
  expect(w.can()).not.toContain('Вернуть')
})

it('the body that is on stays as it is when pressed; as it was made it is by a button of its own', async () => {
  const dressed = { ref: 'player:boy', palette: { h: '#8fd3c0' }, wear: { hat: 'worn:beret' } }
  const w = await atelier(false, dressed)
  await w.press('Путник')
  expect(w.me.model).toMatchObject(dressed)
  expect(w.can()).not.toContain('Отменить')
  await w.press('Снять всё, вернуть свои цвета')
  expect(w.me.model).toMatchObject({ ref: 'player:boy', palette: {}, wear: {} })
  await w.key('KeyZ')
  expect(w.me.model).toMatchObject(dressed)
})

it('the cloth of a thing is closed when another comes at once: taken back, or somebody at random', async () => {
  for (const key of ['KeyZ', 'KeyR']) {
    // (there is a hat before it to go back to)
    const w = await atelier(false, { ref: 'player:boy', wear: { hat: 'worn:knit_cap' } })
    await w.press('Вещи')
    await w.press('Берет')
    await w.press('Ткань')
    expect(w.sees('Саржа')).toBe(true)
    await w.key(key)
    expect([key, w.sees('Саржа'), w.sees('Без убора')]).toEqual([key, false, true])
  }
})

it('the camera is near for what is shown, whatever changed it', async () => {
  const w = await atelier(false, { ref: 'player:boy' })
  await w.press('Вещи')
  await w.press('На шее')
  expect(w.near.value).toBe(false)
  await w.key('KeyR') // (Curly has a scarf of her own: her first page of things is hats)
  expect([w.me.model!.ref, w.near.value]).toEqual(['player:curly', true])
})

it('a thing the body has no place for goes with the first change, and comes back with it', async () => {
  const w = await atelier(false, { ref: 'player:maggie', wear: { hat: 'worn:beret', bag: 'worn:backpack' } })
  await w.press('Лицо')
  await w.press('Цвет')
  await w.press('Волосы: #8fd3c0')
  expect(w.me.model!.wear).toEqual({ bag: 'worn:backpack' })
  await w.key('KeyZ')
  expect(w.me.model!.wear).toEqual({ hat: 'worn:beret', bag: 'worn:backpack' })
})

it('what is locked stays when somebody comes at random; with all of it locked nobody does', async () => {
  const w = await atelier(false, { ref: 'player:boy', palette: { h: '#010101' } })
  expect(w.sees('Не менять случайно')).toBe(false) // (a ready-made look is a face and clothes at once)
  await w.press('Лицо')
  await w.press('Не менять случайно')
  expect(w.toasts).toHaveLength(1)
  await w.key('KeyR')
  expect(w.me.model).toMatchObject({ ref: 'player:professor', head: 'player:boy', palette: { h: '#010101' } })
  expect(w.me.model!.palette!.t).toBeDefined()
  await w.press('Одежда')
  await w.press('Не менять случайно')
  await w.press('Вещи')
  await w.press('Не менять случайно')
  await w.press('Облик')
  await w.press('Сложение')
  await w.press('Не менять случайно')
  const before = w.me.model
  await w.key('KeyR')
  expect(w.me.model).toBe(before)
  expect(w.toasts.at(-1)).toBe('Всё под замком: открой хотя бы один.')
  await w.press('Люди')
  expect(w.sees('Не менять случайно')).toBe(false)
  await w.press('Образы')
  expect(w.sees('Не менять случайно')).toBe(false) // (there is nothing of the dice's there)
})

it('a colour of one’s own by three sliders: one step to take back, and remembered', async () => {
  const w = await atelier(false)
  await w.press('Одежда')
  await w.press('Рубашка')
  await w.press('Свой цвет')
  await w.set('Насыщенность', '100')
  await w.set('Светлота', '48')
  await w.set('Тон', '0', 10)
  await w.set('Тон', '120', 200)
  expect(w.me.model!.palette).toEqual({ t: '#00f500' })
  expect(w.colors.value).toEqual([]) // (still being mixed)
  await w.press('Лицо')
  await w.press('Цвет')
  expect(w.colors.value).toEqual(['#00f500'])
  expect(w.sees('Волосы: #00f500')).toBe(true)
  await w.key('KeyZ')
  expect(w.me.model!.palette ?? {}).toEqual({})
  // (one in its place: the sliders go along with a sample that is pressed, and that is no mixing)
  await w.press('Свой цвет')
  await w.press('Волосы: #8fd3c0')
  w.leave()
  expect(w.colors.value).toEqual(['#00f500'])
})

it('a mixed colour is still offered after a sample is pressed or a step taken back beside the open sliders', async () => {
  const w = await atelier(false)
  await w.press('Лицо')
  await w.press('Цвет')
  await w.press('Свой цвет')
  await w.set('Насыщенность', '100')
  await w.set('Светлота', '48')
  await w.set('Тон', '120', 200)
  const first = w.me.model!.palette!.h!
  await w.press('Волосы: #8fd3c0')
  expect(w.colors.value).toEqual([first])
  expect(w.sees(`Волосы: ${first}`)).toBe(true)
  await w.set('Тон', '300', 200)
  const second = w.me.model!.palette!.h!
  await w.key('KeyZ')
  expect(w.me.model!.palette).toEqual({ h: '#8fd3c0' })
  expect(new Set(w.colors.value)).toEqual(new Set([first, second]))
  expect(w.sees(`Волосы: ${second}`)).toBe(true)
  w.leave()
  expect(w.colors.value).toHaveLength(2) // (the sample itself is not mixed)
})

it('a thing is dyed in a colour of one’s own too, and its cloth stays', async () => {
  const w = await atelier(false, { ref: 'player:boy', wear: { hat: 'worn:beret' }, clothing: { hat: { quality: 'mythical', color: '#112233' } } })
  await w.press('Вещи')
  await w.press('Свой цвет')
  expect(w.sees('Берет')).toBe(false) // (the sliders are in place of the things)
  await w.set('Светлота', '96')
  expect(w.me.model!.clothing!.hat).toMatchObject({ quality: 'mythical' })
  expect(w.me.model!.clothing!.hat!.color).not.toBe('#112233')
  await w.press('Свой цвет')
  expect(w.sees('Берет')).toBe(true)
})

it('outfits are kept, put on by one press, written over, named and thrown away, and each of it can be taken back', async () => {
  const w = await atelier(false, { ref: 'player:boy', palette: { h: '#8fd3c0' } })
  await w.press('Образы')
  expect(w.sees('Сменить')).toBe(false)
  await w.press('Сохранить нынешний')
  expect(w.taken()).toEqual(['Образ 1'])
  await w.set('Образ 1', 'Морской')
  await w.press('Облик')
  await w.press('Садовница')
  await w.press('Образы')
  expect(w.taken()).toEqual([])
  await w.press('Морской')
  expect(w.me.model).toMatchObject({ ref: 'player:boy', palette: { h: '#8fd3c0' } })
  await w.key('KeyZ')
  await w.press('Сменить')
  await w.press('Морской')
  expect(w.outfits.value).toMatchObject([{ id: 1, name: 'Морской', outfit: { skin: 'player:curly' } }])
  await w.key('KeyZ')
  expect(w.outfits.value[0]!.outfit.skin).toBe('player:boy')
  expect(w.me.model!.ref).toBe('player:curly')
  await w.press('Удалить')
  await w.press('Морской')
  expect(w.outfits.value).toEqual([])
  await w.key('KeyZ')
  expect(w.outfits.value).toHaveLength(1)
  await w.press('Сохранить нынешний')
  await w.press('Сохранить нынешний')
  expect(w.outfits.value).toHaveLength(3)
  expect(w.sees('Сохранить нынешний')).toBe(false) // (every place is taken)
})

it('only what a save can hold is kept', async () => {
  const w = await atelier(false, { ref: 'player:boy', palette: { h: '#8fd3c0', t: 'tomato' } })
  await w.press('Образы')
  await w.press('Сохранить нынешний')
  expect(ClosetSchema.safeParse({ outfits: w.outfits.value, colors: [] }).success).toBe(true)
  expect(w.outfits.value[0]!.outfit.palette).toEqual({ h: '#8fd3c0' })
  expect(w.taken()).toEqual(['Образ 1'])
})

it('an outfit whose body is gone is worn on the first there is, and the player is told', async () => {
  const outfit = { skin: 'mod:gone', palette: { h: '#8fd3c0' }, clothing: {}, wear: { hat: 'mod:crown' } }
  const w = await atelier(false, { ref: 'player:curly' }, [{ id: 1, name: '', outfit }])
  await w.press('Образы')
  await w.press('Образ 1')
  expect(w.me.model).toMatchObject({ ref: 'player:boy', palette: { h: '#8fd3c0' }, wear: {} })
  expect(w.toasts).toHaveLength(1)
})

it('the code of an outfit is copied; one that was sent is put on, a broken one changes nothing', async () => {
  const w = await atelier(false, { ref: 'player:boy', palette: { h: '#8fd3c0' } })
  const board = { text: '' }
  const clipboard = { writeText: (text: string) => Promise.resolve(void (board.text = text)), readText: () => Promise.resolve(board.text) }
  vi.stubGlobal('navigator', { clipboard })
  await w.press('Образы')
  await w.press('Код образа')
  await w.press('Скопировать')
  expect(board.text).toBe(encode(outfitOf(w.me.model!)))
  expect(w.shown('Твой образ одной строкой')).toBe(board.text)
  const theirs = encode({ skin: 'player:maggie', palette: { t: '#112233' }, clothing: {}, wear: { hat: 'worn:beret' } })
  const before = w.me.model
  for (const bad of ['привет', theirs.slice(0, -4), theirs.replace('LOOK2', 'LOOK9')]) {
    await w.set('Код образа', bad)
    await w.press('Надеть')
    expect(w.me.model).toBe(before)
  }
  expect(w.says()).toContain('Этот код из более новой игры')
  await w.set('Код образа', `вот: ${theirs}`)
  await w.press('Надеть')
  expect(w.me.model).toMatchObject({ ref: 'player:maggie', palette: { t: '#112233' }, wear: {} })
  expect(w.says()).toContain('Кое-чего из этого образа у нас нет')
  // (nothing in the field, as with a gamepad: what was copied is put on)
  await w.press('Надеть')
  expect(w.me.model).toMatchObject({ ref: 'player:boy', palette: { h: '#8fd3c0' } })
  // (no clipboard at all, as in a file opened from the disk)
  vi.stubGlobal('navigator', {})
  board.text = ''
  await w.press('Надеть')
  expect(w.says()).toContain('Сначала вставь код')
})

it('where the page is given no clipboard (over http) the code is copied as what is selected, or left selected', async () => {
  const w = await atelier(false, { ref: 'player:boy', palette: { h: '#8fd3c0' } })
  vi.stubGlobal('navigator', {})
  const asked: string[] = []
  let allowed = true
  let selected = false
  Object.assign(document, { execCommand: (what: string) => (asked.push(`${what} ${selected}`), allowed) })
  await w.press('Образы')
  await w.press('Код образа')
  Object.assign(w.field('Твой образ одной строкой'), { select: () => void (selected = true) })
  await w.press('Скопировать')
  expect([asked, w.says()]).toEqual([['copy true'], expect.stringContaining('Код скопирован')])
  allowed = false
  await w.press('Скопировать')
  expect(w.says()).toContain('код выделен')
})

it('is tried on in a mood, on the move and in the evening; at night there is no evening to try', async () => {
  const w = await atelier(true)
  await w.press('Примерка')
  await w.press('Удивление')
  expect([w.trying.mood.value, w.near.value]).toEqual(['surprised', true])
  await w.press('Идти на месте')
  await w.press('Вечером')
  expect([w.trying.walking.value, w.trying.evening.value, w.near.value]).toEqual([true, true, false])
  await w.press('Помахать')
  expect(w.me.biped!.action).toEqual({ name: 'wave', t: 0 })
  const home = await atelier(false, undefined, [], 'here')
  await home.press('Примерка')
  expect([home.sees('Как сейчас'), home.sees('Днём'), home.sees('Вечером')]).toEqual([true, false, true])
  const night = await atelier(false, undefined, [], null)
  await night.press('Примерка')
  expect(night.sees('Вечером')).toBe(false)
})

it('a picture is asked for once its tile is in sight, and what is under the fold is not', async () => {
  const seen: Array<(all: Array<{ isIntersecting: boolean }>) => void> = []
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(tell: (typeof seen)[number]) {
        seen.push(tell)
      }
      observe() {}
      disconnect() {}
    },
  )
  const w = await atelier(false)
  expect(await w.pictures(() => w.press('Звери'))).toBe(0)
  const drawn = await w.pictures(async () => {
    for (const tell of seen.slice(-7, -5)) tell([{ isIntersecting: true }])
    seen.at(-1)!([{ isIntersecting: false }])
    await w.wait(50)
  })
  expect(drawn).toBe(2)
})

it('pictures are not drawn again for what is not in them', async () => {
  const w = await atelier(false)
  await w.press('Вещи')
  await w.press('Одежда')
  await w.press('Обувь')
  await w.press('#c8504a')
  expect(await w.pictures(() => w.press('Вещи'))).toBe(0)
  await w.press('Лицо')
  await w.press('Цвет')
  await w.press('Волосы: #8fd3c0')
  expect(await w.pictures(() => w.press('Вещи'))).toBeGreaterThan(3)
  // (the bodies one does not have on are always the same)
  await w.press('Облик')
  await w.press('Лицо')
  await w.press('Цвет')
  await w.press('Волосы: #f4a5c0')
  expect(await w.pictures(() => w.press('Облик'))).toBe(1)
})

it('the build is dragged, the character changing as it goes, one drag one step; as it was made it is by one press', async () => {
  const w = await atelier(false)
  await w.press('Сложение')
  await w.set('Рост', '1.04', 10)
  expect(w.me.model!.build).toEqual({ height: 1.04 })
  // (more on its way than is told: the last of it counts)
  await w.set('Рост', '1.06', 10)
  await w.set('Рост', '1.1', 10)
  expect(w.me.model!.build).toEqual({ height: 1.04 })
  await w.let('Рост')
  expect(w.me.model!.build).toEqual({ height: 1.1 })
  await w.set('Рост', '0.9', 200)
  await w.set('Голова', '0.95', 10)
  expect(w.me.model!.build).toEqual({ height: 0.9, head: 0.95 })
  await w.key('KeyZ')
  expect(w.me.model!.build).toEqual({ height: 0.9 })
  expect(w.shown('Голова')).toBe('1')
  await w.key('KeyZ')
  expect(w.me.model!.build).toEqual({ height: 1.1 })
  await w.key('KeyZ')
  expect(w.me.model!.build).toBeUndefined()
  await w.key('KeyY')
  await w.set('Ширина', '1.12', 10)
  await w.set('Ширина', '0.88', 10)
  // (what was still on its way is a step before it, not after)
  await w.press('Как было')
  await w.wait(600)
  expect(w.me.model!.build).toBeUndefined()
  await w.key('KeyZ')
  expect(w.me.model!.build).toEqual({ height: 1.1, girth: 0.88 })
})

it('moved by the keys or the stick, which never let go of it, a slider left still for a while begins another step', async () => {
  const w = await atelier(false)
  await w.press('Сложение')
  // (held, it goes on and on: one step)
  await w.set('Рост', '1.01', 450)
  await w.set('Рост', '1.02', 1000)
  await w.set('Рост', '1.04', 1000)
  await w.set('Рост', '1.06', 1000)
  for (const height of [1.04, 1.02]) {
    await w.key('KeyZ')
    expect(w.me.model!.build).toEqual({ height })
  }
  await w.key('KeyZ')
  expect(w.me.model!.build).toBeUndefined()
})

it('the body in another girth is worked out seldom while the slider moves', async () => {
  const w = await atelier(false)
  await w.press('Сложение')
  const seen = new Set<object>()
  for (let i = 0; i < 60; i++) {
    await w.set('Ширина', String([0.91, 0.94, 0.97, 1.03, 1.06][i % 5]), 16)
    seen.add(w.me.model!)
  }
  expect(seen.size).toBeLessThan(8)
})

it('eyes, lashes and brows of a face the game draws them on', async () => {
  const w = await atelier(false)
  await w.press('Лицо')
  await w.press('Глаза')
  await w.set('Размер', '1.2', 200)
  await w.set('Ресницы', '3', 200)
  expect(w.me.model!.face).toEqual({ eyes: 1.2, lashes: 3 })
  await w.press('Как было')
  expect(w.me.model!.face).toBeUndefined()
  await w.press('Брови')
  await w.press('Строгие')
  await w.press('Цвет бровей: #8fd3c0')
  await w.set('Толщина', '1.5', 200)
  expect(w.me.model!.face).toEqual({ browArch: 0.7, browTilt: 0.6, browColor: '#8fd3c0', browThick: 1.5 })
  await w.press('Свои')
  expect(w.me.model!.face).toEqual({ browColor: '#8fd3c0', browThick: 1.5 })
  await w.press('Как было')
  expect(w.me.model!.face).toBeUndefined()
})

it('brows of the picture get another colour and keep their shape; for whom has none to change there is no page of them', async () => {
  const w = await atelier(false, { ref: 'player:curly' })
  await w.press('Лицо')
  await w.press('Брови')
  expect([w.sees('Строгие'), w.says().includes('Форму этих бровей не изменить')]).toEqual([false, true])
  await w.press('Цвет бровей: #8fd3c0')
  expect(w.me.model!.palette).toEqual({ b: '#8fd3c0' })
  await w.press('Как было')
  expect(w.me.model!.palette).toEqual({})
  const bear = await atelier(false, { ref: 'villagers:gvozdik' })
  await bear.press('Лицо')
  expect([bear.sees('Глаза'), bear.sees('Брови')]).toEqual([true, false])
})

it('marks are put on and off by pictures; each has its side, colour and strength', async () => {
  const w = await atelier(false)
  await w.press('Лицо')
  await w.press('Рисунки')
  expect(w.near.value).toBe(true)
  await w.press('Сердечко')
  await w.press('Веснушки')
  expect(w.taken()).toEqual(['Веснушки', 'Сердечко'])
  await w.press('Настроить')
  expect([w.sees('Слева'), w.sees('Веснушки')]).toEqual([false, true]) // (freckles are on both cheeks)
  await w.press('Сердечко')
  await w.press('С обеих сторон')
  await w.press('Цвет: #4a93d6')
  await w.set('Яркость', '0.5', 200)
  expect(w.me.model!.marks).toEqual([{ id: 'core:freckles' }, { id: 'core:heart', color: '#4a93d6', strength: 0.5, side: 'both' }])
  await w.press('Как было')
  expect(w.me.model!.marks).toEqual([{ id: 'core:freckles' }, { id: 'core:heart' }])
  await w.press('Убрать рисунок')
  expect(w.taken()).toEqual(['Веснушки'])
  await w.press('Веснушки')
  expect(w.me.model!.marks).toBeUndefined()
  await w.key('KeyZ')
  await w.key('KeyZ')
  expect(w.taken()).toEqual(['Веснушки', 'Сердечко'])
  // (somebody else at once: all are seen again)
  await w.press('Настроить')
  await w.key('KeyZ')
  expect(w.sees('Готово')).toBe(false)
})

it('“as it was made” takes build, face and marks off too', async () => {
  const w = await atelier(false, { ref: 'player:boy', build: { height: 1.1 }, face: { eyes: 1.2 }, marks: [{ id: 'core:heart' }] })
  await w.press('Снять всё, вернуть свои цвета')
  expect([w.me.model!.build, w.me.model!.face, w.me.model!.marks]).toEqual([undefined, undefined, undefined])
  await w.key('KeyZ')
  expect(w.me.model).toMatchObject({ build: { height: 1.1 }, face: { eyes: 1.2 }, marks: [{ id: 'core:heart' }] })
})

it('drawn once more while the game is put together anew, the window is only empty', async () => {
  const w = await atelier(false)
  w.gone.value = true
  await w.press('Лицо')
  expect(w.says()).toContain('Персонаж не найден.')
})

it('the section chosen is brought into sight in its row, which goes on past the edge of a phone', async () => {
  const w = await atelier(false)
  await w.press('Лицо')
  vi.stubGlobal('requestAnimationFrame', () => 0)
  const chip = w.button('Рисунки')!
  const row = Object.assign(chip.parentNode!, { clientWidth: 300, scrollLeft: 0 })
  Object.assign(chip, { offsetLeft: 280, offsetWidth: 90 })
  await w.press('Рисунки')
  expect(row.scrollLeft).toBeGreaterThanOrEqual(70)
  expect(row.scrollLeft).toBeLessThan(280)
  // (moved by a finger, it stays where it is until another is chosen)
  row.scrollLeft = 20
  await w.press('Веснушки')
  expect(row.scrollLeft).toBe(20)
  Object.assign(w.button('Голова')!, { offsetLeft: 5, offsetWidth: 90 })
  await w.press('Голова')
  expect(row.scrollLeft).toBe(0)
})
