/** The fishing group is drawn only when in the picture (`{ cull: true }`): what is cast, stirred or splashed must be, wherever it is. */
import * as T from 'three'
import { expect, it } from 'vitest'
import type { PluginApi } from '@sdk'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { IsoCamera } from '../../../src/engine/render/IsoCamera'
import { aimCull, inView, type CullView } from '../../../src/engine/render/ViewCull'
import { ViewCulled } from '../../../src/engine/render/ViewCulled'
import { fishingLine } from '../../../src/plugins/fishing/lineWater'
import { newPose } from '../../../src/plugins/fishing/pose'
import { waterMarks } from '../../../src/plugins/fishing/waterMarks'
import { catchSpray } from '../../../src/shared/catchSpray'

const cfg = EngineConfigSchema.parse({})

/** The group as the game draws it, and a frame with the player standing at (x, z). */
function island() {
  const scene = new T.Scene()
  const group = new T.Group()
  scene.add(group)
  const culled = new ViewCulled()
  culled.add(group)
  const view: CullView = { x: 0, y: 0, z: 0, fx: 0, fz: -1, halfW: 1, halfH: 1, pitch: 1, curvature: 0, margin: 0 }
  const api = { render: { three: T, stylize: (m: T.Material) => m }, onDispose: () => {} } as unknown as PluginApi
  const frame = (x: number, z: number) => {
    const iso = new IsoCamera(cfg.camera)
    iso.resize(1600, 900)
    iso.target.set(x, 8.6, z)
    for (let i = 0; i < 60; i++) iso.update(0.1)
    aimCull(view, iso, iso.target, cfg.style, cfg.render, 7)
    scene.updateMatrixWorld(true)
    culled.cull((a, b, c, r) => inView(view, a, b, c, r))
  }
  return { group, api, frame }
}

const places: Array<[number, number]> = [
  [30, 60],
  [100, 64],
  [110, 110],
]

it('the line is drawn at every cast, not only near the first one', () => {
  const g = island()
  const line = fishingLine(g.api, () => 7)
  g.group.add(line.group)
  for (const [x, z] of places) {
    line.update(new Float32Array([x, 10, z, x + 1, 8.5, z + 1, x + 2, 6.8, z + 2]))
    g.frame(x, z)
    expect(line.group.children.map((c) => c.visible && c.layers.mask)).toEqual([1, 1])
  }
})

it('the shade of a fish on the bed is drawn wherever it swims', () => {
  const g = island()
  const marks = waterMarks(g.api, g.group)
  for (const [x, z] of places) {
    marks.frame(1 / 60)
    marks.shadow({ ...newPose('fishing:carp', 0, 0), x, y: 6.5, z }, 0.8, 0.2, 6.3, 1)
    g.frame(x, z)
    const shown = g.group.children.filter((c) => c.visible)
    expect(shown).toHaveLength(1)
    expect(shown[0]!.layers.mask).toBe(1)
  }
})

it('the droplets of a catch are drawn', () => {
  const g = island()
  const spray = catchSpray(T, g.group, () => 0)
  spray.burst({ x: 64, y: 7, z: 64 }, { x: 0, y: 2, z: 0 }, 1)
  spray.update(1 / 60)
  g.frame(64, 64)
  const mesh = g.group.children[0] as T.InstancedMesh
  expect(mesh.count).toBeGreaterThan(0)
  expect(mesh.layers.mask).toBe(1)
})
