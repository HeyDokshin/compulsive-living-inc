/** Shots of the camera stack: the newest is shown, and ending one never switches another's off. */
import { expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { createCameraView } from '../../../src/engine/plugins/api/camera'
import { IsoCamera } from '../../../src/engine/render/IsoCamera'

const camera = () => {
  const iso = new IsoCamera(EngineConfigSchema.parse({}).camera)
  iso.update(1)
  return iso
}

it('a shot starts as the view is and blends in; ending the last one gives the view back', () => {
  const iso = camera()
  iso.target.set(3, 1, 4)
  const shot = iso.take(1)
  expect([shot.target.toArray(), shot.yaw, shot.pitch, shot.zoom, shot.clip]).toEqual([[3, 1, 4], iso.viewYaw, iso.viewPitch, iso.shownZoom, 6])
  shot.zoom = 8
  shot.yaw = 120
  iso.update(1)
  expect([iso.shotWeight, iso.shownZoom]).toEqual([1, 8])
  expect(iso.viewYaw).toBeCloseTo(120)
  shot.end(1)
  shot.end(1) // (ended twice: nothing more happens)
  iso.update(1)
  expect([iso.shotWeight, iso.taken]).toEqual([0, false])
})

it('the newest of several is shown; an older one ending changes nothing, and the last one ending shows the one before', () => {
  const iso = camera()
  const talk = iso.take(1)
  talk.zoom = 6
  const editor = iso.take(1, 200)
  editor.zoom = 9
  iso.update(1)
  expect([iso.shownZoom, iso.shot.clip]).toEqual([9, 200])
  const photo = iso.take(1)
  photo.zoom = 3
  talk.end()
  iso.update(1)
  expect([iso.shownZoom, iso.shotWeight]).toEqual([3, 1])
  photo.end()
  iso.update(1)
  expect([iso.shownZoom, iso.shotWeight]).toEqual([9, 1])
  editor.end(1)
  iso.update(1)
  expect(iso.shotWeight).toBe(0)
})

it("a plugin's shots end with the plugin, and its view of the camera has no way to end another's", () => {
  const iso = camera()
  const undo: (() => void)[] = []
  const view = createCameraView(iso, (fn) => (undo.push(fn), fn))
  const other = iso.take(1)
  view.shot(1, { clip: 200 }).zoom = 7
  iso.update(1)
  expect(iso.shownZoom).toBe(7)
  expect('cut' in view).toBe(false)
  for (const fn of undo) fn()
  iso.update(1)
  expect([iso.taken, iso.shotWeight]).toEqual([true, 1])
  other.end(0.01)
  view.jumpTo(5, 2, 6)
  expect(iso.target.toArray()).toEqual([5, 2, 6])
})
