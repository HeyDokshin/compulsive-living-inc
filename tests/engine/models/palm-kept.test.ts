import { Mesh, BoxGeometry, Object3D, Quaternion, Vector3 } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cast } from '../../helpers/cast'

afterEach(() => void vi.unstubAllGlobals())

describe('what lies on the palm', () => {
  it.each(['peer', 'roll', 'rock'])('stays on it while one idles about: %s', async (move) => {
    const [boy] = await cast(['player:boy'])
    const palm = boy!.bone('palmR')
    const thing = new Object3D()
    thing.name = 'held'
    thing.add(new Mesh(new BoxGeometry()))
    palm.add(thing)
    boy!.play(1.5)
    const up = () => new Vector3(0, 1, 0).applyQuaternion(palm.getWorldQuaternion(new Quaternion())).y
    const before = up()
    expect(before, 'it lies level').toBeGreaterThan(0.9)
    expect(boy!.anim.once(move)).toBe(true)
    let least = 1
    for (let t = 0; t < boy!.anim.seconds(move)!; t += 0.1) {
      boy!.play(0.1)
      least = Math.min(least, up())
    }
    expect(least).toBeGreaterThan(0.85)
  })
})
