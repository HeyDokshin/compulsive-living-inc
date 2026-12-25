import type { PluginApi } from '@sdk'
import { HOUSE_SIZE } from './defs'
import type { Cell } from './logic'

export const GREENHOUSE = 'projects:greenhouse'

/** The back wall anchors the building. Five saved rectangles leave a walkable door and aisle. */
export function buildGreenhouse(api: PluginApi, site: Cell & { y: number }) {
  const existing = [...api.entities.query('projectProp', 'transform')].filter((e) => e.projectProp.project === GREENHOUSE)
  const { x, y, z } = site
  const wall = (dx: number, dz: number, w: number, d: number, part: 'glasshouse' | 'wall' = 'wall') => {
    if (existing.some((e) => e.projectProp.part === part && e.transform.x === x + dx + w / 2 && e.transform.z === z + dz + d / 2)) return
    api.entities.spawn({
      transform: { x: x + dx + w / 2, y, z: z + dz + d / 2, rotY: 0 },
      blocker: { w, d, h: 3 },
      projectProp: { project: GREENHOUSE, part },
    })
  }
  wall(0, 0, 7, 1, 'glasshouse')
  wall(0, 1, 1, 4)
  wall(6, 1, 1, 4)
  wall(1, 4, 2, 1)
  wall(4, 4, 2, 1)
}

/** What the height of the ground under the floor hangs on. */
const LAND = ['style', 'swell', 'swellScale', 'hills', 'hillScale', 'hillCoverage'] as const
type Land = Pick<PluginApi['engineConfig']['render']['terrain'], (typeof LAND)[number]>

type Three = PluginApi['render']['three']
type Group = InstanceType<Three['Group']>

