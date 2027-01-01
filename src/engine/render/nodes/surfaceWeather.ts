import {
  Break,
  cameraPosition,
  cameraViewMatrix,
  dFdx,
  dFdy,
  diffuseColor,
  dot,
  exp,
  float,
  floor,
  If,
  int,
  ivec2,
  length,
  Loop,
  max,
  min,
  mix,
  normalView,
  normalWorld,
  positionViewDirection,
  positionWorld,
  smoothstep,
  step,
  textureSize,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import type { Node } from 'three/webgpu'
import { LIQUID_INSET } from '../../world/mesher/mesher'
import type { SceneUniforms } from '../SceneUniforms'
import { SNOW_SHED_BARE, SNOW_SHED_SPOTS } from '../snowShed'
import { SNOW_ON_THINGS } from '../surfaceWeather'
import { lampsOver } from './lamps'
import { vNoiseD } from './noise'
import { pictureOf, volumeOf } from './pictures'
import { floatOf, foursOf, nth, numbersOf, vec3Of, vec4Of } from './uniforms'
import { caustic, causticSun, causticUV } from './waterLight'

/** The weather on things standing outdoors, as nodes: what surfaceWeather.ts writes in GLSL, line for line. */
type F = Node<'float'>
type V2 = Node<'vec2'>
type V3 = Node<'vec3'>

/** What a thing says of the snow on it (the defines a GLSL one may have, see surfaceWeather.ts). */
export interface SnowOn {
  /** What it lies on, without the fine relief drawn there: a normal in view space (`SNOW_LIES_ON`). */
  liesOn: V3
  /** The share of it left lying at a point (`SNOW_STAYS`). */
  stays?: F | null
  /** How far up the thing looks round about a point (−1…1), by the normal its snow lies on, in the world (`SNOW_FACES_UP`). */
  facesUp?(lies: V3): F
  /** How high up the thing a point is, 0…1: its snow lies as one soft heap on its top (`SNOW_CAP_HEIGHT`). */
  height?: F | null
}
/** What the weather leaves of a point, for the light on it. */
export interface Cover {
  /** How wet it is (0…1). */
  wet: F
  /** Which way it looks in the world, its snow with it. */
  up: V3
  /** How much more sun the waves throw on it under water (×). */
  focus: F
  /** How much of it is under snow (0…1), for what is drawn over its colour (`THING_SNOW`). */
  snow: F
  /** How far the normals within a pixel lie apart: a highlight is that much broader. */
  variance: F
}

const inWorld = (n: V3): V3 => n.transformNormalByInverseViewMatrix(cameraViewMatrix) as unknown as V3
const thickness = ({ snow, weather }: SceneUniforms): F => min(1, floatOf(snow.uSnow).mul(floatOf(weather.uThingSnow)))
/** How far up a face has to look (−1…1) for snow to begin to lie on it. */
const snowFrom = (uniforms: SceneUniforms): F => mix(1.02, 0.6, thickness(uniforms))

/** Knocked off (a shaken tree, a bush walked through): bare for a while, then it gathers again. `stands`: where the thing does (x, z). */
function snowLeft({ weather, style }: SceneUniforms, stands: V2): F {
  const left = float(1).toVar()
  const time = floatOf(style.uTime)
  for (const four of foursOf(weather.uSnowShed, 4, SNOW_SHED_SPOTS / 4))
    Loop(4, ({ i }) => {
      const shed = nth(four, i as Node<'int'>).toVar()
      // (they are taken in turn: behind one never used there is none)
      If(shed.z.lessThanEqual(0), () => void Break())
      const since = time.sub(shed.w).toVar()
      const age = since.div(floatOf(weather.uSnowBack)).toVar()
      If(age.greaterThanEqual(0).and(age.lessThan(1)), () => {
        const within = step(length(stands.sub(shed.xy)), shed.z)
        const bare = smoothstep(SNOW_SHED_BARE, 1, age).oneMinus()
        left.mulAssign(
          within
            .mul(bare)
            .mul(smoothstep(0, 1, since.div(SNOW_ON_THINGS.fall)))
            .oneMinus(),
        )
      })
    })
  return left
}

/** For the corners: how much snow (0…1) lies on a point facing `up`, of a thing standing at `stands`. */
export function snowLies(uniforms: SceneUniforms, up: F, stands: V2): F {
  const lies = float(0).toVar()
  const snow = floatOf(uniforms.snow.uSnow)
  If(floatOf(uniforms.weather.uWeatherOn).greaterThan(0.5).and(snow.greaterThan(0)), () => {
    const from = snowFrom(uniforms).sub(SNOW_ON_THINGS.shoulders).toVar()
    lies.assign(
      smoothstep(from.sub(0.24), from.add(0.1), up)
        .mul(smoothstep(0, 0.12, snow))
        .mul(snowLeft(uniforms, stands)),
    )
  })
  return lies
}

/** Under eaves, in doorways and under a roof of glass neither snow nor rain falls (0), elsewhere it does (1). */
function openAt({ gi, weather }: SceneUniforms): F {
  const open = float(1).toVar()
  If(floatOf(gi.uGIOn).greaterThan(0.5).and(floatOf(weather.uWeatherDetail).greaterThan(1.5)), () => {
    const at = positionWorld
      .add(vec3(0, floatOf(gi.uGIBias), 0))
      .sub(vec3Of(gi.uGIOrigin))
      .mul(vec3Of(gi.uGIScale))
    open.assign(smoothstep(0.2, 0.55, volumeOf(gi.uGIA).sample(at).level(0).w))
  })
  const [{ x, y, z }, roof] = [positionWorld, vec4Of(weather.uDryPlace)]
  const under = y.lessThan(floatOf(weather.uDryTop)).and(x.greaterThan(roof.x)).and(z.greaterThan(roof.y)).and(x.lessThan(roof.z)).and(z.lessThan(roof.w))
  If(under, () => void open.assign(0))
  return open
}

/**
 * Snow and wet on a point, before the light: its colour (`diffuseColor`) and its normal (`normalView`) are as the weather
 * leaves them. To be asked once its colour is known and before anything asks for its normal in the world.
 */
export function weatherOn(uniforms: SceneUniforms, stands: V2, on: SnowOn): Cover {
  const { weather, snow, puddle } = uniforms
  const [snowy, wetness, detail] = [floatOf(snow.uSnow), floatOf(puddle.uWetness), floatOf(weather.uWeatherDetail)]
  // (whatever is asked for in a branch and after it is there before it)
  const normal = normalView.toVar()
  const bare = on.liesOn.toVar()
  const [wet, snowed] = [float(0).toVar(), float(0).toVar()]
  const [up, world] = [vec3(0, 1, 0).toVar(), inWorld(normal).toVar()]
  const color = diffuseColor.rgb
  If(floatOf(weather.uWeatherOn).greaterThan(0.5), () => {
    up.assign(world)
    If(snowy.greaterThan(0).or(wetness.greaterThan(0)), () => {
      const open = openAt(uniforms)
      wet.assign(wetness.mul(open))
      color.mulAssign(floatOf(weather.uThingWet).mul(wet).mul(max(up.y, 0).mul(0.4).add(0.6)).oneMinus())
      const from = snowFrom(uniforms).toVar()
      // by the shape of the thing, not by the threads, grain and joints drawn on it: those tear the snow to dots
      const lies = inWorld(bare).toVar()
      // (over a crown in one sheet, its rim hardly torn, and reaching down the shoulders)
      const [edge, tear] = on.facesUp ? [0.17, 0.45] : [0.1, 1]
      const snowUp = (on.facesUp ? mix(lies.y, on.facesUp(lies), 0.8).add(SNOW_ON_THINGS.shoulders) : lies.y).toVar()
      if (on.height) snowUp.assign(mix(lies.y, on.height.mul(2).sub(0.45), 0.75))
      const there = smoothstep(0, 0.12, snowy).mul(open).mul(snowLeft(uniforms, stands)).toVar()
      if (on.stays) there.mulAssign(on.stays)
      const at = positionWorld
      const grainAt = at.xz.mul(38).add(at.y.mul(30)).toVar()
      const grainPx = max(length(dFdx(grainAt)), length(dFdy(grainAt))).toVar()
      // no snow here, nor its shade, however its edge is torn: a wall, the underside of a leaf, anything in the rain
      const near = snowUp
        .add(SNOW_ON_THINGS.torn * tear)
        .sub(from)
        .sub(0.04)
      If(there.greaterThan(0).and(near.greaterThan(-0.22)), () => {
        // how its edge is torn, and which way that rises
        const torn = lump(at.xz.mul(2.3).add(at.y.mul(1.7)))
          .mul(vec3(0.3, vec2(0.3 * 2.3)))
          .toVar()
        const finer = lump(at.xz.mul(8.1).add(at.y.mul(5)))
          .mul(vec3(0.22, vec2(0.22 * 8.1)))
          .toVar()
        const ragged = torn.x.add(finer.x).mul(tear)
        // how far within its edge a spot is (below 0: outside it), and how much of it is under snow
        const within = snowUp.add(ragged.mul(1.5)).sub(from).sub(0.04).toVar()
        const cap = smoothstep(-edge, edge, within).mul(there).toVar()
        const snowN = lies.toVar()
        If(detail.greaterThan(0.5), () => {
          // it has a thickness: its rim is rounded, it hangs over where the thing bends away and slopes to a tear
          const rises = vec3(torn.y.add(finer.y), dot(torn.yz, vec2(1.7 / 2.3)).add(dot(finer.yz, vec2(5 / 8.1))), torn.z.add(finer.z)).mul(tear)
          const rim = smoothstep(-0.05, 0.34, within).oneMinus().toVar()
          const slope = rises.mul(rim.mul(SNOW_ON_THINGS.thick).add(SNOW_ON_THINGS.lumps)).toVar()
          // close up it is grainy
          const seen = cap.mul(smoothstep(0.25, 0.8, grainPx).oneMinus()).toVar()
          If(seen.greaterThan(0), () => {
            const grain = lump(grainAt).toVar()
            slope.addAssign(vec3(grain.y, grain.y.add(grain.z).mul(0.8), grain.z).mul(seen.mul(SNOW_ON_THINGS.grain)))
          })
          snowN.assign(
            lies
              .sub(slope.sub(lies.mul(dot(slope, lies))))
              .add(vec3(lies.x, 0, lies.z).mul(rim.mul(SNOW_ON_THINGS.bulge)))
              .normalize(),
          )
          // and it shades what is right under its edge
          color.mulAssign(
            there
              .mul(0.25)
              .mul(smoothstep(-0.22, -0.06, within))
              .mul(cap.oneMinus())
              .oneMinus(),
          )
        })
        normal.assign(mix(normal, cameraViewMatrix.mul(vec4(snowN, 0)).xyz, smoothstep(0, 0.6, cap)).normalize())
        // (one heap: lit as snow lying level, not as the leaves under it)
        if (on.height) normal.assign(mix(normal, cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz.normalize(), cap.mul(0.8)).normalize())
        world.assign(inWorld(normal))
        up.assign(world)
        // bluer where it is thin
        const white = numbersOf(weather.uThingSnowColor).xyz.mul(mix(vec3(0.82, 0.89, 1), vec3(1), cap))
        color.assign(mix(color, white, cap.mul(0.96)))
        wet.mulAssign(cap.oneMinus())
        snowed.assign(cap)
      })
    })
  })
  normalView.assign(normal)
  // (a colour that goes by which way a face looks has asked for this one before the snow)
  normalWorld.assign(world)
  return { wet, up, snow: snowed, focus: underWater(uniforms, up, wet), variance: wetVariance(uniforms, normal) }
}
/** The noise less a half, and its slope. */
const lump = (p: V2): V3 => vNoiseD(p).sub(vec3(0.5, 0, 0))

/** The bright lines the waves throw on what lies under water; it is not wet as well then. */
function underWater({ weather, waterLight, noise, style }: SceneUniforms, up: V3, wet: F): F {
  const focus = float(1).toVar()
  const heights = pictureOf(weather.uWaterHeight)
  const there = floatOf(weather.uWeatherOn).greaterThan(0.5).and(floatOf(weather.uHasWaterHeight).greaterThan(0.5))
  If(there.and(causticSun(waterLight).greaterThan(0)).and(up.y.greaterThan(0)), () => {
    // (neither past the island's last column of water nor over a dry bank)
    const at = positionWorld
    const cell = ivec2(floor(at.xz)).toVar()
    const size = textureSize(heights as unknown as Parameters<typeof textureSize>[0], int(0)) as unknown as Node<'ivec2'>
    const on = cell.x.greaterThanEqual(0).and(cell.y.greaterThanEqual(0)).and(cell.x.lessThan(size.x)).and(cell.y.lessThan(size.y))
    If(on, () => {
      const top = heights.load(cell).x.mul(255).toVar()
      const depth = top.sub(LIQUID_INSET).sub(at.y).toVar()
      If(top.greaterThan(0).and(depth.greaterThan(0)), () => {
        const lines = caustic(noise, causticUV(waterLight, at.xz).toVar(), floatOf(style.uTime))
        const deep = exp(depth.negate().mul(floatOf(waterLight.uCausticFade)))
        focus.addAssign(
          lines
            .mul(causticSun(waterLight))
            .mul(deep)
            .mul(smoothstep(0, 0.12, depth))
            .mul(smoothstep(0, 0.7, up.y)),
        )
        wet.assign(0)
      })
    })
  })
  return focus
}

/** How much the normal turns within a pixel: a highlight is as much broader. Asked for before any branch. */
export function wetVariance({ weather }: SceneUniforms, normal: V3): F {
  const variance = float(0).toVar()
  const smoothed = floatOf(weather.uWetSpecularAA)
  If(smoothed.greaterThan(0), () => {
    const [dx, dy] = [dFdx(normal), dFdy(normal)]
    variance.assign(min(0.012, dot(dx, dx).add(dot(dy, dy)).div(12)).mul(smoothed))
  })
  return variance
}
/** What shines of a wet spot: `nh` is how near its normal is to half way between the eye and the light. */
export function wetHighlight(nh: F, power: number | F, variance: F): F {
  const sharp = typeof power === 'number' ? float(power) : power
  const filtered = sharp.div(variance.mul(sharp).add(1)).toVar()
  // (the whole of cos^p over the hemisphere is 2π/(p+1))
  return nh
    .clamp()
    .pow(filtered)
    .mul(filtered.add(1).div(sharp.add(1)))
}
const shiny = ({ weather }: SceneUniforms, { wet }: Cover) => wet.greaterThan(0).and(floatOf(weather.uWeatherDetail).greaterThan(0.5))

/** The sun on what is wet: `sun` with its shadow in it, `way` to it. */
export function wetSun(uniforms: SceneUniforms, cover: Cover, sun: V3, way: V3, give: (light: V3) => void): void {
  If(shiny(uniforms, cover), () => {
    const spec = wetHighlight(dot(normalView, way.add(positionViewDirection).normalize()), 36, cover.variance)
    give(sun.mul(spec.mul(cover.wet).mul(floatOf(uniforms.weather.uWetSheen)).mul(0.3)))
  })
}
/** The sky in it. */
export function wetSky(uniforms: SceneUniforms, cover: Cover, give: (light: V3) => void): void {
  const { uPuddleSky, uWetSheen } = uniforms.weather
  If(shiny(uniforms, cover), () => {
    const aside = dot(normalView, positionViewDirection).clamp().oneMinus().pow(3)
    const sees = max(0, cover.up.y.mul(0.6).add(0.4))
    give(numbersOf(uPuddleSky).xyz.mul(aside.mul(sees).mul(cover.wet).mul(floatOf(uWetSheen)).mul(0.4)))
  })
}
/** The lamps on a thing out in the weather: a wet one mirrors them. */
export function lampsOnWet(uniforms: SceneUniforms, { up, wet, variance }: Cover, give: (light: V3) => void): void {
  mirroredLamps(uniforms, up, { shine: wet.mul(floatOf(uniforms.weather.uWetSheen)), power: 60, variance }, give)
}
/** The lamps on a spot that faces `up`, and in what is wet on it: how much of that there is, and how sharply it draws them (`lampLight`). */
export function mirroredLamps(
  uniforms: SceneUniforms,
  up: V3,
  wet: { shine: F; power: number | F; variance: F },
  give: (light: V3) => void,
  anywhere = false,
): void {
  const [eye, shine] = [vec3(0).toVar(), float(0).toVar()]
  const before = () => {
    eye.assign(cameraPosition.sub(positionWorld).normalize())
    shine.assign(wet.shine)
  }
  lampsOver(
    uniforms,
    positionWorld,
    up,
    ({ color, fade, face, way }) => {
      const spec = wetHighlight(dot(up, way.add(eye).normalize()), wet.power, wet.variance)
      give(color.mul(diffuseColor.rgb.mul(fade.mul(face)).add(fade.mul(spec).mul(shine))))
    },
    before,
    anywhere,
  )
}
