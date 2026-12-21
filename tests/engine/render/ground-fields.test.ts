import { describe, expect, it } from 'vitest'
import { createFieldsUniforms, FIELD, packField } from '../../../src/engine/render/ground/fields'
import { GroundFields } from '../../../src/engine/render/GroundFields'

const map = (sizeX: number, sizeZ: number, fill: number) => ({ sizeX, sizeZ, data: new Uint8Array(sizeX * sizeZ).fill(fill) })
const bytes = (u: ReturnType<typeof createFieldsUniforms>) => (u.uFields.value as unknown as { image: { data: Uint8Array } }).image.data

describe('the maps of the ground in one texture', () => {
  it('packs a map into its channel and leaves the others alone', () => {
    const packed = new Uint8Array(8).fill(9)
    packField(packed, new Uint8Array([1, 2]), FIELD.shelter)
    expect([...packed]).toEqual([9, 1, 9, 9, 9, 2, 9, 9])
    packField(packed, null, FIELD.shelter)
    expect([...packed]).toEqual([9, 0, 9, 9, 9, 0, 9, 9])
  })

  it('holds each map in its channel, says which are there and where the island is', () => {
    const u = createFieldsUniforms()
    const fields = new GroundFields(u)
    fields.set('wear', map(2, 2, 10), 5, 7)
    fields.set('snowGone', map(2, 2, 30), 5, 7)
    fields.flush()
    expect(u.uFieldsOn.value).toEqual([1, 0, 1, 0])
    expect(u.uFieldsOrigin.value).toEqual([5, 7])
    expect(u.uFieldsSize.value).toEqual([2, 2])
    expect([...bytes(u)]).toEqual([10, 0, 30, 0, 10, 0, 30, 0, 10, 0, 30, 0, 10, 0, 30, 0])
  })

  it('uploads a map written into only when told, and once a frame however many changed', () => {
    const u = createFieldsUniforms()
    const fields = new GroundFields(u)
    const wear = map(1, 1, 1)
    fields.set('wear', wear, 0, 0)
    fields.flush()
    const tex = u.uFields.value!
    const version = tex.version
    wear.data[0] = 200
    fields.flush()
    expect(bytes(u)[0]).toBe(1)
    expect(tex.version).toBe(version)
    fields.changed('wear')
    fields.set('shelter', map(1, 1, 50), 0, 0)
    fields.flush()
    expect([...bytes(u)]).toEqual([200, 50, 0, 0])
    expect(tex.version).toBe(version + 1)
  })

  it('a map taken away reads as nothing, and the texture goes with the last one', () => {
    const u = createFieldsUniforms()
    const fields = new GroundFields(u)
    fields.set('wear', map(1, 1, 7), 0, 0)
    fields.set('shelter', map(1, 1, 8), 0, 0)
    fields.flush()
    fields.set('wear', null, 0, 0)
    fields.flush()
    expect([...bytes(u)]).toEqual([0, 8, 0, 0])
    expect(u.uFieldsOn.value).toEqual([0, 1, 0, 0])
    fields.set('shelter', null, 0, 0)
    expect(u.uFields.value).toBeNull()
    // and a new island of another size starts afresh
    fields.set('wear', map(3, 1, 4), 0, 0)
    fields.flush()
    expect(bytes(u).length).toBe(12)
  })

  it("refuses a map that is not the island's size, or whose bytes do not fit it", () => {
    const fields = new GroundFields(createFieldsUniforms())
    fields.set('wear', map(2, 2, 0), 0, 0)
    expect(() => fields.set('shelter', map(3, 2, 0), 0, 0)).toThrow(/island's size/)
    expect(() => fields.set('snowGone', { sizeX: 2, sizeZ: 2, data: new Uint8Array(3) }, 0, 0)).toThrow(/3 bytes/)
  })
})
