/**
 * The soft light round something that shines at night (a lamp, a fire, a firefly), drawn over the picture: a point of
 * light, and round it a glow that thins out to nothing, with no edge to be seen.
 *
 * How it falls off is made for the eye. The HDR picture adds light up as light, before it is made a picture of, and
 * there the same numbers are far brighter over a dark night than over the finished picture (Low): a third of a lamp's
 * light at a third of the way out washed out all that stood behind. So over the HDR picture it is taken as light.
 *
 * It goes round the rolled world with what it belongs to: left on the flat one, the light of a far lamp hung in the sky.
 */
import type { PluginApi } from '../engine/plugins/PluginApi'

type Render = PluginApi['render']
type Color = InstanceType<Render['three']['Color']>
export type Halo = InstanceType<Render['three']['Sprite']> & { material: InstanceType<Render['three']['SpriteMaterial']> }

export interface HaloLook {
  /** The point of light in the middle: how bright (0…1) and how wide (a share of the whole). */
  core: number
  point: number
  /** The glow round it: how bright in the middle (0…1), and how steeply it falls (1: evenly). */
  soft: number
  fall: number
}

const BEND = `
  vec4 haloAt = modelMatrix[3];
  float haloFar = dot(haloAt.xz - uCurveCenter.xz, uCurveDir);
  haloAt.y -= uCurve * haloFar * haloFar;
  vec4 mvPosition = viewMatrix * haloAt;
`

const SHINE = `
{
  float d = min(1.0, 2.0 * length(vUv - 0.5));
  float shine = min(1.0, uHalo.x * (1.0 - smoothstep(0.3 * uHalo.y, uHalo.y, d)) + uHalo.z * pow(1.0 - d, uHalo.w));
  // (three maps the tones here only when it draws the finished picture)
  #ifndef TONE_MAPPING
    shine = pow(shine, 2.2);
  #endif
  diffuseColor.a *= shine;
}
`

/** One halo, its size and brightness (`material.opacity`) for the owner to set. */
export function makeHalo(render: Pick<Render, 'three' | 'stylize'>, color: Color | string, look: HaloLook): Halo {
  const T = render.three
  const material = new T.SpriteMaterial({ color, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0 })
  material.defines = { USE_UV: '' }
  const shape = { value: new T.Vector4(look.core, look.point, look.soft, look.fall) }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uHalo = shape
    shader.vertexShader = shader.vertexShader.replace('vec4 mvPosition = modelViewMatrix[ 3 ];', BEND)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uHalo;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + SHINE)
  }
  material.customProgramCacheKey = () => 'halo'
  const halo = new T.Sprite(render.stylize(material)) as Halo
  // (three would look for it on the flat world: its owner asks `render.inView`)
  halo.frustumCulled = false
  return halo
}

/** How wide a halo is drawn (blocks): `size`, but at most a share `most` of the picture's height. */
export const haloSize = (size: number, most: number, halfHeight: number): number => Math.min(size, most * 2 * halfHeight)
