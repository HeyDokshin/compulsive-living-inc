import type { PluginApi } from '@sdk'
import type { newPose } from './pose'

type Pose = ReturnType<typeof newPose>
type Group = InstanceType<PluginApi['render']['three']['Group']>

// Batch soft contact patches and the two arms of each wake separately.
// A shared quad per mark, with a radial falloff in local UV space.
function marks(api: PluginApi, group: Group, kind: 'bedShade' | 'wake', capacity: number) {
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
  const material = new T.MeshBasicMaterial({ color: kind === 'wake' ? 0xe4ffff : 0x153041, vertexColors: true, transparent: true, depthWrite: false })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec2 vPatchUV;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPatchUV=uv;')
    shader.fragmentShader =
      'varying vec2 vPatchUV;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
     float falloff=max(0.,1.-dot(vPatchUV,vPatchUV));
     diffuseColor.a*=falloff*falloff;
     #include <opaque_fragment>`,
      )
  }
  const mesh = new T.Mesh(geometry, api.render.stylize(material, { waterEffect: kind }))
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
  let cursor = 0
  return {
    clear() {
      for (const r of trails) r.t = 1
      shade.reset()
      wake.reset()
    },
    frame(dt: number) {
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
