/** The cell the player acts on: the one in front, or the one under the pointer. Told of when it changes, and marked. */
import type { Cell, Entity, PluginApi } from '@sdk'

type Three = PluginApi['render']['three']
type Camera = PluginApi['render']['camera']['camera']

/** The part of the player's settings the cursor goes by. */
interface CursorLook {
  cursor: boolean
  cursorColor: string
  targetHold: number
  markerMaxRise: number
}

/** Smaller changes than these leave the pointer on the same spot: the pointer (pixels), the camera's place (blocks), its turn, its lens. */
const STILL = [0.01, 0.01, 0.005, 0.005, 0.005, 0.0002, 0.0002, 0.0002, 0.0002, 0.005, 0.005]

/**
 * Has the ray under the pointer moved since something was last looked for on it: the pointer, or the camera any way
 * it can (its place, a turn, a look up or down, the zoom easing)? Finding what the ray meets is cheap, but not free.
 */
export class RayWatch {
  private readonly now = new Float64Array(STILL.length)
  private readonly last = new Float64Array(STILL.length).fill(NaN)

  /** Asked again, it says yes: what lies there may be something else by now. */
  forget(): void {
    this.last.fill(NaN)
  }

  moved(x: number, y: number, { position: at, quaternion: q, projectionMatrix }: Camera): boolean {
    const { now, last } = this
    now[0] = x
    now[1] = y
    now[2] = at.x
    now[3] = at.y
    now[4] = at.z
    now[5] = q.x
    now[6] = q.y
    now[7] = q.z
    now[8] = q.w
    now[9] = projectionMatrix.elements[0]!
    now[10] = projectionMatrix.elements[5]!
    for (let i = 0; i < now.length; i++) {
      if (Math.abs(now[i]! - last[i]!) <= STILL[i]!) continue // (never true of what was forgotten)
      last.set(now)
      return true
    }
    return false
  }
}

/** Rounded-square marker on the cell in front of the player (the cell "use" acts on). */
export class Cursor {
  private mesh: InstanceType<Three['Mesh']>
  /** The cell last told of, its top and what lies there. */
  private told = { x: NaN, top: NaN, z: NaN, block: '' }
  private color = ''
  private pos = { x: 0, y: 0, z: 0 }
  private time = 0
  /** The marked cell is a wall's top (the marker fades out). */
  private high = false
  /** Cell (column) in front of the player — what the use key acts on. */
  front = { x: 0, z: 0 }
  /** Cell the marker shows (front, or the mouse-hovered / clicked one). */
  cell = { x: 0, z: 0 }

  constructor(
    private api: PluginApi,
    private cfg: CursorLook,
  ) {
    const T = api.render.three
    const tex = new T.CanvasTexture(cursorCanvas())
    tex.colorSpace = T.SRGBColorSpace
    const mat = api.render.stylize(new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, color: cfg.cursorColor }))
    this.mesh = api.render.add(new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat))
    this.mesh.renderOrder = 2
  }

  /** `quiet`: the cell is resolved (the target) but no marker is drawn (playing with the mouse). */
  update(e: Entity, dt: number, pointed: Cell | null = null, quiet = false): void {
    this.time += dt
    const t = e.transform
    const view = e.view
    // the cell in front (what E does) is resolved whether or not its marker is drawn
    const ready = !this.api.ui.modalOpen.value && !!t && !!view
    // the marker fades out and in instead of blinking
    const mat = this.mesh.material as InstanceType<Three['MeshBasicMaterial']>
    const goal = ready && this.cfg.cursor && !quiet && !this.high ? 1 : 0
    mat.opacity += (goal - mat.opacity) * Math.min(1, dt * 12)
    this.mesh.visible = mat.opacity > 0.01
    if (!ready) return
    if (this.color !== this.cfg.cursorColor) mat.color.set((this.color = this.cfg.cursorColor))
    // The cell one step ahead in the facing direction.
    const fx = Math.sin(t.rotY)
    const fz = Math.cos(t.rotY)
    let ax = view.position.x + fx * 0.85
    let az = view.position.z + fz * 0.85
    let cx = Math.floor(ax)
    let cz = Math.floor(az)
    const ownX = Math.floor(view.position.x)
    const ownZ = Math.floor(view.position.z)
    if (cx === ownX && cz === ownZ) {
      ax = view.position.x + fx * 1.3
      az = view.position.z + fz * 1.3
      cx = Math.floor(ax)
      cz = Math.floor(az)
    }
    // keep the cell in front while the spot ahead is still near it (walking along a row doesn't flicker)
    const hold = this.cfg.targetHold
    const pf = this.front
    if (
      (cx !== pf.x || cz !== pf.z) &&
      (pf.x !== ownX || pf.z !== ownZ) &&
      ax > pf.x - hold &&
      ax < pf.x + 1 + hold &&
      az > pf.z - hold &&
      az < pf.z + 1 + hold &&
      Math.abs(pf.x - ownX) <= 1 &&
      Math.abs(pf.z - ownZ) <= 1
    ) {
      cx = pf.x
      cz = pf.z
    }
    this.front.x = cx
    this.front.z = cz
    if (pointed) {
      cx = pointed.x
      cz = pointed.z
    }
    this.cell.x = cx
    this.cell.z = cz
    const top = this.api.world.topAt(cx, cz)
    // a wall in front (its top far above the feet): no marker floating up there
    this.high = top > t.y + this.cfg.markerMaxRise
    const k = Math.min(1, dt * 18)
    this.pos.x += (cx + 0.5 - this.pos.x) * k
    this.pos.z += (cz + 0.5 - this.pos.z) * k
    // on the snow, not under it: the highest of the drawn ground at the cell's middle and corners
    const lift = this.api.render.ground.lift
    const snow = Math.max(
      lift(cx + 0.5, cz + 0.5),
      lift(cx + 0.05, cz + 0.05),
      lift(cx + 0.95, cz + 0.05),
      lift(cx + 0.05, cz + 0.95),
      lift(cx + 0.95, cz + 0.95),
    )
    this.pos.y += (top + 0.03 + snow - this.pos.y) * k
    this.mesh.position.set(this.pos.x, this.pos.y, this.pos.z)
    this.mesh.scale.setScalar(1 + Math.sin(this.time * 4) * 0.035)

    const told = this.told
    const block = top > 0 ? this.api.world.getBlock(cx, top - 1, cz) : this.api.world.AIR
    if (cx === told.x && top === told.top && cz === told.z && block === told.block) return
    told.x = cx
    told.top = top
    told.z = cz
    told.block = block
    this.api.events.emit('player:target', { x: cx, y: top - 1, z: cz, block })
  }
}

function cursorCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const r = 14
  const m = 5
  g.lineWidth = 5
  g.strokeStyle = 'rgba(255,255,255,0.95)'
  g.fillStyle = 'rgba(255,255,255,0.18)'
  g.beginPath()
  g.roundRect(m, m, 64 - m * 2, 64 - m * 2, r)
  g.fill()
  g.stroke()
  return c
}
