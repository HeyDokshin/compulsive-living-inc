/** The close-up of a talk with an artisan: from the front of the counter, their face to us. */
import { expect, it } from 'vitest'
import { faceToUs } from '../../../src/plugins/workshops/talk'

const cfg = { most: 58, room: 0.8 }
const shot = (yaw: number) => {
  const s = { yaw, clip: 1 }
  faceToUs(s, cfg)
  return s
}

it('comes round from behind them to the nearer side of their face, and leaves a good view as it is', () => {
  expect(shot(100)).toEqual({ yaw: 58, clip: 1.8 })
  expect(shot(260)).toEqual({ yaw: 302, clip: 1.8 })
  expect(shot(40)).toEqual({ yaw: 40, clip: 1 })
  expect(shot(330)).toEqual({ yaw: 330, clip: 1 })
})
