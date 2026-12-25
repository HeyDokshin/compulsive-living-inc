/** The weather pill wears its night face while it is dark outside, whenever the sun rises and sets. */
import { expect, it } from 'vitest'
import weather from '../../../src/plugins/weather'
import type { ComponentChildren } from 'preact'
import { nothing } from '../../helpers/fakeApi'
import { mount, text, walk } from '../../helpers/component'
import { EVEN, ISLAND, sunlit, WINTER, type Sun } from '../../helpers/sunlit'

/** What the pill says of clear weather at an hour. */
function pill(hour: number, sun: Sun): string {
  const { g, systems } = sunlit(hour, sun)
  const slots: Array<(p: object) => ComponentChildren> = []
  Object.assign(g.api, {
    options: { get: () => 'island' },
    interiors: { current: null, roomAt: () => null, outdoors: true },
    ui: new Proxy(
      { slot: (_name: string, component: (typeof slots)[number]) => void slots.push(component) },
      { get: (t, k) => (k in t ? t[k as never] : nothing) },
    ),
  })
  g.load(weather as never)
  const clear = {
    id: 'weather:clear',
    name: 'Ясно',
    icon: '☀️',
    night: { name: 'Ясная ночь', icon: '🌙' },
    weights: { spring: 1, summer: 1, autumn: 1, winter: 1 },
  }
  g.registry('weather:types').register(clear as never, 'test')
  systems.weather!({ dt: 0.016 })
  for (const s of slots)
    for (const v of walk(s({}))) if ((v.type as { name?: string }).name === 'WeatherPill') return text(mount(v.type as never, v.props).render())
  throw new Error('no weather pill')
}

it('by the sun, not by the clock', () => {
  expect(pill(12, EVEN)).toContain('Ясно')
  expect(pill(23, EVEN)).toContain('Ясная ночь')
  expect(pill(19.5, ISLAND)).toContain('Ясно')
  expect(pill(20.5, ISLAND)).toContain('Ясная ночь')
  expect(pill(17, WINTER)).toContain('Ясная ночь')
  expect(pill(8, WINTER)).toContain('Ясная ночь')
})
