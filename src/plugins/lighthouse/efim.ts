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
  }
}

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
  const his = api.entities.query('lightkeeper', 'transform')

  /** Beside the door and not in it, where one can come to him; the door cell itself on an island with no other. */
  const place = (tower: Entity) => {
    const { x, y, z: tz } = tower.transform!
    const door = { x: Math.floor(x), z: Math.floor(tz + (tower.blocker?.d ?? 1) / 2) }
    const good = (cx: number, cz: number) => {
      if (cx === door.x && cz === door.z) return false
      const stand = api.walk.stand(cx, cz)
      return stand !== null && api.walk.path({ x: cx, z: cz }, { to: door, goal: (a, b) => a === door.x && b === door.z, links: true }) !== null
    }
    const c = ringSearch(door.x + 1, door.z, 0, d.cfg.from, good) ?? door
    return { x: c.x + 0.5, y: api.walk.stand(c.x, c.z) ?? y, z: c.z + 0.5, rotY: 0 }
  }
  /** He is here if he has come home, once, and nowhere otherwise. */
  const settle = () => {
    for (const e of [...his]) api.entities.despawn(e)
    const tower = d.tower()
    if (!d.home() || !tower) return
    api.entities.spawn({
      name: EFIM.name,
      transform: place(tower),
      model: LOOK,
      biped: { speed: 0 },
      blobShadow: { radius: 0.38, opacity: 0.32 },
      lightkeeper: {},
    })
  }

  const said: string[] = []
  api.registry('interactions').register({
    id: 'lighthouse:efim',
    entity: 'lightkeeper',
    priority: 70,
    anim: 'none',
    label: () => t('lh.e.talk'),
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
      if (!p) return
      for (const { transform: at } of his) {
        const [dx, dz] = [p.x - at.x, p.z - at.z]
        if (Math.hypot(dx, dz) < d.cfg.looks) at.rotY = turnBy(at.rotY, Math.atan2(dx, dz), d.cfg.turns * dt)
      }
    },
  })
  return { settle }
}