/** Milk-painted timber, panes and planting boxes. Batch repeated parts by material. */
function makeHouse(api: PluginApi) {
  const T = api.render.three
  const house = api.render.add(new T.Group())
  const shell = new T.Group()
  house.add(shell)
  const timber = api.render.stylize(new T.MeshStandardMaterial({ roughness: 0.76 }))
  const glass = api.render.stylize(new T.MeshStandardMaterial({ transparent: true, opacity: 0.32, roughness: 0.18, depthWrite: false }))
  const cube = new T.BoxGeometry()
  const cream = '#fff1ce',
    jade = '#347c71',
    wood = '#ac6141',
    brass = '#ffbb54',
    pane = '#86e2ea'
  type Piece = { matrix: InstanceType<Three['Matrix4']>; color: string }
  const floor: Piece[] = [],
    base: Piece[] = [],
    frame: Piece[] = [],
    panes: Piece[] = []
  const obj = new T.Object3D()
  const box = (parts: Piece[], color: string, x: number, y: number, z: number, w: number, h: number, d: number, angle = 0) => {
    obj.position.set(x, y, z)
    obj.scale.set(w, h, d)
    obj.rotation.z = angle
    obj.updateMatrix()
    parts.push({ matrix: obj.matrix.clone(), color })
  }
  // Aisle and beds stay readable even in deep snow.
  for (let i = 0; i < 15; i++) box(floor, i % 2 ? '#d59a62' : '#dfa970', 0, 0.035, -1.4 + i * 0.26, 1, 0.09, 0.25)
  for (const side of [-1, 1]) {
    for (let row = -1; row <= 1; row++) for (const col of [1, 2]) box(floor, '#805036', side * col, -0.008, row, 0.97, 0.08, 0.97)
    for (const x of [0.54, 2.46]) box(base, wood, x * side, 0.13, 0, 0.08, 0.26, 3)
    for (const z of [-1.46, 1.46]) box(base, wood, side * 1.5, 0.13, z, 2, 0.26, 0.08)
    for (const z of [-2, 2]) {
      const front = z > 0
      const mid = side * (front ? 1.84 : 1.5),
        span = front ? 2.34 : 3
      box(base, jade, mid, 0.22, z, span, 0.44, 0.2)
      box(base, wood, mid, 0.46, z, span, 0.09, 0.25)
      box(panes, pane, mid, 1.55, z, span, 2.08, 0.05)
      for (const x of [0.68, 1.84, 3]) box(frame, cream, side * x, 1.56, z, 0.115, 2.16, 0.14)
      box(frame, cream, mid, 1.58, z, span, 0.07, 0.1)
      box(frame, jade, side * 1.53, 2.65, z, 3.09, 0.18, 0.2)
      for (const x of [0.68, 1.84]) {
        const height = (3 - x) * 0.47
        box(frame, cream, side * x, 2.68 + height / 2, z, 0.09, height, 0.11)
      }
    }
    box(base, jade, side * 3, 0.22, 0, 0.2, 0.44, 4.18)
    box(base, wood, side * 3, 0.46, 0, 0.24, 0.09, 4.18)
    box(panes, pane, side * 3, 1.55, 0, 0.05, 2.08, 4)
    for (const z of [-1, 0, 1]) box(frame, cream, side * 3, 1.55, z, 0.13, 2.1, 0.1)
    box(frame, cream, side * 3, 1.58, 0, 0.11, 0.07, 4)
    box(frame, jade, side * 3, 2.65, 0, 0.22, 0.2, 4.4)
    const slope = -side * Math.atan(0.47)
    box(panes, pane, side * 1.6, 3.35, 0, 3.54, 0.07, 4.38, slope)
    for (const z of [-2.15, -1.1, 0, 1.1, 2.15]) box(frame, cream, side * 1.6, 3.38, z, 3.57, 0.115, 0.115, slope)
    box(frame, jade, side * 1.6, 3.38, 0, 0.08, 0.1, 4.4, slope)
    // Flower boxes flank the entrance.
    box(base, wood, side * 1.86, 0.56, 2.23, 1.72, 0.32, 0.35)
    for (let i = 0; i < 6; i++) {
      const x = side * (1.18 + i * 0.27)
      box(base, '#55924b', x, 0.76, 2.23, 0.28, 0.2, 0.31)
      box(floor, i % 2 ? brass : '#ef7363', x, 0.89 + (i % 3) * 0.05, 2.24, 0.16, 0.17, 0.16)
    }
    box(frame, brass, side * 0.7, 2.26, 2.14, 0.18, 0.29, 0.18)
  }
  box(frame, jade, 0, 4.15, 0, 0.2, 0.2, 4.65)
  box(frame, cream, 0, 3.36, 2, 0.14, 1.45, 0.14)
  box(frame, cream, 0, 3.36, -2, 0.14, 1.45, 0.14)
  box(frame, brass, 0, 3.13, 2.12, 0.49, 0.49, 0.12, Math.PI / 4)
  const batch = (parent: Group, parts: Piece[], material: typeof timber) => {
    const mesh = new T.InstancedMesh(cube, material, parts.length)
    parts.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, new T.Color(color))
    })
    mesh.castShadow = material === timber
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  // Keep the far wall in the cutaway so the beds still feel enclosed when viewed from inside.
  const back: Piece[] = [],
    backGlass: Piece[] = []
  {
    const z = -2
    box(backGlass, pane, 0, 1.55, z, 6, 2.08, 0.05)
    for (const x of [-3, -1.84, -0.68, 0.68, 1.84, 3]) box(back, cream, x, 1.56, z, 0.115, 2.16, 0.14)
    box(back, cream, 0, 1.58, z, 6, 0.07, 0.1)
    box(back, jade, 0, 2.65, z, 6.18, 0.18, 0.2)
    for (const side of [-1, 1]) box(back, cream, side * 1.6, 3.38, z, 3.57, 0.115, 0.115, -side * Math.atan(0.47))
    box(back, cream, 0, 3.36, z, 0.14, 1.45, 0.14)
  }
  const farWall = new T.Group()
  house.add(farWall)
  // Material.clone does not copy Three's shader hooks (including the world curvature).
  const frameMat = api.render.stylize(timber.clone())
  const paneMat = api.render.stylize(glass.clone())
  frameMat.transparent = true
  const foundation = batch(house, [...floor, ...base], timber)
  // Soil and aisle boards sit on the same local swells as the player and crop models.
  // Sample each footprint only on placement or a change of terrain settings.
  const adjusted = new T.Matrix4()
  /** The place and the lie of the land the floor was last laid for. */
  let laid: { x: number; z: number; land: Land } | undefined
  /** Asked every frame: nothing is made to answer it. */
  const fits = (x: number, z: number, land: Land) => {
    if (!laid || laid.x !== x || laid.z !== z) return false
    for (const k of LAND) if (laid.land[k] !== land[k]) return false
    return true
  }
  const fitFloor = () => {
    const { x, z } = house.position
    const land = api.engineConfig.render.terrain
    if (fits(x, z, land)) return
    laid = { x, z, land: { ...land } }
    floor.forEach(({ matrix }, i) => {
      const m = adjusted.copy(matrix).elements
      let lift = 0
      for (const dx of [-0.5, 0, 0.5])
        for (const dz of [-0.5, 0, 0.5]) {
          const px = x + m[12] + dx * m[0],
            pz = z + m[14] + dz * m[10]
          lift = Math.max(lift, api.render.ground.lift(px, pz) - api.render.ground.snowDepth(px, pz))
        }
      m[13] += lift
      foundation.setMatrixAt(i, adjusted)
    })
    foundation.instanceMatrix.needsUpdate = true
    foundation.computeBoundingSphere()
  }
  const meshes = [foundation, batch(shell, frame, frameMat), batch(shell, panes, paneMat), batch(farWall, back, timber), batch(farWall, backGlass, glass)]
  house.userData.dispose = () => {
    for (const m of meshes) m.dispose()
    frameMat.dispose()
    paneMat.dispose()
    cube.dispose()
    timber.dispose()
    glass.dispose()
  }
  return { house, shell, farWall, frameMat, paneMat, fitFloor }
}

export function setupGreenhouse(api: PluginApi) {
  const parts = api.entities.query('projectProp', 'transform')
  const players = api.entities.query('player', 'transform')
  const anchor = () => {
    for (const e of parts) if (e.projectProp.part === 'glasshouse') return e.transform
    return null
  }
  const shelter = () => {
    const at = anchor()
    if (!api.interiors.current && api.services.find('snow:cover'))
      api.services.find('snow:cover')?.roof(at ? { x: Math.floor(at.x) - 3, z: Math.floor(at.z), ...HOUSE_SIZE } : null)
  }
  let opacity = 1
  let view: ReturnType<typeof makeHouse> | undefined
  api.systems.add({
    id: 'glasshouse',
    phase: 'render',
    run: ({ dt }) => {
      const at = api.interiors.current ? null : anchor()
      if (!at) {
        if (view) view.house.visible = false
        return
      }
      view ??= makeHouse(api)
      view.house.visible = true
      view.house.position.set(at.x, at.y, at.z + 2)
      view.fitFloor()
      let inside = false
      for (const e of players) {
        const p = e.transform
        if (Math.abs(p.x - at.x) < 3 && Math.abs(p.z - at.z - 2) < 2.55) inside = true
      }
      opacity += ((inside ? 0 : 1) - opacity) * (1 - Math.exp(-14 * dt))
      view.shell.visible = opacity > 0.02
      view.frameMat.opacity = opacity
      view.paneMat.opacity = opacity * 0.32
      view.frameMat.depthWrite = opacity > 0.98
      view.farWall.visible = inside && api.render.camera.forwardXZ().z < 0
    },
  })
  return { anchor, shelter }
}
