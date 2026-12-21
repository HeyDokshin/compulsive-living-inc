import type { PluginApi } from '@sdk'
import { wetAt, type Wet } from './swim'
import type { newPose } from './pose'

type Pose = ReturnType<typeof newPose>
type Group = InstanceType<PluginApi['render']['three']['Group']>

// Keep the shimmer in local UVs so it stays attached as bubbles rise. The ragged
// edges of the sediment are smooth enough to remain stable when zoomed out.
const bubbleShape = `
  float rim = smoothstep(.0,.26,falloff)*(1.-smoothstep(.32,.78,falloff));
  vec2 spot = vPatchUV - vec2(-.32,.39);
  float glint = 1.-smoothstep(.012,.095,dot(spot,spot));
  diffuseColor.rgb += vec3(.42,.34,.28)*glint;
  diffuseColor.a *= min(1.,.79*rim + .12*falloff + .73*glint);`
const siltShape = `
  vec2 q=vPatchUV;
  float eddy=sin(q.x*9.+q.y*3.)*sin(q.y*7.-q.x*4.);
  float edge=max(0.,falloff+.23*eddy*falloff);
  diffuseColor.a *= edge*edge;`

// Batch soft contact patches and the two arms of each wake separately.
// A shared quad per mark, with a radial falloff in local UV space.
function marks(api: PluginApi, group: Group, kind: 'bedShade' | 'wake' | 'silt' | 'bubble', capacity: number) {
  const T = api.render.three
  const geometry = new T.BufferGeometry()
  const positions = new T.BufferAttribute(new Float32Array(capacity * 12), 3).setUsage(T.DynamicDrawUsage)
  const colors = new T.BufferAttribute(new Float32Array(capacity * 16).fill(1), 4).setUsage(T.DynamicDrawUsage)
  const uv = new Float32Array(capacity * 8),
    indices = new Uint16Array(capacity * 6)
  for (let j = 0; j < capacity; j++) {
    const i = j * 4
    uv.set([-1, -1, 1, -1, 1, 1, -1, 1], j * 8)
    indices.set([i, i + 1, i + 2, i, i + 2, i + 3], j * 6)
  }
  geometry.setAttribute('position', positions)
  geometry.setAttribute('color', colors)
  geometry.setAttribute('uv', new T.BufferAttribute(uv, 2))
  geometry.setIndex(new T.BufferAttribute(indices, 1))
  const material = new T.MeshBasicMaterial({
    color: kind === 'silt' ? 0xab9169 : kind === 'bubble' ? 0xc6faff : kind === 'wake' ? 0xe4ffff : 0x153041,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec2 vPatchUV;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPatchUV=uv;')
    shader.fragmentShader =
      'varying vec2 vPatchUV;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
     float falloff=max(0.,1.-dot(vPatchUV,vPatchUV));
     ${kind === 'bubble' ? bubbleShape : kind === 'silt' ? siltShape : 'diffuseColor.a*=falloff*falloff;'}
     #include <opaque_fragment>`,
      )
  }
  material.customProgramCacheKey = () => 'water-mark:' + kind
  const mesh = new T.Mesh(geometry, api.render.stylize(material, { waterEffect: kind === 'bubble' || kind === 'silt' ? 'bedShade' : kind }))
  mesh.frustumCulled = false
  mesh.renderOrder = kind === 'wake' ? -1 : -2
  mesh.visible = false
  group.add(mesh)
  api.onDispose(() => {
    mesh.removeFromParent()
    geometry.dispose()
    material.dispose()
  })
  let count = 0
  return {
    reset() {
      count = 0
      mesh.visible = false
      geometry.setDrawRange(0, 0)
    },
    add(x: number, y: number, z: number, yaw: number, halfLength: number, halfWidth: number, alpha: number) {
      if (count >= capacity || alpha < 0.008) return
      const sin = Math.sin(yaw),
        cos = Math.cos(yaw)
      for (let k = 0; k < 4; k++) {
        const i = count * 4 + k,
          along = uv[i * 2]! * halfLength,
          across = uv[i * 2 + 1]! * halfWidth
        positions.setXYZ(i, x + sin * along + cos * across, y, z + cos * along - sin * across)
        colors.setW(i, alpha)
      }
      if (!count) {
        positions.needsUpdate = true
        colors.needsUpdate = true
        mesh.visible = true
      }
      geometry.setDrawRange(0, ++count * 6)
    },
  }
}

export function bedShade(clearance: number, fade: number) {
  return clearance < 0 ? 0 : 0.36 * fade * Math.max(0, 1 - clearance / 0.66) ** 2
}
export function wakeStrength(depth: number, speed: number, fade: number) {
  return Math.min(1, Math.max(0, (0.33 - depth) / 0.18)) * Math.min(1, Math.max(0, (speed - 0.85) / 0.85)) * fade
}

