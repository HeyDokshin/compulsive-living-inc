/** The night of the lighthouse played on whole islands under Node: an evening for it, its lines pressed through, what it leaves. */
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import type { Entity } from '../../src/engine/types'
import type { Saved } from '../../src/plugins/lighthouse'
import type { Line } from '../../src/plugins/scenes/overlay'
import { action, having, headlessIsland, playerOf, savedOf, service } from './headlessIsland'

export const NIGHT = 'lighthouse:f3_night'
export const saved = (g: HeadlessGame) => savedOf<Saved>(g, 'lighthouse')
export const command = (g: HeadlessGame, name: string, ...args: string[]) =>
  g.commands
    .all()
    .find((c) => c.name === name)!
    .run(args, g as never)
export const bond = (g: HeadlessGame) => service(g, 'villagers:bond')
export const cell = (e: Entity | undefined) => `${Math.floor(e!.transform!.x)},${Math.floor(e!.transform!.z)}`
export const bodies = (g: HeadlessGame) =>
  bond(g)
    .ids()
    .map((id) => bond(g).body(id)!)

/** An island in the evening, all of the story told but its night, with so many neighbours. */
export async function evening(seed: number, neighbours: number) {
  const g = await headlessIsland(seed)
  // (the credits give everything back when their window closes, as the game tells it)
  g.ui.onWindow = (id, open) => g.events.emit(open ? 'ui:opened' : 'ui:closed', { id })
  while (bond(g).ids().length < neighbours) command(g, 'villagers', 'add')
  command(g, 'lighthouse', 'night')
  g.engineConfig.light.time = 21
  command(g, 'lighthouse', 'go')
  return g
}
export const scene = (g: HeadlessGame) => service(g, 'scenes:play').current.value
/** The line of the scene on the screen now. */
export function lineOf(g: HeadlessGame): Line | null {
  const own = g.ui.inSlot('screen').find((e) => e.owner === 'scenes')!.component as () => { props: { line: { value: Line | null } } }
  return own().props.line.value
}
/** A little time; `on`: and the player presses on to the next line, or gives the first answer. */
export async function step(g: HeadlessGame, on = true) {
  g.tick(5)
  g.scheduler.run('frame', { dt: 0.25, alpha: 1 } as never)
  const line = on ? lineOf(g) : null
  if (line?.ask.length) line.answer(line.ask[0]!.goto)
  else if (on) {
    g.input.hold('player:use', true)
    g.input.hold('player:use', false)
  }
  for (let i = 0; i < 20; i++) await Promise.resolve()
}
export async function until(g: HeadlessGame, done: () => boolean, on = true) {
  for (let i = 0; i < 1500 && !done(); i++) await step(g, on)
  return done()
}
export const tower = (g: HeadlessGame) => having(g, 'lighthouse')[0]!
export const canBegin = (g: HeadlessGame) => action(g, NIGHT.replace('f3_', '')).when!({ actor: playerOf(g) } as never)
export async function begin(g: HeadlessGame) {
  action(g, 'lighthouse:night').run({ actor: playerOf(g), target: tower(g) } as never)
  await until(g, () => scene(g) !== null, false)
}
export const been = (g: HeadlessGame) => saved(g).story.done.includes(NIGHT)
export const credits = (g: HeadlessGame) => g.ui.openId.value === 'lighthouse:credits'
/** Nothing is left of the scene: the boat, Ося, a second Efim, a hand on the player. */
export const left = (g: HeadlessGame) => ({
  efims: having(g, 'lightkeeper').length,
  osya: having(g, 'visitor').filter((e) => e.visitor!.id === 'osya').length,
  held: g.ui.holds.list().map((h) => h.reason),
})

/** The night skipped, up to its credits. */
export async function pass(g: HeadlessGame) {
  await begin(g)
  service(g, 'scenes:play').skip()
  return until(g, () => credits(g), false)
}
/** The neighbours have been given their places (the player is at the cape). */
export const gather = (g: HeadlessGame) => {
  g.scheduler.run('frame', { dt: 1, alpha: 1 } as never)
  g.scheduler.run('frame', { dt: 1, alpha: 1 } as never)
}
export const put = (g: HeadlessGame, x: number, z: number) =>
  g.entities.spawn({ transform: { x: x + 0.5, y: g.world.surfaceY(x, z), z: z + 0.5, rotY: 0 }, blocker: { w: 1, d: 1, h: 1 } })
export const doorOf = (g: HeadlessGame) => ({ x: Math.floor(tower(g).transform!.x), z: Math.floor(tower(g).transform!.z + (tower(g).blocker?.d ?? 1) / 2) })
