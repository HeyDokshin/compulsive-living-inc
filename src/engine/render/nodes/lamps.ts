import { atan, Break, float, If, int, ivec2, length, Loop, max, mix, smoothstep, vec2 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { CELL_LAMPS, GRID_LAMPS } from '../lampGrid'
import { RAYS, RINGS } from '../lampHorizon'
import type { SceneUniforms } from '../SceneUniforms'
import { MAX_LAMPS } from '../surfaceWeather'
import { pictureOf } from './pictures'
import { floatOf, foursOf, intOf, nth, vec4Of } from './uniforms'

/** What one lamp does to a spot. */
export interface LampRay {
  color: Node<'vec3'>
  /** How much of it comes so far, past the houses between. */
  fade: Node<'float'>
  /** How much the spot looks to it. */
  face: Node<'float'>
  /** Which way it is (of length 1). */
  way: Node<'vec3'>
}

/**
 * Every lamp of the island that reaches a spot, `world` and the `normal` there (`lampsOver` in surfaceWeather.ts): the few
 * that matter most, all there are, or those that reach its cell of ground (`lighting.lamps.mode`). In either stage. `before`:
 * what is worked out once, if any is lit. Things are lit by them outdoors alone, the ground (`anywhere`) wherever it lies.
 */
export function lampsOver(
  uniforms: SceneUniforms,
  world: Node<'vec3'>,
  normal: Node<'vec3'>,
  lit: (ray: LampRay) => void,
  before?: () => void,
  anywhere = false,
): void {
  const { weather } = uniforms
  const [grid, count] = [vec4Of(weather.uLampGrid), intOf(weather.uLampCount)]
  const lamp = (at: Node<'vec4'>, color: Node<'vec3'>, id: Node<'int'>) => {
    const way = at.xyz.sub(world).toVar()
    const far = length(way).toVar()
    const fade = max(far.div(at.w).oneMinus(), 0).toVar()
    If(fade.greaterThan(0), () => {
      fade.mulAssign(fade)
      If(id.lessThan(count), () => void fade.mulAssign(unhidden(weather, way, at.w, id)))
      const to = way.div(max(far, 1e-3)).toVar()
      const face = max(normal.dot(to), 0).mul(0.75).add(0.25)
      lit({ color, fade, face, way: to })
    })
  }
  const listed = (id: Node<'int'>) => {
    const data = pictureOf(weather.uLampData)
    lamp(data.load(ivec2(id, 0)).toVar(), data.load(ivec2(id, 1)).xyz, id)
  }
  // (by day no lamp is lit)
  const any = count.greaterThan(0).or(grid.w.greaterThan(0.5))
  If(anywhere ? any : floatOf(weather.uWeatherOn).greaterThan(0.5).and(any), () => {
    before?.()
    If(grid.w.greaterThan(1.5), () => {
      const cell = pictureOf(weather.uLampCells).sample(world.xz.sub(grid.xy).mul(grid.z)).level(0).mul(255).toVar()
      Loop(CELL_LAMPS, ({ i }) => {
        const id = int(nth(cell, i as Node<'int'>).add(0.5))
          .sub(1)
          .toVar()
        If(id.lessThan(0), () => void Break())
        listed(id)
      })
    })
      .ElseIf(grid.w.greaterThan(0.5), () => {
        Loop(GRID_LAMPS, ({ i }) => {
          const id = (i as Node<'int'>).toVar()
          If(id.greaterThanEqual(intOf(weather.uLampGridCount)), () => void Break())
          listed(id)
        })
      })
      .Else(() => {
        const [at, color] = [foursOf(weather.uLampAt, 4, 1)[0]!, foursOf(weather.uLampColor, 3, 1)[0]!]
        Loop(MAX_LAMPS, ({ i }) => {
          const id = (i as Node<'int'>).toVar()
          If(id.greaterThanEqual(count), () => void Break())
          lamp(nth(at, id).toVar(), nth(color, id).xyz, id)
        })
      })
  })
}

/** How much of one of the first lamps the houses between leave (`outdoorVisibility` in lampHorizon.ts). */
function unhidden(weather: SceneUniforms['weather'], way: Node<'vec3'>, reach: Node<'float'>, id: Node<'int'>): Node<'float'> {
  const { uLampHorizon, uLampOcclusion } = weather
  const far = length(way.xz).toVar()
  const left = float(1).toVar()
  If(floatOf(uLampOcclusion).greaterThan(0).and(far.greaterThanEqual(0.32)), () => {
    const a = atan(way.z.negate(), way.x.negate())
      .div(Math.PI * 2)
      .add(0.5 / RAYS)
    const v = max(
      far
        .sub(0.18)
        .div(reach)
        .sub(0.5 / RINGS),
      0,
    )
    const horizon = nth(pictureOf(uLampHorizon).sample(vec2(a, v)).level(0), id)
      .mul(2)
      .sub(1)
    const elevation = way.y.negate().div(length(way))
    left.assign(mix(1, smoothstep(-0.035, 0.006, elevation.sub(horizon)), floatOf(uLampOcclusion)))
  })
  return left
}
