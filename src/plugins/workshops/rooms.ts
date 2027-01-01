import { t, locale, type Finish, type PluginApi, type Services, type Signal } from '@sdk'
import { wallColumn } from '@shared/roomWalls'
import type { Album, Trade } from './progress'
import { CRAFTS } from './craft'
import { clearForeground, showAll, topsOf, type Bench, type Cut } from './foreground'
import type { Settings } from './index'
import { setMentor, type Doing, type Mentor } from './mentor'
export const hall = 'workshops:hall'
const floor = 8
const door = 8
/** What is shown on the counter is small, on the other benches bigger: about so high (blocks). */
const SMALL = 0.5
const BIG = 0.9
// Leave clearance for the tail and ears while turning at the counter.
export const aisleOffset = 0.38
const cell = (x: number, z: number) => z * 16 + x
export function visit(api: PluginApi, id: string) {
  const actor = api.entities.player()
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
  /** The text itself: translated when shown. */
  label: string
  desk?: boolean
  mentor?: boolean
  /** What the mentor works on: stands on the floor, just past the work end of the aisle. */
  tool?: boolean
  /** Nothing is shown here yet, and the sign that says so is on another cell of the stand. */
  bare?: boolean
  /** A cell of a big piece of the room's own; the first one carries the piece and where its middle stands. */
  prop?: { x: number; z: number; turn: number } | true
}
/** Reserve fixed places even for works not yet submitted, so a new exhibition never traps a visitor. */
export function layout(trades: Trade[], room: string, book: Album): Stand[] {
  const cells: Stand[] = []
  if (room === hall) {
    for (const [line, b] of trades.entries()) {
      for (const [i, show] of [...b.shows, { name: b.name, works: [b.study, b.project] }].entries()) {
        const display = book.displays[b.id + '/' + i]
        const some = show.works.some((_, j) => display?.[j])
        for (const [j] of show.works.entries()) {
          const photo = display?.[j]
          const bare = !photo && (some || j !== Math.floor((show.works.length - 1) / 2))
          cells.push({ x: [2, 7, 12][i]! + j, z: 3 + line * 4, label: show.name, model: photo?.item, finish: photo?.finish, bare })
        }
      }
    }
  } else {
    const b = trades.find((r) => r.id === room)
    if (!b) return []
    cells.push({ x: 7, z: 5, mentor: true, model: b.mentor, label: b.speaker })
    cells.push({ x: WORK_END + 1, z: 5, tool: true, model: b.tool, label: b.name })
    for (const piece of b.scene)
      for (const [i, [x, z]] of piece.cells.entries())
        cells.push({ x, z, label: b.name, model: i ? undefined : piece.model, prop: i ? true : { x: piece.x, z: piece.z, turn: piece.turn ?? 0 } })
    for (const x of [6, 7, 8]) cells.push({ x, z: 6, desk: true, model: x === 6 ? b.recipes[0] : x === 8 ? b.recipes[1] : undefined, label: b.name })
    for (const [i, [x, z]] of b.benches.entries()) cells.push({ x, z, model: i === 0 ? b.project : b.recipes[i + 2], label: b.name })
  }
  return cells
}
/** Lamplight after dark: over the stands of the exhibitions, over the counter and the tool of a workshop. */
const SHOWN = [3, 7, 11].flatMap((z) => [3.5, 8, 12.5].map((x) => [x, z + 1, 2.6, 0.8] as const))
const TAUGHT = [
  [7.5, 6.5, 3.4, 1],
  [3, 11, 2.8, 0.7],
  [12.5, 10, 2.8, 0.7],
] as const

