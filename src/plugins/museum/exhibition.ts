/**
 * Everything on show in a hall: the cases (`cases.ts`), the fish in their water (`shoal.ts`), the insects on what they sit on,
 * finds and artifacts; the shapes of those not here yet. Made anew when a gift comes in.
 */
import type { PluginApi } from '@sdk'
import { SittingInsect } from '@shared/insectSits'
import { cases, type Place, type Thing } from './cases'
import { bumps } from './forms'
import { edging } from './edging'
import type { HallConfig } from './hallConfig'
import type { LayoutDef } from './hallLook'
import type { HallPlan, Run, Side, SlotKind } from './layout'
import { shoal, type FishHere, type Shoal } from './shoal'
import { PLAIN, type StandDef } from './stands'

type Three = PluginApi['render']['three']
type Obj = InstanceType<Three['Object3D']>

/** Someone or something with a place in a case. */
export interface Item {
  model: string
  kind: SlotKind | 'artifact'
  /** 1 (tiny) … 6 (huge). */
  size: number
  flutters: boolean
  /** Given already; else its shape shows. */
  here: boolean
}

export interface Exhibition {
  /** `low`: is this wall cut towards the camera; `night`: 0 by day … 1. */
  update(dt: number, low: (side: Side) => boolean, night: number): void
  dispose(): void
}

interface Sitter {
  object: Obj
  sits: SittingInsect
  wall: Side | null
  here: boolean
  x: number
  y: number
  z: number
  /** How far it walks about, on what it ends; the trunk it is on. */
  roam: number
  wide: number
  trunk: { x: number; z: number; thick: number; round: number } | null
  phase: number
  posed: boolean
}

const RAD = Math.PI / 180
const GOLDEN = 0.618034

