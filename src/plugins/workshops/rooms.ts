import { t, locale, type Finish, type PluginApi, type Services, type Signal } from '@sdk'
import type { Album, Trade } from './progress'
export const hall = 'workshops:hall'
const floor = 8,
  height = 4
const door = 8
// Leave clearance for the tail and ears while turning at the counter.
export const aisleOffset = 0.38
const cell = (x: number, z: number) => z * 16 + x
export function visit(api: PluginApi, id: string) {
  const actor = [...api.entities.world.with('player', 'transform')][0]
  if (!actor || api.interiors.changing) return
  const a = api.interiors.area(id)
  api.ui.close()
  api.interiors.enter(id, actor, { x: a.x + door + 0.5, y: floor, z: a.z + 13.5, rotY: Math.PI })
}
interface Stand {
  x: number
  z: number
  model?: string
  finish?: Finish
  label: string
  desk?: boolean
  mentor?: boolean
}
/** Reserve fixed places even for works not yet submitted, so a new exhibition never traps a visitor. */
export function layout(trades: Trade[], room: string, book: Album): Stand[] {
  const cells: Stand[] = []
  if (room === hall) {
    for (const [line, b] of trades.entries()) {
      for (const [i, show] of [...b.shows, { name: b.name, works: [b.study, b.project] }].entries()) {
        const display = book.displays[b.id + '/' + i]
        for (const [j] of show.works.entries()) {
          const photo = display?.[j]
          cells.push({ x: [2, 7, 12][i]! + j, z: 3 + line * 4, label: t(show.name), model: photo?.item, finish: photo?.finish })
        }
      }
    }
  } else {
    const b = trades.find((r) => r.id === room)
    if (!b) return []
    cells.push({ x: 7, z: 5, mentor: true, model: b.mentor, label: t(b.speaker) })
    for (const x of [6, 7, 8]) cells.push({ x, z: 6, desk: true, model: x === 6 ? b.recipes[0] : x === 8 ? b.recipes[1] : undefined, label: t(b.name) })
    for (const [i, [x, z]] of b.benches.entries()) cells.push({ x, z, model: i === 0 ? b.project : b.recipes[i + 2], label: t(b.name) })
  }
  return cells
}
// The aisle behind the counter stays clear of furniture. One stop at each
// end for materials and finishing, with teaching at the centre.
export function workstation(hour: number) {
  if (hour >= 6 && hour < 10) return 5
  if (hour >= 15 && hour < 19) return 9
  return 7
}
export function installRooms(api: PluginApi, book: Signal<Album>, open: (id: string) => void) {
  const trades = () => api.registry('workshops:trades').all()
  const defined = new Set<string>()
  const define = () => {
    for (const { id, name } of [...trades(), { id: hall, name: 'Выставки мастерских' }]) {
      if (defined.has(id)) continue
      api.interiors.define(id, { name: t(name), icon: id === hall ? '🏛️' : '🧵', echo: 0.22 })
      defined.add(id)
    }
  }
  define()
  api.events.on('content:loaded', define)
  const group = api.render.add(new api.render.three.Group())
  let active = '',
    ox = 0,
    oz = 0
  const stands = new Map<number, Stand>()
  let shell: ReturnType<Services['rooms:kit']['build']> | undefined
  let mentor: (typeof group.children)[number] | undefined
  let elapsed = 0
  let artisan: Stand | undefined
  const clear = () => {
    shell?.dispose()
    shell = undefined
    group.clear()
    stands.clear()
    mentor = undefined
    artisan = undefined
    elapsed = 0
    active = ''
  }
  api.onDispose(clear)
  const draw = () => {
    group.clear()
    stands.clear()
    for (const s of layout(trades(), active, book.peek())) {
      stands.set(cell(s.x, s.z), s)
      const id = s.model
      const ref = active === hall && id ? api.registry('items').get(id)?.model : id
      const obj = api.render.voxelModel(ref ?? 'museum:placard', { finish: s.finish, shadow: false })
      obj.position.set(ox + s.x + 0.5, floor + (s.mentor ? 0 : 1), oz + s.z + 0.5)
      if (s.mentor) {
        obj.position.z -= aisleOffset
        artisan = s
        mentor = obj
        const player = players.first?.transform
        let start = workstation(api.time.hour)
        if (player && Math.abs(player.z - obj.position.z) < 1 && Math.abs(player.x - (ox + start + 0.5)) < 1) start = start === 7 ? 5 : 7
        stands.delete(cell(s.x, s.z))
        s.x = start
        stands.set(cell(s.x, s.z), s)
        obj.position.x = ox + start + 0.5
      } else if (active === hall || s.desk) obj.scale.setScalar(0.62)
      group.add(obj)
    }
  }
  const build = () => {
    clear()
    const id = api.interiors.current
    if (!id || !defined.has(id)) return
    active = id
    const box = api.interiors.area(id)
    ox = box.x
    oz = box.z
    const at = (x: number, z: number) => ({ x: x + ox, z: z + oz })
    const branch = trades().find((b) => b.id === id)
    const wood = { material: 'core:wood', color: '#b78356' },
      ivory = { material: 'museum:marble', color: '#fff2db' }
    const accent = branch?.accent ?? '#dcecdf'
    const rug = { material: 'museum:carpet', color: accent }
    draw()
    const tables = []
    for (let x = 0; x < 16; x++)
      for (let z = 0; z < 16; z++) {
        const wx = x + ox,
          wz = z + oz
        const exit = x === door && z === 15
        const edge = x === 0 || x === 15 || z === 0 || z === 15
        const stand = stands.get(cell(x, z))
        api.world.setBlock(wx, floor - 1, wz, exit ? 'museum:mat' : 'museum:parquet')
        if (edge && !exit) for (let h = 0; h < height; h++) api.world.setBlock(wx, floor + h, wz, 'museum:wall')
        else if (stand && !stand.mentor) {
          api.world.setBlock(wx, floor, wz, id === hall ? 'museum:pedestal' : 'museum:desk')
          tables.push(at(x, z))
        }
      }
    shell = api.services.get('rooms:kit').build({
      box: { x0: ox, z0: oz, w: 16, d: 16 },
      floorY: floor,
      height,
      doors: [at(door, 15)],
      windows: [at(3, 0), at(8, 0), at(12, 0), at(0, 7), at(15, 7)],
      lamps: [at(0, 3), at(15, 11)],
      look: {
        wall: { material: 'museum:damask', color: accent },
        floor: { material: 'museum:parquet', color: '#dfb789' },
        door: wood,
        trim: ivory,
        wainscot: { ...wood, height: 1.1 },
        curtain: rug,
        mat: rug,
      },
      floorAt: (x, z) => {
        const dx = x - ox,
          dz = z - oz
        if (id === hall) {
          const b = trades()[Math.floor((dz - 2) / 4)]
          return b && dz % 4 === 0 ? { ...rug, color: b.accent } : null
        }
        return dx >= 5 && dx <= 9 && dz >= 6 && dz <= 10 ? rug : null
      },
      builtIns: [{ cells: tables, height: 1, body: branch ? wood : ivory, top: branch ? ivory : wood }],
    })
  }
  api.events.on('interior:changed', build)
  api.events.on('session:started', () => {
    define()
    build()
  })
  api.events.on('workshops:displayed', () => {
    if (active === hall) draw()
  })
  function stand(x: number, z: number) {
    const u = x - ox,
      v = z - oz
    return active && u >= 0 && v >= 0 && u < 16 && v < 16 ? stands.get(cell(u, v)) : undefined
  }
  api.hooks.tap('movement:blocked', (prev, { x, y, z }) => prev || (y >= floor && y < floor + height && !!stand(x, z)))
  api.registry('interactions').register({
    id: 'workshops:inspect',
    priority: 72,
    anim: 'none',
    sound: 'ui:open',
    when: (ctx) => !!stand(ctx.x, ctx.z),
    label: (ctx) => stand(ctx.x, ctx.z)?.label ?? t('Мастерские'),
    run: (ctx) => {
      const s = stand(ctx.x, ctx.z)
      if (!s) return false
      if (active !== hall) {
        open(active)
        return
      }
      const name = s.model ? api.registry('items').get(s.model)?.name : undefined
      api.ui.toast(s.label + ' · ' + (name ? t(name) : locale.value === 'en' ? 'Awaiting submission' : 'Ждём работы'))
    },
  })
  const players = api.entities.world.with('player', 'transform')
  api.systems.add({
    id: 'workshopDoor',
    phase: 'update',
    run: ({ dt }) => {
      if (!active || api.interiors.changing) return
      const p = players.first
      if (!p) return
      if (mentor && artisan) {
        elapsed += dt
        const dx = p.transform.x - mentor.position.x,
          dz = p.transform.z - mentor.position.z
        const talking = dx * dx + dz * dz < 6.25
        // Return to the desk between tasks, and take a short trip for supplies during lessons.
        const home = workstation(api.time.hour)
        const trip = elapsed % 36 >= 22
        const destination = trip ? (home === 7 ? (Math.floor(elapsed / 36) % 2 ? 9 : 5) : 7) : home
        const delta = ox + destination + 0.5 - mentor.position.x
        const step = Math.sign(delta) * Math.min(Math.abs(delta), dt * 1.65, 0.15)
        const moving = !talking && step !== 0
        if (moving) {
          mentor.position.x += step
          const x = Math.floor(mentor.position.x - ox)
          if (x !== artisan.x) {
            stands.delete(cell(artisan.x, artisan.z))
            artisan.x = x
            stands.set(cell(x, artisan.z), artisan)
          }
        }
        const facing = talking
          ? Math.atan2(dx, dz)
          : moving
            ? (Math.sign(step) * Math.PI) / 2
            : artisan.x === 5
              ? -Math.PI / 2
              : artisan.x === 9
                ? Math.PI / 2
                : 0
        const turn = facing - mentor.rotation.y
        mentor.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 9))
        mentor.position.y = floor + (moving ? 0.047 * Math.abs(Math.sin(elapsed * 8)) : 0)
        mentor.rotation.x = !moving && !talking && artisan.x !== 7 ? 0.12 * (1 + Math.sin(elapsed * 4)) : 0
        mentor.scale.y = 1 + 0.016 * Math.sin(elapsed * 3)
      }
      if (Math.floor(p.transform.x) === ox + door && Math.floor(p.transform.z) === oz + 15) api.interiors.exit(p)
    },
  })
}
