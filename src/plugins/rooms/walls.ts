/** A room of straight walls: papered, panelled, with doors, windows and lamps in them; those towards the camera are cut low. */
import { MeshBuilder } from './geometry'
import { across, alongX, boxesOn } from './onWall'
import { drawSconces, type Sconce } from './sconces'
import {
  cutAway,
  facesCamera,
  floorShade,
  openingTop,
  planWalls,
  shellBounds,
  sideOf,
  surfaceBoxes,
  wainscotTop,
  wallPieces,
  type Side,
  type WallRun,
} from './shell'
import { buildCutFlight, buildFlight, buildWell, type Cell } from './stairs'
import type { Drawn, DrawnRoom, Obj, StairLook, Surface } from './types'
import { drawWindows, type Opening } from './windows'

/** How thick the floor is seen from the side, and how far it stands out under the walls (blocks). */
const SLAB = 0.45
const LIP = 0.03
/** The walls and what stands in their openings go this far down into it. */
const FOOT = 0.04
/** Frames and jambs reach this far past the wall's own edge into the opening: two faces in one place flicker. */
const EDGE = 0.006

export function drawWalls(room: DrawnRoom): Drawn {
  const { api, cfg, T, spec, root, make } = room
  const { box, floorY: Y, height: H, look } = spec
  const sill = spec.sill ?? cfg.sill
  const runs = planWalls(box, spec.doors, spec.windows, cfg.thick)
  // the lamps' light bounces off the walls and the floor in their colours (they are not blocks)
  const surfaces = surfaceBoxes(box, Y, H)
  for (const w of surfaces.walls) make.own({ dispose: api.render.lights.reflect(w, new T.Color(look.wall.color)) })
  make.own({ dispose: api.render.lights.reflect(surfaces.floor, new T.Color(look.floor.color)) })
  make.own({ dispose: api.render.reflections.room(surfaces.inside) })
  make.own({ dispose: api.render.camera.room(shellBounds(box, Y, H, cfg.thick)) })
  const tiles = cfg.tiles
  const wallMat = make.surface(look.wall)
  const trimMat = make.surface(look.trim)
  const wainMat = look.wainscot ? make.surface(look.wainscot) : null
  const doorMat = make.surface(look.door)
  const matMat = make.surface(look.mat)
  const curtainMat = look.curtain ? make.surface(look.curtain, { side: T.DoubleSide, vertexColors: true }) : null

  // --- floor: cell by cell, grouped by surface, darker along the walls ---------------------------
  const floors = new Map<string, { s: Surface; b: MeshBuilder }>()
  for (let z = box.z0 + 1; z < box.z0 + box.d - 1; z++)
    for (let x = box.x0 + 1; x < box.x0 + box.w - 1; x++) {
      if (spec.wells?.some((w) => w.cells.some((c) => c.x === x && c.z === z))) continue
      const s = spec.floorAt?.(x, z) ?? look.floor
      const key = `${s.material}|${s.color}|${s.finish ? JSON.stringify(s.finish) : ''}`
      let f = floors.get(key)
      if (!f) floors.set(key, (f = { s, b: new MeshBuilder(cfg.floorTiles) }))
      const sh = (px: number, pz: number) => 1 - cfg.floorShade * floorShade(box, px, pz, cfg.floorShadeReach)
      f.b.quad(
        [
          [x, Y, z + 1],
          [x + 1, Y, z + 1],
          [x + 1, Y, z],
          [x, Y, z],
        ],
        [0, 1, 0],
        [sh(x, z + 1), sh(x + 1, z + 1), sh(x + 1, z), sh(x, z)],
      )
    }
  for (const { s, b } of floors.values()) make.mesh(b, make.surface(s, { vertexColors: true }), root)
  // built-ins: a moulded base, an inset body, an overhanging top; sides between neighbours are left out
  for (const bi of spec.builtIns ?? []) {
    const body = new MeshBuilder(tiles)
    const top = new MeshBuilder(tiles)
    const at = new Set(bi.cells.map((c) => `${c.x},${c.z}`))
    const has = (x: number, z: number) => at.has(`${x},${z}`)
    const h = bi.height
    for (const c of bi.cells) {
      const open = { nx: !has(c.x - 1, c.z), px: !has(c.x + 1, c.z), nz: !has(c.x, c.z - 1), pz: !has(c.x, c.z + 1) }
      const skip = (Object.keys(open) as Array<keyof typeof open>).filter((k) => !open[k])
      // inset on open sides only, so a row of cells reads as one long plinth
      const ins = (side: keyof typeof open, d: number) => (open[side] ? d : 0)
      const x0 = c.x + ins('nx', 0.06)
      const x1 = c.x + 1 - ins('px', 0.06)
      const z0 = c.z + ins('nz', 0.06)
      const z1 = c.z + 1 - ins('pz', 0.06)
      body.box([x0, Y, z0], [x1, Y + h - 0.08, z1], [...skip, 'bottom', 'top'])
      // base moulding and top slab stand out a little past the body
      const bx0 = c.x + ins('nx', 0.02)
      const bx1 = c.x + 1 - ins('px', 0.02)
      const bz0 = c.z + ins('nz', 0.02)
      const bz1 = c.z + 1 - ins('pz', 0.02)
      top.box([bx0, Y, bz0], [bx1, Y + 0.12, bz1], [...skip, 'bottom'])
      top.box(
        [c.x - (open.nx ? 0.01 : 0), Y + h - 0.08, c.z - (open.nz ? 0.01 : 0)],
        [c.x + 1 + (open.px ? 0.01 : 0), Y + h, c.z + 1 + (open.pz ? 0.01 : 0)],
        skip,
      )
    }
    make.mesh(body, make.surface(bi.body), root)
    make.mesh(top, make.surface(bi.top), root)
  }

  if (spec.foundation) {
    const footing = new MeshBuilder(tiles)
    const inset = 0.04
    footing.box(
      [box.x0 + 1 - cfg.thick + inset, Y - spec.foundation.depth, box.z0 + 1 - cfg.thick + inset],
      [box.x0 + box.w - 1 + cfg.thick - inset, Y - SLAB, box.z0 + box.d - 1 + cfg.thick - inset],
      ['top'],
    )
    make.mesh(footing, make.surface(spec.foundation.surface), root)
  }

  // --- stairs: whole, and cut low with the wall they run along ---------------------------------------
  const stairViews: Array<{ side: WallRun; full: Obj; low: Obj; cells: Cell[] }> = []
  const boards: Array<{ x0: number; x1: number; z0: number; z1: number; y: number }> = []
  const support = (x0: number, x1: number, z0: number, z1: number, y: number) => void boards.push({ x0, x1, z0, z1, y })
  const builders = () => ({ body: new MeshBuilder(tiles), tread: new MeshBuilder(tiles), trim: new MeshBuilder(tiles), rail: new MeshBuilder(tiles) })
  const drawStairs = (b: ReturnType<typeof builders>, look: StairLook, parent: Obj) => {
    make.mesh(b.body, make.surface(look.body, { vertexColors: true }), parent)
    make.mesh(b.tread, make.surface(look.tread, { vertexColors: true }), parent)
    make.mesh(b.trim, trimMat, parent)
    make.mesh(b.rail, make.surface(look.rail), parent)
  }
  for (const f of spec.flights ?? []) {
    const side = runs.find((r) => r.out[0] === f.wall.x && r.out[1] === f.wall.z)
    if (!side) continue
    const full = new T.Group()
    const low = new T.Group()
    root.add(full, low)
    const whole = { ...builders(), support }
    buildFlight(whole, f, Y, f.height, f.closed, cfg.stairs)
    drawStairs(whole, f.look, full)
    full.traverse((o) => (o.castShadow = true))
    const cut = builders()
    buildCutFlight(cut, f, Y, f.height, cfg.lowHeight, cfg.stairs)
    drawStairs(cut, f.look, low)
    const last = f.cells[f.cells.length - 1]!
    stairViews.push({ side, full, low, cells: [...f.cells, { x: last.x + f.dir.x, z: last.z + f.dir.z }] })
  }
  for (const w of spec.wells ?? []) {
    const b = { ...builders(), shaft: new MeshBuilder(tiles), support }
    buildWell(b, w, Y, w.slope, cfg.wellDepth, cfg.wellDark, cfg.stairs)
    drawStairs(b, w.look, root)
    make.mesh(b.shaft, make.surface(spec.foundation?.surface ?? w.look.body, { vertexColors: true }), root)
  }
  if (boards.length) make.own({ dispose: api.render.ground.addTreads(boards) })
  const cutStairs = stairViews.map((v) => ({ side: v.side.side, cells: v.cells }))

  // --- walls ---------------------------------------------------------------------------------------
  interface RunView {
    run: WallRun
    full: Obj
    low: Obj
  }
  const views: RunView[] = []
  const boxOn = boxesOn(Y)
  // the floor slab under the room, seen in cross-section past the low walls: a sill all round, standing out a
  // little, that the walls go down into (edges that only met would let the dark behind through as a dotted line)
  const slab = new MeshBuilder(tiles)
  for (const run of runs) {
    const end = alongX(run) ? LIP : 0
    boxOn(slab, run, run.from - end, run.to + end, -SLAB, -LIP, -LIP, cfg.thick + LIP, ['bottom'])
  }
  make.mesh(slab, trimMat, root)
  const sconces: Sconce[] = []
  const windows: Opening[] = []
  for (const run of runs) {
    const full = new T.Group()
    const low = new T.Group()
    root.add(full, low)
    views.push({ run, full, low })
    for (const [group, height, cutaway] of [
      [full, H, false],
      [low, cfg.lowHeight, true],
    ] as const) {
      const paper = new MeshBuilder(tiles)
      const wood = new MeshBuilder(tiles)
      const trim = new MeshBuilder(tiles)
      const wainH = look.wainscot ? wainscotTop(look.wainscot.height, height, sill) : 0
      const pieces = wallPieces(
        run,
        height,
        { top: openingTop(height, cfg.doorTop) },
        cutaway ? { sill: height, top: height } : { sill: sill, top: cfg.windowTop },
      )
      for (const p of pieces) {
        // wainscot below, paper above; the wall's top gets a cap of trim
        const y0 = p.y0 > 0 ? p.y0 : -FOOT
        if (wainH > p.y0) boxOn(wood, run, p.a, p.b, y0, Math.min(p.y1, wainH), 0, cfg.thick, ['top', 'bottom'])
        if (p.y1 > Math.max(p.y0, wainH)) boxOn(paper, run, p.a, p.b, wainH > 0 ? Math.max(p.y0, wainH) : y0, p.y1, 0, cfg.thick, ['top', 'bottom'])
        if (p.y1 >= height - 1e-6) boxOn(trim, run, p.a, p.b, p.y1, p.y1 + 0.04, -0.02, cfg.thick + 0.02)
      }
      // the cornice goes on over the door
      if (!cutaway && cfg.cornice > 0) boxOn(trim, run, run.from, run.to, height - cfg.cornice, height, -cfg.trimDepth * 1.4, 0.001, ['top'])
      // trims along the wall, broken by the door
      const spans: Array<[number, number]> = []
      let at = run.from
      for (const o of run.openings) {
        if (o.kind !== 'door') continue
        if (o.a > at) spans.push([at, o.a])
        at = o.b
      }
      if (run.to > at) spans.push([at, run.to])
      for (const [a, b] of spans) {
        const into = run.out[0] + run.out[1] > 0 ? -1 : 1
        if (cfg.baseboard > 0) trim.moulding(alongX(run), a, b, Y, Y + Math.min(height, cfg.baseboard), run.plane, into, cfg.trimDepth)
        if (look.wainscot && wainH < height) trim.moulding(alongX(run), a, b, Y + wainH - 0.06, Y + wainH + 0.04, run.plane, into, cfg.trimDepth * 0.8)
      }
      for (const o of run.openings) {
        const top = o.kind === 'door' ? openingTop(height, cfg.doorTop) : cutaway ? height : cfg.windowTop
        const f = cfg.frame
        // reveals: the inside of the opening, through the wall
        if (o.kind === 'window' && !cutaway) {
          windows.push({ run, a: o.a, b: o.b })
          boxOn(trim, run, o.a - f, o.b + f, sill - 0.06, sill, -0.14, 0) // sill
          boxOn(trim, run, o.a, o.b, sill - 0.06, sill, 0, cfg.thick) // …and on through the wall, under the glass
          boxOn(trim, run, o.a - f, o.a + EDGE, sill, top + f, -cfg.trimDepth, 0.001) // frame
          boxOn(trim, run, o.b - EDGE, o.b + f, sill, top + f, -cfg.trimDepth, 0.001)
          boxOn(trim, run, o.a - f, o.b + f, top - EDGE, top + f, -cfg.trimDepth, 0.001)
          const mid = (o.a + o.b) / 2
          boxOn(trim, run, mid - 0.025, mid + 0.025, sill, top, cfg.thick * 0.45, cfg.thick * 0.55) // mullion
          boxOn(trim, run, o.a, o.b, (sill + top) / 2 - 0.025, (sill + top) / 2 + 0.025, cfg.thick * 0.45, cfg.thick * 0.55)
          boxOn(paper, run, o.a, o.b, top - 0.001, top, 0, cfg.thick)
          // a lamp on each side of a run of windows
          const ax = alongX(run)
          const [p] = across(run, -0.12, -0.12)
          for (const at of [o.a - cfg.lampAside, o.b + cfg.lampAside]) {
            if (at < run.from + 0.5 || at > run.to - 0.5) continue
            if (sconces.some((s) => s.run === run && Math.abs((ax ? s.x : s.z) - at) < 1.2)) continue
            sconces.push({ x: ax ? at : p, y: Y + cfg.lampHeight, z: ax ? p : at, run })
          }
        }
        if (o.kind === 'door') {
          boxOn(trim, run, o.a - f, o.a + EDGE, -FOOT, top + (cutaway ? 0 : f), -cfg.trimDepth, cfg.thick + 0.02) // jambs
          boxOn(trim, run, o.b - EDGE, o.b + f, -FOOT, top + (cutaway ? 0 : f), -cfg.trimDepth, cfg.thick + 0.02)
          if (!cutaway) {
            boxOn(trim, run, o.a - f, o.b + f, top, top + f, -cfg.trimDepth, cfg.thick + 0.02)
            // the door itself, closed, set into the wall, with panels and a knob
            const door = new MeshBuilder(tiles)
            boxOn(door, run, o.a + 0.01, o.b - 0.01, 0.01, top - 0.01, cfg.thick * 0.55, cfg.thick * 0.75)
            const w = o.b - o.a
            for (const [y0, y1] of [
              [0.25, top * 0.45],
              [top * 0.52, top - 0.22],
            ] as const)
              for (let k = 0; k < Math.max(1, Math.round(w)); k++) {
                const a = o.a + k * (w / Math.max(1, Math.round(w)))
                boxOn(door, run, a + 0.16, a + w / Math.max(1, Math.round(w)) - 0.16, y0, y1, cfg.thick * 0.5, cfg.thick * 0.55)
              }
            make.mesh(door, doorMat, group)
            const knob = new MeshBuilder(tiles)
            const kx = o.b - 0.2
            boxOn(knob, run, kx - 0.05, kx + 0.05, top * cfg.knobHeight - 0.05, top * cfg.knobHeight + 0.05, cfg.thick * 0.42, cfg.thick * 0.55)
            make.mesh(knob, trimMat, group)
          }
          boxOn(trim, run, o.a, o.b, -FOOT, 0.03, -0.02, cfg.thick) // threshold
          if (!cutaway) {
            // a mat in front of the door, inside (thin: shoes stand on it, not in it)
            const mat = new MeshBuilder(tiles)
            boxOn(mat, run, o.a + 0.08, o.b - 0.08, 0, 0.018, -0.95, -0.08)
            make.mesh(mat, matMat, root)
          }
        }
      }
      make.mesh(paper, wallMat, group)
      if (wainMat) make.mesh(wood, wainMat, group)
      make.mesh(trim, trimMat, group)
    }
  }

  for (const c of spec.lamps ?? []) {
    const run = runs.find((r) => r.side === sideOf(box, c.x, c.z))
    if (!run) continue
    const [p] = across(run, -0.12, -0.12)
    sconces.push(alongX(run) ? { x: c.x + 0.5, y: Y + cfg.lampHeight, z: p, run } : { x: p, y: Y + cfg.lampHeight, z: c.z + 0.5, run })
  }

  const windowed = drawWindows(room, windows, trimMat, curtainMat)
  const lamps = drawSconces(room, sconces, trimMat)

  let lastYaw = NaN
  // the walls drawn low let clicks through to the floor and things behind them
  const low = new Set<Side>()
  let lowVersion = 0
  make.own({ dispose: api.world.pickThrough((x, y, z) => low.size > 0 && cutAway(box, Y, low, x, y, z, cutStairs)) })
  return {
    setCurtains: (closed) => windowed.setCurtains(closed),
    update(now, dt, on) {
      if (now.yaw !== lastYaw) {
        lastYaw = now.yaw
        let changed = false
        for (const v of views) {
          const near = facesCamera(v.run.out, now.yaw)
          v.full.visible = !near
          v.low.visible = near
          if (near === low.has(v.run.side)) continue
          changed = true
          if (near) low.add(v.run.side)
          else low.delete(v.run.side)
        }
        // (the camera turns a little every frame: what is worked out for the low walls waits until others are)
        if (changed) lowVersion++
        for (const v of stairViews) {
          const near = low.has(v.side.side)
          v.full.visible = !near
          v.low.visible = near
        }
        windowed.turn(now.yaw)
        lamps.turn(now.yaw)
      }
      windowed.update(now, dt, low, lowVersion)
      lamps.update(now, on)
    },
  }
}
