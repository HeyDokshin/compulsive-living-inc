/** Inside the island office: its floor plan and what stands there, Капа in her chair, the island in small. */
import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Config } from '../../../src/plugins/administration/config'
import { carve, onChart, onModel, relief, type Land } from '../../../src/plugins/administration/island'
import { seatKapa } from '../../../src/plugins/administration/keeper'
import { cellKey, deskShot, HALL_D, HALL_W, planHall, type DeskShot } from '../../../src/plugins/administration/layout'
import { hello, pageLine } from '../../../src/plugins/administration/reception'
import '../../../src/plugins/administration/strings'
import { DressingSchema } from '../../../src/plugins/rooms/dressing'
import visitors, { type Visitors } from '../../../src/plugins/visitors'
import { t, type Entity, type PluginApi } from '../../../src/sdk'
import { turnTo } from '../../../src/shared/seatedKeeper'
import { setLocale } from '../../../src/engine/i18n/i18n'
import { repoPath } from '../../helpers/content'
import { fakeGame, nothing } from '../../helpers/fakeApi'

const cfg = Config.parse({}).hall
const LEVELS = [1, 2, 3, 4, 5]
const read = (path: string): Array<{ id: string }> => {
  const d = JSON5.parse(readFileSync(repoPath(path), 'utf8')) as { entries: Array<{ id: string }> } | Array<{ id: string }>
  return Array.isArray(d) ? d : d.entries
}

describe('the floor plan', () => {
  it('leaves a way from the door to the desk, the shelves, the island on its table and the bench at every level', () => {
    for (const level of LEVELS) {
      const p = planHall(100, 200, level)
      const free = (x: number, z: number) => x > 100 && z > 200 && x < 100 + HALL_W - 1 && z < 200 + HALL_D - 1 && !p.solid.has(cellKey(x, z))
      const start = { x: Math.floor(p.entry.x), z: Math.floor(p.entry.z) }
      expect(free(start.x, start.z)).toBe(true)
      const seen = new Set([cellKey(start.x, start.z)])
      const queue = [start]
      for (const c of queue)
        for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          // prettier-ignore
          const n = { x: c.x + dx, z: c.z + dz }
          if (!free(n.x, n.z) || seen.has(cellKey(n.x, n.z))) continue
          seen.add(cellKey(n.x, n.z))
          queue.push(n)
        }
      const reached = (cells: ReadonlyArray<{ x: number; z: number }>) =>
        cells.some((c) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => seen.has(cellKey(c.x + dx!, c.z + dz!)))) // prettier-ignore
      for (const [what, cells] of Object.entries({ desk: p.desk, shelves: p.shelves, table: p.table, bench: [{ x: 112, z: 206 }] }))
        expect(reached(cells), `${what} at level ${level}`).toBe(true)
      // she has the place behind the desk to herself
      expect(seen.has(cellKey(Math.floor(p.seat.x), Math.floor(p.seat.z)))).toBe(false)
    }
  })

  it('only grows: what stood there stays', () => {
    for (const level of LEVELS.slice(1)) {
      const before = planHall(0, 0, level - 1).solid
      const now = planHall(0, 0, level).solid
      expect([...before].every((k) => now.has(k))).toBe(true)
    }
  })

  it('has a cell for all that stands on the floor, from the level it is there', () => {
    const list = read('content/administration/rooms.dressing.json5').map((e) => DressingSchema.parse(e))
    const models = new Set(['administration', 'decor', 'house'].flatMap((pack) => read(`content/${pack}/models.json5`).map((m) => m.id)))
    expect(list.filter((e) => e.model && !models.has(e.model)).map((e) => e.model)).toEqual([])
    const bare: string[] = []
    for (const e of list) {
      if (e.wall || e.flat) continue
      for (const [x, y, z] of e.at) if (y === 0 && !planHall(0, 0, e.level ?? 1).solid.has(cellKey(Math.floor(x!), Math.floor(z!)))) bare.push(e.id)
    }
    expect(bare).toEqual([])
    // every level brings something
    for (const level of LEVELS) expect(list.some((e) => (e.level ?? 1) === level)).toBe(true)
  })
})

