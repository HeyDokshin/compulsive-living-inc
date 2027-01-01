/** On Medium nobody in a crowd is so large on a phone or a tablet that their pictures would come whole: that is for closer looks. */
import { MathUtils } from 'three'
import { expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { miniatureDistance } from '../../../src/engine/render/IsoCamera'
import { pixelRatio } from '../../../src/engine/render/pixelBudget'
import { QUALITY_PRESETS } from '../../../src/engine/session/settings'

const { camera, render } = EngineConfigSchema.parse({})
const medium = { ...render }
for (const key of ['maxPixelRatio', 'maxPixels', 'supersample'] as const) medium[key] = QUALITY_PRESETS.medium[`render.${key}`] as number

/** Whoever is so much nearer to the camera than what it follows is at the lower edge of an upright picture (blocks). */
const NEARER = 2.2

it.each([
  [390, 844, 3],
  [440, 956, 3],
  [820, 1180, 2],
])('%i×%i at scale %i, at the closest zoom', (width, height, device) => {
  const drawn = height * pixelRatio(device, width, height, medium)
  const away = miniatureDistance(camera.viewSize / 2 / camera.maxZoom, camera.fov)
  const block = drawn / 2 / Math.tan(MathUtils.degToRad(camera.fov / 2)) / (away - NEARER)
  expect(block).toBeLessThan(render.characters.pictures.wholeFrom)
})
