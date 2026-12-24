import { expect } from '@playwright/test'
import type { Game } from '../../src/engine/Game'
import type { Services } from '../../src/sdk'
import { offline } from './offline'
import { gameUrl, lived, run, settled, test, WAIT } from './walk'

declare const game: Game

test('walk into the greenhouse and grow a crop with ordinary mouse actions', async ({ page, browserName }, info) => {
  // On SwiftShader the fixed-step walk can advance only a few frames per second.
  // Keep the full route, arrival assertions and ordinary mouse interactions.
  const walkTimeout = browserName === 'chromium' ? 20 * 60_000 : WAIT * 2
  test.setTimeout(browserName === 'chromium' ? 35 * 60_000 : 900_000)
  await offline(page)
  await page.setViewportSize({ width: 850, height: 510 })
  await page.addInitScript(() => localStorage.setItem('cl-settings', JSON.stringify({ quality: 'low', instantText: true })))
  await page.goto(gameUrl())
  await page.waitForFunction(() => typeof game !== 'undefined' && !document.querySelector('#splash') && game.title.visible.value, null, { timeout: WAIT * 2 })
  await page.evaluate(async () => {
    await game.title.create({ name: 'Island', player: 'Test', seed: 4242, intro: false })
    if (game.title.visible.value) throw new Error(game.title.note.value)
    game.time.claim('crafting:lesson')
  })
  // the neighbours stay at their homes: one wandering onto the way to the door stops the walk for good
  // on some nights (the walk past people is hands.e2e's)
  expect(await page.evaluate(() => game.scheduler.setEnabled('villagers:brains', false))).toBe(true)
  await settled(page, null)
  await run(page, 'scene skip')
  await page.waitForFunction(() => game.renderer.iso.shotWeight === 0, null, { timeout: WAIT * 2 })
  const shot = async (name: string) => info.attach(name, { body: await page.screenshot({ path: info.outputPath(name + '.png') }), contentType: 'image/png' })
  await shot('arrival')
  // Seed only the construction progress. The actor must reach the door on foot.
  for (let n = 0; n < 4; n++) {
    await run(page, 'projects fill greenhouse')
    await page.waitForFunction(() => game.services.get<Services['scenes:play']>('scenes:play').current.value?.startsWith('projects:'), null, {
      timeout: WAIT * 2,
    })
    await run(page, 'scene skip')
    await page.waitForFunction(() => !game.services.get<Services['scenes:play']>('scenes:play').current.value)
  }
  const at = await page.evaluate(() => {
    game.engineConfig.camera.zoom = 2
    const back = [...game.entities.world.with('projectProp', 'transform')].find((e) => e.projectProp.part === 'glasshouse')!.transform
    return { x: Math.floor(back.x), z: Math.floor(back.z) }
  })

  const walk = async (z: number) => {
    expect(
      await page.evaluate(({ x, z }) => game.services.get<Services['player:control']>('player:control').walkTo(x, z, { gait: 'run' }), { x: at.x, z }),
    ).toBe(true)
    await page
      .waitForFunction(() => !game.services.get<Services['player:control']>('player:control').walking, null, { timeout: walkTimeout })
      .catch(async (error) => {
        const state = await page.evaluate(async () => ({
          // what the walk was doing when it ran out of time: how fast frames come, and whether the player moves
          frames: await new Promise<number>((done) => {
            let n = 0
            const end = performance.now() + 3000
            const tick = () => (++n, performance.now() < end ? requestAnimationFrame(tick) : done(n))
            requestAnimationFrame(tick)
          }),
          velocity: (({ vx, vz, gait }) => ({ vx, vz, gait }))([...game.entities.world.with('player', 'transform')][0]!.player),
          position: [...game.entities.world.with('player', 'transform')][0]?.transform,
          // who stands closest: somebody in the way is the usual reason
          nearest: (() => {
            const p = [...game.entities.world.with('player', 'transform')][0]!.transform
            return [...game.entities.world.with('villager', 'transform')]
              .map((v) => ({ id: v.villager.id, d: Math.round(Math.hypot(v.transform.x - p.x, v.transform.z - p.z) * 10) / 10 }))
              .sort((a, b) => a.d - b.d)[0]
          })(),
          locked: game.ui.holds.locked.value,
          modal: game.ui.modalOpen.value,
          scene: game.services.get<Services['scenes:play']>('scenes:play').current.value,
        }))
        throw new Error(JSON.stringify({ state, target: { x: at.x, z } }), { cause: error })
      })
    // (the walk is over; the player comes to rest on the cell a few frames later)
    await expect
      .poll(async () => {
        const p = await page.evaluate(() => [...game.entities.world.with('player', 'transform')][0]!.transform)
        return Math.hypot(p.x - at.x - 0.5, p.z - z - 0.5)
      })
      .toBeLessThan(0.8)
  }
  // a run across the island takes minutes on a software GPU (under a frame a second with the glasshouse
  // in view): the player starts a few cells off the door and walks up from there
  await page.evaluate(({ x, z }) => {
    const p = [...game.entities.world.with('player', 'transform')][0]!.transform
    for (const k of [11, 10, 9, 8]) {
      const y = game.walk.stand(x, z + k)
      if (y === null) continue
      Object.assign(p, { x: x + 0.5, y, z: z + k + 0.5 })
      return
    }
  }, at)
  await walk(at.z + 5)
  await shot('exterior')
  await walk(at.z + 2)
  await shot('interior')
  await page.evaluate(() => {
    const actor = [...game.entities.world.with('player')][0]!
    game.services.get<Services['items:inventory']>('items:inventory').add(actor, 'farm:seeds_tomato', 1)
  })
  /** Where on the screen the bed is, with `item` in the hands. */
  const bed = (item: string | null) =>
    page.evaluate(
      ({ item, at }) => {
        const actor = [...game.entities.world.with('player', 'inventory')][0]!
        const inv = game.services.get<Services['items:inventory']>('items:inventory')
        if (inv.held(actor) !== item) inv.equip(actor, item ? actor.inventory.slots.findIndex((s) => s?.id === item) : null)
        if (inv.held(actor) !== item) throw Error('missing ' + item)
        const points = []
        for (let y = 80; y < innerHeight - 100; y += 5)
          for (let x = 100; x < innerWidth - 100; x += 5) {
            const cell = game.renderer.pick(x, y)
            if (cell?.x === at.x + 1 && cell.z === at.z + 2) points.push({ x, y })
          }
        return points[Math.floor(points.length / 2)] ?? null
      },
      { item, at },
    )
  /** What could keep a click from doing its work: said when one did nothing. */
  const state = () =>
    page.evaluate(() => {
      const p = [...game.entities.world.with('player', 'transform')][0]!
      return {
        window: game.ui.openId.value,
        modal: game.ui.modalOpen.value,
        locked: game.ui.holds.locked.value,
        scene: game.services.get<Services['scenes:play']>('scenes:play').current.value,
        action: p.biped?.action?.name ?? null,
        velocity: { vx: p.player.vx, vz: p.player.vz },
        position: { x: p.transform.x, z: p.transform.z },
        held: game.services.get<Services['items:inventory']>('items:inventory').held(p),
        day: game.time.now().dayIndex,
        crops: [...game.entities.world.with('crop')].map((e) => ({ watered: e.crop.watered, sheltered: e.crop.sheltered })),
      }
    })
  const click = async (item: string | null) => {
    // one clicks at a thing that stays where it is: the move before is over (a click during it is not taken)
    // and the camera, which follows the player with a delay, has come to rest — the bed is where it was a moment ago
    await page.waitForFunction(() => ![...game.entities.world.with('player', 'transform')][0]!.biped?.action, null, { timeout: WAIT })
    let hit = await bed(item)
    await expect
      .poll(
        async () => {
          const was = hit
          hit = await bed(item)
          return !!hit && was?.x === hit.x && was.y === hit.y
        },
        { message: `the bed stays where it is on the screen to click with ${item ?? 'empty hands'}`, timeout: WAIT },
      )
      .toBe(true)
    await page.mouse.click(hit!.x, hit!.y)
  }
  /** The click did its work, or what kept it from that. */
  const done = (what: string, check: () => boolean) =>
    page.waitForFunction(check, null, { timeout: WAIT }).catch(async (error: unknown) => {
      throw new Error(`${what}: ${JSON.stringify(await state())}`, { cause: error })
    })
  await click('farm:seeds_tomato')
  await done('nothing was planted', () => [...game.entities.world.with('crop')].some((e) => e.crop.sheltered))
  for (let d = 0; d < 5; d++) {
    await click('core:watering_can')
    await done(`day ${d}: the bed was not watered`, () => [...game.entities.world.with('crop')].some((e) => e.crop.watered === game.time.now().dayIndex))
    await run(page, 'day next')
    await lived(page, 0.9)
    await page.evaluate(() => game.ui.close())
  }
  const snow = await page.evaluate(({ x, z }) => {
    const depths = []
    for (const dx of [-2, -1, 1, 2]) for (const dz of [1, 2, 3]) depths.push(game.renderer.snowDepthAt(x + dx + 0.5, z + dz + 0.5))
    return Math.max(...depths)
  }, at)
  expect(snow).toBe(0)
  await shot('ripe')
  await click(null)
  await page.waitForFunction(
    () => game.services.get<Services['items:inventory']>('items:inventory').count([...game.entities.world.with('player')][0]!, 'farm:tomato') > 0,
  )
  await page.evaluate(async () => {
    await game.sessions.save()
    await game.sessions.load()
  })
  await settled(page, null)
  await run(page, 'scene skip')
  expect(await page.evaluate(() => [...game.entities.world.with('projectProp')].filter((e) => e.projectProp.part === 'glasshouse').length)).toBe(1)
})
