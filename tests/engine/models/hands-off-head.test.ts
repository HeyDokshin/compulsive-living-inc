/** The head, posed as the game poses it: neither a hand nor what is in it goes through it, whoever makes the move and from either file. */
import { Vector3 } from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { GESTURES } from '../../../src/shared/idle'
import { cast, deepInHead, EVERYONE, handOf, type Actor } from '../../helpers/cast'
import { holds, PLAYED, socket, Tool, worst } from '../../helpers/heldTool'

let full: Actor[] = []
let light: Actor[] = []
beforeAll(async () => {
  full = await cast(EVERYONE)
  light = await cast(EVERYONE, true)
}, 60_000)
afterAll(() => void vi.unstubAllGlobals())
/** (hundreds of poses of thousands of corners: a busy machine takes its time) */
vi.setConfig({ testTimeout: 180_000 })

describe('the head', () => {
  /** What a hand may be in it by (blocks): it is laid on the skin itself, and the head nods and looks about meanwhile. */
  const BRUSH = 0.03
  /** Of what one does with nothing to do, what is done with the hands. */
  const IDLE = GESTURES.filter((name) => !['peer', 'roll', 'rock'].includes(name))

  it('is not entered by the hands, nor by what is in them, in any move: made on purpose, of the weather or of nothing to do', () => {
    const found: [string, number][] = []
    for (const [file, actors] of Object.entries({ full, light }))
      for (const a of actors)
        for (const [move, id] of [
          ...['wave', 'cheer', 'clap', 'present', ...IDLE].map((name) => [name] as const),
          ...(PLAYED.includes(a.id) ? [['climb'] as const] : []),
          ...(holds(a)
            ? ([
                ['chop', 'core:axe'],
                ['dig', 'core:shovel'],
                ['swing', 'core:fishing_rod'],
                ['swing', 'core:net'],
              ] as const)
            : []),
        ]) {
          const tool = id && new Tool(a, id)
          a.anim.gait(0)
          a.play(0.4)
          a.anim.once(move)
          // (and on, while it leaves the move; a blow is quick, a scratch goes slowly)
          const every = tool ? 1 / 30 : IDLE.includes(move) ? 0.15 : 0.1
          for (let t = 0; t < a.anim.seconds(move)! + 0.2; t += every) {
            if (tool) for (let i = 0; i < 2; i++) tool.step(move)
            else a.play(every)
            const said = `${a.id}, ${file}: ${move}, ${id ?? 'hands'} at ${t.toFixed(2)}`
            found.push([said, deepInHead(a, [...handOf(a, 'R'), ...handOf(a, 'L')])])
            if (tool) found.push([said, deepInHead(a, tool.points())])
          }
          tool?.thing.removeFromParent()
        }
    const [who, deep] = worst(found)
    expect(deep, who).toBeLessThan(BRUSH)
  })

  it("is not entered by the hands of the museum's keeper in her chair", () => {
    const found: [string, number][] = []
    for (const a of [full, light].map((actors) => actors.find((o) => o.id === 'museum:mira')!)) {
      for (const move of ['seatedWaveL', 'seatedCheer', 'seatedClap', 'seatedNod', 'seatedSad']) {
        a.anim.loop('seated')
        a.play(0.6)
        a.anim.once(move)
        for (let t = 0; t < a.anim.seconds(move)! + 0.2; t += 1 / 30) {
          a.play(1 / 30)
          found.push([`${move} at ${t.toFixed(2)}`, deepInHead(a, [...handOf(a, 'R'), ...handOf(a, 'L')])])
        }
      }
      a.anim.gait(0)
      a.play(0.6)
    }
    const [who, deep] = worst(found)
    expect(deep, who).toBeLessThan(BRUSH)
  })

  it('leaves a wave a wave: the hand goes to and fro beside the widest too', () => {
    for (const a of full) {
      a.anim.gait(0)
      a.play(0.6)
      a.anim.once('wave')
      const at: number[] = []
      for (let t = 0; t < 0.85; t += 1 / 30) {
        a.play(1 / 30)
        if (t > 0.2) at.push(socket(a, 'handR').getWorldPosition(new Vector3()).sub(socket(a, 'forearmR').getWorldPosition(new Vector3())).normalize().y)
      }
      expect(Math.max(...at) - Math.min(...at), a.id).toBeGreaterThan(0.3)
    }
  })
})
