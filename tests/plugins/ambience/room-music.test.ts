/** The music of the player's own house plays in every room of it. */
import { expect, it, vi } from 'vitest'
import ambience from '../../../src/plugins/ambience'
import { ROOMS } from '../../../src/plugins/house/ids'
import { nothing } from '../../helpers/fakeApi'
import { EVEN, sunlit } from '../../helpers/sunlit'

/** The first chord heard in a room (null: outdoors), by day. */
function chord(room: string | null): string[] {
  const { g, systems } = sunlit(12, EVEN)
  const notes: Array<{ wave: string; freq: number; duration: number }> = []
  const audio = { ready: true, time: 0, note: (n: (typeof notes)[number]) => void notes.push(n) }
  Object.assign(g.api, {
    interiors: { current: room, roomAt: () => null, outdoors: !room },
    engineConfig: { light: { time: 12 } },
    audio: new Proxy(audio, { get: (t, k) => (k in t ? t[k as never] : nothing) }),
  })
  const random = vi.spyOn(Math, 'random').mockReturnValue(0)
  g.load(ambience as never)
  systems.soundscape!({ dt: 0.016 })
  random.mockRestore()
  return notes.filter((n) => n.wave === 'triangle').map((n) => `${n.freq.toFixed(1)} ${n.duration.toFixed(2)}`)
}

it('is the home’s in every room of the house, and not the day’s', () => {
  const home = chord('house:home')
  expect(home.length).toBeGreaterThan(0)
  expect(home).not.toEqual(chord(null))
  for (const room of ROOMS) expect(chord(room), room).toEqual(home)
  expect(chord('expeditions:caves')).toEqual(chord(null))
})
