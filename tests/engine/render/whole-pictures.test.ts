/** On Medium nobody one sees in a crowd is so large on a phone or a tablet that their pictures would come whole: that is for closer looks. (On level ground, with the tilt the camera has at first.) */
import { PerspectiveCamera, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { CloseLook } from '../../../src/engine/render/closeLook'
import { miniatureDistance } from '../../../src/engine/render/IsoCamera'
import { pixelRatio } from '../../../src/engine/render/pixelBudget'
import { QUALITY_PRESETS } from '../../../src/engine/session/settings'

const { camera: cfg, render } = EngineConfigSchema.parse({})
const medium = { ...render }
for (const key of ['maxPixelRatio', 'maxPixels', 'supersample'] as const) medium[key] = QUALITY_PRESETS.medium[`render.${key}`] as number

/** The closest zoom on a screen: how large a block is of one who stands so much nearer to the camera than the middle of the picture. */
function look(width: number, height: number, device: number) {
  const away = miniatureDistance(cfg.viewSize / 2 / cfg.maxZoom, cfg.fov)
  const pitch = (cfg.pitch * Math.PI) / 180
  const camera = new PerspectiveCamera(cfg.fov, width / height, 0.4, 200)
  camera.position.set(0, cfg.focusHeight + Math.sin(pitch) * away, Math.cos(pitch) * away)
  camera.lookAt(0, cfg.focusHeight, 0)
  camera.updateMatrixWorld(true)
  const close = new CloseLook()
  close.aim(camera, height * pixelRatio(device, width, height, medium))
  return (nearer: number) => close.at(new Vector3(0, 0, nearer))
}

it.each([
  [390, 844, 3],
  [440, 956, 3],
  [820, 1180, 2],
])('%i×%i at scale %i, at the closest zoom', (width, height, device) => {
  const at = look(width, height, device)
  const sizes = Array.from({ length: 90 }, (_, i) => at(i / 10))
  expect(Math.max(...sizes)).toBeGreaterThan(sizes[0]!)
  expect(Math.max(...sizes)).toBeLessThan(render.characters.pictures.wholeFrom)
})

it('whoever stands beside the picture, close to the camera, is not looked at closely', () => {
  const at = look(820, 1180, 2)
  expect(at(0)).toBeGreaterThan(400)
  expect(at(6)).toBe(0)
})
