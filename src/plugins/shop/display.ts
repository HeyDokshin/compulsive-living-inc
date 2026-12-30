/**
 * The goods on show in Тоша's shop: each on a stand of its own with a little slate with the price — packets of
 * seeds with a picture, rolls of wallpaper, boards with a piece of the floor, things cut to the counter's size.
 * Stands are one draw, so are all the slates and pictures (one canvas).
 */
import type { Finish, PluginApi, RegistryView } from '@sdk'
import { fit, ruleFor, type ShowDef } from './showing'

type Three = PluginApi['render']['three']
type Obj = InstanceType<Three['Object3D']>
type Good = { id: string; price: number; finish?: Finish }
/** Where it stands (world), which way it looks (radians). */
export interface Stand {
  x: number
  y: number
  z: number
  face: number
}

/** The canvas: a cell a good, its slate above, its packet below (px). */
const COLS = 8
const CELL = [128, 256] as const
const TAG_PX = 76
/** Slate and packet in blocks; where they stand from the good's middle. */
const TAG = { w: 0.25, h: 0.148, x: -0.2, z: 0.27, lean: -0.35 }
const PACKET = { w: 0.28, h: 0.394, y: 0.02, z: 0.06, lean: -0.14 }
const INK = { slate: '#2c322f', frame: '#8a5a34', chalk: '#f3efe2', paper: '#f4ead2', band: '#6f9a52', line: '#c9b78f' }
const ROLL = { r: 0.045, over: 0.03, seg: 12 }

export class Display {
  private readonly group: Obj
  private readonly canvas = document.createElement('canvas')
  private stands: Obj | null = null
  private readonly own: Array<{ dispose(): void }> = []
  /** Bumped each time it is rebuilt: what comes in late for an old one is dropped. */
  private round = 0
  private readonly middle

  constructor(
    private readonly api: PluginApi,
    private readonly rules: RegistryView<ShowDef>,
  ) {
    this.group = new api.render.three.Group()
    this.middle = new api.render.three.Vector3()
  }

  get object(): Obj {
    return this.group
  }

  clear(): void {
    this.round++
    ;(this.stands?.userData.dispose as (() => void) | undefined)?.()
    this.stands = null
    this.group.clear()
    for (const o of this.own) o.dispose()
    this.own.length = 0
  }

  async show(goods: ReadonlyArray<{ good: Good; at: Stand }>): Promise<void> {
    this.clear()
    const round = this.round
    const { api } = this
    const items = api.registry('items')
    const rules = [...this.rules.all()].sort((a, b) => a.order - b.order)
    const sizes = await Promise.all(
      goods.map(async ({ good }) => {
        const model = items.get(good.id)?.model
        const info = model ? await api.render.models.info(model) : null
        if (!info) return null
        const { size, pivot, scale } = info
        return {
          size: [size[0] * scale, size[1] * scale, size[2] * scale] as const,
          // from the point it is drawn by to the middle of it
          off: [(size[0] / 2 - pivot[0]) * scale, (size[2] / 2 - pivot[2]) * scale] as const,
        }
      }),
    )
    if (round !== this.round) return
    const sheet = new Sheet()
    const ink = this.drawing(goods.length)
    const stands: Parameters<PluginApi['render']['models']['still']>[0][number][] = []
    goods.forEach(({ good, at }, i) => {
      const def = items.get(good.id)
      const box = sizes[i]
      const size = box?.size ?? null
      const rule = ruleFor(rules, def?.tags ?? [], size)
      if (!rule) return
      const cell = [(i % COLS) * CELL[0], Math.floor(i / COLS) * CELL[1]] as const
      ink.tag(cell, good.price)
      sheet.quad(at, TAG.x, 0, TAG.z, TAG.w, TAG.h, TAG.lean, uv(cell, 0, TAG_PX, this.canvas))
      if (rule.stand) stands.push({ model: rule.stand, x: at.x, y: at.y, z: at.z, rotY: at.face })
      const holder = new api.render.three.Group()
      holder.position.set(at.x, at.y, at.z)
      holder.rotation.y = at.face
      this.group.add(holder)
      if (rule.as === 'packets') {
        stands.push({ model: 'shop:show_packets', x: at.x, y: at.y, z: at.z, rotY: at.face })
        sheet.quad(at, 0, PACKET.y, PACKET.z, PACKET.w, PACKET.h, PACKET.lean, uv(cell, TAG_PX, CELL[1], this.canvas))
        void ink.packet(cell, def?.pictures ?? good.id, () => round === this.round)
        return
      }
      const lean = (rule.lean * Math.PI) / 180
      if (rule.as === 'thing') {
        if (!def?.model || !box) return
        const { scale, lift } = fit(box.size, lean, rule.size, rule.most)
        const thing = api.render.models.voxel(def.model, { palette: def.palette, finish: good.finish })
        thing.rotation.order = 'YXZ'
        thing.rotation.set(lean, (rule.turn * Math.PI) / 180, 0)
        thing.scale.setScalar(scale)
        // by the middle of its bottom, wherever its own pivot is
        this.middle.set(box.off[0] * scale, 0, box.off[1] * scale).applyEuler(thing.rotation)
        thing.position.set(-this.middle.x, rule.top + lift - this.middle.y, rule.out - this.middle.z)
        holder.add(thing)
        return
      }
      const sample = this.sample(good.id, rule)
      if (!sample) return
      sample.rotation.x = lean
      sample.position.set(0, rule.top, rule.out)
      holder.add(sample)
    })
    const { three: T } = api.render
    const geo = sheet.build(T)
    const material = api.render.stylize(new T.MeshLambertMaterial({ map: ink.texture, side: T.DoubleSide }))
    const mesh = new T.Mesh(geo, material)
    mesh.receiveShadow = true
    this.own.push(geo, material, ink.texture)
    this.group.add(mesh)
    this.stands = api.render.models.still(stands)
    this.group.add(this.stands)
  }

