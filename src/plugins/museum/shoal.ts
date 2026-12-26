/**
 * All the fish of a hall in one draw, whatever they are: each corner knows whose it is, and what each fish does this frame —
 * where it is, how it beats and bends — lies in a small table the shader reads. They swim by the strokes of the fish on the
 * hook (`fishStroke`). Those not here yet hang in the water as dim shapes.
 */
import type { PluginApi } from '@sdk'
import { FISH_STROKES, fishGait } from '@shared/fishStroke'
import type { Thing } from './cases'
import type { Box, Rgb } from './forms'
import { settling } from './lanes'
import { snagsOf } from './snags'
import { swim, type FishSize, type Lane, type LaneWish, type Swimmer } from './swim'
import { LEAVES_GLSL, WEB_GLSL, type WaterNow } from './waterLook'

export interface FishHere {
  model: string
  /** Its length (blocks), if there is room for it. */
  long: number
  wish: LaneWish
  water: Box
  /** What stands in that water, to go round. */
  hard: readonly Thing[]
  /** The colour of its water. */
  deep: Rgb
  /** Not here yet. */
  missing: boolean
}

const GAITS = Object.keys(FISH_STROKES)
/** Texels a fish has in the table. */
const EACH = 6

/** Those that keep to the bed: flat ones and the one with arms. */
const LOW = new Set<string>(['wings', 'arms'])
/** Lanes are looked for so long at a time (ms). */
const SLICE = 4

const pose = `
vec4 fishRow(int i) { return texelFetch(uShoal, ivec2(i, int(thing + 0.5)), 0); }
mat2 fishTurn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
`

