/**
 * Efim, the old keeper, home again (a walrus): from the night of the lighthouse on he stands by its door and has a word
 * for whoever comes. He is the lighthouse's own person and none of the neighbours: no house, no friendship, no place of
 * theirs taken. Nothing of him is kept: whether he is here follows from the story (`home`), and what a save brought of
 * him is put in order as it is loaded.
 */
import { ringSearch, t, z, type Entity, type PluginApi } from '@sdk'
import { turnBy } from '@shared/stroll'
import type { Cfg } from './config'
import { nextLine, type EfimLine } from './efimSays'
import { sayOne, type Speaker } from './sayOne'

declare module '@sdk' {
  interface Registries {
    'lighthouse:efim': EfimLine
  }
  interface Components {
    /** Efim (there is one of him). */
    lightkeeper?: Record<string, never>
    /** …and his suitcase. */
    keeperCase?: Record<string, never>
  }
}

/** Unpacked at last, it stands by him: this far from him, to a side and back (blocks). */
const CASE = { model: 'lighthouse:suitcase', side: 0.36, back: 0.2, turn: 0.5 }

const EFIM: Speaker = { name: 'lh.cast.efim', title: 'lh.cast.efim.title', voice: 170, speed: 0.032 }

/** His own head in the sailor's clothes of the wardrobe, a little bigger than others. */
const LOOK = {
  shape: 'rig',
  ref: 'core:chibi',
  scale: 1.06 / 12,
  parts: {
    head: 'lighthouse:head_walrus',
    top: 'wardrobe:top_striped',
    outer: 'wardrobe:outer_raincoat',
    bag: 'none',
    armL: 'wardrobe:arm_coat',
    armR: 'wardrobe:arm_coat',
    shoeL: 'wardrobe:shoes_wellies',
    shoeR: 'wardrobe:shoes_wellies',
  },
  palette: { s: '#93705c', t: '#2b3954', u: '#d9a438', p: '#2c3952', o: '#3c4a5c', c: '#f7f2e8' },
  size: [1, 1, 1],
  color: '#fff',
  anchor: 'bottom',
} satisfies Entity['model']

interface Deps {
  cfg: Cfg['efim']
  /** Has he come home? */
  home(): boolean
  /** The lighthouse as it stands (none in a room). */
  tower(): Entity | undefined
}

export function setupEfim(api: PluginApi, d: Deps) {
  const lines = api.createRegistry<EfimLine>(
    'lighthouse:efim',
    z.looseObject({
      id: z.string(),
      text: z.string(),
      when: z
        .object({
          hours: z.tuple([z.number(), z.number()]).optional(),
          weather: z.array(z.string()).optional(),
          seasons: z.array(z.string()).optional(),
        })
        .optional(),
    }),
  )
  api.components.define('lightkeeper', z.object({}))
  api.components.define('keeperCase', z.object({}))
  const his = api.entities.query('lightkeeper', 'transform')
  const cases = api.entities.query('keeperCase')

  /**
   * Beside the door: not in it, nor on the only way to it (a cape can be a cell wide), and a step from that way. Should
   * the player have put something before the door, beside the nearest cell one can stand on. `door`: that cell (null: none).
   */
  const post = (tower: Entity) => {
    const { x, y, z: tz } = tower.transform!
    const { from, inland } = d.cfg
    const step = (cx: number, cz: number, by: number | null) => {
      const stand = api.walk.stand(cx, cz)
      return stand !== null && by !== null && Math.abs(stand - by) <= 1
    }
    const front = { x: Math.floor(x), z: Math.floor(tz + (tower.blocker?.d ?? 1) / 2) }
    const free = ringSearch(front.x, front.z, 0, from, (cx, cz) => step(cx, cz, y))
    const door = free ?? front
    const [mx, mz] = [api.placement.sizeX / 2, api.placement.sizeZ / 2]
    const goal = (cx: number, cz: number) => Math.hypot(cx - mx, cz - mz) < inland
    const way = [door, ...(api.walk.path(door, { to: { x: Math.floor(mx), z: Math.floor(mz) }, goal, links: true }) ?? [])]
    const on = (cx: number, cz: number) => way.some((c) => c.x === cx && c.z === cz)
    const beside = (cx: number, cz: number) => way.some((c) => Math.abs(c.x - cx) + Math.abs(c.z - cz) === 1 && step(cx, cz, api.walk.stand(c.x, c.z)))
    const near = (good: (cx: number, cz: number) => boolean) => ringSearch(front.x + 1, front.z, 0, from, good)
    const at = near((cx, cz) => !on(cx, cz) && !(cx === front.x && cz === front.z) && beside(cx, cz)) ?? way[1] ?? door
    return { door: free, at, way }
  }
  /** A scene has him now: he neither turns to whoever comes nor has a word for them. */
  let staged = false
  const spawn = (at: { x: number; y: number; z: number; rotY: number }) =>
    api.entities.spawn({
      name: EFIM.name,
      transform: at,
      model: LOOK,
      biped: { speed: 0 },
      blobShadow: { radius: 0.38, opacity: 0.32 },
      lightkeeper: {},
    })
  const gone = () => {
    for (const e of [...his, ...cases]) api.entities.despawn(e)
  }
  /** He is here if he has come home, once, and nowhere otherwise. */
  const settle = () => {
    staged = false
    gone()
    const tower = d.tower()
    if (!d.home() || !tower) return
    const { at } = post(tower)
    const y = api.walk.stand(at.x, at.z) ?? tower.transform!.y
    spawn({ x: at.x + 0.5, y, z: at.z + 0.5, rotY: 0 })
    api.entities.spawn({
      transform: { x: at.x + 0.5 + CASE.side, y, z: at.z + 0.5 - CASE.back, rotY: CASE.turn },
      model: { shape: 'voxel', ref: CASE.model, size: [1, 1, 1], color: '#8a5a3a', anchor: 'bottom' },
      keeperCase: {},
    })
  }
  /** The only one of him for a scene, there; `settle` puts it right after it. */
  const stage = (at: { x: number; y: number; z: number }): Entity => {
    staged = true
    gone()
    return spawn({ ...at, rotY: 0 })
  }

  const said: string[] = []
  api.registry('interactions').register({
    id: 'lighthouse:efim',
    entity: 'lightkeeper',
    priority: 70,
    anim: 'none',
    label: () => t('lh.e.talk'),
    when: () => !staged && !!api.services.find('scenes:play'),
    run: ({ target }) => {
      const line = nextLine(
        lines.all(),
        {
          hour: api.time.sunHour,
          weather: api.services.find('weather:forecast')?.current()?.id ?? null,
          season: api.time.season,
          day: api.time.dayIndex,
        },
        said,
      )
      if (!line || !target) return false
      void sayOne(api, `lighthouse:efim_${line.id.replace(':', '_')}`, EFIM, line.text, target)
    },
  })
  api.systems.add({
    id: 'efim',
    outdoors: true,
    phase: 'frame',
    run: ({ dt }) => {
      const p = api.entities.player()?.transform
      if (!p || staged) return
      for (const { transform: at } of his) {
        const dx = p.x - at.x
        const dz = p.z - at.z
        if (Math.hypot(dx, dz) >= d.cfg.looks) continue
        // (in a talk shown close he turns a little to the camera, as everybody does)
        const face = Math.atan2(dx, dz)
        at.rotY = turnBy(at.rotY, api.services.find('cutscene:talk')?.cheat(face) ?? face, d.cfg.turns * dt)
      }
    },
  })
  return { settle, stage, post }
}
