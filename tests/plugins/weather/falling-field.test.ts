/** The fields of rain and snow are made when first asked for; the frames after only take them. */
import * as THREE from 'three'
import { expect, it } from 'vitest'
import { Precipitation } from '../../../src/plugins/weather/precipitation'

type How = 'cpu' | 'gpu'
interface Falling {
  falling(of: Partial<Record<How, unknown>>, how: How, flakes: boolean): object
}

function rain() {
  const scene = new THREE.Scene()
  let asked = 0
  const render = {
    /** (looked at only by who is about to make something) */
    get three() {
      asked++
      return THREE
    },
    camera: { target: { x: 0, y: 0, z: 0 } },
    stylize: (m: THREE.Material) => m,
    add: (o: THREE.Object3D) => (scene.add(o), o),
  }
  const it = Object.assign(Object.create(Precipitation.prototype) as object, {
    api: { render },
    cfg: { rainOpacity: 0.3 },
    rainMotion: { fall: 15, drift: 0, sway: 0 },
  }) as unknown as Falling
  return { it, scene, asked: () => asked }
}

it.each(['cpu', 'gpu'] as const)('%s: made once, and nothing is got ready to make it on the frames after', (how) => {
  const { it, scene, asked } = rain()
  const rains = {}
  const field = it.falling(rains, how, false)
  expect(scene.children).toHaveLength(1)
  const once = asked()
  expect(once).toBeGreaterThan(0)
  for (let i = 0; i < 10; i++) expect(it.falling(rains, how, false)).toBe(field)
  expect(scene.children).toHaveLength(1)
  expect(asked()).toBe(once)
})

it('moved the other way, the field there was is kept, hidden', () => {
  const { it, scene } = rain()
  const snows = {}
  const gpu = it.falling(snows, 'gpu', true)
  const [first] = scene.children as THREE.InstancedMesh[]
  first!.visible = true
  const cpu = it.falling(snows, 'cpu', true)
  expect(cpu).not.toBe(gpu)
  expect(scene.children).toHaveLength(2)
  expect(first!.visible).toBe(false)
  expect(it.falling(snows, 'gpu', true)).toBe(gpu)
})
