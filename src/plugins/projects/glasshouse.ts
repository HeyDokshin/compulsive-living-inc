/**
 * The greenhouse as it is seen: made in parts (tools/models/greenhouse.py), for the roof and the walls before the player
 * go while they are inside; what grows in its boxes and pots; the lamps at its door; and its plot while it is being built.
 */
import type { PluginApi } from '@sdk'
import { nightfall } from '@shared/nightfall'
import type { StageDef } from './defs'
import type { ProjectsConfig } from './index'
import type { Site } from './site'

type Thing = ReturnType<PluginApi['render']['models']['voxel']>
type Place = { x: number; y: number; z: number; rotY?: number; scale?: number }

/** What the height of the ground under the beds hangs on. */
const LAND = ['style', 'swell', 'swellScale', 'hills', 'hillScale', 'hillCoverage'] as const
type Land = Pick<PluginApi['engineConfig']['render']['terrain'], (typeof LAND)[number]>

/** The walls: which way each looks (x, z), how far from the middle it stands. The roof looks nowhere. */
const SHELL = [
  { part: 'front', x: 0, z: 1, off: 2, turn: 0 },
  { part: 'back', x: 0, z: -1, off: 2, turn: 0 },
  { part: 'side', x: 1, z: 0, off: 3, turn: Math.PI / 2 },
  { part: 'side', x: -1, z: 0, off: 3, turn: -Math.PI / 2 },
  { part: 'roof', x: 0, z: 0, off: 0, turn: 0 },
] as const
/** A wall goes when it looks at the eye at least so much (1: straight at it). */
const FACING = 0.25
/** So near (blocks from its middle) it is always drawn whole. */
const NEAR = 8
/** Half of what counts as inside, from the middle. */
const INSIDE = { x: 3, z: 2.55 }
/** Half of what the panes keep dry, and up to where: the eaves. */
const DRY = { x: 2.85, z: 1.85, top: 2.55 }
/** The parts of the model that is shown when only the outline or the first courses of brick are there. */
const PLOT: Partial<Record<StageDef['build'], string>> = { markers: 'plot', deck: 'start' }

const V = 1 / 16
/** In voxels from the middle: [x, y, z, size]. The boxes under the front windows, the pots on the shelf of the back wall. */
const each = (spots: ReadonlyArray<readonly [number, number, number, number]>): Place[] =>
  spots.map(([x, y, z, scale], i) => ({ x: x * V, y: y * V, z: z * V, rotY: i * 2.4, scale }))
const mirrored = (spots: ReadonlyArray<readonly [number, number, number, number]>): Place[] =>
  [1, -1].flatMap((side) => spots.map(([x, y, z, scale], i) => ({ x: x * side * V, y: y * V, z: z * V, rotY: i % 2 ? Math.PI : 0, scale })))
const BOX: Place[] = mirrored([
  [20, 8, 37, 1],
  [30, 8, 37, 0.95],
  [40, 8, 37, 1.05],
])
const EDGE: Place[] = [-1, 1].flatMap((side) => [23, 36].map((x) => ({ x: x * side * V, y: 8.7 * V, z: 37.4 * V })))
const TALL: Place[] = each([
  [-40, 18.7, -27, 0.85],
  [-19.6, 18.7, -27, 0.7],
  [27.4, 18.7, -27, 0.8],
])
const SMALL: Place[] = each([
  [-33.4, 18.3, -27, 0.75],
  [-14.4, 18.2, -27, 0.65],
  [14.6, 18.3, -27, 0.75],
  [40, 18.6, -27, 0.85],
])
const LAMPS: Place[] = mirrored([[17.5, 24.5, 38, 1]])

