/**
 * The cases of a hall, built: glass in its bars, the ground in them, water, shelves, what grows and stands there. All that
 * has one material is one mesh; what is tall and stands against a wall goes out of sight with it.
 */
import type { PluginApi } from '@sdk'
import type { Strip } from './edging'
import { bumps, Forms, type Box, type Rgb } from './forms'
import type { HallConfig } from './hallConfig'
import { runFrame, type Run, type Side } from './layout'
import type { StandDef } from './stands'
import { waterLook, type WaterNow } from './waterLook'

type Three = PluginApi['render']['three']
type Obj = InstanceType<Three['Object3D']>
type Material = InstanceType<Three['Material']>
export type Thing = Parameters<PluginApi['render']['models']['still']>[0][number]

/** A stand to be filled: a whole case, or one cell of it. */
export interface Place {
  stand: StandDef
  wall: Side | null
  /** Where along it, up from the floor and out from its back is in the world; the way its front looks. */
  at(u: number, y: number, v: number): readonly [number, number, number]
  rotY: number
  long: number
  deep: number
  /** How high its ground lies there. */
  ground(x: number, z: number): number
  /** The water a fish has, and what stands in it that a fish goes round. */
  water: Box | null
  hard: Thing[]
}

const GLASS = 0.045
const RAIL = 0.05
/** Glass is a little blue. */
const CLEAR: Rgb = [0.86, 0.96, 1]
/** Walls of a tank and the bed show no nearer to its edge than this. */
const INSET = 0.03
/** A plate for so many blocks of a case; its half height. */
const PLATES = 5
const PLATE = 0.1
const NICHE = 0.45
/** Light painted on the floor lies this far over it. */
const OVER = 0.012

export interface Cases {
  place(run: Run, stand: StandDef): Place
  /** One cell of a run, as a place by itself. */
  cell(run: Run, stand: StandDef, x: number, z: number, floor: number): Place
  /** Build it. */
  fill(p: Place): void
  /** One more thing standing in it. */
  add(p: Place, thing: Thing): void
  /** Brass plates along its plinth, with a few words about who lives there. */
  label(p: Place, model: string): void
  /** Stripes on the floor (cells of the plan). */
  stripes(list: readonly Strip[], look: { material: string; color: string }): void
  /** Everything is built: put it into the scene. */
  finish(): void
  update(low: (side: Side) => boolean): void
  dispose(): void
}

