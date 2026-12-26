/** The interior editor of the house: the lights, the curtains, and the wallpapers and floors carried in the pockets. */
import { describe, expect, it } from 'vitest'
import { choices, InteriorWindow, setupInterior, type InteriorDeps } from '../../../src/plugins/house/interior'
import { t, type PluginApi } from '../../../src/sdk'
import { mount, walk } from '../../helpers/component'
import { fakeGame, nothing } from '../../helpers/fakeApi'

const kinds: Record<string, 'wall' | 'floor'> = { 'house:wall_rose': 'wall', 'house:wall_mint': 'wall', 'house:floor_oak': 'floor' }

describe('finishes in the pockets', () => {
  it('are found by kind, each with the slot it lies in', () => {
    const slots = [{ id: 'core:shovel' }, null, { id: 'house:wall_rose' }, { id: 'house:floor_oak' }, { id: 'house:wall_mint' }]
    expect(choices(slots, (id) => kinds[id], 'wall')).toEqual([
      { index: 2, id: 'house:wall_rose' },
      { index: 4, id: 'house:wall_mint' },
    ])
    expect(choices(slots, (id) => kinds[id], 'floor')).toEqual([{ index: 3, id: 'house:floor_oak' }])
    expect(choices(undefined, (id) => kinds[id], 'floor')).toEqual([])
  })
})

describe('the interior window', () => {
  const opened = (over: Partial<InteriorDeps> = {}) => {
    const done: string[] = []
    const deps: InteriorDeps = {
      room: () => ({ name: 'Зал', windows: true, canvas: false, wall: 'house:wall_logs', floor: 'house:floor_planks' }),
      lights: () => true,
      curtains: () => false,
      setLights: (on) => void done.push(`lights ${on}`),
      setCurtains: (on) => void done.push(`curtains ${on}`),
      carried: (kind) => (kind === 'wall' ? [{ index: 2, id: 'house:wall_rose' }] : []),
      nameOf: (id) => id,
      picture: () => Promise.resolve(''),
      apply: (index) => (done.push(`apply ${index}`), true),
      ...over,
    }
    const win = mount(InteriorWindow, { deps })
    const nodes = () => [...walk(win.render())]
    const has = (text: string) => nodes().some((v) => [v.props.children].flat().includes(text))
    const press = (text: string) => (nodes().find((v) => [v.props.children].flat().includes(text))!.props.onClick as () => void)()
    /** The switch in the field named so. */
    const flip = (label: string) => {
      const field = nodes().find((v) => v.props.label === label)
      const box = field && [...walk(field.props.children as never)].find((v) => v.props.type === 'checkbox')
      ;(box!.props.onChange as () => void)()
    }
    /** The finishes to choose from, as tiles. */
    const tiles = () => nodes().filter((v) => typeof v.props.onChoose === 'function')
    return { done, has, press, flip, tiles, nodes }
  }

  it('switches the light and the curtains', () => {
    const { done, flip } = opened()
    flip(t('house.interior.lights'))
    flip(t('house.interior.curtains'))
    expect(done).toEqual(['lights false', 'curtains true'])
  })

  it('puts up a wallpaper carried in the pockets, and says when there is no floor to lay', () => {
    const { done, press, has, tiles } = opened()
    expect(tiles().map((v) => v.props.name)).toEqual(['house:wall_logs', 'house:wall_rose'])
    expect(tiles().map((v) => v.props.chosen)).toEqual([true, false])
    // what is up already is not put up again
    expect(tiles()[0]!.props.onUse).toBeUndefined()
    ;(tiles()[1]!.props.onUse as () => void)()
    expect(done).toEqual(['apply 2'])
    expect(has(t('house.interior.none'))).toBe(false)
    press(t('house.interior.floor'))
    expect(tiles().map((v) => v.props.name)).toEqual(['house:floor_planks'])
    expect(has(t('house.interior.none'))).toBe(true)
  })

  it('has no curtains where there are no windows, and says so outside the house', () => {
    const cellar = opened({ room: () => ({ name: 'Подвал', windows: false, canvas: false, wall: 'house:wall_stone', floor: 'house:floor_flags' }) })
    expect(cellar.nodes().some((v) => v.props.label === t('house.interior.curtains'))).toBe(false)
    const outside = opened({ room: () => null })
    expect(outside.has(t('house.interior.outside'))).toBe(true)
    expect(outside.nodes().some((v) => v.props.label === t('house.interior.lights'))).toBe(false)
  })
})

describe('the interior window on a gamepad', () => {
  it('is an app of the phone: there is no key and no button on the pad', () => {
    const g = fakeGame()
    const apps: Array<{ id: string; window?: string }> = []
    const base = {
      ...g.api,
      findRegistry: (name: string) => (name === 'phone:apps' ? { register: (a: (typeof apps)[number]) => void apps.push(a) } : undefined),
    }
    const api = new Proxy(base as object, { get: (o, k) => (k in o ? o[k as never] : nothing) }) as unknown as PluginApi
    setupInterior(api, { room: () => null } as unknown as InteriorDeps)
    expect(apps).toEqual([expect.objectContaining({ id: 'house:interior', window: 'house:interior' })])
  })
})

describe('its button by the clock', () => {
  it('is there at home, walked into or loaded into (a save made there), and not outside', () => {
    const g = fakeGame()
    let room: object | null = null
    let draw: () => unknown = () => null
    Object.assign(g.api.ui as object, { window: () => {}, slot: (_slot: string, fn: () => unknown) => void (draw = fn) })
    Object.assign(g.api, { input: { action: () => 'house:interior', on: () => {}, keyLabel: () => 'H', device: { value: 'keyboard' } } })
    g.load({ id: 'house', setup: (api) => setupInterior(api, { room: () => room } as unknown as InteriorDeps) })
    const shown = () => !!draw()
    expect(shown()).toBe(false)
    room = {}
    g.events.emit('session:started', { loaded: true, slot: 'island' } as never)
    expect(shown()).toBe(true)
    room = null
    g.events.emit('interior:changed', { id: null } as never)
    expect(shown()).toBe(false)
    room = {}
    g.events.emit('interior:changed', { id: 'house:home' } as never)
    expect(shown()).toBe(true)
  })
})