// The aisle behind the counter stays clear of furniture. One stop at each
// end for materials and finishing, with teaching at the centre.
const WORK_END = 9
export function workstation(hour: number) {
  if (hour >= 6 && hour < 10) return 5
  if (hour >= 15 && hour < 19) return WORK_END
  return 7
}
/** The rooms, and who is at the counter of the one the player is in. `talkOf`: in whose workshop the open talk is (a trade's id). */
export function installRooms(api: PluginApi, book: Signal<Album>, open: (id: string, artisan: boolean) => void, talkOf: () => string | null, cfg: Settings) {
  const trades = () => api.registry('workshops:trades').all()
  const defined = new Set<string>()
  const define = () => {
    for (const { id, name } of [...trades(), { id: hall, name: 'Выставки мастерских' }]) {
      if (defined.has(id)) continue
      api.interiors.define(id, { name, icon: id === hall ? '🏛️' : '🧵', echo: 0.22 })
      defined.add(id)
    }
  }
  define()
  api.events.on('content:loaded', define)
  const group = api.render.add(new api.render.three.Group(), { cull: true })
  let active = '',
    ox = 0,
    oz = 0
  const stands = new Map<number, Stand>()
  let shell: ReturnType<Services['rooms:kit']['build']> | undefined
  let mentor: Mentor | undefined
  /** The benches of the workshop, with what stands on them. */
  const benches: Bench[] = []
  let elapsed = 0
  let artisan: Stand | undefined
  const doing: Doing = { talking: false, near: null, working: false, facing: 0 }
  /** The things of the room put away, and who keeps it. */
  const empty = () => {
    mentor?.remove()
    mentor = undefined
    artisan = undefined
    group.clear()
    stands.clear()
    benches.length = 0
  }
  const clear = () => {
    shell?.dispose()
    shell = undefined
    empty()
    elapsed = 0
    active = ''
  }
  api.onDispose(clear)
  /** The mentor at their place for this hour, and the tool in front of the one at the work end, turned the way they face there. */
  const seat = (s: Stand, trade: Trade) => {
    mentor = setMentor(api, trade, floor, cfg)
    artisan = s
    const { obj, tool } = mentor
    obj.position.z = tool.position.z = oz + s.z + 0.5 - aisleOffset
    tool.position.x = workX() + CRAFTS[trade.craft].at
    tool.rotation.y = Math.PI / 2
    const player = api.entities.player()?.transform
    let start = workstation(api.time.hour)
    if (player && Math.abs(player.z - obj.position.z) < 1 && Math.abs(player.x - (ox + start + 0.5)) < 1) start = start === 7 ? 5 : 7
    moveStand(start)
    obj.position.x = ox + start + 0.5
    if (start === WORK_END) obj.rotation.y = tool.rotation.y
    group.add(obj, tool)
  }
  /** Where the mentor stands to work. */
  const workX = () => ox + WORK_END + 0.5
  const moveStand = (x: number) => {
    if (!artisan) return
    stands.delete(cell(artisan.x, artisan.z))
    artisan.x = x
    stands.set(cell(x, artisan.z), artisan)
  }
  const draw = () => {
    empty()
    const trade = trades().find((b) => b.id === active)
    for (const s of layout(trades(), active, book.peek())) {
      stands.set(cell(s.x, s.z), s)
      const id = s.model
      // (the tool comes with the mentor)
      if (s.bare || s.tool) continue
      if (s.mentor) {
        if (trade) seat(s, trade)
        continue
      }
      if (s.prop) {
        if (s.prop === true || !id) continue
        const piece = api.render.models.voxel(id)
        piece.position.set(ox + s.prop.x, floor, oz + s.prop.z)
        piece.rotation.y = (s.prop.turn * Math.PI) / 180
        group.add(piece)
        continue
      }
      const ref = active === hall && id ? api.registry('items').get(id)?.model : id
      const obj = api.render.models.voxel(ref ?? 'museum:placard', { finish: s.finish, shadow: false })
      obj.position.set(ox + s.x + 0.5, floor + 1, oz + s.z + 0.5)
      if (active === hall || s.desk) obj.scale.setScalar(0.62)
      group.add(obj)
      if (active !== hall) benches.push({ x: obj.position.x, z: obj.position.z, high: s.desk ? SMALL : BIG, thing: obj })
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
        if (edge) wallColumn(api.world, wx, wz, floor, cfg.wallHeight, exit ? null : 'museum:wall')
        if (edge && !exit) continue
        if (stand && !stand.mentor && !stand.tool && !stand.prop) {
          api.world.setBlock(wx, floor, wz, id === hall ? 'museum:pedestal' : 'museum:desk')
          tables.push(at(x, z))
        }
      }
    shell = api.services.get('rooms:kit').build({
      box: { x0: ox, z0: oz, w: 16, d: 16 },
      floorY: floor,
      height: cfg.wallHeight,
      doors: [at(door, 15)],
      windows: [at(3, 0), at(8, 0), at(12, 0), at(0, 7), at(15, 7)],
      lamps: [at(0, 3), at(15, 11)],
      dressing: id === hall ? { set: hall, pools: SHOWN } : { set: ['workshops:walls', id], pools: TAUGHT },
      // (a workshop keeps its blinds half down: the sun lies on the floor in stripes)
      blinds: 5,
      look: {
        wall: { material: 'museum:damask', color: accent },
        floor: { material: 'museum:parquet', color: '#dfb789' },
        door: wood,
        trim: ivory,
        wainscot: { ...wood, height: 0.85 },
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
  api.hooks.tap('movement:blocked', (prev, { x, y, z }) => prev || (y >= floor && y < floor + cfg.wallHeight && !!stand(x, z)))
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
        open(active, !!(s.mentor || s.desk))
        return
      }
      const name = s.model ? api.registry('items').get(s.model)?.name : undefined
      api.ui.toast(t(s.label) + ' · ' + (name ? t(name) : locale.value === 'en' ? 'Awaiting submission' : 'Ждём работы'))
    },
  })
  /** The mentor's day: at the counter, now and then a short trip for supplies during lessons, by the hour a while at the tool. */
  const keep = (m: Mentor, at: Stand, dt: number, player: Readonly<{ x: number; y: number; z: number }>) => {
    elapsed += dt
    const { position } = m.obj
    const dx = player.x - position.x
    const dz = player.z - position.z
    const talking = talkOf() === active
    const near = dx * dx + dz * dz < cfg.keeper.near ** 2
    const home = workstation(api.time.hour)
    const trip = elapsed % 36 >= 22
    const station = trip ? (home === 7 ? (Math.floor(elapsed / 36) % 2 ? 9 : 5) : 7) : home
    // with someone there they stay where they are; from the tool they step back to talk (the arm hanging by the side would be in it)
    const atTool = at.x === WORK_END
    const goal = atTool && (talking || near) ? workX() - (talking ? cfg.keeper.stepBack : 0) : talking || near ? position.x : ox + station + 0.5
    const delta = goal - position.x
    const dir = Math.sign(delta)
    const step = m.ready(dir) ? dir * Math.min(Math.abs(delta), dt * cfg.keeper.pace, 0.15) : 0
    position.x = Math.abs(delta) <= Math.abs(step) ? goal : position.x + step
    const x = Math.floor(position.x - ox)
    if (x !== at.x) moveStand(x)
    doing.talking = talking
    doing.near = talking || near ? player : null
    doing.working = !talking && !delta && position.x === workX()
    doing.facing = dir ? (dir * Math.PI) / 2 : near ? Math.atan2(dx, dz) : at.x === 5 ? -Math.PI / 2 : at.x === WORK_END ? Math.PI / 2 : 0
    m.update(dt, doing)
    // (not before the camera has let go of them: till then it still cuts through what is nearest to it)
    if (!talking && api.render.camera.shotWeight === 0) showAll(benches)
  }
  api.systems.add({
    id: 'workshopDoor',
    phase: 'render',
    before: ['faces:faces'],
    run: ({ dt }) => {
      if (!active) return
      const p = api.entities.player()
      if (!p) return
      if (mentor && artisan) keep(mentor, artisan, dt, p.transform)
      if (api.interiors.changing) return
      if (Math.floor(p.transform.x) === ox + door && Math.floor(p.transform.z) === oz + 15) api.interiors.exit(p)
    },
  })
  const before = (shot: Cut) => clearForeground(shot, benches, floor)
  const tops = (x: number, z: number) => topsOf(benches, x, z)
  return () => (mentor ? { room: active, mentor: mentor.obj, before, tops } : null)
}
