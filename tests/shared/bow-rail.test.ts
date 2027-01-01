/** Whoever sits in the bow of the boat holds the rail before them, however they are built: their wrists do not go through it. */
import * as THREE from 'three'
import { afterAll, describe, expect, it, vi } from 'vitest'
import type { PluginApi } from '../../src/sdk'
import { BOAT, setupBoat } from '../../src/shared/boat'
import { cast } from '../helpers/cast'

const api = {
  render: {
    three: THREE,
    add: (o: unknown) => o,
    models: { voxel: () => new THREE.Group(), skinned: (view: THREE.Object3D) => view.userData.skinned },
    water: {},
  },
} as unknown as PluginApi
const DT = 1 / 60
const LEVEL = 5
const HEROES = ['player:boy', 'player:maggie', 'player:sailor', 'player:professor', 'player:curly', 'villagers:klyaksa', 'villagers:bublik']
const BUILDS = {
  'as made': {},
  'tall and stout': { height: 1.12, girth: 1.15 },
  'small and slight': { height: 0.88, girth: 0.88 },
}

describe('in the bow of the boat', () => {
  afterAll(() => void vi.unstubAllGlobals())

  it.each(Object.entries(BUILDS))('both hands are on the rail, and one while the other waves (%s)', async (_, build) => {
    for (const { id, anim, view, play } of await cast(HEROES, false, 1, {}, { build })) {
      const entity = { transform: { x: 0, y: 0, z: 0, rotY: 0 }, view } as never as { transform: { rotY: number } & THREE.Vector3Like }
      const boat = setupBoat(api, BOAT, () => undefined, 'boat')
      const pose = { x: 3, z: -7, heading: 0.9 }
      const sit = (right: boolean) => {
        for (let t = 0; t < 1.5; t += DT) {
          boat.placeBoat(pose, LEVEL)
          boat.carry(entity as never, pose, BOAT.boat.bowSeat, anim.seat ?? 0, LEVEL)
          view.position.copy(entity.transform)
          view.rotation.y = entity.transform.rotY
          boat.holdRail(entity as never, true, right)
          play(DT)
        }
        return anim.handGap
      }
      anim.loop('seated')
      const [left, right] = sit(true)
      expect([id, left < 0.05, right < 0.05]).toEqual([id, true, true])
      anim.loop('seatedWave')
      const [holds, waves] = sit(false)
      expect([id, holds < 0.05, waves]).toEqual([id, true, Infinity])
    }
  })
})
