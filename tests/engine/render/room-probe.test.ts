import { describe, expect, it } from 'vitest'
import { boxProjected, probePlace, ProbeClock, type ProbeBox } from '../../../src/engine/render/roomProbe'

const room: ProbeBox = { x0: 0, y0: 0, z0: 0, x1: 10, y1: 4, z1: 6 }
const out: [number, number, number] = [0, 0, 0]
const at = probePlace(room, 1.4)

describe('where a room is reflected from', () => {
  it('is the middle of the room at eye height, inside it even when the room is low', () => {
    expect(at).toEqual([5, 1.4, 3])
    expect(probePlace({ ...room, y1: 2 }, 1.4)).toEqual([5, 1, 3])
  })
})

describe('a reflection corrected for where the thing stands in the room', () => {
  it('is the plain reflection for a thing at the place the room was pictured from', () => {
    boxProjected([1, 0, 0], at, room, at, out)
    expect(out[0]).toBeCloseTo(1, 6)
    expect(out[1]).toBeCloseTo(0, 6)
    expect(out[2]).toBeCloseTo(0, 6)
  })

  it('looks at the wall the ray really hits: a kettle by the east wall, reflecting north, sees the corner near it', () => {
    // from (9, 1.4, 3) towards -z the ray hits the north wall at (9, 1.4, 0): seen from the middle that is east of north
    boxProjected([0, 0, -1], [9, 1.4, 3], room, at, out)
    const len = Math.hypot(4, 0, -3)
    expect(out[0]).toBeCloseTo(4 / len, 6)
    expect(out[1]).toBeCloseTo(0, 6)
    expect(out[2]).toBeCloseTo(-3 / len, 6)
  })

  it('finds the nearest wall, floor or ceiling along the ray', () => {
    // steeply down from the middle: the floor comes first
    boxProjected([0.1, -1, 0], at, room, at, out)
    expect(out[1]).toBeLessThan(-0.9)
    // from a corner along a diagonal: the far walls, never a point outside the room
    const from: [number, number, number] = [1, 1, 1]
    const dir: [number, number, number] = [0.8, 0.1, 0.59]
    boxProjected(dir, from, room, at, out)
    const t = (10 - 1) / 0.8
    const hit = [1 + dir[0] * t, 1 + dir[1] * t, 1 + dir[2] * t]
    // (10, 2.125, 7.6) would be past the south wall: the south wall (z = 6) is hit first
    expect(hit[2]).toBeGreaterThan(6)
    const ts = (6 - 1) / 0.59
    const want = [1 + dir[0] * ts - at[0], 1 + dir[1] * ts - at[1], 6 - at[2]]
    const wl = Math.hypot(...want)
    expect(out[0]).toBeCloseTo(want[0]! / wl, 5)
    expect(out[1]).toBeCloseTo(want[1]! / wl, 5)
    expect(out[2]).toBeCloseTo(want[2]! / wl, 5)
  })

  it('copes with a ray along an axis and with a thing standing in the wall', () => {
    boxProjected([0, 1, 0], [5, 1, 3], room, at, out)
    expect(out.every(Number.isFinite)).toBe(true)
    expect(out[1]).toBeGreaterThan(0.9)
    boxProjected([1, 0, 0], [10.2, 1.4, 3], room, at, out)
    expect(out.every(Number.isFinite)).toBe(true)
    expect(out[0]).toBeGreaterThan(0.9)
  })
})

describe('when a room is pictured', () => {
  const run = (clock: ProbeClock, seconds: number, step = 0.1) => {
    const when: number[] = []
    for (let t = step; t <= seconds + 1e-9; t += step) if (clock.due(step)) when.push(Math.round(t * 10) / 10)
    return when
  }

  it('baked: once the room has settled, once more for what loaded late, then never', () => {
    const clock = new ProbeClock()
    clock.enter()
    expect(run(clock, 30)).toEqual([0.3, 2.3])
  })

  it('a room that settled under a closed veil is pictured with its first frame, and once more for what loaded late', () => {
    const clock = new ProbeClock()
    clock.settled()
    expect(run(clock, 5)).toEqual([])
    clock.enter()
    clock.settled()
    expect(run(clock, 30)).toEqual([0.1, 2.1])
    clock.settled()
    expect(run(clock, 5)).toEqual([])
  })

  it('updated: again every few seconds', () => {
    const clock = new ProbeClock()
    clock.mode = 'updated'
    clock.every = 4
    clock.enter()
    expect(run(clock, 13)).toEqual([0.3, 2.3, 6.3, 10.3])
  })

  it('is not pictured outside a room, and on entering it again as at first', () => {
    const clock = new ProbeClock()
    expect(run(clock, 5)).toEqual([])
    clock.enter()
    run(clock, 1)
    clock.leave()
    expect(run(clock, 10)).toEqual([])
    clock.enter()
    expect(run(clock, 10)).toEqual([0.3, 2.3])
  })

  it('counts how often it was pictured', () => {
    const clock = new ProbeClock()
    clock.enter()
    run(clock, 10)
    expect(clock.captures).toBe(2)
  })
})

