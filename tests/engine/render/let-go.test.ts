/** What is on the graphics card is not kept on the page as well. */
import { BufferAttribute, BufferGeometry } from 'three'
import { expect, it } from 'vitest'
import { letGoOnceUploaded, withKinds } from '../../../src/engine/render/letGo'

it('an array is let go of when the card has it, and the attribute still says how long it is', () => {
  const a = letGoOnceUploaded(new BufferAttribute(new Float32Array(9), 3))
  expect(a.array).toHaveLength(9)
  a.onUploadCallback()
  expect([a.array, a.count]).toEqual([null, 3])
})

it('who asks what kind of numbers they were is told, and nothing is kept after', () => {
  const [gone, kept] = [letGoOnceUploaded(new BufferAttribute(new Uint16Array(9), 3)), new BufferAttribute(new Float32Array(9), 3)]
  const geometry = new BufferGeometry().setAttribute('position', gone).setAttribute('normal', kept)
  gone.onUploadCallback()
  withKinds(geometry, () => {
    expect(gone.array).toBeInstanceOf(Uint16Array)
    expect(gone.array).toHaveLength(0)
    expect(kept.array).toHaveLength(9)
  })
  expect(gone.array).toBeNull()
  expect(() => withKinds(geometry, () => expect.unreachable())).toThrow()
  expect(gone.array).toBeNull()
})
