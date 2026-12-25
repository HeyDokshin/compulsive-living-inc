import { FinishMaterials, type Finish, type PluginApi } from '@sdk'

/** One batch per distinct finish and paving material. Use the kit's own texture under the dye. Boards are dyed by whoever draws them (`decking`). */
export function pavingDyes(api: PluginApi, dyes: Map<string, Finish>, surface: (block: string) => string | undefined) {
  const T = api.render.three
  const root = api.render.add(new T.Group())
  const geo = new T.PlaneGeometry(12, 12).rotateX(-Math.PI / 2)
  const finishes = new FinishMaterials()
  const bases = new Map<string, InstanceType<typeof T.MeshLambertMaterial>>()
  const batches: InstanceType<typeof T.InstancedMesh>[] = []
  function clear() {
    for (const mesh of batches) mesh.dispose()
    batches.length = 0
    root.clear()
  }
  const boards = api.services.find('decking:boards')
  boards?.dyes((x, z) => dyes.get(x + ',' + z))
  let dirty = true
  const invalidate = () => {
    dirty = true
    boards?.dyed()
  }
  api.events.on('session:started', invalidate)
  api.events.on('interior:changed', invalidate)
  api.events.on('world:blockChanged', ({ x, z }) => {
    if (dyes.size && dyes.has(x + ',' + z)) invalidate()
  })
  api.systems.add({
    id: 'pavingDyes',
    phase: 'update',
    run: () => {
      if (!dirty) return
      dirty = false
      clear()
      if (api.interiors.current || !dyes.size) return
      const groups = new Map<string, { material: InstanceType<typeof T.Material>; cells: number[][] }>()
      for (const [key, finish] of dyes) {
        const [x, z] = key.split(',').map(Number) as [number, number]
        const y = api.world.surfaceY(x, z)
        const block = api.world.getBlock(x, y - 1, z)
        const texture = surface(block)
        if (!texture || api.registry('blocks').get(block)?.decking) continue
        let base = bases.get(texture)
        if (!base) {
          base = api.render.stylize(
            new T.MeshLambertMaterial({ map: api.render.material(texture), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
          )
          bases.set(texture, base)
        }
        const material = finishes.get(base, finish)
        const batch = groups.get(material.uuid) ?? { material, cells: [] }
        batch.cells.push([x, y, z])
        groups.set(material.uuid, batch)
      }
      const matrix = new T.Matrix4().makeScale(1 / 12, 1 / 12, 1 / 12)
      for (const { material, cells } of groups.values()) {
        const mesh = new T.InstancedMesh(geo, material, cells.length)
        cells.forEach(([x, y, z], i) => mesh.setMatrixAt(i, matrix.setPosition(x! + 0.5, y! + 0.004, z! + 0.5)))
        mesh.receiveShadow = true
        root.add(mesh)
        batches.push(mesh)
      }
    },
  })
  api.onDispose(() => {
    clear()
    geo.dispose()
    finishes.clear()
    for (const m of bases.values()) m.dispose()
  })
  return invalidate
}