export function setupGlasshouse(
  api: PluginApi,
  cfg: ProjectsConfig,
  house: {
    /** Where the back wall stands, once it does. */
    anchor(): { x: number; y: number; z: number } | null
    /** The last stage that has appeared, and the ground kept for it. */
    built(): StageDef['build'] | undefined
    site(): Site | undefined
  },
): void {
  const { three: T, models, ground, camera } = api.render
  const model = (part: string, far = false) => models.voxel(`projects:glasshouse_${part}`, { weather: part !== 'beds', far })

  const make = () => {
    const all = api.render.add(new T.Group(), { cull: true })
    const place = (s: (typeof SHELL)[number], thing: Thing) => {
      thing.position.set(s.x * s.off, 0, s.z * s.off)
      thing.rotation.y = s.turn
      return thing
    }
    const shell = SHELL.map((s) => ({ ...s, thing: place(s, model(s.part)), share: 1 }))
    const near = new T.Group()
    near.add(model('base'), model('beds'), ...shell.map((s) => s.thing))
    const far = new T.Group()
    far.add(model('base', true), model('beds', true), ...SHELL.map((s) => place(s, model(s.part, true))))
    all.add(near, far)
    /** What grows: out of the ground it is put in, and never without it. */
    const growing = new T.Group()
    all.add(growing)
    all.userData.dispose = () => growing.children.forEach(free)
    return { all, near, far, shell, growing, bed: null as Thing | null, lamp: new T.Color('#ffc98a') }
  }
  const free = (thing: Thing) => (thing.userData.dispose as (() => void) | undefined)?.()
  let view: ReturnType<typeof make> | undefined

  /** The boxes and pots: of the season, and none before the house is opened. */
  let planted: 'summer' | 'winter' | 'none' | undefined
  const plant = (growing: Thing, want: NonNullable<typeof planted>) => {
    if (planted === want) return
    planted = want
    for (const old of [...growing.children]) {
      growing.remove(old)
      free(old)
    }
    if (want === 'none') return
    const put = (id: string, places: readonly Place[]) => growing.add(models.instanced(`projects:${id}`, places))
    put(want === 'winter' ? 'fir' : 'geranium', BOX)
    if (want === 'summer') put('trailing', EDGE)
    put('seedling', TALL)
    put('herb', SMALL)
  }

  /** How high the ground of a cell stands over its block, without the snow. */
  const rise = (x: number, z: number) => {
    let y = 0
    for (const a of [-0.3, 0, 0.3]) for (const b of [-0.3, 0, 0.3]) y = Math.max(y, ground.lift(x + a, z + b) - ground.snowDepth(x + a, z + b))
    return y
  }
  /** Raked earth in the twelve cells about (x, z); `under`: how high what holds it stands already. */
  const earth = (x: number, z: number, under = 0) =>
    models.instanced(
      'projects:soil',
      [-2, -1, 1, 2].flatMap((dx) => [-1, 0, 1].map((dz) => ({ x: dx, y: rise(x + dx, z + dz) - under, z: dz, rotY: dx * 2 + dz }))),
    )

  /** The place and the lie of the land the beds were last filled for. */
  let laid: { x: number; z: number; land: Land } | undefined
  /** Asked every frame: nothing is made to answer it. */
  const fits = (x: number, z: number, land: Land) => {
    if (!laid || laid.x !== x || laid.z !== z) return false
    for (const k of LAND) if (laid.land[k] !== land[k]) return false
    return true
  }
  /** The earth of the beds lies on the same swells as the player and the crops walk and stand on. */
  const fill = (v: NonNullable<typeof view>) => {
    const { x, z } = v.all.position
    const land = api.engineConfig.render.terrain
    if (fits(x, z, land)) return
    laid = { x, z, land: { ...land } }
    if (v.bed) {
      v.all.remove(v.bed)
      free(v.bed)
    }
    v.all.add((v.bed = earth(x, z)))
  }

  let plot: { part: string; thing: Thing } | undefined
  const showPlot = (part: string | undefined, site: Site | undefined) => {
    if (plot && (plot.part !== part || !site)) {
      api.render.remove(plot.thing)
      plot = undefined
    }
    if (!part || !site) return
    if (!plot) {
      const thing = api.render.add(new T.Group(), { cull: true })
      const c = site.cells[0]!
      const [x, z] = [c.x + 3.5, c.z + 2.5]
      // (it lies on the lawn as it swells, half-way between its hollows and its humps)
      const up = SHELL.reduce((sum, s) => sum + rise(x + s.x * 2, z + s.z * 2), 0) / SHELL.length
      thing.position.set(x, c.y + 1 + up, z)
      thing.add(model(part))
      if (part === 'start') {
        const beds = earth(x, z, up)
        thing.add(beds)
        thing.userData.dispose = () => free(beds)
      }
      plot = { part, thing }
    }
    plot.thing.visible = !api.interiors.current
  }

  const players = api.entities.query('player', 'transform')
  api.systems.add({
    id: 'glasshouse',
    phase: 'render',
    run: ({ dt }) => {
      const at = house.anchor()
      const built = house.built()
      showPlot(at || !built ? undefined : PLOT[built], house.site())
      if (!at || api.interiors.current) {
        if (view?.all.visible) {
          view.all.visible = false
          api.render.weather.dryUnder(null)
        }
        return
      }
      view ??= make()
      const all = view.all
      if (!all.visible || !laid || at.x !== all.position.x || at.y !== all.position.y || at.z + 2 !== all.position.z) {
        all.visible = true
        all.position.set(at.x, at.y, at.z + 2)
        api.render.weather.dryUnder({ x0: at.x - DRY.x, z0: at.z + 2 - DRY.z, x1: at.x + DRY.x, z1: at.z + 2 + DRY.z, top: at.y + DRY.top })
      }
      const away = Math.hypot(camera.target.x - at.x, camera.target.z - at.z - 2) > Math.max(NEAR, api.engineConfig.render.lodDistance)
      view.near.visible = !away
      view.far.visible = away
      fill(view)
      plant(view.growing, built === 'furnish' ? 'none' : api.time.season === 'winter' ? 'winter' : 'summer')
      let inside = false
      for (const e of players) {
        const p = e.transform
        if (Math.abs(p.x - at.x) < INSIDE.x && Math.abs(p.z - at.z - 2) < INSIDE.z) inside = true
      }
      const eye = camera.forwardXZ()
      for (const s of view.shell) {
        const goes = inside && (s.part === 'roof' || s.x * eye.x + s.z * eye.z < -FACING)
        const share = goes ? Math.max(0, s.share - dt / cfg.glassFade) : Math.min(1, s.share + dt / cfg.glassFade)
        if (share === s.share) continue
        s.share = share
        models.dissolve(s.thing, share)
      }
      const dark = nightfall(api.time.sunHour)
      if (dark > 0 && cfg.glassLamp > 0)
        for (const l of LAMPS) api.render.lights.add(at.x + l.x, at.y + l.y, at.z + 2 + l.z, view.lamp, cfg.glassLamp * dark, cfg.glassReach)
    },
  })
}
