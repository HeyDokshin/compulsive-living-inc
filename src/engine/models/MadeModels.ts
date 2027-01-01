/** Made things (models/made.ts) as geometry: one a finish, the parts that turn apart or all of it as it stands. */
import { BufferAttribute, BufferGeometry, Float32BufferAttribute, Group, Mesh, type Material } from 'three'
import type { Finish } from '../items/finish'
import { setHardSurfaceAttributes } from '../render/hardSurface'
import { LOD_MIN_TRIANGLES } from '../render/lod'
import type { ModelDef } from './defs'
import type { FaceAtlas } from './FaceAtlas'
import { boundsOf, buildMade, facesOf, finishOf, type Made, type MadeFinish, type MadeGroup } from './made'
import type { ModelGeometries } from './ModelGeometries'
import { setGlow, toGeometry } from './modelGeometry'
import type { ModelMaterials } from './ModelMaterials'
import type { CharacterLook, Pattern } from './modelTypes'
import type { ModelBuild } from './thingMesh'
import type { VoxelModel } from './voxelModel'

/** How coarse the copy seen from far away is, and everything on quick graphics (see `MadeBuild.fine`). */
const FAR = 0.45
const QUICK = 0.6

/**
 * Looks with other pictures than the model's own that are kept; a notice board has new ones each day. Enough for all that may
 * stand about at once, each counted near, far apart (a large one) and by itself (in a hand, in the bag): the photos of 23
 * neighbours 46, the board 3, the signs of four projects 12; and some neighbours of mods.
 * (The pictures in the rooms of the museum and the office pass through here too, but are merged into shapes of the room's own.)
 */
const CHANGED = 72

const RAD = Math.PI / 180
/** What takes no dye. */
const SHINY = new Set<MadeFinish>(['metal', 'glass'])

/** A pattern is painted on glaze as on enamel, which shines nearly as much: glaze is drawn by a material without pictures. */
const patterned = (made: Made): Made => ({
  ...made,
  of: Object.fromEntries(Object.entries(made.of).map(([key, of]) => [key, finishOf(of) === 'glaze' ? 'enamel' : of])),
})

export interface MadeLook {
  palette?: Record<string, string>
  pattern?: Pattern
  finish?: Finish
}
/** One draw of a made thing. */
export interface MadePiece {
  key: string
  part: string
  finish: MadeFinish
  geo: BufferGeometry
  material: Material
}

/** A made thing's size: the box round it and where its foot is in that; it has no voxels. */
export function madeModel(def: ModelDef): VoxelModel {
  const chars = Object.keys(def.palette)
  const lost = Object.keys(def.made!.of).filter((c) => !chars.includes(c))
  if (lost.length) throw new Error(`no colour in \`palette\` for "${lost.join('", "')}"`)
  const { min, max } = boundsOf(buildMade(def.made!, { chars, fine: QUICK }))
  if (!Number.isFinite(min[0])) throw new Error('`made` has no shapes')
  return { size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]], min, voxels: new Uint8Array(0), colors: ['', ...chars.map((c) => def.palette[c]!)] }
}

export class MadeModels {
  constructor(
    private readonly host: { look: CharacterLook; build: ModelBuild; surfaceDetail: boolean },
    private readonly geometries: ModelGeometries,
    private readonly materials: ModelMaterials,
    private readonly atlas: FaceAtlas,
  ) {}

  /** The draws it takes. `parts`: those that turn apart, each about its own point; `far`: the coarse copy. */
  pieces(id: string, def: ModelDef, pivot: readonly [number, number, number], look: MadeLook, opts: { parts?: boolean; far?: boolean } = {}): MadePiece[] {
    const { palette, pattern, finish } = look
    const quick = this.host.build.style === 'blocks'
    const detail = this.host.surfaceDetail
    const key = `${id}|made:${opts.parts ? 'parts' : ''}${opts.far ? 'far' : ''}${quick ? 'quick' : ''}${detail ? 'hard' : ''}${pattern ? 'painted' : ''}|${pivot.join()}|${palette ? JSON.stringify(palette) : ''}`
    const known = this.geometries.cache
    let names = this.names.get(key)
    if (!names) {
      const chars = Object.keys(def.palette)
      // ('own', a finish of the thing as it is drawn: its own colour)
      const colors = ['#000000', ...chars.map((c) => (palette?.[c] === 'own' ? undefined : palette?.[c]) ?? def.palette[c]!)]
      const groups = buildMade(pattern ? patterned(def.made!) : def.made!, {
        chars,
        fine: opts.far ? FAR : quick ? QUICK : 1,
        merged: quick,
        parts: opts.parts,
        // (an entity's palette may name another picture in the place of this one)
        face: (face) => this.atlas.place(palette?.[face] ?? face),
        without: (face) => palette?.[face] === '',
      })
      names = groups.map((g) => {
        const name = `${key}|${g.part}|${g.finish}`
        known.set(name, this.geometry(def, g, colors, pivot, detail, quick))
        return { name, part: g.part, finish: g.finish }
      })
      this.names.set(key, names)
    }
    if (palette && Object.keys(palette).some((k) => k.length > 1)) this.keep(key)
    const looks = (pattern ? JSON.stringify(pattern) : '') + (finish ? JSON.stringify(finish) : '')
    return names.map(({ name, part, finish: group }) => {
      const geo = known.get(name)!
      const base = this.materials.made(geo, group, pattern)
      // (metal and glass take no dye)
      return {
        key: name + looks,
        part,
        finish: group,
        geo,
        material: SHINY.has(group) ? base : this.materials.finishes.get(base, finish),
      }
    })
  }
  private readonly names = new Map<string, Array<{ name: string; part: string; finish: MadeFinish }>>()
  /** The looks with changed pictures, the one asked for longest ago first. */
  private readonly changed = new Set<string>()