export function waterMarks(api: PluginApi, group: Group) {
  const shade = marks(api, group, 'bedShade', 41)
  const wake = marks(api, group, 'wake', 48)
  const trails = Array.from({ length: 24 }, () => ({ x: 0, y: 0, z: 0, yaw: 0, t: 1, power: 0, size: 0 }))
  // Allocate the two small draw buffers only after the first sharp bottom turn.
  let clouds: ReturnType<typeof marks> | undefined, bubbles: ReturnType<typeof marks> | undefined
  const plumes = Array.from({ length: 12 }, () => ({ t: 1, x: 0, y: 0, z: 0, top: 0, power: 0, sign: 1, wet: undefined as Wet | undefined }))
  let cooldown = new WeakMap<Pose, number>()
  let clock = 0,
    slot = 0
  let cursor = 0
  return {
    clear() {
      for (const r of trails) r.t = 1
      cooldown = new WeakMap()
      for (const q of plumes) {
        q.t = 1
        q.wet = undefined
      }
      clouds?.reset()
      bubbles?.reset()
      shade.reset()
      wake.reset()
    },
    turn(p: Pose, length: number, height: number, bed: number, speed: number, fade: number, wet: Wet) {
      const gap = p.y - height * 0.5 - bed
      const top = p.y + p.depth - 0.055
      if (gap < 0 || gap >= 0.34 || top - bed < 0.25 || speed < 0.38 || Math.abs(p.bend) < 0.049 || fade < 0.25 || (cooldown.get(p) ?? 0) > clock) return
      const x = p.x - Math.sin(p.yaw) * length * 0.28,
        z = p.z - Math.cos(p.yaw) * length * 0.28
      // Restrict the plume to the same shallow cell as the sampled bed.
      if (Math.floor(x) !== Math.floor(p.x) || Math.floor(z) !== Math.floor(p.z) || !wetAt(wet, x, z)) return
      clouds ??= marks(api, group, 'silt', 12)
      bubbles ??= marks(api, group, 'bubble', 24)
      cooldown.set(p, clock + 0.54)
      const q = plumes[slot++ % plumes.length]!
      q.t = 0
      q.x = x
      q.z = z
      q.y = bed + 0.045
      q.top = top
      q.wet = wet
      q.sign = Math.sign(p.bend)
      q.power = fade * (1 - gap / 0.34) * Math.min(1, Math.abs(p.bend) / 0.1)
    },
    frame(dt: number) {
      clock += dt
      clouds?.reset()
      bubbles?.reset()
      for (const q of plumes) {
        if (!q.wet) continue
        q.t += dt / 0.82
        const t = q.t
        if (t >= 1 || !wetAt(q.wet, q.x, q.z)) {
          q.wet = undefined
          continue
        }
        const edge = Math.min(q.x - Math.floor(q.x), Math.floor(q.x) + 1 - q.x, q.z - Math.floor(q.z), Math.floor(q.z) + 1 - q.z)
        const size = Math.min(edge * 0.95, 0.075 + 0.21 * t)
        if (size < 0.04) continue
        const alpha = q.power * Math.min(1, t * 8) * (1 - t)
        const clear = wetAt(q.wet, q.x + size, q.z) && wetAt(q.wet, q.x - size, q.z) && wetAt(q.wet, q.x, q.z + size) && wetAt(q.wet, q.x, q.z - size)
        if (clear) clouds!.add(q.x, q.y + 0.07 * t, q.z, 0.6 * q.sign, size, size * 0.82, alpha * 0.44)
        for (let j = 0; j < 2; j++) {
          const u = (t - j * 0.16) * 1.25
          if (u <= 0 || u >= 1) continue
          const x = q.x + q.sign * Math.sin(u * 5 + j) * size * 0.36
          const z = q.z + (j - 0.5) * size * 0.7
          if (!wetAt(q.wet, x, z)) continue
          const radius = Math.min(size * 0.3, 0.019 + 0.013 * u)
          bubbles!.add(x, q.y + (q.top - q.y) * u, z, 0, radius * 1.35, radius, q.power * Math.sin(u * Math.PI) * 0.63)
        }
      }
      shade.reset()
      wake.reset()
      for (const r of trails) {
        if (r.t >= 1) continue
        r.t += dt / 0.38
        const spread = r.size * (0.12 + 0.22 * r.t)
        for (let side = -1; side <= 1; side += 2) {
          wake.add(
            r.x + side * Math.cos(r.yaw) * spread,
            r.y,
            r.z - side * Math.sin(r.yaw) * spread,
            r.yaw - side * 0.42,
            r.size * (0.34 + 0.24 * r.t),
            0.045 + 0.07 * r.t,
            r.power * (1 - r.t) * 0.8,
          )
        }
      }
    },
    shadow(p: Pose, length: number, height: number, bed: number, fade: number) {
      const gap = p.y - height * 0.5 - bed
      const alpha = bedShade(gap, fade)
      if (alpha < 0.008) return
      const offset = gap * 0.19
      shade.add(p.x + offset, bed + 0.018, p.z - offset * 0.6, p.yaw, length * 0.58 + gap * 0.14, length * 0.24 + gap * 0.18, alpha)
    },
    burst(p: Pose, length: number, surface: number, power: number) {
      if (power <= 0) return
      const r = trails[cursor++ % trails.length]!
      r.t = 0
      r.size = Math.min(1, Math.max(0.42, length))
      r.power = power
      r.yaw = p.yaw
      r.x = p.x - Math.sin(p.yaw) * length * 0.25
      r.y = surface - 0.016
      r.z = p.z - Math.cos(p.yaw) * length * 0.25
    },
  }
}
