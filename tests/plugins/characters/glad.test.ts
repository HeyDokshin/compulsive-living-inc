/** What gladdens a character (its tail wags): a cheer, a wave, a clap, and the hero who comes up for the first time in a while. */
import { beforeEach, describe, expect, it } from 'vitest'
import characters, { type BipedAction } from '../../../src/plugins/characters/index'
import type { Entity } from '../../../src/sdk'
import { fakeGame } from '../../helpers/fakeApi'

let gladdened: Array<[who: object, share: number]>

/** The hero and a fox so far apart (blocks), and the plugin's frame. */
function meeting(apart: number) {
  const g = fakeGame()
  let biped: (c: { dt: number }) => void = () => undefined
  const body = (x: number) => ({ position: { x, y: 0, z: 0 }, visible: true })
  const someone = (x: number, more: object = {}) =>
    ({ transform: { x, y: 0, z: 0, rotY: 0 }, view: body(x), biped: { speed: 0, action: null }, ...more }) as unknown as Entity & {
      view: ReturnType<typeof body>
      biped: { action: { name: BipedAction; t: number } | null }
    }
  const hero = someone(0, { player: {} })
  const fox = someone(apart, { villager: {} })
  Object.assign(g.api, {
    systems: { add: (s: { id: string; run: typeof biped }) => void (s.id === 'biped' && (biped = s.run)) },
    render: {
      models: {
        skinned: (view: object) => ({ ...clips, glad: (share: number) => void gladdened.push([view, share]) }),
      },
    },
  })
  const none = () => undefined
  const clips = {
    names: ['idle'],
    holding: false,
    has: () => false,
    seconds: () => 1,
    loop: () => false,
    once: none,
    rest: none,
    gait: none,
    gaze: none,
    grab: none,
    jar: none,
  }
  Object.assign(g.api.entities as object, { query: () => [hero, fox], player: () => hero })
  g.api.placement = { mark: none } as never
  g.api.components = { define: none } as never
  g.load(characters as never)
  const run = (seconds: number) => {
    for (let t = 0; t < seconds - 1e-9; t += 0.1) biped({ dt: 0.1 })
  }
  const times = (e: { view: object }) => gladdened.filter(([v]) => v === e.view).length
  return { hero, fox, run, times, stand: (x: number) => void (fox.view.position.x = x) }
}
beforeEach(() => void (gladdened = []))

describe('one is glad', () => {
  it.each<BipedAction>(['cheer', 'wave', 'clap'])('once with a %s', (name) => {
    const { hero, fox, run, times } = meeting(9)
    for (const e of [hero, fox]) e.biped.action = { name, t: 0 }
    run(3)
    expect([times(hero), times(fox)]).toEqual([1, 1])
    fox.biped.action = { name, t: 0 }
    run(3)
    expect([times(hero), times(fox)]).toEqual([1, 2])
    expect(gladdened.every(([, share]) => share === 1)).toBe(true)
  })

  it.each<BipedAction>(['nod', 'sad', 'chop'])('not with a %s', (name) => {
    const { fox, run, times } = meeting(9)
    fox.biped.action = { name, t: 0 }
    run(3)
    expect(times(fox)).toBe(0)
  })

  it('when the hero comes nearer than 2.5 blocks, the first time in a minute', () => {
    const { hero, fox, run, times, stand } = meeting(9)
    run(1)
    stand(2.6)
    run(1)
    expect(times(fox)).toBe(0)
    stand(2.4)
    run(1)
    expect(times(fox)).toBe(1)
    // coming and going does not do it again
    for (const x of [4, 2, 4, 2]) (stand(x), run(5))
    expect(times(fox)).toBe(1)
    // nor does staying, however long
    run(120)
    expect(times(fox)).toBe(1)
    stand(5)
    run(1)
    stand(2)
    run(1)
    expect(times(fox)).toBe(2)
    expect(times(hero)).toBe(0)
  })

  it('only where it can be seen', () => {
    const { fox, run, times, stand } = meeting(9)
    fox.view.visible = false
    stand(1)
    run(2)
    fox.biped.action = { name: 'wave', t: 0 }
    run(2)
    expect(times(fox)).toBe(0)
    fox.view.visible = true
    run(1)
    expect(times(fox)).toBe(1)
  })
})