  /** This one is wanted now; the oldest beyond what is kept is forgotten (one still drawn goes to the graphics card once more). */
  private keep(key: string): void {
    this.changed.delete(key)
    this.changed.add(key)
    if (this.changed.size <= CHANGED) return
    const [old] = this.changed as Iterable<string> as [string]
    this.changed.delete(old)
    this.names.delete(old)
    const { cache } = this.geometries
    for (const [name, geo] of cache)
      if (name.startsWith(`${old}|`)) {
        geo.dispose()
        cache.delete(name)
      }
  }

  private geometry(
    def: ModelDef,
    { data, finish, part }: MadeGroup,
    colors: string[],
    pivot: readonly [number, number, number],
    detail: boolean,
    quick: boolean,
  ): BufferGeometry {
    const geo = toGeometry(data, colors)
    const color = geo.getAttribute('color')
    data.tone.forEach((k, i) => color.setXYZ(i, color.getX(i) * k, color.getY(i) * k, color.getZ(i) * k))
    // (a part is drawn about its own point: that stands where it stands)
    if (!part) geo.translate(-pivot[0], -pivot[1], -pivot[2])
    const { made } = def
    if (finish === 'hard') {
      if (detail) setHardSurfaceAttributes(geo, data.kind, def.scale, data)
      // (all the draws of one thing have the same corners' data: they may be merged into one with others of their kind)
      if (facesOf(made!).size) geo.setAttribute('face', new Float32BufferAttribute(data.face.length ? data.face : new Float32Array(data.kind.length * 3), 3))
      // (metal and glass take no dye, nor do they where all of it is one draw)
      const takes = (c: string) => made!.dye?.includes(c) ?? !SHINY.has(finishOf(made!.of[c] ?? 'plain'))
      if (made!.dye !== undefined || (quick && !Object.keys(made!.of).every(takes))) {
        const of = [0, ...Object.keys(def.palette).map((c) => Number(takes(c)))]
        geo.setAttribute('dyed', new Float32BufferAttribute(data.colorIndex.map((c) => of[c]!), 1)) // prettier-ignore
      }
    } else if (finish === 'metal')
      geo.setAttribute('scratchPosition', new Float32BufferAttribute(data.own.at.map((v) => v * def.scale * 16), 3)) // prettier-ignore
    setGlow(geo, data.colorIndex, def)
    return geo
  }

  /** The coarse copies of its draws, where that is worth it; and one shape of all of it that casts its shadow. */
  far(id: string, def: ModelDef, pivot: readonly [number, number, number], look: MadeLook, near: readonly MadePiece[]): Map<MadeFinish, MadePiece> | null {
    if (near.reduce((n, p) => n + p.geo.index!.count, 0) < LOD_MIN_TRIANGLES * 3) return null
    return new Map(this.pieces(id, def, pivot, look, { far: true }).map((p) => [p.finish, p]))
  }

  /** Everything but its glass as one shape without colours: its shadow takes one draw. */
  shade(pieces: Iterable<MadePiece>): { geo: BufferGeometry; key: string } | null {
    const solid = [...pieces].filter((p) => p.finish !== 'glass')
    if (!solid.length) return null
    const key = `${solid[0]!.key}|shade`
    let geo = this.geometries.cache.get(key)
    if (!geo) {
      const corners = solid.reduce((n, p) => n + p.geo.getAttribute('position').count, 0)
      const at = new Float32Array(corners * 3)
      const index: number[] = []
      let from = 0
      for (const p of solid) {
        const position = p.geo.getAttribute('position')
        at.set(position.array as Float32Array, from * 3)
        for (const i of p.geo.index!.array) index.push(i + from)
        from += position.count
      }
      geo = new BufferGeometry()
      geo.userData.shared = true
      geo.setAttribute('position', new BufferAttribute(at, 3))
      geo.setIndex(index)
      geo.computeBoundingSphere()
      this.geometries.cache.set(key, geo)
    }
    return { geo, key }
  }

  /** All of it to show, in voxels: its parts are groups named after them, each in one that stands as the part does at rest; `far`: the coarse copy, in one. */
  object(id: string, def: ModelDef, pivot: readonly [number, number, number], look: MadeLook, far = false): Group {
    const parts = !far
    const out = new Group()
    const groups = new Map<string, Group>()
    const made = def.made!
    if (parts)
      for (const [name, p] of Object.entries(made.parts)) {
        const rest = new Group()
        const turns = new Group()
        turns.name = name
        rest.add(turns)
        groups.set(name, turns)
        const on = groups.get(p.on ?? '')
        const [x, y, z] = on ? [0, 0, 0] : pivot
        rest.position.set(p.at[0] - x, p.at[1] - y, p.at[2] - z)
        rest.rotation.set(p.turn[0] * RAD, p.turn[1] * RAD, p.turn[2] * RAD)
        if (on) on.add(rest)
        else out.add(rest)
      }
    for (const p of this.pieces(id, def, pivot, look, { parts, far })) {
      const mesh = new Mesh(p.geo, p.material)
      mesh.castShadow = p.finish !== 'glass'
      mesh.receiveShadow = true
      const at = groups.get(p.part)
      if (at) at.add(mesh)
      else out.add(mesh)
    }
    return out
  }

  clear(): void {
    this.names.clear()
    this.changed.clear()
  }
}
