import { expect, it } from 'vitest'
import { newPose, poseFish, fitSpine } from '../src/plugins/fishing/pose'
import { createWaterMaterial } from '../src/engine/render/terrainMaterial'

const stream = (x: number, z: number) => x >= 0 && x < 6 && z === 0
const swimmer = () => ({
  x: 0.55,
  y: 0.66,
  z: 0.5,
  heading: Math.PI / 2,
  len: 1.3,
  state: 'swim' as const,
  inWater: stream,
  fade: 1,
  speed: 0.45,
  rest: 0,
  bump: 0,
})

it('fits a turning fish in a narrow stream without altering its route or length', () => {
  const f = swimmer()
  const p = newPose('collection:pike', 0, 0)
  for (let i = 0; i < 360; i++) {
    f.heading = (i * Math.PI) / 180
    const before = { ...f }
    poseFish(p, f, 0.3, 1 / 60)
    expect(f).toEqual(before)
    for (const a of [-0.5, 0, 0.5]) {
      expect(stream(Math.floor(p.x + a * f.len * Math.sin(p.yaw)), Math.floor(p.z + a * f.len * Math.cos(p.yaw))), String(i)).toBe(true)
    }
  }
})

it('aligns the nose to the moving float on contact and backs off between nibbles', () => {
  const f = { ...swimmer(), state: 'nibble' as const, heading: Math.PI / 2 }
  const bob = { x: 2.5, z: 0.5, y: 0.65 }
  const p = newPose('collection:koi', 1, 0)
  for (const [bump, bit] of [
    [1, false],
    [0, false],
    [0, true],
    [1, true],
  ] as const) {
    f.bump = bump
    poseFish(p, f, 0.25, 0.05, bob, bit)
    const gap = bob.x - (p.x + (Math.sin(p.yaw) * f.len) / 2)
    expect(gap).toBeCloseTo(bit || bump ? 0 : 0.12)
    expect(p.z).toBeCloseTo(bob.z)
    expect(p.y).toBeLessThan(bob.y)
  }
  expect(fitSpine(p, stream, 0.5, 0.5, Math.PI / 2, 1.3, true, 0)).toBe(true)
  expect(p.x + Math.sin(p.yaw) * 0.65).toBeCloseTo(0.5)
})
it('keeps tall fish submerged and flat fish close to the bed, with distinct stroke timing', () => {
  const f = swimmer()
  const a = newPose('collection:flounder', 0, f.heading),
    b = newPose('collection:crucian', 0, f.heading)
  for (let i = 0; i < 120; i++) {
    f.fade = i / 120
    poseFish(a, f, 0.15, 0.016)
    poseFish(b, f, 0.53, 0.016)
    expect(a.y).toBeLessThan(b.y)
    expect(a.y - 0.075).toBeGreaterThan(0)
    expect(b.y + 0.265).toBeLessThan(0.82)
  }
  expect(a.phase).toBeLessThan(b.phase)
  poseFish(b, { ...f, rest: 1 }, 0.53, 0.05)
  const coasting = b.power
  for (let i = 0; i < 24; i++) poseFish(b, { ...f, rest: 1 }, 0.53, 1 / 60)
  const idle = b.power
  expect(coasting).toBeGreaterThan(idle)
  expect(idle).toBeCloseTo(0.016 * b.strength, 3)
  poseFish(b, { ...f, state: 'flee' }, 0.53, 0.05)
  expect(b.power).toBeGreaterThan(idle * 3)
})
it('leaves water transparent over opaque fish', () => {
  const water = createWaterMaterial()
  expect(water.transparent).toBe(true)
  expect(water.depthWrite).toBe(false)
  expect(water.depthTest).toBe(true)
  water.dispose()
})

it('carries phase through a stop and escape at different frame rates', () => {
  function run(fps: number) {
    const f = { ...swimmer(), inWater: () => true }
    const p = newPose('collection:koi', 0.55, f.heading)
    for (let i = 0; i < fps * 3; i++) {
      poseFish(p, { ...f, rest: i >= fps && i < 2 * fps ? 1 : 0, state: i >= 2 * fps ? 'flee' : 'swim' }, 0.3, 1 / fps)
    }
    return p
  }
  const ref = run(120)
  for (const fps of [30, 60]) {
    const p = run(fps)
    expect(p.phase).toBeCloseTo(ref.phase, 8)
    expect(p.power).toBeCloseTo(ref.power, 5)
    expect(p.y).toBeCloseTo(ref.y, 3)
  }
})
it('takes the short turn through pi and relaxes the trailing bend', () => {
  const p = newPose('collection:eel', 0, Math.PI - 0.08)
  const f = { ...swimmer(), heading: Math.PI - 0.08, inWater: () => true }
  poseFish(p, f, 0.2, 1 / 60)
  f.heading = -Math.PI + 0.4
  const before = p.yaw
  poseFish(p, f, 0.2, 1 / 60)
  expect(p.yaw - before).toBeGreaterThan(0)
  expect(p.yaw - before).toBeLessThan(0.085)
  expect(p.bend).toBeGreaterThan(0)
  for (let i = 0; i < 100; i++) poseFish(p, f, 0.2, 1 / 60)
  expect(p.bend).toBeCloseTo(0, 4)
  expect(p.roll).toBeCloseTo(0, 4)
  const frozen = { ...p }
  poseFish(p, f, 0.2, 0)
  expect(p).toEqual(frozen)
})
it('closes the last gap smoothly and reaches the float on the scheduled frame', () => {
  const f = { ...swimmer(), state: 'nibble' as const, x: 1.85 }
  const p = newPose('collection:koi', 0, f.heading)
  const bob = { x: 2.5, y: 0.82, z: 0.5 }
  let previous = 1.73
  for (let i = 0; i <= 30; i++) {
    poseFish(p, f, 0.25, 1 / 60, bob, false, (30 - i) / 60)
    expect(p.x - previous).toBeGreaterThanOrEqual(-1e-8)
    expect(p.x - previous).toBeLessThan(0.017)
    previous = p.x
  }
  expect(p.x + f.len / 2).toBeCloseTo(bob.x, 6)
})
