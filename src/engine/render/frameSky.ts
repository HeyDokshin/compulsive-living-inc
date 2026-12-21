/** The sky's part of a frame: the clouds' shadows drift with the wind, the cloud layer is drawn over the island. */
import { Color, type Scene, type WebGLRenderer } from 'three'
import type { EngineConfig } from '../engineConfig'
import { CLOUD_PERIOD } from './cloudField'
import type { CloudLayer } from './CloudLayer'
import { giUniforms } from './gi/giShader'
import type { IsoCamera } from './IsoCamera'
import type { SceneLighting } from './SceneLighting'
import { styleUniforms } from './style'

/** Who draws the sky (the renderer itself). */
export interface SkyView {
  renderer: WebGLRenderer
  iso: IsoCamera
  scene: Scene
  lighting: SceneLighting
  /** The height the clouds are counted from, and how much of the sky they cover (0…1). */
  cloudGround: number
  cloudCover: number
}

/** Move the clouds' shadows on; `wrap`: a cloud layer is drawn, and it repeats. */
export function driftClouds(dt: number, wrap: boolean): void {
  const at = giUniforms.uCloudAt.value
  const drift = dt * styleUniforms.uWind.value
  at.set(at.x + drift, at.y + drift * 0.35)
  if (wrap) {
    at.x %= CLOUD_PERIOD
    at.y %= CLOUD_PERIOD
  }
}

/** Draw the cloud layer (`show`: the island, outdoors, under a plain sky colour), or hide it. */
export function drawClouds(layer: CloudLayer, show: boolean, view: SkyView, cfg: EngineConfig): void {
  const background = view.scene.background
  if (!show || !(background instanceof Color)) return layer.hide()
  const sky = cfg.fx.sky
  layer.draw(
    view.renderer,
    view.iso,
    styleUniforms.uCurveDir.value,
    cfg.style.curvature,
    view.cloudGround + sky.cloudAltitude,
    view.cloudCover,
    view.lighting,
    background,
    sky.cloudMode === 'layers',
  )
}
