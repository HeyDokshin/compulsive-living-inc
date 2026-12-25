import type { PluginApi } from '@sdk'
import type { ProjectDef } from './defs'
import type { Site } from './site'
/** Decorative trim follows the saved footprint, including docks facing west or north.
 * The walkable planks themselves remain world blocks for movement and picking. */
export function setupDeckTrim(api: PluginApi, projects: () => readonly ProjectDef[], siteOf: (p: ProjectDef) => Site | undefined) {
  const T = api.render.three
  let mesh: InstanceType<typeof T.InstancedMesh> | undefined
  let previous: Site[] = []
  /** The site of a project that has a trim, once it is built (a house has none). */
  const deck = (p: ProjectDef) => {
    if (!p.site || p.site.kind === 'house') return undefined
    const site = siteOf(p)
    return site?.built ? site : undefined
  }
  /** Asked every frame: nothing is made to answer it. */
  const changed = () => {
    let n = 0
    for (const p of projects()) {
      const site = deck(p)
      if (site && previous[n++] !== site) return true
    }
    return n !== previous.length
  }
  let geometry: InstanceType<typeof T.BoxGeometry> | undefined
  let material: InstanceType<typeof T.MeshStandardMaterial> | undefined
  let piece: InstanceType<typeof T.Object3D> | undefined
  api.onDispose(() => {
    material?.dispose()
  })
  api.systems.add({
    id: 'deck-trim',
    phase: 'render',
    run: () => {
      if (mesh) mesh.visible = !api.interiors.current
      if (api.interiors.current) return
      if (!changed()) return
      const decks = projects().flatMap((p) => {
        const site = deck(p)
        return site ? [{ kind: p.site!.kind, site }] : []
      })
      previous = decks.map((d) => d.site)
      const parts: { matrix: InstanceType<typeof T.Matrix4>; color: string }[] = []
      for (const { site, kind } of decks) {
        const first = site.cells[0]!
        const dock = kind === 'dock'
        const dx = dock ? first.x - site.entrance.x : 0,
          dz = dock ? first.z - site.entrance.z : 1
        const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string) => {
          piece ??= new T.Object3D()
          piece.position.set(first.x + 0.5 + x * Math.abs(dz) + z * dx, first.y + 1 + y, first.z + 0.5 + x * Math.abs(dx) + z * dz)
          piece.scale.set(dx ? d : w, h, dx ? w : d)
          piece.updateMatrix()
          parts.push({ matrix: piece.matrix.clone(), color })
        }
        if (dock) {
          const end = site.cells.length / 2 - 1
          for (const edge of [-0.44, 1.44]) {
            for (const z of [0, end / 2, end]) {
              box(edge, -0.54, z, 0.22, 2.12, 0.22, '#744932')
              box(edge, 0.51, z, 0.25, 0.08, 0.25, '#e4b969')
              for (const y of [0.22, 0.28, 0.34]) box(edge, y, z, 0.245, 0.04, 0.245, '#ffe7b4')
            }
            box(edge, 0.29, end * 0.25, 0.05, 0.055, end / 2, '#ffe7b4')
          }
        } else {
          for (let i = 0; i < 5; i++) {
            box(i, 0.035, 1, 0.97, 0.07, 3, '#af7b56')
            box(i, 0.08, -0.37, 0.83, 0.03, 0.075, '#fad580')
          }
          for (const x of [-0.34, 1, 3, 4.34]) {
            box(x, 0.38, -0.36, 0.12, 0.76, 0.12, '#694564')
            box(x, 0.8, -0.36, 0.2, 0.12, 0.2, '#ffc976')
          }
          box(2, 0.58, -0.36, 4.75, 0.1, 0.12, '#fff0d2')
        }
      }
      if (!mesh && parts.length) {
        geometry = new T.BoxGeometry()
        material = api.render.stylize(new T.MeshStandardMaterial({ roughness: 0.82 }))
        mesh = api.render.add(new T.InstancedMesh(geometry, material, parts.length + 64))
        mesh.receiveShadow = true
        mesh.castShadow = true
        mesh.userData.dispose = () => mesh?.dispose()
      }
      if (!mesh) return
      mesh.count = parts.length
      parts.forEach(({ matrix, color }, i) => {
        mesh!.setMatrixAt(i, matrix)
        mesh!.setColorAt(i, new T.Color(color))
      })
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.computeBoundingSphere()
    },
  })
}