export function cases(api: PluginApi, cfg: HallConfig, origin: { x: number; z: number }, now: WaterNow): Cases {
  const T = api.render.three
  const root = api.render.add(new T.Group(), { cull: true })
  const F = cfg.floorY + 1
  const water = waterLook(api, now)
  const owned: Array<{ dispose(): void }> = []
  const rgb = (hex: string): Rgb => {
    const c = new T.Color(hex)
    return [c.r, c.g, c.b]
  }
  const materials = new Map<string, Material>()
  const materialOf = (key: string): Material => {
    let m = materials.get(key)
    if (!m) {
      const [kind, id] = key.split('|') as [string, string | undefined]
      if (kind === 'bed') m = water.bed(id!)
      else if (kind === 'sunk') m = water.sunk()
      else if (kind === 'deep') m = water.deep()
      else if (kind === 'water') m = water.water()
      else if (kind === 'glass') m = water.glass()
      else if (kind === 'thrown') m = water.thrown()
      else if (kind === 'shade') owned.push((m = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false })))
      else {
        m = api.render.stylize(new T.MeshLambertMaterial({ map: api.render.material(id!, 512), vertexColors: true }))
        owned.push(m)
      }
      materials.set(key, m)
    }
    return m
  }
  const parts = new Map<Side | null, Map<string, Forms>>()
  const forms = (wall: Side | null, key: string): Forms => {
    let by = parts.get(wall)
    if (!by) parts.set(wall, (by = new Map()))
    let f = by.get(key)
    if (!f) by.set(key, (f = new Forms()))
    return f
  }
  /** What stands in the cases, on dry land and in the water. */
  const dry = new Map<Side | null, Thing[]>()
  const wet = new Map<Side | null, Thing[]>()
  const groups = new Map<Side, Obj>()

  const make = (
    stand: StandDef,
    wall: Side | null,
    rotY: number,
    long: number,
    deep: number,
    place: (u: number, v: number) => { x: number; z: number },
    floor: number,
  ): Place => {
    const at = (u: number, y: number, v: number) => {
      const { x, z } = place(u, v)
      return [origin.x + x, floor + y, origin.z + z] as const
    }
    const [bx, , bz] = at(0, 0, 0)
    const back: readonly [number, number] = [Math.round(Math.sin(rotY)), Math.round(Math.cos(rotY))]
    const g = stand.ground
    const ground = (x: number, z: number) => {
      const out = Math.min(1, Math.max(0, ((x - bx) * back[0] + (z - bz) * back[1]) / deep))
      return floor + stand.high + (g ? 0.02 + g.bumps * bumps(x * 1.7, z * 1.7) + g.rise * (1 - out) ** 1.4 : 0)
    }
    const p: Place = { stand, wall, at, rotY, long, deep, ground, water: null, hard: [] }
    if (stand.water) {
      const b = boxOf(p, INSET, stand.high, INSET, long - INSET, stand.high + stand.glass * stand.water.full, deep - INSET)
      // (a fish keeps over the highest of the bed's bumps; what rises to the back is out of its way at the side)
      p.water = { ...b, y0: b.y0 + 0.02 + (g ? g.bumps + g.rise * 0.35 : 0) }
    }
    return p
  }
  const boxOf = (p: Place, u0: number, y0: number, v0: number, u1: number, y1: number, v1: number): Box => {
    const a = p.at(u0, y0, v0)
    const b = p.at(u1, y1, v1)
    return {
      x0: Math.min(a[0], b[0]),
      y0: a[1],
      z0: Math.min(a[2], b[2]),
      x1: Math.max(a[0], b[0]),
      y1: b[1],
      z1: Math.max(a[2], b[2]),
    }
  }

  const glassFrame = (p: Place) => {
    const { stand, long, deep, wall } = p
    const f = forms(wall, `plain|${stand.frame.material}`)
    const color = rgb(stand.frame.color)
    const [y0, y1] = [stand.high, stand.high + stand.glass]
    const bar = (u0: number, a: number, v0: number, u1: number, b: number, v1: number) => f.bar(boxOf(p, u0, a, v0, u1, b, v1), color)
    for (const [y, h] of [
      [y0, RAIL * 1.4],
      [y1 - RAIL, RAIL],
    ] as const) {
      bar(0, y, deep - RAIL, long, y + h, deep)
      bar(0, y, 0, long, y + h, RAIL)
      bar(0, y, RAIL, RAIL, y + h, deep - RAIL)
      bar(long - RAIL, y, RAIL, long, y + h, deep - RAIL)
    }
    const bays = Math.max(1, Math.round(long / stand.bay))
    for (let i = 0; i <= bays; i++) {
      const u = Math.min(long - GLASS, Math.max(0, (long * i) / bays - GLASS / 2))
      bar(u, y0, deep - GLASS, u + GLASS, y1, deep)
      if (!wall || i === 0 || i === bays) bar(u, y0, 0, u + GLASS, y1, GLASS)
    }
  }

  const kerb = (p: Place) => {
    // an open scene is held in by a rim
    const { stand, long, deep, wall } = p
    const f = forms(wall, `plain|${stand.frame.material}`)
    const color = rgb(stand.frame.color)
    const [y0, y1] = [stand.high - 0.02, stand.high + 0.1]
    f.bar(boxOf(p, 0, y0, deep - 0.09, long, y1, deep + 0.02), color, 0.02)
    f.bar(boxOf(p, 0, y0, 0, 0.09, y1, deep - 0.09), color, 0.02)
    f.bar(boxOf(p, long - 0.09, y0, 0, long, y1, deep - 0.09), color, 0.02)
    if (!wall) f.bar(boxOf(p, 0.09, y0, -0.02, long - 0.09, y1, 0.09), color, 0.02)
  }

  const cabinet = (p: Place) => {
    const { stand, long, deep, wall } = p
    const { high, shelves, back } = stand.cabinet!
    const f = forms(wall, `plain|${stand.frame.material}`)
    const color = rgb(stand.frame.color)
    const y0 = stand.high
    const top = y0 + high
    f.bar(boxOf(p, -0.04, top - 0.12, 0, long + 0.04, top, deep + 0.05), color, 0.03)
    for (const y of shelves) f.bar(boxOf(p, 0.05, y0 + y - 0.06, 0.02, long - 0.05, y0 + y, deep - 0.02), color, 0.015)
    for (let i = 0; i <= long; i++) {
      const u = Math.min(long - 0.08, Math.max(0, i - 0.04))
      // (between two niches only as deep as half of them: what is in one shows from the side)
      f.bar(boxOf(p, u, y0, 0, u + 0.08, top - 0.12, i === 0 || i === long ? deep : deep * NICHE), color, 0.02)
    }
    const b = forms(wall, `plain|${back.material}`)
    const tone = rgb(back.color)
    b.bar(boxOf(p, 0.02, y0, 0.01, long - 0.02, top - 0.1, 0.05), tone, 0.005)
  }

  const flood = (p: Place) => {
    const { stand, long, deep, wall } = p
    const w = stand.water!
    const [near, far] = [rgb(w.near), rgb(w.deep)]
    const box = boxOf(p, INSET, stand.high, INSET, long - INSET, stand.high + stand.glass * w.full, deep - INSET)
    forms(wall, 'water').shell(box, near, near)
    if (w.wall) {
      const y1 = stand.high + stand.glass - RAIL
      const dark: Rgb = [far[0] * 0.55, far[1] * 0.6, far[2] * 0.7]
      forms(wall, 'deep').quad(p.at(0, stand.high, 0.02), p.at(long, stand.high, 0.02), p.at(long, y1, 0.02), p.at(0, y1, 0.02), [dark, dark, far, far], box)
    }
    if (stand.glass < cfg.lowGlass) return
    // its light on the floor before it (all round it, if it stands by itself), fading outwards
    const { reach, strength } = cfg.thrown
    const lit: Rgb = [near[0] * strength, near[1] * strength, near[2] * strength]
    const none: Rgb = [0, 0, 0]
    const t = forms(null, 'thrown')
    const us = [-reach, 0, long, long + reach]
    const vs = [-reach, 0, deep, deep + reach]
    for (let i = 0; i < 3; i++)
      for (let k = wall ? 2 : 0; k < 3; k++) {
        if (i === 1 && k === 1) continue
        const at = (a: number, b: number) => p.at(us[a]!, OVER, vs[b]!)
        const of = (a: number, b: number) => (a % 3 && b % 3 ? lit : none)
        // (split so that the bright corner keeps its fade)
        const turn = (i === 0) === (k === 0)
        const at4 = [at(i, k + 1), at(i + 1, k + 1), at(i + 1, k), at(i, k)] as const
        const of4 = [of(i, k + 1), of(i + 1, k + 1), of(i + 1, k), of(i, k)] as const
        if (turn) t.quad(at4[1], at4[2], at4[3], at4[0], [of4[1], of4[2], of4[3], of4[0]])
        else t.quad(...at4, [...of4])
      }
  }

  const fill: Cases['fill'] = (p) => {
    const { stand, long, deep, wall } = p
    // (the plinth the kit draws throws no shadow: what stands on it would throw its own from nowhere)
    forms(null, 'shade').bar({ ...boxOf(p, 0, 0, 0, long, stand.high, deep), y0: F }, CLEAR)
    if (stand.glass > 0) glassFrame(p)
    else if (stand.ground && !stand.cabinet) kerb(p)
    if (stand.cabinet) cabinet(p)
    const g = stand.ground
    if (g) {
      const front = rgb(g.color)
      const back = rgb(g.back ?? g.color)
      const at = p.at(0, 0, 0)
      const [bx, bz] = [Math.sin(p.rotY), Math.cos(p.rotY)]
      const under = stand.water
        ? boxOf(p, INSET, stand.high, INSET, long - INSET, stand.high + stand.glass * stand.water.full, deep - INSET)
        : boxOf(p, INSET, stand.high, INSET, long - INSET, stand.high + 1, deep - INSET)
      forms(wall, `${stand.water ? 'bed' : 'plain'}|${g.material}`).ground(under, 0.16, p.ground, (x, z) => {
        const k = 1 - Math.min(1, Math.max(0, ((x - at[0]) * bx + (z - at[2]) * bz) / deep))
        const light = 0.88 + 0.24 * bumps(x * 3.1 + 7, z * 3.1)
        return [(front[0] + (back[0] - front[0]) * k) * light, (front[1] + (back[1] - front[1]) * k) * light, (front[2] + (back[2] - front[2]) * k) * light]
      })
    }
    if (stand.water) flood(p)
    else if (stand.glass > 0)
      forms(wall, 'glass').shell(boxOf(p, INSET, stand.high, INSET, long - INSET, stand.high + stand.glass - 0.01, deep - INSET), CLEAR, CLEAR)
    for (const { model, palette, at, every, soft } of stand.things)
      for (const [u, up, v, deg = 0, scale = 1] of at)
        for (let x = u, i = 0; x < long; x += every ?? Infinity, i++) {
          const [wx, , wz] = p.at(x, 0, v)
          // (one in a row is never quite like the next)
          const own = every ? bumps(wx * 5.3, wz * 5.3 + i) : 0.5
          const thing: Thing = {
            model,
            palette,
            x: wx,
            y: p.ground(wx, wz) + up,
            z: wz,
            rotY: p.rotY + (deg * Math.PI) / 180 + (own - 0.5) * (every ? 1.2 : 0),
            scale: scale * (0.85 + 0.3 * own),
          }
          add(p, thing)
          if (stand.water && !soft) p.hard.push(thing)
        }
  }
  const add = (p: Place, thing: Thing) => {
    const things = p.stand.water ? wet : dry
    const list = things.get(p.wall)
    if (list) list.push(thing)
    else things.set(p.wall, [thing])
  }

  const geometry = (f: Forms) => {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(f.position, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(f.normal, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(f.uv, 2))
    g.setAttribute('color', new T.Float32BufferAttribute(f.color, 3))
    if (f.box.length === f.position.length * 2) {
      const both = new T.InterleavedBuffer(new Float32Array(f.box), 6)
      g.setAttribute('low', new T.InterleavedBufferAttribute(both, 3, 0))
      g.setAttribute('high', new T.InterleavedBufferAttribute(both, 3, 3))
    }
    g.setIndex(f.index)
    owned.push(g)
    return g
  }
  const wallOf = (stand: StandDef, wall: Side | null) => (wall && stand.high + Math.max(stand.glass, stand.cabinet?.high ?? 0) > cfg.lowCase ? wall : null)
  return {
    add,
    place(run, stand) {
      const { long, deep, place } = runFrame(run)
      return make(stand, wallOf(stand, run.wall), run.rotY, long, deep, place, F)
    },
    cell(run, stand, x, z, floor) {
      const { place, long, deep } = runFrame({ x0: x, z0: z, x1: x + 1, z1: z + 1, rotY: run.rotY })
      return make(stand, wallOf(stand, run.wall), run.rotY, long, deep, place, F + floor)
    },
    fill,
    label(p, model) {
      const plates = Math.max(1, Math.round(p.long / PLATES))
      const list = dry.get(null) ?? []
      dry.set(null, list)
      for (let i = 0; i < plates; i++) {
        const [x, y, z] = p.at((p.long * (i + 0.5)) / plates, p.stand.high / 2 - PLATE, p.deep - 0.02)
        list.push({ model, x, y, z, rotY: p.rotY })
      }
    },
    stripes(list, { material, color }) {
      const tone = rgb(color)
      const y = F + OVER / 2
      for (const s of list) {
        const [x0, x1, z0, z1] = [origin.x + s.x0, origin.x + s.x1, origin.z + s.z0, origin.z + s.z1]
        forms(null, `plain|${material}`).quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], tone)
      }
    },
    finish() {
      const into = (wall: Side | null): Obj => {
        if (!wall) return root
        let g = groups.get(wall)
        if (!g) {
          groups.set(wall, (g = new T.Group()))
          root.add(g)
        }
        return g
      }
      for (const [wall, by] of parts)
        for (const [key, f] of by) {
          if (f.empty) continue
          const m = new T.Mesh(geometry(f), materialOf(key))
          const clear = key === 'water' || key === 'glass' || key === 'thrown'
          m.receiveShadow = !clear
          m.castShadow = key === 'shade'
          m.renderOrder = key === 'thrown' ? 2 : clear ? 4 : 0
          into(wall).add(m)
        }
      for (const [wall, list] of [...dry, ...wet]) {
        const o = api.render.models.still(list, list === wet.get(wall) ? { material: materialOf('sunk') } : undefined)
        owned.push({ dispose: () => (o.userData.dispose as (() => void) | undefined)?.() })
        into(wall).add(o)
      }
    },
    update(low) {
      for (const [wall, g] of groups) g.visible = !low(wall)
    },
    dispose() {
      api.render.remove(root)
      root.clear()
      for (const o of owned) o.dispose()
      water.dispose()
    },
  }
}
