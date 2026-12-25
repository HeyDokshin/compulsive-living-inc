/** What the weather draws: crowns of water where drops land, wisps of mist, and a field of rain streaks or snow flakes. */
import { type PluginApi } from '@sdk'

type Three = PluginApi['render']['three']

/** Little crowns of water where drops hit the ground: one draw, each reused when it is over. */
export class Crowns {
  private readonly mesh: InstanceType<Three['InstancedMesh']>
  private readonly born: InstanceType<Three['InstancedBufferAttribute']>
  private readonly m: InstanceType<Three['Matrix4']>
  private readonly now = { value: 0 }
  private next = 0
  private owed = 0
  /** When the last one was born. */
  private last = -9

  constructor(private api: PluginApi) {
    const T = api.render.three
    this.m = new T.Matrix4()
    // droplets thrown out in a ring, each a tiny leaf of water, round below and drawn out above; `out` says which way it flies
    const pos: number[] = []
    const out: number[] = []
    for (let i = 0; i < CROWN_DROPS; i++) {
      const a = (i / CROWN_DROPS) * Math.PI * 2
      for (const [x, y] of DROPLET) {
        pos.push(-Math.sin(a) * x, y, Math.cos(a) * x)
        out.push(Math.cos(a), Math.sin(a))
      }
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setAttribute('out2', new T.Float32BufferAttribute(out, 2))
    this.born = new T.InstancedBufferAttribute(new Float32Array(CROWNS).fill(-9), 1)
    this.born.setUsage(T.DynamicDrawUsage)
    geo.setAttribute('born', this.born)
    const mat = new T.MeshBasicMaterial({ color: '#dce9f2', transparent: true, opacity: 0.42, depthWrite: false, side: T.DoubleSide })
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uNow = this.now
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 out2;\nattribute float born;\nuniform float uNow;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        float life = (uNow - born) / ${CROWN_LIFE.toFixed(2)};
        // (grown from nothing in a ring already open: seven full drops in one spot would be a white tent)
        transformed *= life < 1.0 ? smoothstep(0.0, 0.25, life) * (1.0 - life * life) : 0.0;
        transformed.xz += out2 * (0.03 + 0.12 * life) * step(life, 1.0);
        transformed.y += 0.42 * life * (1.0 - life) * step(life, 1.0);`,
        )
    }
    mat.customProgramCacheKey = () => 'rain-crowns'
    this.mesh = api.render.add(new T.InstancedMesh(geo, api.render.stylize(mat), CROWNS))
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    api.onDispose(() => {
      geo.dispose()
      mat.dispose()
    })
  }

  /** One where a drop hits the ground at (x, z), if it is ground. */
  at(x: number, z: number): void {
    const w = this.api.world
    // (not into open water: it draws its own rings)
    const y = w.surfaceY(x, z)
    if (y <= 0 || w.blockerAt(Math.floor(x), Math.floor(z)) || w.getBlock(Math.floor(x), y, Math.floor(z)) !== w.AIR) return
    const i = this.next
    this.next = (i + 1) % CROWNS
    this.mesh.setMatrixAt(i, this.m.makeTranslation(x, y + this.api.render.ground.lift(x, z), z))
    this.born.setX(i, this.now.value)
    this.last = this.now.value
    this.mesh.visible = true
    this.mesh.instanceMatrix.needsUpdate = true
    this.born.needsUpdate = true
  }

  /** `rate` of them a second, within `r` of `c`. */
  update(dt: number, rate: number, c: { x: number; z: number }, r: number): void {
    this.now.value += dt
    if (rate <= 1) {
      // (its last ones, and the crowns' own drops, play out)
      this.mesh.visible = this.now.value - this.last < CROWN_LIFE
      return
    }
    this.mesh.visible = true
    this.owed = Math.min(CROWNS, this.owed + rate * dt)
    for (; this.owed >= 1; this.owed--) this.at(c.x + (Math.random() * 2 - 1) * r, c.z + (Math.random() * 2 - 1) * r)
  }
}
export const CROWNS = 160
export const CROWN_DROPS = 7
/** A droplet as two triangles (blocks: across, up). */
const DROPLET = [
  [-0.0085, 0.009],
  [0, 0],
  [0.0085, 0.009],
  [-0.0085, 0.009],
  [0.0085, 0.009],
  [0, 0.034],
] as const
export const CROWN_LIFE = 0.34

/** Soft white wisps drifting low over the ground around the camera. */
export class Mist {
  private wisps: Array<{ sprite: InstanceType<Three['Sprite']>; x: number; z: number; y: number; phase: number }> = []
  private time = 0

  constructor(api: PluginApi) {
    const T = api.render.three
    const c = document.createElement('canvas')
    c.width = 128
    c.height = 64
    const g = c.getContext('2d')!
    const grad = g.createRadialGradient(64, 32, 0, 64, 32, 62)
    grad.addColorStop(0, 'rgba(255,255,255,0.5)')
    grad.addColorStop(0.5, 'rgba(255,255,255,0.34)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.setTransform(1, 0, 0, 0.5, 0, 16)
    g.fillStyle = grad
    g.fillRect(0, -64, 128, 192)
    const tex = new T.CanvasTexture(c)
    api.onDispose(() => tex.dispose())
    for (let i = 0; i < COUNT; i++) {
      const sprite = api.render.add(new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, opacity: 0 })))
      sprite.scale.set(11 + Math.random() * 6, 4.5 + Math.random() * 2, 1)
      sprite.renderOrder = 20
      sprite.visible = false
      this.wisps.push({
        sprite,
        x: (((i % COLUMNS) + Math.random()) / COLUMNS) * REACH * 2 - REACH,
        z: ((Math.floor(i / COLUMNS) + Math.random()) / (COUNT / COLUMNS)) * REACH * 2 - REACH,
        y: Math.random() * 2,
        phase: Math.random() * 6,
      })
    }
  }

  update(dt: number, opacity: number, c: { x: number; y: number; z: number }, speed: number): void {
    this.time += dt
    for (const w of this.wisps) {
      w.sprite.visible = opacity > 0.004
      if (!w.sprite.visible) continue
      // positions are kept around the camera: what leaves on one side comes back on the other
      w.x = wrap(w.x + speed * dt, c.x)
      w.z = wrap(w.z + speed * 0.35 * dt, c.z)
      const away = Math.max(Math.abs(w.x - c.x), Math.abs(w.z - c.z)) / REACH
      const edge = Math.max(0, 1 - away)
      // none over the player
      const clear = Math.min(1, Math.max(0, (away - CLEAR) / CLEAR))
      w.sprite.material.opacity = opacity * clear * Math.min(1, edge * 3) * (0.75 + 0.25 * Math.sin(this.time * 0.4 + w.phase))
      w.sprite.position.set(w.x, c.y + w.y, w.z)
    }
  }
}
export const COUNT = 30
export const REACH = 16
/** Wisps thin out this near the middle (a share of the reach), and are full twice as far. */
export const CLEAR = 0.12
/** They are strewn evenly, one to a cell of so many columns. */
export const COLUMNS = 6
export const wrap = (v: number, around: number) => around + ((((v - around + REACH) % (REACH * 2)) + REACH * 2) % (REACH * 2)) - REACH

/** Drops nearer to the eye than this (blocks) are drawn no bigger. */
export const NEAR_DROPS = 11

export class Field {
  private mesh: InstanceType<Three['InstancedMesh']>
  private pos: Float32Array
  private phase: Float32Array
  private material: InstanceType<Three['MeshBasicMaterial']>
  private m: InstanceType<Three['Matrix4']>
  private streak: InstanceType<Three['Matrix4']>
  private time = 0

  constructor(
    api: PluginApi,
    geo: NonNullable<ConstructorParameters<Three['InstancedMesh']>[0]>,
    color: string,
    opacity: number,
    private max: number,
    private varyScale = false,
  ) {
    const T = api.render.three
    const basic = new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
    // close to the eye a drop stays as thin as the others: no thick bars across the picture
    basic.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed *= clamp(-(modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).z / ${NEAR_DROPS.toFixed(1)}, 0.0, 1.0);`,
      )
    }
    basic.customProgramCacheKey = () => 'falling'
    this.material = api.render.stylize(basic)
    this.mesh = api.render.add(new T.InstancedMesh(geo, this.material, max))
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.pos = new Float32Array(max * 3).fill(NaN)
    this.phase = new Float32Array(max).map(() => Math.random() * Math.PI * 2)
    this.m = new T.Matrix4()
    this.streak = new T.Matrix4()
  }

  private small = 1
  private large = 1

  /** The smallest and the largest (blocks across). */
  sizes(small: number, large: number): void {
    this.small = small
    this.large = large
  }

  /** How thick and long each is, and how opaque. */
  shape(width: number, length: number, opacity: number): void {
    this.streak.makeScale(width, length, width)
    this.material.opacity = opacity
  }

  update(dt: number, count: number, c: { x: number; y: number; z: number }, r: number, motion: { fall: number; drift: number; sway: number }): void {
    this.time += dt
    const n = Math.min(this.max, count)
    this.mesh.count = n
    this.mesh.visible = n > 0
    if (!n) return
    // streaks lean the way they fall
    if (!this.varyScale) this.m.makeRotationZ(Math.atan2(motion.drift, motion.fall)).multiply(this.streak)
    const top = c.y + (this.varyScale ? 14 : 10)
    const bottom = c.y - 3
    for (let i = 0; i < n; i++) {
      const o = i * 3
      let x = this.pos[o]!
      let y = this.pos[o + 1]!
      let z = this.pos[o + 2]!
      // (re)spawn: new particles start anywhere in the column, recycled ones at the top
      const away = Math.abs(x - c.x) > r || Math.abs(z - c.z) > r
      if (Number.isNaN(x) || y < bottom || away) {
        x = c.x + (Math.random() * 2 - 1) * r
        z = c.z + (Math.random() * 2 - 1) * r
        y = Number.isNaN(this.pos[o]!) || away ? bottom + Math.random() * (top - bottom) : top
      }
      y -= motion.fall * dt
      x += motion.drift * dt + Math.sin(this.time * 1.3 + this.phase[i]!) * motion.sway * dt
      this.pos[o] = x
      this.pos[o + 1] = y
      this.pos[o + 2] = z
      if (this.varyScale) {
        const k = 0.5 + 0.5 * Math.sin(this.phase[i]! * 3.7)
        const s = this.small + (this.large - this.small) * k * k * k
        this.m.makeScale(s, s, s)
        this.m.setPosition(x, y, z)
      } else {
        this.m.setPosition(x, y, z)
      }
      this.mesh.setMatrixAt(i, this.m)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }
}