export function exhibition(
  api: PluginApi,
  cfg: HallConfig,
  plan: HallPlan,
  origin: { x: number; z: number },
  stands: (id: string) => StandDef | undefined,
  /** Who is at a cell of a case, one round after another. */
  who: (of: string, cell: number) => readonly Item[],
  plaque: string,
  look: LayoutDef['look'],
): Exhibition {
  const T = api.render.three
  const now = { uClock: { value: 0 }, uLit: { value: cfg.tankLight.day } }
  const built = cases(api, cfg, origin, now)
  const root = api.render.add(new T.Group())
  const standOf = (id: string) => stands(id) ?? PLAIN
  const fish: FishHere[] = []
  const fishWall: Array<Side | null> = []
  const sitters: Sitter[] = []
  // (their shadows would cost as much as they do, and are hardly to be seen)
  const rigs: Array<{ object: Obj; paint?: string; shadow: false }> = []
  const finds: Array<{ wall: Side | null; item: Item; most: number; at: Omit<Thing, 'model' | 'scale'> }> = []
  const lamps: Array<{ wall: Side | null; x: number; y: number; z: number }> = []

  const addFish = (p: Place, item: Item, u: number, v: number, n: number) => {
    const water = p.water
    if (!water) return
    const [x, , z] = p.at(u, 0, v)
    const color = new T.Color(p.stand.water!.deep)
    const long = cfg.fishLong[Math.min(cfg.fishLong.length, Math.max(1, Math.round(item.size))) - 1]!
    fish.push({
      model: item.model,
      long,
      water,
      hard: p.hard,
      deep: [color.r, color.g, color.b],
      missing: !item.here,
      wish: {
        x,
        z,
        roam: cfg.fishRoam,
        level: (n * GOLDEN + 0.35) % 1,
        pace: cfg.fishPace * (0.8 + 0.4 * ((n * 0.37) % 1)) * (n % 2 ? 1 : -1),
        phase: (n * 2.4) % (2 * Math.PI),
      },
    })
    fishWall.push(p.wall)
  }

  const addInsect = (p: Place, item: Item, u: number, v: number, n: number) => {
    const def = api.registry('models').get(item.model)?.insect
    const rig = api.registry('rigs').get(item.model)
    const perch = p.stand.perches[n]
    const spot = perch?.at ?? [u, 0, v]
    const [x, , z] = p.at(spot[0], 0, spot[2])
    const y = p.ground(x, z) + spot[1]
    const facing = p.rotY + (spot[3] ?? 0) * RAD
    if (perch?.on) {
      built.add(p, { model: perch.on, palette: perch.palette, x, y, z, rotY: p.rotY + n * 2.1, scale: spot[4] ?? 1 })
    }
    if (!def || !rig) return
    const size = (p.stand.size * (0.76 + 0.1 * item.size)) / Math.max(...def.size)
    const object = api.render.models.rig(item.model)
    object.scale.setScalar(size)
    root.add(object)
    rigs.push({ object, paint: item.here ? undefined : p.stand.missing, shadow: false })
    let trunk: Sitter['trunk'] = null
    if (perch?.trunk) {
      const [tu, tv, thick] = perch.trunk
      const [tx, , tz] = p.at(tu, 0, tv)
      trunk = { x: tx, z: tz, thick, round: p.rotY + (spot[3] ?? 0) * RAD }
    }
    sitters.push({
      object,
      sits: new SittingInsect(object, def, rig, trunk ? (n % 3) * 0.7 - 0.7 : facing, size, item.flutters, n * 3.1),
      wall: p.wall,
      here: item.here,
      x,
      y: y + (perch?.top ?? 0) * (spot[4] ?? 1),
      z,
      roam: item.here ? (perch?.roam ?? 0) : 0,
      wide: perch?.wide ?? 0,
      trunk,
      phase: n * 1.9,
      posed: false,
    })
  }

  const addFind = (p: Place, item: Item, u: number, v: number, n: number, up: number) => {
    const [x, , z] = p.at(u, 0, v)
    const own = (bumps(x * 9.1 + n, z * 7.7) - 0.5) * 2
    finds.push({
      wall: p.wall,
      item,
      most: p.stand.size,
      at: { x, y: p.ground(x, z) + up, z, rotY: p.rotY + own * p.stand.turn * RAD, paint: item.here ? undefined : p.stand.missing },
    })
  }

  /** Put those of one cell of a place where they go; `n`: the number of the cell, `cells`: how many the case has. */
  const settle = (p: Place, items: readonly Item[], u: number, v: number, n: number, cells: number) =>
    items.forEach((item, round) => {
      const k = n + round * cells
      if (item.kind === 'fish') return addFish(p, item, u, v, k)
      if (item.kind === 'bug') return addInsect(p, item, u, v, k)
      const shelves = p.stand.cabinet?.shelves
      // more of them than there is room for lie beside the first
      const beside = shelves ? Math.floor(round / shelves.length) : round
      addFind(p, item, u + 0.28 * beside * (round % 2 ? 1 : -1), v, k, shelves ? shelves[round % shelves.length]! : 0)
    })

  const build = (run: Run) => {
    const def = plan.cases[run.of]!
    const stand = standOf(def.stand)
    const place = built.place(run, stand)
    if (stand.glass || stand.ground || stand.cabinet || stand.things.length) built.fill(place)
    built.label(place, plaque)
    for (const { at, lamp } of stand.things)
      if (lamp)
        for (const [u, up, v] of at) {
          const [x, , z] = place.at(u, 0, v)
          lamps.push({ wall: place.wall, x, y: place.ground(x, z) + up + 0.3, z })
        }
    const cells = plan.slots[run.of]!
    const [c, s] = [Math.round(Math.cos(run.rotY)), Math.round(Math.sin(run.rotY))]
    cells.forEach((cell, n) => {
      if (cell.x < run.x0 || cell.x >= run.x1 || cell.z < run.z0 || cell.z >= run.z1) return
      const items = who(run.of, n)
      if (stand.apart) {
        const kind = items[0]?.kind
        const inner = standOf(kind === 'fish' ? stand.apart.fish : kind === 'bug' ? stand.apart.bug : stand.apart.other)
        const p = built.cell(run, inner, cell.x, cell.z, stand.high - inner.high)
        built.fill(p)
        return settle(p, items, 0.5, 0.5, 0, 1)
      }
      const [x, , z] = place.at(0, 0, 0)
      const [dx, dz] = [origin.x + cell.x + 0.5 - x, origin.z + cell.z + 0.5 - z]
      settle(place, items, dx * c - dz * s, dx * s + dz * c, n, cells.length)
    })
  }
  for (const run of plan.runs) build(run)
  built.stripes(edging(plan, new Set(Object.keys(look.floors).filter((c) => c !== '.')), cfg.edging.inset, cfg.edging.wide), look.edging)

  let gone = false
  const owned: Obj[] = []
  const own = (o: Obj): Obj => (owned.push(o), root.add(o), o)
  const walled: Array<{ wall: Side; o: Obj }> = []
  // finds: as big as their case shows them, whatever size they were made
  if (finds.length)
    void Promise.all(finds.map((f) => api.render.models.info(f.item.model))).then((infos) => {
      if (gone) return
      const by = new Map<Side | null, Thing[]>()
      finds.forEach((f, i) => {
        const info = infos[i]
        if (!info) return
        const list = by.get(f.wall) ?? []
        by.set(f.wall, list)
        list.push({ ...f.at, model: f.item.model, scale: f.most / (Math.max(...info.size) * info.scale) })
      })
      for (const [wall, list] of by) {
        const o = own(api.render.models.still(list))
        if (wall) walled.push({ wall, o })
      }
    })
  const swimming: Shoal | null = fish.length ? shoal(api, fish, now) : null
  if (swimming) root.add(swimming.object)
  if (rigs.length) own(api.render.models.together(rigs))
  built.finish()

  const color = new T.Color(cfg.lamps.color)
  let time = 0
  let lowNow: (side: Side) => boolean = () => false
  const hidden = (i: number) => fishWall[i] !== null && lowNow(fishWall[i]!)
  return {
    update(dt, low, night) {
      time += dt
      lowNow = low
      now.uClock.value = time
      now.uLit.value = cfg.tankLight.day + (cfg.tankLight.night - cfg.tankLight.day) * night
      built.update(low)
      for (const w of walled) w.o.visible = !low(w.wall)
      swimming?.update(dt, time, hidden)
      for (const s of sitters) {
        const out = s.wall !== null && low(s.wall)
        s.object.visible = !out
        // a shape takes its posture once and keeps it
        if (out || (s.posed && !s.here)) continue
        const step = s.here ? dt : 0
        if (s.trunk) s.sits.climb(step, s.trunk, s.trunk.thick, s.trunk.round, s.y)
        else {
          const a = (time / cfg.strollTime) * 2 * Math.PI + s.phase
          if (s.roam) {
            s.sits.wander = 0
            s.sits.facing = Math.atan2(Math.cos(a), 1.2 * Math.cos(2 * a))
          }
          s.sits.show(step, s.x + s.roam * Math.sin(a), s.y, s.z + s.roam * 0.6 * Math.sin(2 * a), s.wide)
        }
        s.posed = !!s.sits.body
      }
      if (api.render.lights.max) {
        const bright = cfg.lamps.bright * (0.4 + 0.6 * night)
        for (const l of lamps) if (!l.wall || !low(l.wall)) api.render.lights.add(l.x, l.y, l.z, color, bright, cfg.lamps.reach)
      }
    },
    dispose() {
      gone = true
      swimming?.dispose()
      for (const o of owned) (o.userData.dispose as (() => void) | undefined)?.()
      for (const { object } of rigs) (object.userData.dispose as (() => void) | undefined)?.()
      built.dispose()
      api.render.remove(root)
      root.clear()
    },
  }
}
