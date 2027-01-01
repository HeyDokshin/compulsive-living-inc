import { describe, expect, it } from 'vitest'
import {
  Color,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  RepeatWrapping,
  Scene,
  type Vector2,
  Vector3,
  type Mesh,
  type ShaderMaterial,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three'
import { CloudLayer } from '../../../src/engine/render/CloudLayer'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { IslandSky, type SkyView } from '../../../src/engine/render/frameSky'
import { createSkyUniforms } from '../../../src/engine/render/SkyDome'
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

/** A renderer that only writes down where it is told to draw. */
const recorder = () => {
  const targets: string[] = []
  const renderer = {
    domElement: { height: 901 },
    getDrawingBufferSize: (v: Vector2) => v.set(1442, 901),
    getRenderTarget: () => null,
    setRenderTarget: (t: WebGLRenderTarget | null) => targets.push(t ? `${t.width}x${t.height}${t.scissorTest ? ` from ${t.scissor.y}` : ''}` : 'restore'),
    render: () => {},
  } as unknown as WebGLRenderer
  return { renderer, targets }
}

it('bakes one drifting shadow tile whatever the camera sees, and only marches the sky over the horizon', () => {
  const uniforms = createSceneUniforms()
  const field = uniforms.cloud
  const layer = new CloudLayer(uniforms, createSkyUniforms())
  const sun = new Vector3(3, 4, 0).normalize()
  const { renderer, targets } = recorder()
  const draw = (cover = 0.5, row = 0.6) => {
    targets.length = 0
    layer.draw(renderer, { width: 1441, height: 901 }, sun, 19, cover, 24, row, new Vector3(), 0.02)
    return [...targets]
  }
  expect(draw()).toEqual(['256x256', '721x451 from 268', 'restore'])
  expect(field.uCloudSlope.value.x).toBeCloseTo(0.75)
  expect(field.uCloudField.value?.wrapS).toBe(RepeatWrapping)
  expect(field.uCloudField.value?.wrapT).toBe(RepeatWrapping)
  field.uCloudAt.value.set(32, 11.2)
  expect(draw(0.5, -0.4)).toEqual(['721x451 from 0', 'restore'])
  // looking down: no sky in the picture, the shadows stay
  expect(draw(0.5, 1.2)).toEqual(['restore'])
  expect(field.uCloudBase.value).toBe(19)
  expect(draw(0.8, 1.2)).toEqual(['256x256', 'restore'])
  sun.set(0, 1, 0)
  expect(draw(0.8, 1.2)).toEqual(['256x256', 'restore'])
  layer.hide()
  expect(field.uCloudBase.value).toBe(0)
  layer.dispose()
  expect(field.uCloudField.value).toBeNull()
})

describe('the sky over the island', () => {
  const setup = (hdr = true) => {
    const uniforms = createSceneUniforms()
    const scene = new Scene()
    scene.background = new Color(0.4, 0.7, 0.9)
    const sky = new IslandSky(uniforms, scene)
    const cfg = EngineConfigSchema.parse({})
    sky.configure(cfg.fx.sky, hdr)
    uniforms.style.uCurve.value = 0.02
    const camera = new PerspectiveCamera(22, 1.6, 0.5, 600)
    const { renderer, targets } = recorder()
    const view = {
      renderer,
      resolution: { drawn: { width: 1441, height: 901 } },
      scene,
      iso: { camera } as unknown as SkyView['iso'],
      lighting: {
        sunDir: new Vector3(0.5, 0.7, 0.5),
        sun: new DirectionalLight(),
        ambient: new HemisphereLight(),
        gloom: 0,
        nodes: { sky: null },
      } as unknown as SkyView['lighting'],
      cloudGround: 8,
      cloudCover: 0.5,
      overcast: 0,
      mist: 0,
      sea: () => 8,
    }
    const look = (pitch: number, show = true) => {
      const p = (pitch * Math.PI) / 180
      camera.position.set(0, 10 + 30 * Math.sin(p), 30 * Math.cos(p))
      camera.lookAt(0, 10, 0)
      targets.length = 0
      sky.draw(show, view, cfg)
      return [...targets]
    }
    const quad = () => scene.children[0] as Mesh<never, ShaderMaterial>
    return { uniforms, scene, sky, cfg, view, look, quad }
  }

  it('is there under the usual pitch and gone when the camera looks down, without a gap between', () => {
    const { sky, look, quad, scene } = setup()
    for (const pitch of [6, 14, 24, 26, 30, 34]) {
      expect(look(pitch).at(-2), `pitch ${pitch}`).toMatch(/^721x451/)
      expect(quad().visible).toBe(true)
    }
    expect(look(60)).toEqual(['restore'])
    expect(quad().visible).toBe(false)
    look(30)
    look(30, false)
    expect(quad().visible, 'in a room').toBe(false)
    sky.dispose()
    expect(scene.children).toHaveLength(0)
  })

  it('stands in no other picture of the scene: a room entered next is mirrored without it', () => {
    const { sky, look, quad } = setup()
    look(30)
    sky.rest()
    expect(quad().visible).toBe(false)
    expect(sky.clouded, 'what the last picture had').toBe(true)
    look(60)
    expect(sky.clouded).toBe(false)
  })

  it('is the lit deep under the horizon: dark by night, never the pale edge of the sky', () => {
    const { look, quad, view } = setup()
    const under = () => (look(30), (quad().material.uniforms.under!.value as Color).clone())
    const day = under()
    expect(day.b).toBeGreaterThan(day.r)
    expect(day.b).toBeLessThan((quad().material.uniforms.horizon!.value as Color).b)
    view.lighting.sun.intensity = view.lighting.ambient.intensity = 0.1
    expect(under().b).toBeLessThan(day.b * 0.2)
  })

  it('without the HDR picture is a gradient, with no clouds drawn', () => {
    const { look, quad, uniforms } = setup(false)
    expect(look(30)).toEqual([])
    expect(quad().visible).toBe(true)
    expect(quad().material.uniforms.cloudy!.value).toBe(0)
    expect(uniforms.cloud.uCloudBase.value).toBe(0)
  })

  it('has the sun by day and the moon by night, and hides both under a closed sky', () => {
    const { look, quad, cfg, view, uniforms } = setup()
    // (towards the light: it stands to the side of the usual view)
    uniforms.style.uCurveDir.value.set(Math.sin((cfg.light.sunAzimuth * Math.PI) / 180), Math.cos((cfg.light.sunAzimuth * Math.PI) / 180))
    const u = () => quad().material.uniforms
    cfg.light.time = 12
    look(30)
    expect([u().sunAt!.value.w > 0, u().moonAt!.value.w > 0]).toEqual([true, false])
    cfg.light.time = 0
    look(30)
    expect([u().sunAt!.value.w > 0, u().moonAt!.value.w > 0]).toEqual([false, true])
    expect(u().moonColor!.value.r).toBeGreaterThan(0)
    view.cloudCover = 1
    look(30)
    expect(u().moonColor!.value.r).toBe(0)
  })

  it('lets the light play on the water less in gloom, and by night only under a moon', () => {
    const { look, sky, cfg, view, uniforms } = setup()
    const play = () => (look(30), uniforms.water.uPlay.value)
    cfg.light.time = 12
    const noon = play()
    expect(noon).toBe(1)
    view.overcast = 1
    expect(play()).toBe(0)
    view.overcast = 0
    cfg.light.time = 0
    sky.moon = () => 0
    expect(play()).toBeCloseTo(0)
    sky.moon = () => 0.5
    expect(play()).toBeGreaterThan(0)
    expect(play()).toBeLessThan(noon)
  })
})
