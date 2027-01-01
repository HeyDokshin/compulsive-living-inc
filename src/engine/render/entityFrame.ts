/** What the picture of this frame is of, for whoever draws the entities: where it looks, the light, the sky over them. */
import type { Vector3 } from 'three'
import type { EngineConfig } from '../engineConfig'
import type { EntityRenderer } from './EntityRenderer'
import { HEAD_GOES } from './ownHead'
import type { Renderer } from './Renderer'

/** `center`: the middle of the view. */
export function aimEntities(
  entities: EntityRenderer,
  {
    iso,
    lamps,
    lighting,
    pipeline,
    cover,
    uniforms,
    resolution,
  }: Pick<Renderer, 'iso' | 'lamps' | 'lighting' | 'pipeline' | 'cover' | 'uniforms' | 'resolution'>,
  center: Vector3,
  cfg: EngineConfig,
): void {
  const { outdoors } = lighting
  entities.headless = iso.eyeShown > HEAD_GOES ? iso.seenBy : null
  entities.ghosts.aim(iso.shotWeight < 0.5 && iso.eyeShown < 0.5, pipeline === 'hdr', cfg.style.ghostCover)
  entities.focusX = center.x
  entities.focusZ = center.z
  entities.eye.copy(iso.camera.position)
  entities.lens = (iso.camera.projectionMatrix.elements[5]! * resolution.drawn.height) / 2
  entities.lamps = lamps
  entities.lampGlow = outdoors ? uniforms.glow.uGlow.value / Math.max(1e-3, cfg.render.glow.intensity) : 0
  entities.worn.under(outdoors, cover.prints.snowfall, uniforms.waterLight.uRain.value)
  entities.feet.sun = lighting.sunlit
}
