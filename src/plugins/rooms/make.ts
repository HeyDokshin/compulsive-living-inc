/** What a drawn room is made with: its materials and meshes, and all that is freed with it. */
import { FinishMaterials, type PluginApi } from '@sdk'
import type { Config } from './config'
import type { MeshBuilder } from './geometry'
import type { Material, Obj, Surface, Three } from './types'

type Geometry = InstanceType<Three['Mesh']>['geometry']

export interface Maker {
  surface(s: Surface, opts?: { side?: Material['side']; vertexColors?: boolean }): InstanceType<Three['MeshLambertMaterial']>
  geometry(b: MeshBuilder): Geometry
  /** Null: there is nothing in it. */
  mesh(b: MeshBuilder, mat: Material, parent: Obj): InstanceType<Three['Mesh']> | null
  /** Freed with the room. */
  own<X extends { dispose(): void }>(x: X): X
  dispose(): void
}

export function maker(api: PluginApi, cfg: Config): Maker {
  const T = api.render.three
  const owned: Array<{ dispose(): void }> = []
  const own: Maker['own'] = (x) => (owned.push(x), x)
  const finishes = new FinishMaterials()
  own({ dispose: () => finishes.clear() })
  const make: Maker = {
    own,
    surface: (s, opts = {}) => {
      const m = api.render.stylize(
        new T.MeshLambertMaterial({
          map: api.render.material(s.material, cfg.textureSize),
          color: s.color,
          vertexColors: opts.vertexColors ?? false,
          side: opts.side ?? T.FrontSide,
        }),
      )
      return finishes.get(own(m), s.finish) as typeof m
    },
    geometry: (b) => {
      const g = own(new T.BufferGeometry())
      g.setAttribute('position', new T.Float32BufferAttribute(b.pos, 3))
      g.setAttribute('normal', new T.Float32BufferAttribute(b.nor, 3))
      g.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2))
      g.setAttribute('color', new T.Float32BufferAttribute(b.col, 3))
      g.setIndex(b.idx)
      g.computeBoundingSphere()
      return g
    },
    mesh: (b, mat, parent) => {
      if (b.empty) return null
      const m = new T.Mesh(make.geometry(b), mat)
      m.receiveShadow = true
      parent.add(m)
      return m
    },
    dispose: () => {
      for (const d of owned) d.dispose()
      owned.length = 0
    },
  }
  return make
}
