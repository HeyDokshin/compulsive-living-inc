/** Someone of a scene who is a thing of the room makes the moves of its own model, and is glad with those of joy. */
import { Object3D } from 'three'
import { describe, expect, it } from 'vitest'
import { setupCast } from '../../../src/plugins/scenes/cast'

/** A cast whose things all have a skinned model, and what it was told. */
function stage() {
  const did: string[] = []
  const clips = { once: (name: string) => !!did.push(name), glad: (share: number) => void did.push(`glad ${share}`) }
  const cast = setupCast({ systems: { add: () => undefined }, render: { models: { skinned: () => clips } } } as never, {} as never)
  return { cast, did, keeper: new Object3D() }
}

describe('a thing of a room in a scene', () => {
  it.each(['cheer', 'wave', 'clap'])('is glad with a %s', (move) => {
    const { cast, did, keeper } = stage()
    cast.act(keeper, move)
    expect(did).toEqual([move, 'glad 1'])
  })

  it.each(['nod', 'sad', 'point'])('and not with a %s', (move) => {
    const { cast, did, keeper } = stage()
    cast.act(keeper, move)
    expect(did).toEqual([move])
  })
})
