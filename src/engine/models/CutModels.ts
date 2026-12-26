/** Models whose pieces turn apart (`cut`, `mesh.shutters`), drawn as the rest, each piece about its hinge and the hollows behind them. */
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, BufferAttribute, Color, type Material, type Object3D } from 'three'
import { closeRim, cutPieces, hollow, reveal, thicken, type Cut, type Hollow, type Piece, type PieceMesh } from './cutPieces'
import type { ModelDef } from './defs'
import { findShutters, SHUTTER_CORNERS, SHUTTER_POINTS, swingShutter, type Shutter } from './shutterSwing'

/** The piece that is all of a building's shutters. */
export const SHUTTERS = 'shutters'
/** How dark the far corners of a hollow are, and the near ones. */
const DEEP = 0.72
const NEAR = 0.95
/** How thick a door's leaf is (voxels). */
const LEAF = 0.5

interface CutBuild {
  rest: BufferGeometry
  pieces: Array<{ name: string; geo: BufferGeometry; hinge: [number, number, number]; inside: BufferGeometry | null; hole: BufferGeometry | null }>
  shutters: Shutter[]
}

export class CutModels {
  private readonly built = new Map<string, CutBuild>()
  /** Which of these pieces a model has. */
  has(def: ModelDef | undefined, part: string): boolean {
    return part === SHUTTERS ? def?.mesh?.shutters === true : def?.cut?.[part] !== undefined
  }

  /**
   * `whole` with these pieces of it apart; `inner`: what the hollows are drawn with. Its geometry is shared but for the
   * shutters', which `userData.dispose` frees.
   */
  apart(def: ModelDef, whole: Object3D, parts: readonly string[], inner: Material): Object3D {
    const own = parts.filter((p) => this.has(def, p)).sort()
    if (!own.length || !(whole instanceof Mesh)) return whole
    const { geometry: geo, material } = whole as Mesh<BufferGeometry, Material>
    const name = `${geo.uuid}|${own.join()}`
    let build = this.built.get(name)
    if (!build) this.built.set(name, (build = this.build(def, geo, own)))
    const group = new Group()
    const mesh = (g: BufferGeometry, m: Material) => {
      const part = new Mesh(g, m)
      part.castShadow = m === material
      part.receiveShadow = true
      // (no snow or rain in a hollow)
      if (m === inner) part.userData.dry = true
      return part
    }
    group.add(mesh(build.rest, material))
    for (const p of build.pieces) {
      const turns = mesh(p.geo, material)
      turns.name = p.name
      turns.position.set(...p.hinge)
      if (p.inside) turns.add(mesh(p.inside, inner))
      group.add(turns)
      if (p.hole) group.add(mesh(p.hole, inner))
    }
    if (build.shutters.length) group.add(this.shutters(geo, build.shutters, mesh, group, material))
    return group
  }

  clear(): void {
    for (const b of this.built.values()) {
      b.rest.dispose()
      for (const p of b.pieces) for (const g of [p.geo, p.inside, p.hole]) g?.dispose()
    }
    this.built.clear()
  }

  private build(def: ModelDef, geo: BufferGeometry, parts: readonly string[]): CutBuild {
    const shutters = parts.includes(SHUTTERS) ? findShutters(geo.getAttribute('position').array, geo.index!.array) : []
    let mesh: PieceMesh = { index: geo.index!.array.slice(0, geo.index!.count - shutters.length * SHUTTER_CORNERS), attributes: {} }
    for (const [name, a] of Object.entries(geo.attributes)) mesh.attributes[name] = { array: a.array, size: a.itemSize }
    const pieces: CutBuild['pieces'] = []
    for (const name of parts) {
      const cut = def.cut?.[name]
      if (!cut) continue
      const { piece, rest, pieceSawn, restSawn } = cutPieces(mesh, cut)
      // (a second leaf opens onto the hollow of the first)
      const hole = cut.hole ?? Object.values(def.cut!).find((c) => c.hole)?.hole
      const mouth = hole?.mouth ?? cut.outline
      const back = cut.hole
        ? hollow(mouth, cut.level, cut.from, cut.hole.deep, -1, cut.hole.sill)
        : { position: [], normal: [], index: [], deep: [], floor: [] }
      if (cut.level) {
        closeRim(rest, restSawn.end, mouth, true)
        closeRim(piece, pieceSawn.end, mouth, false)
      } else {
        thicken(piece, pieceSawn.sides, LEAF)
        if (hole) reveal(back, rest, restSawn.sides, mouth, cut.from)
      }
      pieces.push({
        name,
        geo: this.geometry(piece, geo, cut.hinge),
        hinge: cut.hinge,
        inside: cut.hollow && hole ? this.room(hollow(mouth, cut.level, cut.from, cut.hollow, 1), hole, cut.hinge) : null,
        hole: hole ? this.room(back, hole) : null,
      })
      mesh = rest
    }
    return { rest: this.geometry(mesh as Piece, geo), pieces, shutters }
  }