describe('Капа at her desk', () => {
  const seat = { x: 7, z: 1.62, rotY: 0 }
  function hall() {
    const g = fakeGame()
    const poses: Array<string | null> = []
    const looks: unknown[] = []
    g.services['characters:pose'] = {
      set: (_e: Entity, p: string | null) => void poses.push(p),
      gaze: (_e: Entity, at: unknown) => void looks.push(at),
      habits: () => {},
    }
    Object.assign(g.api, {
      systems: { add: () => {} },
      interiors: { current: 'administration:hall', changing: false, roomAt: () => null },
      render: new Proxy(
        { three: THREE, models: { voxel: () => new THREE.Group(), breadth: () => null } },
        { get: (o, k) => (k in o ? o[k as never] : nothing) },
      ),
    })
    g.load(visitors)
    const people = g.services['visitors:people'] as Visitors
    const keeper = seatKapa(g.api as unknown as PluginApi, cfg)
    const visitor = { x: 7, y: 9, z: 8.5 }
    const run = (seconds: number) => {
      for (let s = 0; s < seconds; s += 0.1) keeper.update(0.1, seat, 9, visitor)
    }
    const kapas = () => [...g.entities].filter((e) => e.visitor?.id === 'kapa')
    return { g, people, keeper, visitor, run, kapas, poses, looks }
  }

  it('sits with her hips on the seat, sees who comes in, waves, and writes on', () => {
    const h = hall()
    h.keeper.greet()
    h.run(0.3)
    expect(h.kapas()).toHaveLength(1)
    expect(h.keeper.sitting).toBe(h.kapas()[0])
    expect(h.kapas()[0]!.transform!.y).toBeCloseTo(9 + cfg.seat - cfg.hips)
    h.run(cfg.notice + 0.5)
    expect(h.poses.at(-1)).toBe('seatedWaveL')
    expect(h.looks.at(-1)).toBe(h.visitor)
    h.run(cfg.wave + 1)
    expect(h.poses.at(-1)).toBe('writing')
    expect(h.looks.at(-1)).toBeNull()
    // one walks up to the desk: she looks up
    h.visitor.z = 3.5
    h.run(0.2)
    expect(h.poses.at(-1)).toBe('seated')
    h.run(cfg.attention + 0.5)
    expect(h.poses.at(-1)).toBe('writing')
  })

  it('is one: whoever else wants her has her, and she is back when they are done', () => {
    const h = hall()
    // a lesson keeps her outside
    h.people.put('kapa', { x: 40, y: 5, z: 40, rotY: 0 }, { stay: true })
    h.run(1)
    expect(h.keeper.sitting).toBeNull()
    expect(h.kapas().map((e) => e.transform!.x)).toEqual([40])
    h.people.release('kapa')
    h.run(0.2)
    expect(h.kapas()).toHaveLength(1)
    expect(h.keeper.sitting!.transform!.x).toBe(seat.x)
    // an island is loaded where it was left: the story's people are cleared, she sits down again
    h.g.events.emit('session:started', { loaded: true, slot: 'test' } as never)
    expect(h.keeper.sitting).toBeNull()
    h.run(0.2)
    expect(h.kapas()).toHaveLength(1)
  })

  it('gets up when somebody calls her over: her chair does not hold her', () => {
    const h = hall()
    h.run(0.3)
    const kapa = h.keeper.sitting!
    expect(h.looks.at(-1)).toBeNull()
    // (on her way: a scene that began in the room walks her to the visitor)
    h.people.there = () => false
    h.people.busy = () => true
    kapa.transform!.x = 9
    h.run(0.3)
    expect(h.keeper.sitting).toBeNull()
    expect(kapa.transform!.x).toBe(9)
    expect(h.poses.at(-1)).toBeNull()
    // (and her eyes are her own again, as everyone's: not told to look at nobody)
    expect(h.looks.at(-1)).toBeUndefined()
    expect(h.kapas()).toHaveLength(1)
  })

  it('has one pen: in her paw while she writes, else in the ink', () => {
    const h = hall()
    expect(h.keeper.penOut).toBe(false)
    h.run(cfg.attention + 1)
    // (no body to put it into yet)
    expect(h.keeper.penOut).toBe(false)
    const paw = new THREE.Group()
    paw.add(Object.assign(new THREE.Group(), { name: 'armR' }))
    h.kapas()[0]!.view = new THREE.Group().add(paw) as never
    h.run(0.2)
    expect(h.keeper.penOut).toBe(true)
    expect(paw.children[1]!.visible).toBe(true)
    h.visitor.z = 3.5
    h.run(0.1)
    expect(h.keeper.penOut).toBe(false)
    expect(paw.children[1]!.visible).toBe(false)
  })

  it('is not there while a scene plays, and is gone with the visitor', () => {
    const h = hall()
    h.g.services['scenes:play'] = { current: { value: 'some:scene' } }
    h.run(0.3)
    expect(h.kapas()).toHaveLength(0)
    h.g.services['scenes:play'] = { current: { value: null } }
    h.run(0.3)
    expect(h.kapas()).toHaveLength(1)
    h.keeper.leave()
    expect(h.kapas()).toHaveLength(0)
  })

  it('turns no further than her chair goes', () => {
    expect(turnTo(seat, { x: 7, z: 8 }, 0.7)).toBeCloseTo(0)
    expect(turnTo(seat, { x: 13, z: 1.7 }, 0.7)).toBeCloseTo(0.7)
    expect(turnTo(seat, { x: 1, z: 1 }, 0.7)).toBeCloseTo(-0.7)
  })

  it('has a word for every hour and page, in both languages', () => {
    const keys = [0, 6, 13, 20, 23].flatMap((hour) => [0, 1, 2, 3].map((n) => hello(hour, n)))
    const desk = (level: number) =>
      ({ state: { value: { level } }, next: () => (level < 5 ? {} : null), catalog: () => (level < 3 ? [] : [{}]), buildingsLevel: 2 }) as never
    keys.push(...([1, 5] as const).flatMap((level) => (['people', 'buildings', 'catalog', 'growth'] as const).map((tab) => pageLine(tab, desk(level)))))
    // (of a page that is closed yet she does not say to leaf through it)
    expect(pageLine('catalog', desk(1))).not.toBe(pageLine('catalog', desk(3)))
    expect(pageLine('growth', desk(5))).not.toBe(pageLine('growth', desk(4)))
    for (const lang of ['ru', 'en'] as const) {
      setLocale(lang)
      expect(keys.filter((k) => t(k) === k)).toEqual([])
    }
    setLocale('ru')
  })
})

