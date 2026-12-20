/**
 * The fishing plugin itself, over a pond drawn cell by cell (HEY-159, HEY-44): the fish that bit is the one
 * caught, a scare takes the bite with it, and a cast never hangs on a fish that cannot reach the bobber.
 */
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fishing from '../src/plugins/fishing'
import { clearSwimLine } from '../src/plugins/fishing/swim'
import type { Entity } from '../src/engine/types'
import { fakeGame, nothing, STAND } from './helpers/fakeApi'

/** Cells of water ('x,z'): all of one kind. */
function pond(x0: number, x1: number, z0: number, z1: number, into = new Set<string>()) {
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) into.add(`${x},${z}`)
  return into
}

function game(cells: Set<string>, config: Record<string, unknown> = {}) {
  const g = fakeGame()
  const wet = (x: number, z: number) => cells.has(`${x},${z}`)
  g.registry('blocks').register({ id: 'core:water', tags: ['core:liquid'] } as never, 'test')
  g.api.world = {
    ...(g.api.world as object),
    height: 16,
    getBlock: (x: number, y: number, z: number) => (y < STAND ? 'core:grass' : y === STAND && wet(x, z) ? 'core:water' : 'air'),
  }
  g.api.config = { define: (s: { parse(v: unknown): unknown }) => s.parse({ maxFish: 0, ...config }), onChange: () => {} }
  const bobbers: THREE.Object3D[] = []
  g.api.render = {
    three: THREE,
    add: <O>(o: O) => o,
    stylize: <M>(m: M) => m,
    voxelModel: () => {
      const o = new THREE.Object3D()
      bobbers.push(o)
      return o
    },
    shake: () => {},
  }
  // the rod in the hand: how far it leans (no model is drawn here, so the line starts before the angler)
  const leans: number[] = []
  g.services['items:held'] = { lean: (_a: Entity, r: number) => void leans.push(r), tip: () => false }
  const systems: Array<{ id: string; run(c: { dt: number }): void }> = []
  g.api.systems = { add: (s: (typeof systems)[0]) => void systems.push(s) }
  const commands: Record<string, { run(): string }> = {}
  g.api.commands = { register: (c: { name: string; run(): string }) => void (commands[c.name] = c) }
  g.services['terrain:water'] = { kindAt: (x: number, z: number) => (wet(x, z) ? 'pond' : null) }
  // each fish a species of its own, in the order they come: 'test:1', 'test:2', …
  let n = 0
  const caught: string[] = []
  g.services['collection:catalog'] = {
    pick: () => (n++, { id: `test:${n}`, name: `test:${n}`, size: 2, model: 'none', place: ['pond'] }),
    celebrate: (_a: Entity, id: string) => void caught.push(id),
  }
  g.load(fishing)
  const player = g.spawn({ player: {}, transform: { x: 11.5, y: STAND, z: 11.5, rotY: Math.PI / 2 } })
  const frame = (dt = 0.05) => systems.forEach((s) => s.run({ dt }))
  const label = () => (g.registry('interactions').get('fishing:reel') as unknown as { label(): string }).label()
  /** Frames until `until` holds or the seconds run out; whether it held. */
  const wait = (until: () => boolean, seconds: number) => {
    for (let t = 0; t < seconds; t += 0.05) {
      if (until()) return true
      frame()
    }
    return until()
  }
  const shadows = () => commands.fish!.run()
  return {
    g,
    player,
    frame,
    label,
    wait,
    shadows,
    caught,
    bobbers,
    leans,
    cast: (x: number, z: number) => g.act('fishing:cast', { actor: player, x, z }),
    reel: () => g.act('fishing:reel', { actor: player }),
  }
}

/** A seeded `Math.random`, so a run is the same every time. */
function seeded(seed: number) {
  let s = seed >>> 0
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32
}

