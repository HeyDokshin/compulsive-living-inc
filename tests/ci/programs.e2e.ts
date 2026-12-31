/**
 * Every program the game makes for the graphics card compiles (GitHub only, `npm run e2e:ci`). The built game does not ask
 * (`checkShaderErrors`: it would stand still for each), so what a broken one draws is simply not there, and nobody says so.
 * Here all characters stand round the player, dyed, in everything there is to put on, at each level of the graphics, in
 * the sun, in rain and in snow at night, and in a mentor's workshop.
 */
import { expect } from '@playwright/test'
import { WEAR } from '../../src/engine/models/defs'
import { offline } from '../e2e/offline'
import { gameUrl, lived, run, settled, noLesson, test, WAIT, type G } from '../e2e/walk'

type Place = { x: number; y: number; z: number; rotY: number }
interface Model {
  id: string
  palette?: Record<string, string>
  skinned?: { attachment?: Array<{ slot: string }> }
}
type Game = Omit<G, 'entities' | 'renderer'> & {
  entities: { world: { with(...c: string[]): Iterable<{ transform: Place }>; add(e: object): unknown } }
  renderer: G['renderer'] & { warmUp(seconds: number): Promise<void> }
  modelLibrary: { loads: { pending: number } }
  transit: { change(who: object, room: string, at: Place): Promise<unknown> }
  models: { all(): Model[] }
}
declare const game: Game
declare const programs: { made: Set<string>; broken(): string[] }
test.setTimeout(1_800_000)

/** What can be put on, and the letter of its colour. */
const SLOTS = Object.entries(WEAR).map(([slot, { key }]) => [slot, key] as const)

/** Notes every program that is linked, before the game is there; `broken`: what is wrong with those that did not. */
function watch(): void {
  const gl2 = WebGL2RenderingContext.prototype
  const { shaderSource, linkProgram, deleteProgram } = gl2
  const written = new WeakMap<WebGLShader, string>()
  const linked = new Map<WebGLProgram, { gl: WebGL2RenderingContext; parts: Array<{ kind: number; source: string }> }>()
  const made = new Set<string>()
  const bad = new Set<string>()
  const judge = (program: WebGLProgram) => {
    const { gl, parts } = linked.get(program)!
    linked.delete(program)
    if (gl.isContextLost() || gl.getProgramParameter(program, gl.LINK_STATUS)) return
    const said = [gl.getProgramInfoLog(program)]
    // (three has let go of its shaders by now: once more, for what is wrong with them)
    for (const { kind, source } of parts) {
      const shader = gl.createShader(kind)!
      shaderSource.call(gl, shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) said.push(gl.getShaderInfoLog(shader))
      gl.deleteShader(shader)
    }
    bad.add(said.join('\n').trim())
  }
  gl2.shaderSource = function (shader, source) {
    written.set(shader, source)
    shaderSource.call(this, shader, source)
  }
  gl2.linkProgram = function (program) {
    const parts = (this.getAttachedShaders(program) ?? []).map((s) => ({
      kind: this.getShaderParameter(s, this.SHADER_TYPE) as number,
      source: written.get(s) ?? '',
    }))
    linked.set(program, { gl: this, parts })
    for (const { source } of parts) made.add(source)
    linkProgram.call(this, program)
  }
  gl2.deleteProgram = function (program) {
    if (program && linked.has(program)) judge(program)
    deleteProgram.call(this, program)
  }
  const broken = () => {
    for (const program of [...linked.keys()]) judge(program)
    return [...bad]
  }
  Object.assign(window, { programs: { made, broken } })
}

test('every program of the game compiles', async ({ page }) => {
  await offline(page)
  await page.addInitScript(watch)
  await page.addInitScript(() => localStorage.setItem('cl-settings', JSON.stringify({ quality: 'low', instantText: true })))
  await page.goto(gameUrl())
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: WAIT })
  await page.evaluate(() => game.title.create({ name: 'Краски', player: 'Тест', seed: 9009, intro: false }))
  await noLesson(page)
  await settled(page, null)

  const cast = await page.evaluate((keys) => {
    const all = game.models.all()
    const cast = all.filter((m) => m.skinned)
    // (what is put on says by its letter which slot it is of)
    const things: Record<string, string[]> = {}
    for (const { id, palette = {} } of all.filter((m) => /^(worn|wardrobe):/.test(m.id)))
      for (const [slot, key] of keys) if (key in palette) (things[slot] ??= []).push(id)
    const [me] = game.entities.world.with('player', 'transform')
    const next: Record<string, number> = {}
    cast.forEach((m, i) => {
      const wear: Record<string, string> = {}
      for (const { slot } of m.skinned!.attachment ?? []) wear[slot] = things[slot]![(next[slot] = (next[slot] ?? -1) + 1) % things[slot]!.length]!
      const [turn, off] = [i * 2.4, 1.6 + i * 0.09]
      const [x, z] = [me!.transform.x + Math.sin(turn) * off, me!.transform.z + Math.cos(turn) * off]
      // (every other one as it is in its file)
      const palette = i % 2 ? undefined : { s: '#d94f6a', t: '#3a7a4a', u: '#f2c230' }
      game.entities.world.add({
        transform: { x, y: game.world.surfaceY(Math.floor(x), Math.floor(z)), z, rotY: 0 },
        model: { shape: 'skinned', ref: m.id, size: [1, 1, 1], color: '#fff', anchor: 'bottom', wear, palette },
      })
    })
    // (of each slot: how many things there are that nobody has on)
    return { size: cast.length, left: Object.fromEntries(keys.map(([slot]) => [slot, Math.max(0, things[slot]!.length - 1 - (next[slot] ?? -1))])) }
  }, SLOTS)
  expect(cast.size).toBeGreaterThan(25)
  expect(cast.left).toEqual(Object.fromEntries(SLOTS.map(([slot]) => [slot, 0])))

  /** Everybody has come, and what is there now has been drawn. */
  const drawn = async () => {
    await page.waitForFunction(() => !game.modelLibrary.loads.pending && !game.renderer.chunks.pending, null, { timeout: WAIT })
    await page.evaluate(() => game.renderer.warmUp(120))
    await lived(page, 1)
  }
  for (const quality of ['low', 'medium', 'high'])
    await test.step(quality, async () => {
      await run(page, `quality ${quality}`)
      await run(page, 'time 12:00')
      for (const weather of ['clear', 'rain']) {
        await run(page, `weather ${weather}`)
        await drawn()
      }
      await run(page, 'time 22:00')
      await run(page, 'weather snow')
      await drawn()
      expect.soft(await page.evaluate(() => programs.broken()), `${quality}: programs that do not compile`).toEqual([])
    })
  await page.evaluate(() => {
    const [me] = game.entities.world.with('player', 'transform')
    const room = game.interiors.area('workshops:kiln')
    void game.transit.change(me!, 'workshops:kiln', { x: room.x + 8.5, y: 8, z: room.z + 11, rotY: Math.PI })
  })
  await settled(page, 'workshops:kiln')
  await drawn()
  expect.soft(await page.evaluate(() => programs.broken()), 'in a room: programs that do not compile').toEqual([])

  // (what is looked for was there at all: a thing put on, fur, a picture dyed)
  const kinds = await page.evaluate(() => {
    const sources = [...programs.made]
    return Object.fromEntries(['vWornAt', 'uFurWind', 'uSurface['].map((name) => [name, sources.some((s) => s.includes(name))]))
  })
  expect(kinds).toEqual({ vWornAt: true, uFurWind: true, 'uSurface[': true })
})