describe('a room switched to updating while the camera is in it', () => {
  it('is pictured again `every` seconds from then on, and stops when switched back', () => {
    const clock = new ProbeClock()
    clock.enter()
    let n = 0
    for (let t = 0; t < 5; t += 0.1) if (clock.due(0.1)) n++
    expect(n).toBe(2)
    clock.mode = 'updated'
    clock.every = 1
    for (let t = 0; t < 3.05; t += 0.1) if (clock.due(0.1)) n++
    expect(n).toBe(5)
    clock.mode = 'baked'
    for (let t = 0; t < 5; t += 0.1) if (clock.due(0.1)) n++
    expect(n).toBe(5)
  })
})

describe('the shader of a shiny thing in a room', () => {
  it('follows the reflected ray to the wall, in the vertex and the fragment stage', async () => {
    const { ShaderLib } = await import('three')
    const { probeShader, createProbeUniforms } = await import('../../../src/engine/render/RoomReflections')
    const probe = createProbeUniforms()
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader }
    probeShader(probe, shader)
    expect(shader.uniforms.uProbeMin).toBe(probe.uniforms.uProbeMin)
    expect(shader.vertexShader).toContain('vProbeWorld = (modelMatrix * probeAt).xyz;')
    expect(shader.fragmentShader).not.toContain('#include <envmap_physical_pars_fragment>')
    // every place three.js turns the reflected ray into world space is corrected
    const turned = shader.fragmentShader.split('transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );').length - 1
    const corrected = shader.fragmentShader.split('reflectVec = probeProject( reflectVec );').length - 1
    expect(turned).toBeGreaterThan(0)
    expect(corrected).toBe(turned)
    expect(shader.fragmentShader).toContain('envMapIntensity * uProbeDiffuse;')
  })
})

describe('who mirrors the room', () => {
  it('only the shiny materials get the picture, and lose it when the room is left', async () => {
    const { CubeTexture, MeshPhysicalMaterial, Scene } = await import('three')
    const { createProbeUniforms, reflectsRoom, showRoom } = await import('../../../src/engine/render/RoomReflections')
    const probe = createProbeUniforms()
    const other = createProbeUniforms()
    const scene = new Scene()
    const before = new MeshPhysicalMaterial()
    reflectsRoom(probe, before)
    const picture = new CubeTexture()
    showRoom(probe, picture, 0.8)
    const after = new MeshPhysicalMaterial()
    reflectsRoom(probe, after)
    expect(before.envMap).toBe(picture)
    expect(before.envMapIntensity).toBe(0.8)
    // a thing made while in the room mirrors it too
    expect(after.envMap).toBe(picture)
    // another picture (a second game on the page) has its own shiny things
    const theirs = new MeshPhysicalMaterial()
    reflectsRoom(other, theirs)
    expect(theirs.envMap).toBeNull()
    // the scene's own environment is not used: three.js would give it to every matte material as well
    expect(scene.environment).toBeNull()
    // the engine copies materials (weather, fading, outlines): a copy, and a copy of a copy, mirrors the room too
    const copy = before.clone().clone()
    showRoom(probe, null, 0.8)
    showRoom(probe, picture, 0.5)
    expect(copy.envMap).toBe(picture)
    expect(copy.envMapIntensity).toBe(0.5)
    showRoom(probe, picture, 0.8)
    after.dispose()
    showRoom(probe, null, 0.8)
    expect(before.envMap).toBeNull()
    // a material that was thrown away is no longer kept or touched
    expect(after.envMap).toBe(picture)
  })
})