  /** The numbers as geometry with the attributes of the one they came from; drawn about `hinge`. */
  private geometry(piece: PieceMesh, like: BufferGeometry, hinge?: readonly [number, number, number]): BufferGeometry {
    const out = new BufferGeometry()
    for (const [name, { array, size }] of Object.entries(piece.attributes)) {
      const was = like.getAttribute(name) as BufferAttribute
      const Numbers = was.array.constructor as Float32ArrayConstructor
      out.setAttribute(name, new BufferAttribute(new Numbers(array), size, was.normalized))
    }
    out.setIndex(Array.from(piece.index))
    if (hinge) out.translate(-hinge[0], -hinge[1], -hinge[2])
    out.userData = { ...like.userData, shared: true }
    out.computeBoundingSphere()
    return out
  }

  private room(h: Hollow, look: NonNullable<Cut['hole']>, hinge: readonly [number, number, number] = [0, 0, 0]): BufferGeometry {
    const out = new BufferGeometry()
    const [wall, floor] = [new Color(look.wall), new Color(look.floor)]
    const color = h.deep.flatMap((d, i) => {
      const c = h.floor[i] ? floor : wall
      const k = NEAR + (DEEP - NEAR) * d
      return [c.r * k, c.g * k, c.b * k]
    })
    out.setAttribute('position', new Float32BufferAttribute(h.position, 3))
    out.setAttribute('normal', new Float32BufferAttribute(h.normal, 3))
    out.setAttribute('color', new Float32BufferAttribute(color, 3))
    // (it is lit from deep inside)
    out.setAttribute('glow', new Float32BufferAttribute(h.deep.map((d) => look.glow * d), 1)) // prettier-ignore
    out.setIndex(h.index)
    out.translate(-hinge[0], -hinge[1], -hinge[2])
    out.userData.shared = true
    out.computeBoundingSphere()
    return out
  }

  /** All the shutters as one thing, whose points are moved as they swing (`userData.turned`). */
  private shutters(geo: BufferGeometry, all: readonly Shutter[], mesh: (g: BufferGeometry, m: Material) => Mesh, group: Group, material: Material): Mesh {
    const from = { position: geo.getAttribute('position').array, normal: geo.getAttribute('normal').array, uv: geo.getAttribute('uv').array }
    const count = all.length * SHUTTER_POINTS
    const into = { position: new Float32Array(count * 3), normal: new Float32Array(count * 3), uv: new Float32Array(count * 2) }
    const own = new BufferGeometry()
    const corners: number[] = []
    const end = geo.index!.count - all.length * SHUTTER_CORNERS
    all.forEach((s, k) => into.uv.set(from.uv.slice(s.first * 2, (s.first + SHUTTER_POINTS) * 2), k * SHUTTER_POINTS * 2))
    const at = new Map(all.map((s, k) => [s.first, k * SHUTTER_POINTS]))
    for (let i = end; i < geo.index!.count; i++) {
      const point = geo.index!.getX(i)
      for (const [first, k] of at) if (point >= first && point < first + SHUTTER_POINTS) corners.push(k + point - first)
    }
    const position = new BufferAttribute(into.position, 3)
    const normal = new BufferAttribute(into.normal, 3)
    own.setAttribute('position', position)
    own.setAttribute('normal', normal)
    own.setAttribute('uv', new Float32BufferAttribute(into.uv, 2))
    own.setIndex(corners)
    const part = mesh(own, material)
    part.name = SHUTTERS
    let now = NaN
    part.userData.turned = (angle: number) => {
      if (angle === now) return
      now = angle
      all.forEach((s, k) => swingShutter(s, angle, from, into, k * SHUTTER_POINTS))
      position.needsUpdate = normal.needsUpdate = true
    }
    part.userData.turned(0)
    own.computeBoundingSphere()
    group.userData.dispose = () => own.dispose()
    return part
  }
}
