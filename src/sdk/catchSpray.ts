import type { PluginApi } from '../engine/plugins/PluginApi'
type Three = PluginApi['render']['three']
type Group = InstanceType<Three['Group']>
type Pt = { x: number; y: number; z: number }

export type Drop = Pt & { vx: number; vy: number; vz: number; size: number; age: number; life: number }

export function stepDrop(p: Drop, dt: number, gravity: number) {
  p.x += p.vx * dt
  p.y += p.vy * dt - 0.5 * gravity * dt * dt
  p.z += p.vz * dt
  p.vy -= gravity * dt
  p.age += dt
}

/** Small, hard-edged droplets, independent of gameplay RNG. Shared by the world and catch preview. */
export function catchSpray(
  T: Three,
  group: Group,
  floorAt: (x: number, z: number) => number,
  decorate: (m: InstanceType<Three['MeshLambertMaterial']>) => InstanceType<Three['MeshLambertMaterial']> = (m) => m,
) {
  const capacity = 36
  const geometry = new T.BoxGeometry(1, 1, 1)
  const material = decorate(new T.MeshLambertMaterial({ color: '#bde9f1' }))
  const mesh = new T.InstancedMesh(geometry, material, capacity)
  mesh.name = 'fishing:droplets'
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  group.add(mesh)
  const drops: Drop[] = Array.from({ length: capacity }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, age: 0, life: 0 }))
  const dummy = new T.Object3D()
  let next = 0
  const clamp = (v: number, max: number) => Math.max(-max, Math.min(max, v))
  return {
    burst(at: Pt, velocity: Pt, size: number) {
      const count = Math.max(8, Math.min(18, Math.round(9 + size * 6)))
      for (let i = 0; i < count; i++) {
        const p = drops[next++ % capacity]!
        const angle = i * 2.39996323
        const spread = 0.3 + (i % 5) * 0.16
        p.x = at.x + Math.cos(angle) * size * 0.05
        p.y = at.y + 0.025
        p.z = at.z + Math.sin(angle) * size * 0.05
        p.vx = clamp(velocity.x, 5) * 0.48 + Math.cos(angle) * spread
        p.vy = 0.55 + Math.max(0, clamp(velocity.y, 5)) * 0.46 + (i % 4) * 0.27
        p.vz = clamp(velocity.z, 5) * 0.48 + Math.sin(angle) * spread
        p.size = (0.022 + (i % 3) * 0.009) * Math.min(1.35, 0.85 + size * 0.35)
        p.age = 0
        p.life = 0.38 + (i % 5) * 0.075
      }
    },
    update(dt: number) {
      let n = 0
      for (const p of drops) {
        if (p.age >= p.life) continue
        stepDrop(p, dt, 8.5)
        if (p.age >= p.life || p.y <= floorAt(p.x, p.z)) {
          p.age = p.life
          continue
        }
        const s = p.size * Math.min(1, (p.life - p.age) * 9)
        dummy.position.set(p.x, p.y, p.z)
        dummy.scale.set(s, s * (1 + Math.min(1.1, Math.abs(p.vy) * 0.18)), s)
        dummy.rotation.set(p.vz * 0.13, 0, -p.vx * 0.13)
        dummy.updateMatrix()
        mesh.setMatrixAt(n++, dummy.matrix)
      }
      mesh.count = n
      if (n) mesh.instanceMatrix.needsUpdate = true
    },
    clear() {
      for (const p of drops) p.age = p.life
      mesh.count = 0
      next = 0
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
      mesh.dispose()
    },
  }
}
