import { t, locale, type Finish, type PluginApi, type Services, type Signal } from '@sdk'
import { wallColumn } from '@shared/roomWalls'
import type { Album, Trade } from './progress'
import { CRAFTS, LOOM, POT, WITHY, craftPose, freshCraft, freshPose, headTurn, stepCraft } from './craft'
export const hall = 'workshops:hall'
const floor = 8
const door = 8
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
export interface CraftPace {
  /** Seconds one cycle of the work takes. */
  cycle: number
  /** Seconds the tool takes to stop for a talk, and to start again. */
  settle: number
  /** How far the head turns to the hero before the body follows (radians). */
  headTurn: number
  /** How fast the paws go to the tool and back to the sides (1/s). */
  reach: number
}
/** The rooms, and who is at the counter of the one the player is in. */
export function installRooms(api: PluginApi, book: Signal<Album>, open: (id: string, artisan: boolean) => void, cfg: { craft: CraftPace; wallHeight: number }) {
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
  type Obj = (typeof group.children)[number]
  let mentor: Obj | undefined
  let tool: Obj | undefined
  let trade: Trade | undefined
  let elapsed = 0
  let artisan: Stand | undefined
  // the work at the tool: where it is in its cycle, how much of the pose the mentor has taken up
  const craft = freshCraft()
  const pose = freshPose()
  const turn = { head: 0, body: 0 }
  let atWork = 0
  let look = 0
  const clear = () => {
    shell?.dispose()
    shell = undefined
    group.clear()
    stands.clear()
    mentor = undefined
    tool = undefined
    trade = undefined
    artisan = undefined
    atWork = 0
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
      if (s.bare) continue
      if (s.prop) {
        if (s.prop === true || !id) continue
        const piece = api.render.models.voxel(id)
        piece.position.set(ox + s.prop.x, floor, oz + s.prop.z)
        piece.rotation.y = (s.prop.turn * Math.PI) / 180
        group.add(piece)
        continue
      }
      const ref = active === hall && id ? api.registry('items').get(id)?.model : id
      const rigged = s.mentor || s.tool
      const obj = rigged ? api.render.models.rig(id!) : api.render.models.voxel(ref ?? 'museum:placard', { finish: s.finish, shadow: false })
      obj.position.set(ox + s.x + 0.5, floor + (rigged ? 0 : 1), oz + s.z + 0.5)
      if (s.tool) {
        // in front of the mentor as they stand at the work end, turned the way they face
        trade = trades().find((b) => b.id === active)
        obj.position.set(ox + WORK_END + 0.5 + (trade ? CRAFTS[trade.craft].at : 0), floor, oz + s.z + 0.5 - aisleOffset)
        obj.rotation.y = Math.PI / 2
        tool = obj
      } else if (s.mentor) {
        // lean over the work in their own frame: forward, whichever way they face
        obj.rotation.order = 'YXZ'
        obj.position.z -= aisleOffset
        artisan = s
        mentor = obj
        const player = api.entities.player()?.transform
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
  api.systems.add({
    id: 'workshopDoor',
    phase: 'update',
    run: ({ dt }) => {
      if (!active || api.interiors.changing) return
      const p = api.entities.player()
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
              : artisan.x === WORK_END
                ? Math.PI / 2
                : 0
        // at the tool the work goes on; a talk stops it where it is, and only the head comes round
        const pace = cfg.craft
        const working = !!trade && !moving && delta === 0 && destination === WORK_END
        const kind = trade?.craft ?? 'throw'
        stepCraft(craft, dt, talking || !working, pace)
        craftPose(kind, craft, pose)
        atWork += ((working ? 1 : 0) - atWork) * (1 - Math.exp(-dt * pace.reach))
        if (working && talking) look = Math.atan2(dx, dz) - Math.PI / 2
        headTurn(look, pace.headTurn, turn)
        const heed = working ? craft.hold * craft.hold * (3 - 2 * craft.hold) : 0
        const want = working ? Math.PI / 2 + turn.body * heed : facing
        const off = want - mentor.rotation.y
        mentor.rotation.y += Math.atan2(Math.sin(off), Math.cos(off)) * (1 - Math.exp(-dt * 9))
        mentor.position.y = floor + (moving ? 0.047 * Math.abs(Math.sin(elapsed * 8)) : 0)
        const sorting = !moving && !talking && artisan.x === 5 ? 0.12 * (1 + Math.sin(elapsed * 4)) : 0
        mentor.rotation.x = sorting + pose.lean * atWork
        mentor.scale.y = 1 + 0.016 * Math.sin(elapsed * 3)
        const head = mentor.getObjectByName('head')
        if (head) head.rotation.set(pose.nod * atWork, turn.head * heed, 0)
        mentor.getObjectByName('armL')?.rotation.set(pose.armL.pitch * atWork, 0, pose.armL.spread * atWork)
        mentor.getObjectByName('armR')?.rotation.set(pose.armR.pitch * atWork, 0, pose.armR.spread * atWork)
        const part = tool?.getObjectByName('work')
        if (part) {
          // the tool's parts are placed in its own voxels
          const voxel = 1 / (part.parent?.scale.x ?? 1)
          if (kind === 'throw') {
            part.scale.y = (POT.low + (POT.high - POT.low) * pose.work) / POT.drawn
            part.rotation.y = pose.spin
          } else if (kind === 'weave') {
            part.position.x = pose.slide * LOOM.reach * voxel
            const beam = tool!.getObjectByName('beam')
            if (beam) beam.position.z = -pose.work * LOOM.beat * voxel
          } else part.rotation.z = WITHY.up + (WITHY.down - WITHY.up) * pose.work
        }
      }
      if (Math.floor(p.transform.x) === ox + door && Math.floor(p.transform.z) === oz + 15) api.interiors.exit(p)
    },
  })
  return () => (mentor ? { room: active, mentor } : null)
}
