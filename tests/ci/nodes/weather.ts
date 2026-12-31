/** Snow, rain and high water for page.ts: what the island's weather leaves on things, and plants rooted in a patch. */
import { BufferAttribute, BufferGeometry, DataTexture, NearestFilter, RedFormat, type Material } from 'three'
import { mix, normalViewGeometry, normalWorld, positionWorld, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { GroundFields } from '../../../src/engine/render/GroundFields'
import type { IslandLambertMaterial } from '../../../src/engine/render/nodes/material'
import type { SceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { SNOW_SHED_BARE } from '../../../src/engine/render/snowShed'
import { keepDry } from '../../../src/engine/render/surfaceWeather'
import { air } from './pictures'

/**
 * `snow`, `wet`: how much (0…1); `detail`: what of it is drawn (`uWeatherDetail`); `eaves`: here and there nothing falls, for what
 * stands over it, `roof`: nor in one place, `shed`: snow knocked off some, lately and long ago; `sunk`: water stands over a part
 * of it all; `soft`: highlights broader where normals bend; `trails`: paths where nothing roots, trodden and cleared ones;
 * `heaped`: it lies on their tops, `marked`: things that say what their snow lies on and where it stays.
 */
export interface Weather {
  snow?: number
  wet?: number
  detail?: 0 | 1 | 2
  eaves?: boolean
  roof?: boolean
  shed?: boolean
  sunk?: boolean
  soft?: boolean
  trails?: boolean
  marked?: boolean
  heaped?: boolean
}

export function fall(uniforms: SceneUniforms, look: Weather): void {
  const { weather, snow, puddle, gi, style, waterLight } = uniforms
  const { detail = 2 } = look
  weather.uWeatherOn.value = 1
  weather.uWeatherDetail.value = detail
  snow.uSnow.value = look.snow ?? 0
  puddle.uWetness.value = look.wet ?? 0
  puddle.uPuddles.value = 0.5
  // (no two alike, and none as it is by itself)
  weather.uThingSnowColor.value = [0.9, 0.8, 1]
  weather.uPuddleSky.value = [0.9, 0.5, 1.4]
  weather.uWetSheen.value = 0.8
  weather.uWetSpecularAA.value = look.soft ? 1 : 0
  if (look.eaves) {
    gi.uGIA.value = air(0, 0, 255)
    gi.uGIOn.value = 1
    gi.uGIOrigin.value.set(-10, -1, -10)
    gi.uGIScale.value.setScalar(1 / 20)
  }
  if (look.roof) keepDry(uniforms, { x0: -4.3, z0: -1.2, x1: 2.7, z1: 5.4, top: 1.3 })
  if (look.shed) {
    const now = style.uTime.value
    const back = (weather.uSnowBack.value = 100)
    const spots = [
      [3, 1, 2.2, 0.17],
      [-4, 3, 2.4, back * (SNOW_SHED_BARE + 0.12)],
      [0, 5, 1, 20],
      [-3, -2, 1.7, back + 1],
      [5, -2, 1.5, 5],
    ]
    for (const [i, [x, z, radius, ago]] of spots.entries()) weather.uSnowShed.value.set([x!, z!, radius!, now - ago!], i * 4)
  }
  if (look.sunk) {
    const size = 7
    // (dry cells among them, and an edge past which there is none)
    const heights = Uint8Array.from({ length: size * size }, (_, i) => (i % 5 === 3 ? 0 : 1 + (i % 3)))
    const map = new DataTexture(heights, size, size, RedFormat)
    map.minFilter = map.magFilter = NearestFilter
    map.unpackAlignment = 1
    map.needsUpdate = true
    weather.uWaterHeight.value = map
    weather.uHasWaterHeight.value = 1
    waterLight.uSwellOffset.value.set([1.3, 4.1])
    waterLight.uRain.value = 0.2
    waterLight.uIce.value = 0.1
  }
  if (look.trails) {
    const size = 24
    const map = (on: (x: number, z: number) => boolean) => ({
      sizeX: size,
      sizeZ: size,
      data: Uint8Array.from({ length: size * size }, (_, i) => (on(i % size, Math.floor(i / size)) ? 255 : 0)),
    })
    const { fields } = uniforms
    const maps = new GroundFields(fields)
    maps.set(
      0,
      map((x, z) => Math.abs(x - z) < 2),
      -10,
      -11,
    )
    maps.set(
      1,
      map((x) => x > 13 && x < 17),
      -10,
      -11,
    )
    maps.set(
      2,
      map((_x, z) => z > 14 && z < 17),
      -10,
      -11,
    )
    maps.flush()
    fields.uFieldsBare.value = [1, 0, 0, 0]
    fields.uFieldsClear.value = [0, 1, 0, 0]
    fields.uFieldsThin.value = [0.5, 0, 0.8, 0]
  }
}

/** The marks a thing may leave for its snow, in GLSL and in nodes. */
export function mark(material: Material, nodes: boolean, { marked, heaped }: Weather): void {
  if (heaped) {
    if (nodes) (material as IslandLambertMaterial).snowHeight = positionWorld.y.mul(0.4).clamp()
    else material.defines = { ...material.defines, SNOW_CAP_HEIGHT: 'clamp(vGIWorld.y * 0.4, 0.0, 1.0)' }
  }
  if (!marked) return
  if (!nodes) {
    material.defines = {
      ...material.defines,
      SNOW_LIES_ON: 'normalize(mix(nonPerturbedNormal, vec3(0.2, 0.9, 0.4), 0.3 + 0.3 * sin(vGIWorld.x * 2.0)))',
      SNOW_STAYS: '(0.6 + 0.4 * sin(vGIWorld.z * 3.0))',
    }
    return
  }
  const island = material as IslandLambertMaterial
  const { x, z } = positionWorld
  const plain = island.bareNormal?.() ?? normalViewGeometry
  island.snowLiesOn = mix(plain, vec3(0.2, 0.9, 0.4), x.mul(2).sin().mul(0.3).add(0.3)).normalize() as Node<'vec3'>
  island.snowStays = z.mul(3).sin().mul(0.4).add(0.6)
}

/** A colour that goes by which way a face looks. */
export function byNormal(material: Material, nodes: boolean): void {
  if (nodes) (material as IslandLambertMaterial).colorNode = normalWorld.mul(0.5).add(0.5)
  else
    material.onBeforeCompile = (shader) => {
      const maps = '#include <normal_fragment_maps>'
      shader.fragmentShader = shader.fragmentShader.replace(maps, `${maps}\ndiffuseColor.rgb = inverseTransformDirection(normal, viewMatrix) * 0.5 + 0.5;`)
    }
}

/** A patch of blades, each with its `root`: three corners apiece. */
export function patch(): BufferGeometry {
  const [position, normal, root] = [[] as number[], [] as number[], [] as number[]]
  for (let i = 0; i < 24; i++) {
    const [x, z] = [((i * 7) % 24) / 24 - 0.5, i / 24 - 0.5]
    const turn = i * 2.4
    const [dx, dz] = [Math.cos(turn) * 0.09, Math.sin(turn) * 0.09]
    position.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x + dz, 1.1 + (i % 4) * 0.2, z - dx)
    for (let k = 0; k < 3; k++) {
      normal.push(-dz * 5, 0.8, dx * 5)
      root.push(x, z)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3))
  geometry.setAttribute('root', new BufferAttribute(new Float32Array(root), 2))
  return geometry
}