describe('the close-up at the desk', () => {
  const shot = (px: number, aspect: number) => {
    const out: DeskShot = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, zoom: 1, clip: 1 }
    deskShot(out, { x: 7, z: 1.62 }, { x: px, z: 3.5 }, 9, aspect, cfg.shot)
    /** How far right of the picture's middle something is. */
    const across = (x: number, z: number) => (x - out.x) * Math.cos((out.yaw * Math.PI) / 180) - (z - out.z) * Math.sin((out.yaw * Math.PI) / 180)
    return { out, kapa: across(7, 1.62), player: across(px, 3.5) }
  }

  it('sees Капа’s face past the player, whichever side they stand, and leaves the right half to the window', () => {
    for (const px of [4.3, 5.5, 7, 8.6, 9.7]) {
      const { out, kapa, player } = shot(px, 1.7)
      expect(Math.abs(kapa - player)).toBeGreaterThan(0.9)
      expect(Math.max(kapa, player)).toBeLessThan(0)
      // both within the picture's left half, whole
      expect(Math.min(kapa, player) * out.zoom).toBeGreaterThan(-17)
    }
  })

  it('on a narrow screen has them in the upper half', () => {
    const { out, kapa, player } = shot(7, 0.5)
    expect((kapa + player) / 2).toBeCloseTo(0)
    expect(out.y).toBeLessThan(9 + cfg.shot.height)
    expect(out.zoom).toBeLessThan(cfg.shot.zoom)
  })
})

describe('the island in small', () => {
  /** A place 20 × 10 with land 8 × 4 in it, a hill at one end. */
  const land: Land = {
    x: 100,
    z: 50,
    w: 20,
    d: 10,
    kind: Array.from({ length: 200 }, (_, i) => (i % 20 >= 6 && i % 20 < 14 && Math.floor(i / 20) >= 3 && Math.floor(i / 20) < 7 ? 3 : 0)),
    height: Array.from({ length: 200 }, (_, i) => (i % 20 >= 10 ? 9 : 5)),
    land: { x: 106, z: 53, w: 8, d: 4 },
  }
  const opts = { width: 1.6, step: 1, rise: 2, margin: 1, water: (k: number) => k === 0 }

  it('has the shape of the land: flat sea round it, the hill higher', () => {
    const r = relief(land, opts)
    expect(r.at(101, 51)).toBe(0)
    expect(r.at(108, 55)).toBeGreaterThan(0)
    expect(r.at(112, 55)).toBeGreaterThan(r.at(108, 55) * 3)
    const xs = Array.from(r.position).filter((_, i) => i % 3 === 0)
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([expect.closeTo(-0.8), expect.closeTo(0.8)])
    expect(r.index.length % 3).toBe(0)
    expect(Math.max(...r.index)).toBeLessThan(r.position.length / 3)
  })

  it('puts a place of the island on the model and on the map', () => {
    expect(onModel(land, 1, 1.6, 110, 55)).toEqual({ x: 0, z: 0 })
    expect(onModel(land, 1, 1.6, 101, 55)).toBeNull()
    const m = onChart(land, 540, 300, 20)
    // the middle of the land in the middle of the sheet, all of it within the margins
    expect([m.x + 10 * m.k, m.y + 5 * m.k]).toEqual([expect.closeTo(270), expect.closeTo(150)])
    expect(8 * m.k).toBeLessThanOrEqual(500)
    expect(4 * m.k).toBeLessThanOrEqual(260)
  })

  it('carves houses and trees of whole triangles', () => {
    const cut = carve([
      { x: 0, y: 0, z: 0, size: 1, wall: [1, 1, 1], roof: [1, 0, 0] },
      { x: 1, y: 0, z: 0, size: 1, wall: null, roof: [0, 1, 0] },
    ])
    expect(cut.position.length).toBe(cut.color.length)
    expect(cut.position.length % 9).toBe(0)
  })
})
