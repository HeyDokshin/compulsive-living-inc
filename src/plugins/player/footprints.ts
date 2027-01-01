/**
 * Wet prints that shoes leave on dry ground after a puddle, fainter with every step and drying up. (Prints in the snow
 * are the engine's: everybody leaves them.) A pool of decals drawn at once, reused round and round: nothing is made
 * per step, the world is never changed, a long session gathers nothing.
 */
import type { NodeKit, PluginApi } from '@sdk'
import { footprintNodes } from './footprintNodes'
import { Shoes } from './shoes'

type Three = PluginApi['render']['three']
type Basic = InstanceType<Three['MeshBasicMaterial']>

export interface FootprintConfig {
  /** Seconds a wet print stays, and how many of them it takes to dry. */
  wetStay: number
  wetFade: number
  /** Steps the shoes stay wet after a puddle. */
  wetSteps: number
}

const MAX_PRINTS = 72
const FOOT_OFFSET = 0.11
/** Above the ground, so the decal doesn't flicker with it. */
const ABOVE = 0.045

interface Print {
  x: number
  y: number
  z: number
  rotY: number
  strength: number
  age: number
  alive: boolean
}

/** A soft boot print, a sole and a heel: `stops` of each from the middle out (position, CSS color). */
function printTexture(T: Three, stops: ReadonlyArray<readonly [number, string]>) {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')!
  // (the body looks along +z: the toe is at the bottom of the picture)
  for (const [y, rx, ry] of [
    [40, 17, 21],
    [17, 13, 13],
  ] as const) {
    ctx.save()
    ctx.translate(32, y)
    ctx.scale(rx, ry)
    const g = ctx.createRadialGradient(0, 0, 0.15, 0, 0, 1)
    for (const [at, color] of stops) g.addColorStop(at, color)
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(0, 0, 1, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  return new T.CanvasTexture(c)
}

/** Each print as strong as it is by now (`shown`), in GLSL. */
function fading(api: PluginApi, mat: Basic): Basic {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float shown;\nvarying float vShown;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShown = shown;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vShown;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vShown;')
  }
  mat.customProgramCacheKey = () => 'footprint'
  return api.render.stylize(mat)
}

const decals = (T: Three, geo: InstanceType<Three['PlaneGeometry']>, mat: InstanceType<Three['Material']>) => new T.InstancedMesh(geo, mat, MAX_PRINTS)

/** A ring of decals of one look; the oldest gives way to the newest. */
class PrintPool {
  private readonly mesh: ReturnType<typeof decals>
  private readonly prints: Print[] = Array.from({ length: MAX_PRINTS }, () => ({ x: 0, y: 0, z: 0, rotY: 0, strength: 0, age: 0, alive: false }))
  private readonly shown: InstanceType<Three['InstancedBufferAttribute']>
  private cursor = 0
  private active = 0
  private on = true
  private readonly mat4: InstanceType<Three['Matrix4']>
  private readonly pos: InstanceType<Three['Vector3']>
  private readonly quat: InstanceType<Three['Quaternion']>
  private readonly yaw: InstanceType<Three['Quaternion']>
  private readonly tilt: InstanceType<Three['Quaternion']>
  private readonly slopeNorm: InstanceType<Three['Vector3']>
  private readonly one: InstanceType<Three['Vector3']>
  private readonly up: InstanceType<Three['Vector3']>

  private readonly look: NonNullable<ConstructorParameters<Three['MeshBasicMaterial']>[0]>
  private readonly glsl: Basic
  /** What the prints are drawn by now; null: by GLSL. */
  private kit: NodeKit | null = null

  constructor(
    private readonly api: PluginApi,
    stops: ReadonlyArray<readonly [number, string]>,
  ) {
    const T = api.render.three
    this.mat4 = new T.Matrix4()
    this.pos = new T.Vector3()
    this.quat = new T.Quaternion()
    this.yaw = new T.Quaternion()
    this.tilt = new T.Quaternion()
    this.slopeNorm = new T.Vector3()
    this.one = new T.Vector3(1, 1, 1)
    this.up = new T.Vector3(0, 1, 0)
    const geo = new T.PlaneGeometry(0.32, 0.4)
    geo.rotateX(-Math.PI / 2)
    // each print's own opacity: it fades, not shrinks
    this.shown = new T.InstancedBufferAttribute(new Float32Array(MAX_PRINTS), 1)
    this.shown.setUsage(T.DynamicDrawUsage)
    geo.setAttribute('shown', this.shown)
    const tex = printTexture(T, stops)
    this.look = { map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }
    this.glsl = fading(api, new T.MeshBasicMaterial(this.look))
    const mesh = decals(T, geo, this.glsl)
    mesh.frustumCulled = false
    mesh.renderOrder = 1
    this.mesh = mesh
    this.hideAll()
    this.on = api.interiors.outdoors
    mesh.visible = false
    api.render.add(mesh)
    api.onDispose(() => {
      mesh.removeFromParent()
      geo.dispose()
      mesh.material.dispose()
      this.glsl.dispose()
      tex.dispose()
    })
  }

  set visible(v: boolean) {
    this.on = v
    this.show()
  }

  /** No prints, no draw call. */
  private show(): void {
    this.mesh.visible = this.on && this.active > 0
  }

  add(x: number, y: number, z: number, rotY: number, strength: number, nx = 0, ny = 1, nz = 0): void {
    const i = this.cursor
    const p = this.prints[i]!
    this.cursor = (i + 1) % MAX_PRINTS
    if (!p.alive && this.active++ === 0) this.show()
    p.x = x
    p.y = y
    p.z = z
    p.rotY = rotY
    p.strength = strength
    p.age = 0
    p.alive = true
    this.pos.set(x, y, z)
    this.yaw.setFromAxisAngle(this.up, rotY)
    if (Math.abs(nx) > 1e-4 || Math.abs(nz) > 1e-4) {
      this.tilt.setFromUnitVectors(this.up, this.slopeNorm.set(nx, ny, nz).normalize())
      this.quat.copy(this.tilt).multiply(this.yaw)
    } else {
      this.quat.copy(this.yaw)
    }
    this.mesh.setMatrixAt(i, this.mat4.compose(this.pos, this.quat, this.one))
    this.mesh.instanceMatrix.needsUpdate = true
    this.shown.setX(i, strength)
    this.shown.needsUpdate = true
  }

  /** Prints grow old: they stay `stay` seconds, the last `fade` of them fading. */
  update(dt: number, stay: number, fade: number): void {
    if (!this.active || !this.on) return
    // (`render.nodes.prints` can be switched while playing, and is loaded only some time after this pool is made)
    const kit = this.api.render.nodesFor('prints')
    if (kit !== this.kit) this.drawBy(kit)
    for (let i = 0; i < MAX_PRINTS; i++) {
      const p = this.prints[i]!
      if (!p.alive) continue
      p.age += dt
      if (p.age < stay - fade) continue
      const k = Math.max(0, fade > 0 ? (stay - p.age) / fade : 0)
      if (k === 0) {
        p.alive = false
        if (--this.active === 0) this.show()
      }
      this.shown.setX(i, p.strength * Math.min(1, k))
      this.shown.needsUpdate = true
    }
  }

  private drawBy(kit: NodeKit | null): void {
    this.kit = kit
    const was = this.mesh.material
    this.mesh.material = kit ? footprintNodes(kit, this.look) : this.glsl
    if (was !== this.glsl) was.dispose()
  }

  clear(): void {
    if (!this.active) return
    this.active = 0
    this.cursor = 0
    for (const p of this.prints) p.alive = false
    this.hideAll()
    this.show()
  }

  private hideAll(): void {
    this.mat4.makeScale(0, 0, 0)
    for (let i = 0; i < MAX_PRINTS; i++) {
      this.mesh.setMatrixAt(i, this.mat4)
      this.shown.setX(i, 0)
    }
    this.mesh.instanceMatrix.needsUpdate = true
    this.shown.needsUpdate = true
  }
}

export class Footprints {
  private readonly wet: PrintPool
  private readonly shoes = new Shoes()
  private side = 1

  constructor(
    private api: PluginApi,
    private cfg: FootprintConfig,
  ) {
    // water on the ground: simply darker
    this.wet = new PrintPool(api, [
      [0, 'rgba(6, 8, 12, 0.42)'],
      [0.6, 'rgba(6, 8, 12, 0.34)'],
      [0.88, 'rgba(6, 8, 12, 0.12)'],
      [1, 'rgba(6, 8, 12, 0)'],
    ])
    const clear = () => {
      this.wet.clear()
      this.shoes.dry()
    }
    api.events.on('interior:changed', () => {
      clear()
      this.wet.visible = api.interiors.outdoors
    })
    api.events.on('session:started', clear)
    api.events.on('world:generated', clear)
  }

  /** A foot comes down, the body at (x, y, z) facing `rotY`. Returns how deep in a puddle it is (0 = not). */
  step(x: number, y: number, z: number, rotY: number): number {
    if (!this.api.interiors.outdoors) return 0
    this.side = -this.side
    // left and right of where the body goes
    const fx = x + Math.cos(rotY) * FOOT_OFFSET * this.side
    const fz = z - Math.sin(rotY) * FOOT_OFFSET * this.side
    const liftFn = this.api.render.ground.lift
    const lift = liftFn(fx, fz)
    const puddle = this.api.render.ground.puddleAt(fx, fz)
    const snowy = this.api.render.ground.snowDepth(fx, fz) > 0.002
    const left = this.shoes.step(puddle, snowy, this.cfg.wetSteps)
    if (left > 0) {
      const eps = 0.15
      const gx = (liftFn(fx + eps, fz) - liftFn(fx - eps, fz)) / (2 * eps)
      const gz = (liftFn(fx, fz + eps) - liftFn(fx, fz - eps)) / (2 * eps)
      this.wet.add(fx, y + lift + ABOVE, fz, rotY, left, -gx, 1, -gz)
    }
    return puddle
  }

  update(dt: number): void {
    this.wet.update(dt, this.cfg.wetStay, this.cfg.wetFade)
  }
}