beforeEach(() => {
  vi.spyOn(Math, 'random').mockImplementation(seeded(42))
  // the bite's "!" is drawn on a canvas
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => nothing }) })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('fishing', () => {
  it('a straight swim across a bank is not clear', () => {
    const cells = pond(0, 2, 0, 0, pond(0, 2, 4, 4))
    const inPond = (x: number, z: number) => cells.has(`${x},${z}`)
    expect(clearSwimLine(0.5, 0.5, 2.5, 0.5, inPond)).toBe(true)
    expect(clearSwimLine(0.5, 0.5, 0.5, 4.5, inPond)).toBe(false)
  })

  it('catches exactly the fish that bit', () => {
    const f = game(pond(12, 18, 8, 14))
    expect(f.cast(12, 11)).toBe(true)
    expect(f.wait(() => f.label() === 'Подсечь!', 40)).toBe(true)
    const bit = /^(\S+) \(pond\) nibble/m.exec(f.shadows())?.[1]
    expect(bit).toBeTruthy()
    expect(f.reel()).toBe(true)
    expect(f.caught).toEqual([bit])
  })

  it.each(['room', 'world', 'load'])('clears a biting fish and its float on %s, then permits a fresh cast', (mode) => {
    const f = game(pond(12, 18, 8, 14))
    f.cast(12, 11)
    expect(f.wait(() => f.label() === 'Подсечь!', 40)).toBe(true)
    const float = f.bobbers.at(-1)!
    const group = float.parent!
    const previous = f.shadows()
    if (mode === 'world') f.g.events.emit('world:generated', { seed: 9, ms: 1 })
    if (mode === 'load') f.g.events.emit('session:started', { loaded: true, slot: 'new' })
    if (mode === 'room') {
      f.g.events.emit('interior:changed', { id: 'test:room' })
      expect(group.visible).toBe(false)
      f.g.events.emit('interior:changed', { id: null })
    }
    expect(float.parent).toBeNull()
    expect(f.shadows()).toBe('рядом нет рыб')
    expect(f.caught).toEqual([])
    expect(f.cast(12, 11)).toBe(true)
    expect(f.wait(() => f.label() === 'Подсечь!', 40)).toBe(true)
    expect(f.shadows()).not.toBe(previous)
    expect(f.reel()).toBe(true)
    expect(f.caught).toHaveLength(1)
  })

  it('the rod bends with the cast, and the line is reeled in before it is put away (HEY-162)', () => {
    const f = game(pond(12, 18, 8, 14))
    f.cast(12, 11)
    const bobber = f.bobbers.at(-1)!
    f.frame()
    // the cast flicks the rod: it leans, and not as it is carried
    expect(f.leans.at(-1)).not.toBe(0)
    expect(f.wait(() => f.label() === 'Подсечь!', 40)).toBe(true)
    const afloat = bobber.position.clone()
    f.reel()
    // caught, and the bobber is still there: it comes back to the rod, up off the water
    f.frame()
    expect(bobber.parent).not.toBeNull()
    expect(bobber.position.y).toBeGreaterThan(afloat.y)
    expect(f.leans.at(-1)).toBeGreaterThan(0)
    // then line and bobber are put away and the rod is carried as before
    expect(f.wait(() => bobber.parent === null, 2)).toBe(true)
    expect(f.leans.at(-1)).toBe(0)
    // a new cast while the last line is still coming in puts that one away at once
    f.cast(12, 11)
    const second = f.bobbers.at(-1)!
    f.frame()
    f.player.transform!.x += 1
    f.frame()
    f.cast(12, 11)
    expect(second.parent).toBeNull()
  })

  it('a scare takes the bite with it: the next fish is not caught at once, and the one caught is the one that bit', () => {
    const f = game(pond(12, 18, 8, 14), { runScareRadius: 10 })
    f.cast(12, 11)
    expect(f.wait(() => f.label() === 'Подсечь!', 40)).toBe(true)
    const first = /^(\S+) \(pond\) nibble/m.exec(f.shadows())?.[1]
    // a run on the spot: the fish on the line darts off
    f.player.player!.gait = 'run'
    f.frame()
    f.player.player!.gait = 'walk'
    expect(f.label()).not.toBe('Подсечь!')
    // the next one on its way in is waited for, not caught
    expect(f.wait(() => f.label() === 'Ждать поклёвки', 40)).toBe(true)
    expect(f.reel()).toBe(false)
    expect(f.caught).toEqual([])
    expect(f.wait(() => f.label() === 'Подсечь!', 40)).toBe(true)
    const second = /^(\S+) \(pond\) nibble/m.exec(f.shadows())?.[1]
    expect(second).toBeTruthy()
    expect(second).not.toBe(first)
    f.reel()
    expect(f.caught).toEqual([second])
  })

  it('a fish swims in only from where it can reach the bobber', () => {
    // the bobber's water is two cells; another pond lies across a bank, within reach of noticing
    const cells = pond(12, 13, 11, 11, pond(13, 15, 14, 16))
    const f = game(cells)
    f.cast(12, 11)
    expect(f.wait(() => f.label() === 'Подсечь!', 40)).toBe(true)
    f.reel()
    expect(f.caught).toHaveLength(1)
  })

  it('a fish that does not reach the bobber in time gives up, and the cast goes on', () => {
    const f = game(pond(12, 18, 8, 14), { approachSpeed: 0.1, approachTimeout: 1 })
    f.cast(12, 11)
    expect(f.wait(() => f.label() === 'Ждать поклёвки', 20)).toBe(true)
    expect(f.wait(() => f.label() === 'Вытянуть удочку', 3)).toBe(true)
    expect(f.shadows()).toMatch(/flee/)
  })
})
