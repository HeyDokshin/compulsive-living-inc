/** An empty stage in the game's own light of noon (or of another hour), with its soft shadows: for land.ts and crowd.ts, whichever renderer draws it. */
import { BasicShadowMap, Color, DirectionalLight, HemisphereLight, PointLight, Scene, WebGLRenderer } from 'three'
import type { WebGPURenderer } from 'three/webgpu'
import { NodesBridge } from '../../../src/engine/render/nodes/bridge'
import { ownShadow } from '../../../src/engine/render/nodes/shadow'
import { penumbraScale } from '../../../src/engine/render/pcss'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { lightAt, type Hour } from './hours'
import { newRenderer } from './measured'
import type { LampsBy } from './trees'

/** `glsl` and `nodes`: in `WebGLRenderer`, the one the game has; the others in three's new one. */
export type Way = 'glsl' | 'nodes' | 'webgl2' | 'webgpu'
const [MAP, HALF, FAR] = [2048, 18, 70]

export async function atNoon(way: Way, width: number, height: number, shadows = true, less = false, hour: Hour = 'noon', lamps?: LampsBy) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const old = way === 'glsl' || way === 'nodes' ? new WebGLRenderer({ canvas, antialias: false }) : null
  if (way === 'nodes') new NodesBridge(old!).install()
  const renderer: WebGLRenderer | WebGPURenderer = old ?? (await newRenderer(canvas, way === 'webgpu', less))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = BasicShadowMap
  const uniforms = createSceneUniforms()
  const scene = new Scene()
  scene.background = new Color(0x9fd3e6)
  const sun = new DirectionalLight()
  const sky = new HemisphereLight()
  scene.add(sun, sky)
  // (the renderer is for the mirror of the sky alone, and nobody asks for it here)
  lightAt(hour, lamps, {
    renderer: old as WebGLRenderer,
    scene,
    uniforms,
    sun,
    sky,
    bulb: new PointLight(),
  })
  sun.castShadow = shadows
  sun.shadow.mapSize.set(MAP, MAP)
  Object.assign(sun.shadow.camera, {
    left: -HALF,
    right: HALF,
    top: HALF,
    bottom: -HALF,
    near: 1,
    far: FAR,
  })
  sun.shadow.bias = -0.00035
  sun.shadow.normalBias = 0.035
  sun.shadow.radius = penumbraScale(0.035, 1, FAR, HALF, MAP)
  if (!old) ownShadow(sun)
  uniforms.style.uCurve.value = 0.002
  uniforms.style.uCurveDir.value.set(0, -1)
  return { renderer, scene, uniforms, sky }
}
