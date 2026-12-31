/**
 * Whoever keeps a room is asked by a click on them as by a click on their desk: the pointer meets their head over the
 * desk (the game's own picking), the player walks up to the desk's other side, and its window opens.
 */
import { Object3D, Vector3 } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ScenePicker } from '../../src/engine/render/ScenePicker'
import { service } from '../helpers/headlessIsland'
import { realIsland } from '../helpers/realIsland'

const [WIDE, HIGH] = [1280, 720]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => void vi.useRealTimers())

it.each([
  ['mira', 'museum:hall', 'museum:curator', 'museum:desk'],
  ['kapa', 'administration:hall', 'administration:hall', 'administration:office'],
])(
  'a click on %s opens what her desk opens',
  async (who, room, seats, window_) => {
    const { game, iso, player, enter, press } = await realIsland()
    enter(room)
    const seat = game.scheduler.list().find((s) => s.id === seats)!
    const a = game.interiors.area(room)
    const at = player.transform!
    Object.assign(at, { x: a.x + a.w / 2, y: 9, z: a.z + a.d / 2 })
    seat.run({ dt: 1 / 30, time: 0 } as never)
    const keeper = service(game, 'visitors:people').get(who)!
    keeper.view = Object.assign(new Object3D(), { userData: { skinned: true } }) as never

    iso.resize(WIDE, HIGH)
    player.view!.position.set(at.x, at.y, at.z)
    iso.target.set(at.x, at.y + 0.8, at.z)
    for (let i = 0; i < 200; i++) iso.update(1 / 30)
    iso.camera.updateMatrixWorld()
    const picker = new ScenePicker(
      {
        dom: { getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDE, height: HIGH }) } as never,
        iso,
        cfg: game.engineConfig,
        atlas: {} as never,
        entities: { visibleAt: () => true } as never,
        things: [keeper],
        curveCenter: new Vector3(),
        curvature: () => 0,
        round: () => false,
        groundLift: () => 0,
      },
      game.world.voxels,
    )
    Object.assign((game as unknown as { renderer: object }).renderer, { pick: picker.pick.bind(picker), pickThing: picker.pickThing.bind(picker) })

    // on her face
    const face = new Vector3(keeper.transform!.x, keeper.transform!.y + 1.2, keeper.transform!.z).project(iso.camera)
    Object.assign(game.input.pointer, { x: ((face.x + 1) / 2) * WIDE, y: ((1 - face.y) / 2) * HIGH, inside: true, movedAt: performance.now() })
    expect(game.ui.openWindow).toBeFalsy()
    press('player:click', 1)
    for (let i = 0; i < 600 && !game.ui.openWindow; i++) game.tick()
    expect(game.ui.openWindow?.id).toBe(window_)
    // (before the desk, not round behind it)
    expect(at.z).toBeGreaterThan(keeper.transform!.z + 1)
  },
  60_000,
)
