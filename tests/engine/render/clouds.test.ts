import { expect, it } from 'vitest'
import {
  Color,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  RepeatWrapping,
  Scene,
  Vector2,
  Vector3,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three'
import { CloudLayer } from '../../../src/engine/render/CloudLayer'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { GI_FRAGMENT } from '../../../src/engine/render/gi/giShader'

it('modulates the directional light before shading without dimming point lights', () => {
  const uniforms = createSceneUniforms()
  const field = uniforms.cloud
  expect(GI_FRAGMENT).toMatch(/getDirectionalLightInfo\( directionalLight, directLight \);\s*directLight.color \*= clSunLight;/)
  expect(GI_FRAGMENT.match(/directLight.color \*= clSunLight/g)).toHaveLength(1)
  expect(uniforms.gi.uCloudAt).toBe(field.uCloudAt)
  expect(uniforms.gi.uCloudField).toBe(field.uCloudField)
})

it('uses one drifting shadow tile at every camera pitch and only marches visible sky', () => {
  const uniforms = createSceneUniforms()
  const field = uniforms.cloud
  const scene = new Scene()
  const layer = new CloudLayer(uniforms, scene)
  const iso = { camera: new PerspectiveCamera(20), target: new Vector3() }
  const light = { sunDir: new Vector3(3, 4, 0).normalize(), sun: new DirectionalLight(), ambient: new HemisphereLight() }
  const targets: string[] = []
  const renderer = {
    getDrawingBufferSize: (v: Vector2) => v.set(1442, 901),
    getRenderTarget: () => null,
    setRenderTarget: (t: WebGLRenderTarget | null) => targets.push(t ? t.width + 'x' + t.height : 'restore'),
    render: () => {},
  } as unknown as WebGLRenderer
  const draw = (cover = 0.5) => {
    targets.length = 0
    layer.draw(renderer, iso, new Vector2(0, 1), 0.005, 19, cover, light, new Color(), false)
    return targets
  }
  try {
    expect(draw()).toEqual(['256x256', '721x451', 'restore'])
    expect(field.uCloudSlope.value.x).toBeCloseTo(0.75)
    expect(field.uCloudField.value?.wrapS).toBe(RepeatWrapping)
    expect(field.uCloudField.value?.wrapT).toBe(RepeatWrapping)
    field.uCloudAt.value.set(32, 11.2)
    expect(draw()).toEqual(['721x451', 'restore'])
    iso.camera.rotation.x = -Math.PI / 4
    expect(draw()).toEqual(['restore'])
    expect(layer.visible).toBe(false)
    expect(field.uCloudBase.value).toBe(19)
    expect(draw(0.8)).toEqual(['256x256', 'restore'])
    light.sunDir.set(0, 1, 0)
    expect(draw(0.8)).toEqual(['256x256', 'restore'])
    layer.hide()
    expect(field.uCloudBase.value).toBe(0)
  } finally {
    layer.dispose()
  }
  expect(scene.children).toHaveLength(0)
  expect(field.uCloudField.value).toBeNull()
})
