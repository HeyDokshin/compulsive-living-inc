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
  const frame = () => run({ dt: 1 / 60, time: 0 })
  const render = { three: THREE, pixelsPerBlock: 30, models: { skinned: () => null, eachEyes: (fn: (s: typeof slot) => void) => fn(slot), eachFace: () => {} } }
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
  return { slot, looks, frame, control: g.services['faces:control'] as Faces }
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

describe('the mouth of a skinned character', () => {
  /** How open it is on every frame while a line is typed. */
  const typed = (s: ReturnType<typeof someone>, text: string) => {
    const open: number[] = []
    s.control.talk(s.slot.root, true)
    for (let i = 0; i < text.length; i++) {
      if (/\p{L}/u.test(text[i]!)) s.control.letter(s.slot.root, i, text)
      for (let k = 0; k < 2; k++) open.push((s.frame(), s.slot.pose.talk))
    }
    s.control.talk(s.slot.root, false)
    return open
  }
  const after = (s: ReturnType<typeof someone>, seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) s.frame()
    return s.slot.pose.talk
  }

  it('moves with the letters and is shut once the line is said, even said with a laugh', () => {
    const s = someone()
    s.control.show(s.slot.root, 'joy', 4)
    const open = typed(s, 'Ура, какая чудесная погода!')
    expect(Math.max(...open)).toBeGreaterThan(0.6)
    expect(Math.min(...open.slice(20))).toBeLessThan(0.1)
    expect(after(s, 0.3)).toBeLessThan(0.05)
    // …and laughs again when that is all there is to it
    s.control.show(s.slot.root, 'joy', 4)
    expect(after(s, 0.5)).toBeGreaterThan(0.6)
  })

  it('of who listens stays shut, whatever they hear', () => {
    const s = someone()
    s.control.listen(s.slot.root, true)
    for (const e of ['surprised', 'joy', 'love'] as const) {
      s.control.show(s.slot.root, e)
      expect(after(s, 0.5)).toBeLessThan(0.05)
    }
  })

  it('of who listened stays shut when the talk is over, and speaks when it is their turn', () => {
    const s = someone()
    s.control.listen(s.slot.root, true)
    s.control.show(s.slot.root, 'surprised', 4)
    after(s, 0.5)
    s.control.listen(s.slot.root, false)
    expect(after(s, 0.5)).toBeLessThan(0.05)
    expect(Math.max(...typed(s, 'Да, правда!'))).toBeGreaterThan(0.6)
  })

  it('moves by itself when nobody says what is said', () => {
    const s = someone()
    s.control.talk(s.slot.root, true)
    let most = 0
    for (let i = 0; i < 120; i++) most = Math.max(most, (s.frame(), s.slot.pose.talk))
    expect(most).toBeGreaterThan(0.4)
  })

  it('smiles a little at rest and droops when sad', () => {
    const s = someone()
    after(s, 0.5)
    expect(s.slot.pose.curve).toBeGreaterThan(0.3)
    expect(s.slot.pose.talk).toBe(0)
    s.control.show(s.slot.root, 'sad')
    after(s, 0.5)
    expect(s.slot.pose.curve).toBeLessThan(-0.5)
  })
})
