/** What is on the graphics card is not kept on the page as well. */
import { BufferAttribute } from 'three'
import { expect, it } from 'vitest'
import { letGoOnceUploaded } from '../../../src/engine/render/letGo'

it('an array is let go of when the card has it, and the attribute still says how long it is', () => {
  const a = letGoOnceUploaded(new BufferAttribute(new Float32Array(9), 3))
  expect(a.array).toHaveLength(9)
  a.onUploadCallback()
  expect([a.array, a.count]).toEqual([null, 3])
})
