/** Seen from its own eyes: where they are, and the head that is not drawn. */
import { Group, Mesh, MeshStandardMaterial, Object3D } from 'three'
import { describe, expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { HiddenHead, OwnEyes, type OwnHead } from '../../../src/engine/render/ownHead'

const cfg = EngineConfigSchema.parse({}).camera
const FRAME = 1 / 60

/** A figure whose head turns on a bone 0.8 up, its eyes 0.15 over that. */
function figure() {
  const view = new Group()
  const bone = new Object3D()
  bone.position.set(0, 0.8, 0)
  view.add(bone)
  const shown: boolean[] = []
  view.userData.head = { bone, eyes: 0.15, show: (on) => shown.push(on) } satisfies OwnHead
  return { view, bone, shown }
}

describe('where the eyes are', () => {
  it('at the height of the figure’s own, wherever it stands', () => {
    const { view } = figure()
    view.position.set(12, 5, 7)
    const at = new OwnEyes(cfg).of(view, FRAME)
    expect(at.toArray().map((n) => +n.toFixed(4))).toEqual([12, +(5 + 0.8 + 0.15 + cfg.eyeUp).toFixed(4), 7])
  })

  it('goes along with the feet at once, and with the head softly: down when one sits', () => {
    const { view, bone } = figure()
    const eyes = new OwnEyes(cfg)
    const stood = eyes.of(view, FRAME).y
    view.position.x += 0.1
    bone.position.y = 0.4
    const at = eyes.of(view, FRAME)
    expect(at.x).toBeCloseTo(0.1, 5)
    expect(at.y).toBeLessThan(stood)
    expect(at.y).toBeGreaterThan(stood - 0.2)
    for (let i = 0; i < 120; i++) eyes.of(view, FRAME)
    expect(eyes.of(view, FRAME).y).toBeCloseTo(stood - 0.4, 3)
  })

  it('climbs a step smoothly, and is there at once after a teleport', () => {
    const { view } = figure()
    const eyes = new OwnEyes(cfg)
    const stood = eyes.of(view, FRAME).y
    view.position.y += 1
    expect(eyes.of(view, FRAME).y).toBeLessThan(stood + 0.5)
    view.position.set(40, 9, 40)
    const at = eyes.of(view, FRAME)
    expect([at.x, at.y, at.z].map((n) => +n.toFixed(3))).toEqual([40, +(9 + stood).toFixed(3), 40])
  })

  it('is told by the settings for a figure whose eyes nobody knows', () => {
    const view = new Group()
    view.position.set(3, 5, 3)
    expect(new OwnEyes(cfg).of(view, FRAME).y).toBeCloseTo(5 + cfg.focusHeight + cfg.eyeHeight, 5)
  })
})

describe('the head not drawn', () => {
  it('is the one’s who is looked from, and comes back when nobody is, or another', () => {
    const a = figure()
    const b = figure()
    const heads = new HiddenHead()
    heads.hide(null)
    heads.hide(a.view)
    expect(a.shown).toEqual([false])
    heads.hide(b.view)
    expect([a.shown.at(-1), b.shown.at(-1)]).toEqual([true, false])
    heads.hide(null)
    expect(b.shown.at(-1)).toBe(true)
  })

  it('takes what is worn on it along: no brim before the eyes, and its shadow stays', () => {
    const { view, bone } = figure()
    const [hat, glass, coat] = [new MeshStandardMaterial(), new MeshStandardMaterial({ depthWrite: false }), new MeshStandardMaterial()]
    const worn = new Mesh(undefined, [hat, glass])
    const thing = new Group()
    bone.add(thing)
    view.add(new Mesh(undefined, coat))
    const drawn = () => [hat, glass, coat].map((m) => [m.colorWrite, m.depthWrite])
    const heads = new HiddenHead()
    heads.hide(view)
    // (its model is read later)
    thing.add(worn)
    heads.hide(view)
    heads.hide(view)
    expect(drawn()).toEqual([
      [false, false],
      [false, false],
      [true, true],
    ])
    expect(worn.visible && hat.visible).toBe(true)
    heads.hide(null)
    expect(drawn()).toEqual([
      [true, true],
      [true, false],
      [true, true],
    ])
  })
})
