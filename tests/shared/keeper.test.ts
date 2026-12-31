/** Who keeps a room does what everyone does with nothing to do, in their own way, and stops for a talk or a walk. */
import { Object3D } from 'three'
import { expect, it } from 'vitest'
import characters from '../../src/plugins/characters/index'
import { makeKeeper, type KeeperLook } from '../../src/shared/keeper'
import { fakeGame } from '../helpers/fakeApi'

const LOOK: KeeperLook = { ref: 't:rig', skin: 't:keeper', rigScale: 1, pace: 2, nodEvery: 1 }

function room(look: Partial<KeeperLook> = {}, busy = false) {
  const played: string[] = []
  const anim = {
    ...{ holding: false, has: () => true, once: (name: string) => played.push(name), rest: (name: string) => played.push(`-${name}`) },
    ...{ gait: () => undefined, update: () => undefined, dispose: () => undefined },
  }
  const g = fakeGame()
  Object.assign(g.api, {
    render: { models: { rig: () => new Object3D(), skinned: () => anim } },
    interiors: { current: 't:room' },
    ui: { modalOpen: { value: busy } },
  })
  g.load(characters as never)
  const keeper = makeKeeper(g.api as never, { ...LOOK, ...look })
  const stand = (seconds: number, talking = false) => {
    for (let t = 0; t < seconds; t += 0.1) keeper.update(0.1, talking)
  }
  /** Stands till a move is begun (or for long enough that one should have been). */
  const wait = () => {
    for (let i = 0; i < 600 && !played.length; i++) stand(0.1)
    return played[0]
  }
  return { keeper, played, stand, wait }
}

it('left alone, a keeper finds something to do', () => {
  const { played, stand } = room()
  stand(600)
  expect(new Set(played).size).toBeGreaterThan(4)
})

it('…each in their own way', () => {
  const { played, stand } = room({ habits: { tempo: 0 } })
  stand(600)
  expect(played).toEqual([])
})

it('a talk or a step breaks it off, and there is none while the player is at something', () => {
  const { keeper, played, stand, wait } = room()
  const doing = wait()
  expect(doing).toBeTruthy()
  stand(0.1, true)
  expect(played).toEqual([doing, `-${doing}`, 'nod'])
  played.length = 0
  wait()
  keeper.obj.position.x += 0.2
  stand(0.1)
  expect(played.at(-1)).toBe(`-${played[0]}`)

  const window = room({}, true)
  window.stand(600)
  expect(window.played).toEqual([])
})
