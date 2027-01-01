/**
 * Whoever keeps a room is asked by a click on them as by a click on their desk: the pointer meets their head over the
 * desk (the game's own picking), the player walks up to the desk's other side, and its window opens. Tosha, who is an
 * object of her shop and walks about in it, answers from where she is.
 */
import { Object3D, Vector3 } from 'three'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { quiet } from '../../src/engine/headless/quiet'
import { pointable, ScenePicker } from '../../src/engine/render/ScenePicker'
import { service } from '../helpers/headlessIsland'
import { realIsland } from '../helpers/realIsland'
import type { Entity } from '../../src/sdk'

const [WIDE, HIGH] = [1280, 720]
const FRAME = 1 / 30

type Island = Awaited<ReturnType<typeof realIsland>>
type Game = Island['game']
/** Where one asks from: the middle of the room, or beside the end of the desk. */
type From = 'the middle' | 'the end of the desk'

let island: Island
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
  // (the prices on the shop's shelves are drawn in the page's font, some of them after the test is over)
  Object.assign(globalThis, { getComputedStyle: () => ({ fontFamily: '' }) })
  island = await realIsland()
  const { game, iso } = island
  const picker = new ScenePicker(
    {
      dom: { getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDE, height: HIGH }) } as never,
      iso,
      cfg: game.engineConfig,
      atlas: {} as never,
      entities: { visibleAt: (x: number, z: number) => game.interiors.roomAt(x, z) === game.interiors.current } as never,
      things: pointable(game.entities),
      curveCenter: new Vector3(),
      curvature: () => 0,
      round: () => false,
      groundLift: () => 0,
    },
    game.world.voxels,
  )
  Object.assign((game as unknown as { renderer: object }).renderer, {
    pick: picker.pick.bind(picker),
    pickThing: picker.pickThing.bind(picker),
    pickThrough: picker.through.bind(picker),
  })
  // (whoever is an object of a room is one here too, so that they stand somewhere)
  const character = () => Object.assign(new Object3D(), { userData: { skinned: quiet } })
  Object.assign((game.modelLibrary as { skinned: object }).skinned, { create: character })
}, 60_000)
afterEach(() => {
  island.game.ui.close()
  island.game.interiors.exit()
  island.game.events.emit('interior:changed', { id: null })
})
afterAll(() => void vi.useRealTimers())

/** Whoever keeps this room (`system` seats them) is found by `find`, and there is a click on their face, by the game's own picking. Plays till the window is open. */
function clickOn(room: string, system: string, find: (game: Game) => Entity, from: From = 'the middle', turned = 0) {
  const { game, iso, player, enter, press } = island
  enter(room)
  const run = (id: string) =>
    game.scheduler
      .list()
      .find((s) => s.id === id)!
      .run({ dt: FRAME, time: 0 } as never)
  const a = game.interiors.area(room)
  const at = player.transform!
  Object.assign(at, { x: a.x + a.w / 2, y: 9, z: a.z + a.d / 2 })
  run(system)
  // (the first visit of a day Tosha begins by herself)
  game.ui.close()
  const keeper = find(game)
  if (from === 'the end of the desk') Object.assign(at, { x: keeper.transform!.x + 2.5, z: keeper.transform!.z + 1.5 })

  iso.resize(WIDE, HIGH)
  iso.face(turned)
  player.view!.position.set(at.x, at.y, at.z)
  iso.target.set(at.x, at.y + 0.8, at.z)
  for (let i = 0; i < 200; i++) iso.update(FRAME)
  iso.camera.updateMatrixWorld()
  // (the walls between the camera and the room go down, and clicks through them)
  run('rooms:interiors')

  const face = new Vector3(keeper.transform!.x, keeper.transform!.y + 1.2, keeper.transform!.z).project(iso.camera)
  Object.assign(game.input.pointer, { x: ((face.x + 1) / 2) * WIDE, y: ((1 - face.y) / 2) * HIGH, inside: true, movedAt: performance.now() })
  expect(game.ui.openWindow).toBeFalsy()
  const before = { ...at }
  press('player:click', 1)
  for (let i = 0; i < 600 && !game.ui.openWindow; i++) game.tick()
  return { game, at, before, keeper: keeper.transform! }
}

const DESKS = [
  ['mira', 'museum:hall', 'museum:curator', 'museum:desk'],
  ['kapa', 'administration:hall', 'administration:hall', 'administration:office'],
] as const
const WAYS = [
  ['the middle', 0],
  ['the end of the desk', 0],
  ['the middle', 1],
  ['the end of the desk', 1],
] as const

it.each(DESKS.flatMap((d) => WAYS.map((w) => [...d, ...w] as const)))(
  'a click on %s in %s (%s) opens %s, as her desk does, from %s, the camera turned by %i quarters',
  (who, room, system, window_, from, turned) => {
    const { game, at, keeper } = clickOn(
      room,
      system,
      (g) => {
        const e = service(g, 'visitors:people').get(who)!
        e.view = Object.assign(new Object3D(), { userData: { skinned: true } }) as never
        return e
      },
      from,
      turned,
    )
    expect(game.ui.openWindow?.id).toBe(window_)
    // (before the desk, not round behind it)
    expect(at.z).toBeGreaterThan(keeper.z + 1)
  },
)

it('a click on Tosha herself begins the talk her counter begins, from where one stands', () => {
  const tosha = (g: Game) => g.entities.world.entities.find((e) => e.shopKeeper)!
  const { game, at, before } = clickOn('shop:room', 'shop:shopRoom', tosha)
  expect(game.ui.openWindow?.id).toBe('shop:counter')
  // (to the middle of one's own cell at most: she is two and more off)
  expect(Math.hypot(at.x - before.x, at.z - before.z)).toBeLessThan(0.75)
  // she goes with her shop, and nobody is pointed at where she was
  game.ui.close()
  game.events.emit('interior:changed', { id: null })
  expect(tosha(game)).toBeUndefined()
})