export function shoal(api: PluginApi, fish: readonly FishHere[], now: WaterNow) {
  const T = api.render.three
  const table = new Float32Array(Math.max(1, fish.length) * EACH * 4)
  const texture = new T.DataTexture(table, EACH, Math.max(1, fish.length), T.RGBAFormat, T.FloatType)
  const swimmers: Swimmer[] = fish.map((f) => ({ at: f.wish.phase, beat: f.wish.phase * 7, x: 0, y: 0, z: 0, yaw: 0, bend: 0 }))
  const lanes: Array<Lane | null> = fish.map(() => null)
  const sizes: FishSize[] = fish.map(() => ({ long: 1, high: 1, wide: 1 }))
  const material = new T.MeshLambertMaterial({ vertexColors: true })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, now, { uShoal: { value: texture } })
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float thing;
        uniform sampler2D uShoal;
        varying vec3 vAt; varying float vBack; flat varying float vHere; flat varying vec3 vLow; flat varying vec3 vHigh; flat varying vec3 vDeep;
        ${pose}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        objectNormal.xz = fishTurn(fishRow(0).w) * objectNormal.xz;
        vBack = objectNormal.y;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec4 place = fishRow(0), does = fishRow(1), fish = fishRow(2), low = fishRow(3), high = fishRow(4);
          vec3 fishSize = fish.xyz;
          float span = fishSize.x;
          float tail = clamp(0.5 - position.x / span, 0.0, 1.0);
          float wing = abs(position.z) * 2.0 / fishSize.z;
          float heightRatio = position.y / fishSize.y;
          float beat = does.x, power = does.y, fishBend = does.z;
          int gait = int(fish.w + 0.5);
          ${GAITS.map((g, i) => `${i ? 'else ' : ''}if (gait == ${i}) { ${FISH_STROKES[g as keyof typeof FISH_STROKES]} }`).join('\n')}
          transformed.xz = fishTurn(place.w) * transformed.xz;
          transformed = transformed * step(0.5, does.w) + place.xyz;
          vAt = transformed;
          vHere = step(1.5, does.w);
          vLow = low.xyz; vHigh = high.xyz; vDeep = fishRow(5).xyz;
        }`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vAt; varying float vBack; flat varying float vHere; flat varying vec3 vLow; flat varying vec3 vHigh; flat varying vec3 vDeep;
        ${WEB_GLSL}${LEAVES_GLSL}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 back = normalize(isOrthographic ? (vec4(0.0, 0.0, 1.0, 0.0) * viewMatrix).xyz : cameraPosition - vAt);
          float haze = 1.0 - exp(-leaves(vAt, back, vLow, vHigh) * 0.13);
          float facing = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
          // (a tank's own light brings its colours out)
          vec3 own = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 1.55);
          vec3 lit = outgoingLight * 0.4 + max(own, 0.0) * uLit * (0.42 + 0.4 * web(vAt.xz) * smoothstep(-0.1, 0.8, vBack));
          lit += vec3(0.7, 0.9, 1.0) * uLit * pow(1.0 - facing, 3.0) * 0.06;
          lit = mix(lit, vDeep * (0.5 + 0.6 * uLit), haze * 0.55);
          // one that is not here yet: its shape, a shade darker than the water
          vec3 shape = vDeep * (0.12 + 0.12 * uLit + 0.14 * pow(1.0 - facing, 2.0));
          outgoingLight = mix(shape, lit, vHere);
        }
        #include <opaque_fragment>`,
      )
  }
  material.customProgramCacheKey = () => 'museum:shoal'
  api.render.stylize(material)
  // (each about its own middle: the table puts it into the water)
  let drawn: ReturnType<PluginApi['render']['models']['still']> | null = null
  let gone = false
  /** What is hard among these, cut into layers. */
  const snags = async (things: readonly Thing[]) => {
    const solids = new Map(
      await Promise.all(
        [...new Set(things.map((t) => t.model))].map(
          async (ref) => [ref, await api.render.models.solid({ shape: 'voxel', ref, size: [1, 1, 1], color: '#ffffff', anchor: 'bottom' })] as const,
        ),
      ),
    )
    return things.flatMap((t) => {
      const solid = solids.get(t.model)
      return solid ? snagsOf(solid, t) : []
    })
  }
  const breath = () => new Promise((next) => setTimeout(next))
  void Promise.all(fish.map((f) => api.render.models.info(f.model))).then(async (infos) => {
    const known = fish.flatMap((_, i) => (infos[i] ? [i] : []))
    const scales = fish.map(() => 0)
    for (const i of known) {
      const { size, scale } = infos[i]!
      const [long, high, wide] = size.map((v) => v * scale) as [number, number, number]
      const k = (scales[i] = fish[i]!.long / Math.max(long, high))
      sizes[i] = { long: long * k, high: high * k, wide: wide * k }
    }
    // those of one tank share its water
    for (const water of new Set(fish.map((f) => f.water))) {
      const here = known.filter((i) => fish[i]!.water === water)
      const work = settling(
        here.map((i) => ({ size: sizes[i]!, wish: { ...fish[i]!.wish, ...(LOW.has(fishGait(fish[i]!.model)) ? { level: 0 } : {}) }, still: fish[i]!.missing })),
        water,
        await snags(fish[here[0] ?? 0]!.hard),
      )
      // (a little a frame: it takes a while to find room for all)
      let step = work.next()
      for (let from = performance.now(); !step.done; step = work.next()) {
        if (performance.now() - from < SLICE) continue
        await breath()
        if (gone) return
        from = performance.now()
      }
      const own = step.value
      here.forEach((i, n) => {
        const { lane, share } = own[n]!
        lanes[i] = lane
        scales[i]! *= share
        const { long, high, wide } = sizes[i]!
        sizes[i] = { long: long * share, high: high * share, wide: wide * share }
      })
      await breath()
      if (gone) return
    }
    const things = fish.map((f, i) => {
      const o = i * EACH * 4
      const size = sizes[i]!
      table.set([size.long, size.high, size.wide, GAITS.indexOf(fishGait(f.model))], o + 8)
      table.set([f.water.x0, f.water.y0, f.water.z0, 0, f.water.x1, f.water.y1, f.water.z1, 0, ...f.deep, 0], o + 12)
      return { model: f.model, x: 0, y: 0, z: 0, scale: scales[i]! }
    })
    drawn = api.render.models.still(things, { material, light: true })
    object.add(drawn)
  })
  const object = new T.Group()
  return {
    object,
    /** Where each of them is now (it is rewritten every frame), and how big it is. */
    swimmers,
    sizes,
    /** A frame of them; `hidden`: those whose tank is out of sight. */
    update(dt: number, time: number, hidden: (i: number) => boolean): void {
      for (let i = 0; i < fish.length; i++) {
        const lane = lanes[i]
        const o = i * EACH * 4
        const out = !lane || hidden(i)
        table[o + 7] = out ? 0 : fish[i]!.missing ? 1 : 2
        if (out) continue
        const s = swimmers[i]!
        // (a shape hangs where it is, stirring a little)
        swim(s, lane, sizes[i]!.long, fish[i]!.missing ? 0 : dt, time)
        if (fish[i]!.missing) s.beat += dt * 0.8
        table[o] = s.x
        table[o + 1] = s.y
        table[o + 2] = s.z
        table[o + 3] = s.yaw
        table[o + 4] = s.beat
        table[o + 5] = fish[i]!.missing ? 0.015 : 0.05
        table[o + 6] = s.bend
      }
      texture.needsUpdate = true
      for (const mesh of drawn?.children ?? []) mesh.frustumCulled = false
    },
    dispose(): void {
      gone = true
      ;(drawn?.userData.dispose as (() => void) | undefined)?.()
      object.removeFromParent()
      material.dispose()
      texture.dispose()
    },
  }
}
export type Shoal = ReturnType<typeof shoal>