  /** A sheet of wallpaper hanging from its roll, or a board with the floor on it: standing on y = 0, facing +z. */
  private sample(id: string, rule: ShowDef): Obj | null {
    const { api } = this
    const T = api.render.three
    // (the items are there only with the plugin they come from)
    const path = !!api.registry('items').get(id)?.tags?.includes('landscaping:paths')
    const look = api.registry(path ? 'landscaping:paths' : 'house:finishes').get(id)?.look
    if (!look) return null
    const [w, h, d] = rule.size
    const out = new T.Group()
    const material = api.render.stylize(new T.MeshLambertMaterial({ map: api.render.material(look.material), color: look.color, side: T.DoubleSide }))
    this.own.push(material)
    const add = (
      geo: InstanceType<Three['PlaneGeometry' | 'BoxGeometry' | 'CylinderGeometry']>,
      x: number,
      y: number,
      z: number,
      mat: typeof material = material,
    ) => {
      const uvs = geo.getAttribute('uv')
      for (let i = 0; i < uvs.count; i++) uvs.setXY(i, uvs.getX(i) * w * rule.pattern, uvs.getY(i) * h * rule.pattern)
      this.own.push(geo)
      const m = new T.Mesh(geo, mat)
      m.position.set(x, y, z)
      m.castShadow = m.receiveShadow = true
      out.add(m)
      return m
    }
    if (rule.as === 'board') {
      add(new T.BoxGeometry(w, h, d), 0, h / 2, 0)
      return out
    }
    add(new T.PlaneGeometry(w, h), 0, h / 2, 0)
    add(new T.CylinderGeometry(ROLL.r, ROLL.r, w, ROLL.seg), 0, h, -ROLL.r * 0.9).rotation.z = Math.PI / 2
    const stick = api.render.stylize(new T.MeshLambertMaterial({ color: INK.frame }))
    this.own.push(stick)
    add(new T.CylinderGeometry(ROLL.r * 0.4, ROLL.r * 0.4, w + ROLL.over * 2, 8), 0, h, -ROLL.r * 0.9, stick).rotation.z = Math.PI / 2
    return out
  }

  /** The canvas the slates and packets are drawn on. */
  private drawing(count: number) {
    const { api, canvas } = this
    const T = api.render.three
    canvas.width = COLS * CELL[0]
    canvas.height = Math.max(1, Math.ceil(count / COLS)) * CELL[1]
    const g = canvas.getContext('2d')!
    const texture = new T.CanvasTexture(canvas)
    texture.colorSpace = T.SRGBColorSpace
    texture.anisotropy = 4
    const font = getComputedStyle(document.body).fontFamily || 'sans-serif'
    return {
      texture,
      tag: ([x, y]: readonly [number, number], price: number) => {
        g.fillStyle = INK.frame
        g.fillRect(x, y, CELL[0], TAG_PX)
        g.fillStyle = INK.slate
        g.fillRect(x + 7, y + 7, CELL[0] - 14, TAG_PX - 14)
        g.fillStyle = INK.chalk
        g.font = `700 44px ${font}`
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillText(String(price), x + CELL[0] / 2, y + TAG_PX / 2 + 2, CELL[0] - 22)
      },
      packet: async ([x, y]: readonly [number, number], id: string, wanted: () => boolean) => {
        const h = CELL[1] - TAG_PX
        const top = y + TAG_PX
        g.fillStyle = INK.paper
        g.fillRect(x, top, CELL[0], h)
        g.fillStyle = INK.band
        g.fillRect(x, top, CELL[0], 30)
        g.strokeStyle = INK.line
        g.lineWidth = 4
        g.strokeRect(x + 8, top + 38, CELL[0] - 16, h - 46)
        const img = new Image()
        img.src = await api.ui.itemIcon(id)
        await img.decode()
        if (!wanted()) return
        g.drawImage(img, x + 10, top + 34, CELL[0] - 20, CELL[0] - 20)
        texture.needsUpdate = true
      },
    }
  }
}

/** A piece of the canvas: u0, v0 (bottom), u1, v1 (top). */
const uv = ([x, y]: readonly [number, number], from: number, to: number, c: HTMLCanvasElement) =>
  [x / c.width, 1 - (y + to) / c.height, (x + CELL[0]) / c.width, 1 - (y + from) / c.height] as const

/** Upright rectangles in one geometry. */
class Sheet {
  private readonly pos: number[] = []
  private readonly nor: number[] = []
  private readonly uvs: number[] = []
  private readonly idx: number[] = []

  /** Its bottom's middle at (x, y, z) from the stand, leaning back by `lean` radians (negative). */
  quad(at: Stand, x: number, y: number, z: number, w: number, h: number, lean: number, [u0, v0, u1, v1]: readonly [number, number, number, number]): void {
    const c = Math.cos(at.face)
    const s = Math.sin(at.face)
    const n = this.pos.length / 3
    for (const [a, b, u, v] of [
      [-0.5, 0, u0, v0],
      [0.5, 0, u1, v0],
      [0.5, 1, u1, v1],
      [-0.5, 1, u0, v1],
    ] as const) {
      const lx = x + a * w
      const lz = z + b * h * Math.sin(lean)
      this.pos.push(at.x + lx * c + lz * s, at.y + y + b * h * Math.cos(lean), at.z - lx * s + lz * c)
      const nz = Math.cos(lean)
      this.nor.push(nz * s, -Math.sin(lean), nz * c)
      this.uvs.push(u, v)
    }
    this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }

  build(T: Three) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uvs, 2))
    g.setIndex(this.idx)
    return g
  }
}
