/** Pointing at a dug hole with the game's own camera and picker, on the ground drawn round and raised by snow. */
import { Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IsoCamera } from '../../../src/engine/render/IsoCamera'
import { ScenePicker } from '../../../src/engine/render/ScenePicker'
import { clock, headlessIsland, lawnOf, service } from '../../helpers/headlessIsland'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

const [WIDE, HIGH] = [1280, 760]
/** How far beside a hole one still looks into it past the rounded brink (more where holes meet by a corner). */
const BRINK = 0.45

async function lookingAt(holes: ReadonlyArray<readonly [number, number]>) {
  const g = await headlessIsland()
  const lawn = lawnOf(g, 7)
  const cells = holes.map(([x, z]) => ({ x: lawn.x + x, z: lawn.z + z }))
  for (const { x, z } of cells) service(g, 'tools:holes').dig(x, lawn.y - 1, z)
  const middle = cells[cells.length >> 1]!
  const { voxels } = g.world
  const cfg = g.engineConfig
  const iso = new IsoCamera(cfg.camera)
  const snow = { depth: 0 }
  const picker = new ScenePicker(
    {
      dom: { getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDE, height: HIGH }) } as never,
      iso,
      cfg,
      atlas: { table: { kind: new Uint8Array(4096).fill(1) } } as never,
      entities: { visibleAt: () => true } as never,
      things: [],
      curveCenter: iso.target,
      curvature: () => cfg.style.curvature,
      round: () => true,
      groundLift: () => snow.depth,
    },
    voxels,
  )
  picker.meant = (hit, passed) => g.hooks.run('world:pick', hit, { passed })
  /** Points of the picture that look into a hole's mouth, and those of them that mean another cell. */
  const scan = (pitch: number, zoom: number) => {
    Object.assign(cfg.camera, { pitch, zoom })
    cfg.style.curvature = 0
    iso.resize(WIDE, HIGH)
    iso.target.set(middle.x + 0.5, lawn.y, middle.z + 0.5)
    for (let i = 0; i < 200; i++) iso.update(1 / 30)
    const from = iso.camera.position
    const way = new Vector3()
    const seen = new Map(cells.map((c) => [`${c.x},${c.z}`, 0]))
    const wrong: string[] = []
    const top = lawn.y + snow.depth
    for (let sy = HIGH / 2 - 160; sy < HIGH / 2 + 160; sy += 5)
      for (let sx = WIDE / 2 - 240; sx < WIDE / 2 + 240; sx += 5) {
        way
          .set((sx / WIDE) * 2 - 1, 1 - (sy / HIGH) * 2, 0.5)
          .unproject(iso.camera)
          .sub(from)
          .normalize()
        const s = (top - from.y) / way.y
        const [px, pz] = [from.x + way.x * s, from.z + way.z * s]
        const at = `${Math.floor(px)},${Math.floor(pz)}`
        const hit = picker.pick(sx, sy)
        const got = hit && `${hit.x},${hit.z}`
        if (seen.has(at)) {
          seen.set(at, seen.get(at)! + 1)
          if (got !== at || hit!.y !== lawn.y - 2) wrong.push(`${at} -> ${got}`)
        } else if (got && seen.has(got)) {
          // (the brink is drawn rounded: a hair of the ground beside looks in too)
          const [cx, cz] = got.split(',').map(Number) as [number, number]
          const off = Math.hypot(Math.max(cx - px, px - cx - 1, 0), Math.max(cz - pz, pz - cz - 1, 0))
          if (off > BRINK) wrong.push(`${at} (no hole, ${off.toFixed(2)} off) -> ${got}`)
        }
      }
    return { seen: [...seen.values()], wrong }
  }
  return { scan, snow }
}

describe('a hole is meant wherever its mouth is pointed at', () => {
  const ONE = [[3, 3]] as const
  const ALONG_X = [[2, 3], [3, 3], [4, 3]] as const // prettier-ignore
  const ALONG_Z = [[3, 2], [3, 3], [3, 4]] as const // prettier-ignore
  const DIAGONAL = [[2, 2], [3, 3], [4, 4]] as const // prettier-ignore

  it.each([
    ['one', ONE],
    ['a row', ALONG_X],
    ['a row the other way', ALONG_Z],
    ['corner to corner', DIAGONAL],
  ] as const)(
    '%s, from low and from above, also in snow',
    async (_name, holes) => {
      const { scan, snow } = await lookingAt(holes)
      for (const depth of [0, 0.35])
        for (const pitch of [30, 44])
          for (const zoom of [2.5, 5.8]) {
            snow.depth = depth
            const { seen, wrong } = scan(pitch, zoom)
            expect(Math.min(...seen), `pitch ${pitch}, zoom ${zoom}`).toBeGreaterThan(15)
            expect(wrong, `pitch ${pitch}, zoom ${zoom}, snow ${depth}`).toEqual([])
          }
    },
    60_000,
  )
})
