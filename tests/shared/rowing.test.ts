/** Ося at the oars: her hands are on the grips through the whole stroke, and the blades go as they should. */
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
  fx: { burst: () => {} },
  audio: { play: () => {} },
} as unknown as PluginApi
const DT = 1 / 60
const LEVEL = 5

describe('Ося at the oars', () => {
  afterAll(() => void vi.unstubAllGlobals())

  it.each([false, true])('holds both from one end of the stroke to the other (the light file: %s)', async (light) => {
    const [osya] = await cast(['onboarding:osya'], light)
    const entity = { transform: { x: 0, y: 0, z: 0, rotY: 0 }, view: osya!.view }
    const boat = setupBoat(api, BOAT, () => entity as never, 'boat')
    boat.showBoat(true)
    osya!.anim.loop('rowing')
    const pose = { x: 3, z: -7, heading: 0.9 }
    const swung: number[] = []
    let most = 0
    for (let t = 0; t < 5; t += DT) {
      boat.roll(DT)
      boat.placeBoat(pose, LEVEL)
      boat.carryOsya(entity as never, pose, LEVEL)
      osya!.view.position.copy(entity.transform)
      osya!.view.rotation.y = entity.transform.rotY
      osya!.view.updateMatrixWorld(true)
      boat.pull(DT, true, LEVEL)
      osya!.play(DT)
      if (t < 1) continue
      most = Math.max(most, ...osya!.anim.handGap)
      swung.push(boat.group.children[1]!.rotation.y)
    }
    expect(most).toBeLessThan(0.05)
    expect(Math.max(...swung) - Math.min(...swung)).toBeGreaterThan(0.5)
    boat.pull(DT, false, LEVEL)
    osya!.play(DT)
    expect(osya!.anim.handGap).toEqual([Infinity, Infinity])
  })
})
