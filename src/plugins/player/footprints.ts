/**
 * Soft footprints pressed into snow (Stage 27 / 31): a pooled ring buffer of oval indent decals
 * stamped on each footstep whenever snow covers the ground (`api.render.groundLift(x, z) > 0.01`).
 * Never mutates world geometry, allocates zero memory per step, and fades away cleanly over time.
 */
import type { PluginApi } from '@sdk'

const MAX_PRINTS = 72
const LIFETIME = 32
const FADE_TIME = 6
const FOOT_OFFSET = 0.11

interface Print {
  x: number
  y: number
  z: number
  rotY: number
  age: number
  alive: boolean
}

function footprintTexture(T: PluginApi['render']['three']) {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')!
  // Soft rounded boot print: recessed cool snow-blue shadow center fading smoothly into snow
  ctx.clearRect(0, 0, 64, 64)
  ctx.save()
  ctx.translate(32, 32)
  ctx.scale(0.68, 1.0)
  const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 26)
  g.addColorStop(0, 'rgba(92, 114, 152, 0.44)')
  g.addColorStop(0.55, 'rgba(104, 128, 168, 0.30)')
  g.addColorStop(0.85, 'rgba(130, 152, 190, 0.10)')
  g.addColorStop(1, 'rgba(130, 152, 190, 0)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(0, 0, 26, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  const tex = new T.CanvasTexture(c)
  tex.needsUpdate = true
  return tex
}

export class SnowFootprints {
  private readonly mesh: InstanceType<PluginApi['render']['three']['InstancedMesh']>
  private readonly prints: Print[] = Array.from({ length: MAX_PRINTS }, () => ({ x: 0, y: 0, z: 0, rotY: 0, age: 0, alive: false }))
  private cursor = 0
  private side = 1
  private active = 0
  private readonly mat4: InstanceType<PluginApi['render']['three']['Matrix4']>
  private readonly pos: InstanceType<PluginApi['render']['three']['Vector3']>
  private readonly quat: InstanceType<PluginApi['render']['three']['Quaternion']>
  private readonly scale: InstanceType<PluginApi['render']['three']['Vector3']>
  private readonly up: InstanceType<PluginApi['render']['three']['Vector3']>
  private readonly zeroMat: InstanceType<PluginApi['render']['three']['Matrix4']>

  constructor(private api: PluginApi) {
    const T = api.render.three
    this.mat4 = new T.Matrix4()
    this.pos = new T.Vector3()
    this.quat = new T.Quaternion()
    this.scale = new T.Vector3(1, 1, 1)
    this.up = new T.Vector3(0, 1, 0)
    this.zeroMat = new T.Matrix4().makeScale(0, 0, 0)

    const geo = new T.PlaneGeometry(0.26, 0.34)
    geo.rotateX(-Math.PI / 2)
    const tex = footprintTexture(T)
    const mat = api.render.stylize(
      new T.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    )
    const mesh = new T.InstancedMesh(geo, mat, MAX_PRINTS)
    mesh.frustumCulled = false
    mesh.renderOrder = 1
    for (let i = 0; i < MAX_PRINTS; i++) mesh.setMatrixAt(i, this.zeroMat)
    mesh.instanceMatrix.needsUpdate = true
    mesh.visible = !api.interiors.current
    api.render.add(mesh)
    this.mesh = mesh

    api.events.on('interior:changed', ({ id }) => void (this.mesh.visible = !id))
    api.events.on('session:started', () => this.clear())
    api.events.on('world:generated', () => this.clear())
    api.onDispose(() => {
      mesh.removeFromParent()
      geo.dispose()
      mat.dispose()
      tex.dispose()
    })
  }

  /** Stamp a footprint if the player is outdoors on snow. */
  step(x: number, y: number, z: number, rotY: number): void {
    if (this.api.interiors.current) return
    const lift = this.api.render.groundLift(x, z)
    if (lift <= 0.01) return
    this.side = -this.side
    // Perpendicular to facing direction for left/right boot placement
    const rx = Math.cos(rotY) * FOOT_OFFSET * this.side
    const rz = -Math.sin(rotY) * FOOT_OFFSET * this.side
    const p = this.prints[this.cursor]!
    if (!p.alive) this.active++
    p.x = x + rx
    p.y = y + lift + 0.012
    p.z = z + rz
    p.rotY = rotY
    p.age = 0
    p.alive = true
    this.cursor = (this.cursor + 1) % MAX_PRINTS
    this.writeSlot(this.cursor === 0 ? MAX_PRINTS - 1 : this.cursor - 1, p, 1)
    this.mesh.instanceMatrix.needsUpdate = true
  }

  /** Advance footprint ages and softly fade/shrink old prints away. */
  update(dt: number): void {
    if (!this.active || !this.mesh.visible) return
    let dirty = false
    for (let i = 0; i < MAX_PRINTS; i++) {
      const p = this.prints[i]!
      if (!p.alive) continue
      p.age += dt
      if (p.age >= LIFETIME) {
        p.alive = false
        this.active--
        this.mesh.setMatrixAt(i, this.zeroMat)
        dirty = true
      } else if (p.age > LIFETIME - FADE_TIME) {
        const k = Math.max(0, (LIFETIME - p.age) / FADE_TIME)
        this.writeSlot(i, p, k)
        dirty = true
      }
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true
  }

  clear(): void {
    if (!this.active) return
    this.active = 0
    this.cursor = 0
    for (let i = 0; i < MAX_PRINTS; i++) {
      this.prints[i]!.alive = false
      this.mesh.setMatrixAt(i, this.zeroMat)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }

  private writeSlot(i: number, p: Print, k: number): void {
    this.pos.set(p.x, p.y, p.z)
    this.quat.setFromAxisAngle(this.up, p.rotY)
    this.scale.set(k, 1, k)
    this.mat4.compose(this.pos, this.quat, this.scale)
    this.mesh.setMatrixAt(i, this.mat4)
  }
}
