/** Mira and Kapa nod over their papers: the hands stay on the desk, and the quill in one of them. */
import { afterAll, expect, it, vi } from 'vitest'
import { cast, handOf } from '../../helpers/cast'

afterAll(() => void vi.unstubAllGlobals())

it.each([false, true])('the hands of who writes stay over the desk in a nod, and the head goes down (the light files: %s)', async (light) => {
  for (const a of await cast(['museum:mira', 'onboarding:kapa'], light)) {
    const low = () => Math.min(...[...handOf(a, 'R'), ...handOf(a, 'L')].map((p) => p.y))
    const face = () => a.bone('spine005').getWorldDirection(a.view.position.clone()).y
    a.anim.loop('writing')
    // (along the lines and back they go a little up and down)
    let hands = Infinity
    for (let t = 0; t < a.anim.seconds('writing')! + 1; t += 0.1) {
      a.play(0.1)
      if (t > 1) hands = Math.min(hands, low())
    }
    const looks = face()
    expect(a.anim.once('writingNod'), a.id).toBe(true)
    let [lowest, bowed] = [Infinity, 0]
    for (let t = 0; t < 1.4; t += 1 / 30) {
      a.play(1 / 30)
      lowest = Math.min(lowest, low())
      bowed = Math.max(bowed, Math.abs(face() - looks))
    }
    // (down on the knees they are a fifth of a block lower)
    expect(lowest, a.id).toBeGreaterThan(hands - 0.06)
    expect(bowed, a.id).toBeGreaterThan(0.1)
  }
})
