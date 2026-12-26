/**
 * The fishing plugin itself, over a pond drawn cell by cell (HEY-159, HEY-44): the fish that bit is the one
 * caught, a scare takes the bite with it, and a cast never hangs on a fish that cannot reach the bobber.
 */
import * as THREE from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import fishing from '../../../src/plugins/fishing'
import { RockClearance } from '../../../src/plugins/boulders/clearance'
import { clearSwimLine, stepOrganicSwim, pickWaterFleeTarget, type Wet } from '../../../src/plugins/fishing/swim'
import type { Entity } from '../../../src/engine/types'
import { fakeGame, nothing, STAND } from '../../helpers/fakeApi'

/** Cells of water ('x,z'): all of one kind. */
function pond(x0: number, x1: number, z0: number, z1: number, into = new Set<string>()) {
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) into.add(`${x},${z}`)
  return into
}

function game(cells: Set<string>, config: Record<string, unknown> = {}, latePose = false, nothingLives = false) {
  const g = fakeGame()
  const rocks = new RockClearance(64)
  g.services['boulders:clearance'] = rocks
  const burst = vi.fn()
  const waterImpulse = vi.fn()
  g.api.fx = { burst }

  const wet = (x: number, z: number) => cells.has(`${x},${z}`)
  g.registry('blocks').register({ id: 'core:water', tags: ['core:liquid'] } as never, 'test')
  g.api.world = {
    ...(g.api.world as object),
    height: 16,
    getBlock: (x: number, y: number, z: number) => (y < STAND ? 'core:grass' : y === STAND && wet(x, z) ? 'core:water' : 'air'),
  }
  g.api.config = { define: (s: { parse(v: unknown): unknown }) => s.parse({ maxFish: 0, ...config }), onChange: () => {} }
  const bobbers: THREE.Object3D[] = []
  let contact: { x: number; y: number; z: number; radius: number; strength: number } | null = null
  const current = { x: 1, z: 0, strength: 0 }
  const scene = new THREE.Scene()
  let afterPose: (() => void) | undefined
  let handTip: { x: number; y: number; z: number } | undefined
  g.api.render = {
    three: THREE,
    add: <O extends THREE.Object3D>(o: O) => (scene.add(o), o),
    views: { afterPose: (fn: () => void) => (afterPose = fn) },
    stylize: <M>(m: M) => m,
    models: {
      voxel: () => {
        const o = new THREE.Object3D()
        bobbers.push(o)
        return o
      },
    },
    shake: () => {},
    water: { impulse: waterImpulse, setContact: (next: typeof contact) => void (contact = next ? { ...next } : null) },
  }
  // the rod in the hand: how far it leans (no model is drawn here, so the line starts before the angler)
  const leans: number[] = []
  g.services['items:held'] = {
    lean: (_a: Entity, r: number) => void leans.push(r),
    tip: (_a: Entity, out: object) => (handTip ? !!Object.assign(out, handTip) : false),
  }
  const systems: Array<{ id: string; run(c: { dt: number }): void }> = []
  g.api.systems = { add: (s: (typeof systems)[0]) => void systems.push(s) }
  const commands: Record<string, { run(): string }> = {}
  g.api.commands = { register: (c: { name: string; run(): string }) => void (commands[c.name] = c) }
  g.services['terrain:water'] = { kindAt: (x: number, z: number) => (wet(x, z) ? 'pond' : null), flowAt: () => current }
  // each fish a species of its own, in the order they come: 'test:1', 'test:2', …
  let n = 0
  const caught: string[] = []
  g.services['collection:catalog'] = {
    pick: () => (nothingLives ? undefined : (n++, { id: `test:${n}`, name: `test:${n}`, size: 2, model: 'none', place: ['pond'] })),
    celebrate: (_a: Entity, id: string) => void caught.push(id),
  }
  g.load(fishing)
  const player = g.spawn({ player: {}, transform: { x: 11.5, y: STAND, z: 11.5, rotY: Math.PI / 2 } })
  const frame = (dt = 0.05) => {
    systems.forEach((s) => s.run({ dt }))
    if (!latePose) afterPose?.()
  }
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
    scene,
    pose: (tip: typeof handTip) => {
      handTip = tip
      afterPose?.()
    },
    label,
    wait,
    shadows,
    caught,
    bobbers,
    leans,
    rocks,
    burst,
    waterImpulse,
    current,
    contact: () => contact,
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
// (the spy and the stub are put back after every test: `restoreMocks`, `unstubGlobals` in vite.config.ts)

/** What the reel button says: a fish has bitten, one is on its way, the line is empty. */
const STRIKE = 'Подсечь!'
const WAIT = 'Ждать поклёвки'
const PULL = 'Вытянуть удочку'
/** What the `fish` command answers with no fish about. */
const NO_FISH = 'рядом нет рыб'
/** Where a float rides above the bed of its water, and where the water's surface is drawn (the splash, the meniscus). */
const FLOAT_Y = STAND + 0.75
const SURFACE_Y = STAND + 0.875
/** The ring a float sends out as it lands: how wide and how strong. */
const SPLASH = [0.36, 0.9] as const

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
    expect(f.wait(() => f.label() === STRIKE, 40)).toBe(true)
    const bit = /^(\S+) \(pond\) nibble/m.exec(f.shadows())?.[1]
    expect(bit).toBeTruthy()
    expect(f.reel()).toBe(true)
    expect(f.caught).toEqual([bit])
  })

  it('has one float: that of the rod is not there while it is out on the water', () => {
    const f = game(pond(12, 18, 8, 14))
    const view = new THREE.Group()
    const hangs = new THREE.Group()
    hangs.name = 'float'
    view.add(hangs)
    f.player.view = view
    f.cast(12, 11)
    f.frame()
    expect(hangs.visible).toBe(false)
    f.reel()
    expect(f.wait(() => hangs.visible, 5)).toBe(true)
  })

  it.each(['room', 'world', 'load'])('clears a biting fish and its float on %s, then permits a fresh cast', (mode) => {
    const f = game(pond(12, 18, 8, 14))
    f.cast(12, 11)
    expect(f.wait(() => f.label() === STRIKE, 40)).toBe(true)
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
    expect(f.shadows()).toBe(NO_FISH)
    expect(f.caught).toEqual([])
    expect(f.cast(12, 11)).toBe(true)
    expect(f.wait(() => f.label() === STRIKE, 40)).toBe(true)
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
    expect(f.wait(() => f.label() === STRIKE, 40)).toBe(true)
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

  it('keeps the caught model on the line until lift-off, then releases droplets once', () => {
    const f = game(pond(12, 18, 8, 14))
    f.cast(12, 11)
    expect(f.wait(() => f.label() === STRIKE, 40)).toBe(true)
    const group = f.bobbers.at(-1)!.parent!
    const caught = group.children.find((o) => o.name === 'fishing:swimmer')!
    const spray = group.getObjectByName('fishing:droplets') as THREE.InstancedMesh
    expect(caught).toBeDefined()
    expect(spray.count).toBe(0)
    const y = caught.position.y
    expect(f.reel()).toBe(true)
    expect(f.caught).toHaveLength(1)
    f.frame(1 / 60)
    expect(caught.parent).toBe(group)
    expect(f.wait(() => spray.count > 0, 1)).toBe(true)
    expect(caught.position.y).toBeGreaterThan(y)
    expect(f.wait(() => caught.parent === null, 1)).toBe(true)
    expect(f.wait(() => spray.count === 0, 1)).toBe(true)
    expect(f.caught).toHaveLength(1)
  })

  it('never makes catch droplets on a cancelled cast or after a world reset', () => {
    const f = game(pond(12, 18, 8, 14))
    f.cast(12, 11)
    const group = f.bobbers.at(-1)!.parent!
    const spray = group.getObjectByName('fishing:droplets') as THREE.InstancedMesh
    f.frame()
    f.reel()
    for (let i = 0; i < 60; i++) {
      f.frame(1 / 60)
      expect(spray.count).toBe(0)
    }
    expect(f.caught).toEqual([])
    f.cast(12, 11)
    expect(f.wait(() => f.label() === STRIKE, 40)).toBe(true)
    f.reel()
    f.g.events.emit('world:generated', { seed: 14, ms: 1 })
    for (let i = 0; i < 60; i++) {
      f.frame(1 / 60)
      expect(spray.count).toBe(0)
    }
    expect(f.caught).toHaveLength(1)
  })

  it('leans in local current, preserves the seam and line eye, and clears the meniscus when reeled', () => {
    const f = game(pond(12, 18, 8, 14), { helpAfter: 60 })
    f.current.strength = 1
    f.cast(12, 11)
    expect(f.contact()).toBeNull()
    for (let i = 0; i < 60; i++) f.frame(1 / 60)
    const bob = f.bobbers.at(-1)!
    expect(bob.rotation.z).toBeLessThan(-0.18)
    const seam = new THREE.Vector3(0, 2 / 16, 0).applyQuaternion(bob.quaternion).add(bob.position)
    expect(seam.x).toBeCloseTo(12.5, 6)
    expect(seam.z).toBeCloseTo(11.5, 6)
    const eye = new THREE.Vector3(0, 4.5 / 16, 0).applyQuaternion(bob.quaternion).add(bob.position)
    const line = bob.parent!.getObjectByName('fishing:line-air') as THREE.LineSegments<THREE.BufferGeometry>
    const end = line.geometry.drawRange.count - 1
    const xyz = line.geometry.getAttribute('position')
    expect(xyz.getX(end)).toBeCloseTo(eye.x, 5)
    expect(xyz.getY(end)).toBeCloseTo(eye.y, 5)
    expect(xyz.getZ(end)).toBeCloseTo(eye.z, 5)
    expect(f.contact()!.strength).toBeGreaterThan(0.5)
    expect(f.contact()!.y).toBeCloseTo(SURFACE_Y)
    f.current.strength = 0
    for (let i = 0; i < 60; i++) f.frame(1 / 60)
    expect(Math.abs(bob.rotation.z)).toBeLessThan(0.001)
    f.reel()
    expect(f.contact()).toBeNull()
    f.g.events.emit('session:started', { loaded: true, slot: 'other' })
    expect(f.contact()).toBeNull()
  })

  it('a scare takes the bite with it: the next fish is not caught at once, and the one caught is the one that bit', () => {
    const f = game(pond(12, 18, 8, 14), { runScareRadius: 10 })
    f.cast(12, 11)
    expect(f.wait(() => f.label() === STRIKE, 40)).toBe(true)
    const first = /^(\S+) \(pond\) nibble/m.exec(f.shadows())?.[1]
    expect(first).toBeTruthy()
    // a run on the spot: the fish on the line darts off
    f.player.player!.gait = 'run'
    f.frame()
    f.player.player!.gait = 'walk'
    expect(f.label()).not.toBe(STRIKE)
    // the next one on its way in is waited for, not caught
    expect(f.wait(() => f.label() === WAIT, 40)).toBe(true)
    expect(f.reel()).toBe(false)
    expect(f.caught).toEqual([])
    expect(f.wait(() => f.label() === STRIKE, 40)).toBe(true)
    const second = /^(\S+) \(pond\) nibble/m.exec(f.shadows())?.[1]
    expect(second).toBeTruthy()
    expect(second).not.toBe(first)
    f.reel()
    expect(f.caught).toEqual([second])
  })

  it('too early a pull loses nothing: the fish goes on nibbling, and it is the one caught', () => {
    const f = game(pond(12, 18, 8, 14))
    f.cast(12, 11)
    expect(f.wait(() => /nibble/.test(f.shadows()) && f.label() !== 'Подсечь!', 40)).toBe(true)
    const nibbling = /^(\S+) \(pond\) nibble/m.exec(f.shadows())?.[1]
    expect(f.reel()).toBe(false)
    expect(f.caught).toEqual([])
    expect(f.wait(() => f.label() === 'Подсечь!', 40)).toBe(true)
    expect(/^(\S+) \(pond\) nibble/m.exec(f.shadows())?.[1]).toBe(nibbling)
    f.reel()
    expect(f.caught).toEqual([nibbling])
  })

  it('where nothing lives now, no other fish comes instead: the cast stays empty', () => {
    const f = game(pond(12, 18, 8, 14), {}, false, true)
    f.cast(12, 11)
    expect(f.wait(() => f.label() === 'Подсечь!', 60)).toBe(false)
    expect(f.shadows()).toBe('рядом нет рыб')
    f.reel()
    expect(f.caught).toEqual([])
  })

  it('a fish swims in only from where it can reach the bobber', () => {
    // the bobber's water is two cells; another pond lies across a bank, within reach of noticing
    const cells = pond(12, 13, 11, 11, pond(13, 15, 14, 16))
    const f = game(cells)
    f.cast(12, 11)
    expect(f.wait(() => f.label() === STRIKE, 40)).toBe(true)
    f.reel()
    expect(f.caught).toHaveLength(1)
  })

  it('a fish that does not reach the bobber in time gives up, and the cast goes on', () => {
    const f = game(pond(12, 18, 8, 14), { approachSpeed: 0.1, approachTimeout: 1 })
    f.cast(12, 11)
    expect(f.wait(() => f.label() === WAIT, 20)).toBe(true)
    expect(f.wait(() => f.label() === PULL, 3)).toBe(true)
    expect(f.shadows()).toMatch(/flee/)
  })
})
describe('water clearance and cast alignment', () => {
  it('steers around a submerged rock in a narrow channel without crossing it on long frames', () => {
    const r = new RockClearance(64)
    r.add(3, 1, 0.37, 0, 1)
    const wet: Wet = (_i, _j, x = 0, z = 0) => z >= 0.14 && z <= 1.86 && !r.blocked(x, z, 0.14, 0, 1)
    const f = { x: 0.6, z: 1, heading: Math.PI / 2, speed: 1, phase: 0 }
    expect(clearSwimLine(f.x, f.z, 5, 1, wet)).toBe(false)
    const goal = pickWaterFleeTarget(f.x, f.z, f.heading, 5, wet)
    expect(clearSwimLine(f.x, f.z, goal.x, goal.z, wet)).toBe(true)
    for (let i = 0; i < 240; i++) {
      const { x, z } = f
      stepOrganicSwim(f, 5, 1, { maxSpeed: 1.6, direct: true }, wet, i % 7 === 0 ? 0.1 : 1 / 60)
      expect(clearSwimLine(x, z, f.x, f.z, wet, 0.01)).toBe(true)
    }
    expect(f.x).toBeGreaterThan(4.5)
  })
  it.each([30, 60, 120])('lands on the selected cell at %i fps and makes one splash only on contact', (fps) => {
    const f = game(pond(12, 18, 8, 14), { noticeMin: 0, noticeMax: 0, helpAfter: 0, rod: { castSeconds: 0.5 } })
    f.cast(14, 11)
    const float = f.bobbers[0]!
    for (let i = 0; i < fps / 2 - 1; i++) f.frame(1 / fps)
    expect(f.burst).not.toHaveBeenCalled()
    expect(f.waterImpulse).not.toHaveBeenCalled()
    expect(f.shadows()).not.toContain('approach')
    f.frame(1 / fps + 0.000001)
    expect(float.position.x).toBe(14.5)
    expect(float.position.z).toBe(11.5)
    expect(float.position.y).toBeCloseTo(FLOAT_Y, 4)
    f.frame()
    expect(f.burst).toHaveBeenCalledTimes(1)
    expect(f.waterImpulse).toHaveBeenCalledExactlyOnceWith(14.5, 11.5, ...SPLASH)
    expect(f.burst.mock.calls[0]![1]).toEqual({ x: 14.5, y: SURFACE_Y, z: 11.5 })
  })
  it('redirects within a partly blocked tile and retracts when it becomes solid', () => {
    const f = game(pond(12, 18, 8, 14))
    f.rocks.add(14.5, 11.5, 0.18, STAND, STAND + 1)
    expect(f.cast(14, 11)).toBe(true)
    for (let i = 0; i < 8; i++) f.frame()
    const b = f.bobbers[0]!
    expect(Math.floor(b.position.x)).toBe(14)
    expect(Math.floor(b.position.z)).toBe(11)
    expect(f.rocks.blocked(b.position.x, b.position.z, 0.11, STAND, STAND + 1)).toBe(false)
    f.rocks.add(14.5, 11.5, 0.7, STAND, STAND + 1)
    expect(f.wait(() => !b.parent, 1)).toBe(true)
    expect(f.cast(14, 11)).toBe(false)
  })
  it('cancels in midair without a splash or an invisible bite', () => {
    const f = game(pond(12, 18, 8, 14))
    f.cast(13, 11)
    f.frame(0.12)
    f.reel()
    expect(f.wait(() => !f.bobbers[0]!.parent, 1)).toBe(true)
    expect(f.burst).not.toHaveBeenCalled()
    expect(f.waterImpulse).not.toHaveBeenCalled()
    expect(f.leans.at(-1)).toBe(0)
  })
})

it('draws the line from the rod after this frame is posed, without casting or moving the float twice', () => {
  const f = game(pond(12, 18, 8, 14), {}, true)
  expect(f.cast(14, 11)).toBe(true)
  f.frame(0.1)
  const position = f.bobbers[0]!.position.clone()
  const tip = { x: 12.25, y: STAND + 2, z: 11.5 }
  f.pose(tip)
  const line = f.scene.getObjectByName('fishing:line-air') as THREE.LineSegments
  const coordinates = line.geometry.getAttribute('position')
  expect(line.geometry.drawRange.count).toBeGreaterThan(0)
  expect([coordinates.getX(0), coordinates.getY(0), coordinates.getZ(0)]).toEqual([tip.x, tip.y, tip.z])
  expect(f.bobbers[0]!.position.equals(position)).toBe(true)
  expect(f.waterImpulse).not.toHaveBeenCalled()
})
