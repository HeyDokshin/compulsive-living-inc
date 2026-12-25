/** Where the eyes of a skinned character go when somebody is near (the plugin's part; the drawing is the engine's). */
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { restingEyes } from '../../../src/engine/render/skinFace'
import faces, { type Faces } from '../../../src/plugins/faces'
import { fakeGame } from '../../helpers/fakeApi'

function someone() {
  const g = fakeGame()
  let run!: (ctx: { dt: number; time: number }) => void
  const slot = { root: new THREE.Object3D(), height: 0.95, gaze: null as THREE.Vector3 | null, pose: restingEyes() }
  const render = { three: THREE, pixelsPerBlock: 30, models: { eachEyes: (fn: (s: typeof slot) => void) => fn(slot), eachFace: () => {} } }
  Object.assign(g.api, { render, onDispose: () => undefined, systems: { add: (s: { run: typeof run }) => void (run = s.run) } })
  g.load(faces)
  /** Where the eyes look on average over a while (they stray and blink on their own). */
  const looks = () => {
    let sum = 0
    for (let i = 0; i < 1800; i++) {
      run({ dt: 1 / 60, time: i / 60 })
      sum += slot.pose.lookX
    }
    return sum / 1800
  }
  return { slot, looks, control: g.services['faces:control'] as Faces }
}

describe('eyes of a skinned character', () => {
  // (blinks and glances come by chance: always the same ones here)
  beforeEach(() => {
    let n = 7
    vi.spyOn(Math, 'random').mockImplementation(() => (n = (n * 16807) % 2147483647) / 2147483647)
  })
  afterEach(() => void vi.restoreAllMocks())

  it('follow who is near and in front', () => {
    const left = someone()
    left.slot.gaze = new THREE.Vector3(1.5, 0, 1.5)
    const right = someone()
    right.slot.gaze = new THREE.Vector3(-1.5, 0, 1.5)
    expect(left.looks()).toBeGreaterThan(0.25)
    expect(right.looks()).toBeLessThan(-0.25)
  })

  it('do not follow who is far or behind', () => {
    const far = someone()
    far.slot.gaze = new THREE.Vector3(20, 0, 20)
    const behind = someone()
    behind.slot.gaze = new THREE.Vector3(1.5, 0, -1.5)
    expect(Math.abs(far.looks())).toBeLessThan(0.25)
    expect(Math.abs(behind.looks())).toBeLessThan(0.25)
  })

  it('hold on whoever they talk to, wherever that is', () => {
    const s = someone()
    const other = new THREE.Object3D()
    other.position.set(8, 0, 8)
    s.control.look(s.slot.root, other)
    expect(s.looks()).toBeGreaterThan(0.4)
  })
})
