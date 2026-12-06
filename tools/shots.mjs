/**
 * Visual comparison shots (`npm run shots`, task 0.7 in docs/08-master-plan.md):
 * opens the built game on High quality and saves fixed-camera PNGs for eye-balling before/after
 * changes against docs/concepts/. No assertions — purely for visual inspection.
 *
 * Usage:
 *   npm run build && npm run shots
 *   node tools/shots.mjs e2e-results/shots-after
 */
import { chromium } from '@playwright/test'
import { mkdirSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const outDir = resolve(process.argv[2] || 'e2e-results/shots')
mkdirSync(outDir, { recursive: true })

const distHtml = resolve('dist/index.html')
if (!existsSync(distHtml)) {
  console.error('dist/index.html not found — run `npm run build` first.')
  process.exit(1)
}
const url = pathToFileURL(distHtml).href + '?test'

async function launch() {
  const gpuArgs = ['--enable-webgl', '--ignore-gpu-blocklist']
  try {
    return await chromium.launch({ channel: 'chrome', headless: true, args: gpuArgs })
  } catch {
    return await chromium.launch({
      headless: true,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    })
  }
}

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 760 } })
const page = await context.newPage()

// Block external network requests (weather APIs) so shots are deterministic and instant.
await page.route('**/*', (route) => {
  const u = route.request().url()
  return u.startsWith('file:') || u.startsWith('data:') || u.startsWith('blob:') ? route.continue() : route.abort()
})
await page.addInitScript(() => localStorage.setItem('cl-settings', JSON.stringify({ quality: 'high', showFps: false })))

await page.goto(url)
await page.waitForFunction(() => typeof globalThis.game !== 'undefined' && !!globalThis.game.sessions, null, { timeout: 120_000 })
await page.evaluate(() => globalThis.game.title.create({ name: 'Снимки', player: 'Герой', seed: 7, intro: false }))
await page.evaluate(() => globalThis.game.scheduler.setEnabled('villagers:brains', false))

async function settle(ms = 900) {
  await page.waitForFunction(() => !globalThis.game.changingPlace && globalThis.game.renderer.chunks.pending === 0, null, { timeout: 120_000 })
  await page.waitForTimeout(ms)
}

async function cmd(line) {
  await page.evaluate((l) => globalThis.game.devConsole.execute(l), line)
}

await settle(1200)
await page.evaluate(() => globalThis.game.ui.close())

// Find interesting deterministic landmarks on seed 7: player spawn, nearest shore, nearest tree.
const spots = await page.evaluate(() => {
  const g = globalThis.game
  const w = g.world
  const p = [...g.entities.world.with('player', 'transform')][0].transform
  const player = { x: p.x, y: p.y, z: p.z }

  // Find a grassy coastal spot right beside open water & sand (for winter/shore shots).
  const sizeX = w.voxels.sizeX
  const sizeZ = w.voxels.sizeZ
  let shore = { ...player }
  let bestShore = Infinity
  let oceanBeach = { ...player }
  let bestBeach = Infinity
  for (let z = 12; z < sizeZ - 12; z++) {
    for (let x = 12; x < sizeX - 12; x++) {
      const y = w.surfaceY(x, z)
      const top = y > 0 ? w.getBlock(x, y - 1, z) : ''
      if (top === 'core:grass') {
        let hasWater = false
        let hasSand = false
        for (let dz = -4; dz <= 4; dz++) {
          for (let dx = -4; dx <= 4; dx++) {
            const ny = w.surfaceY(x + dx, z + dz)
            const nb = w.getBlock(x + dx, ny, z + dz)
            const nt = ny > 0 ? w.getBlock(x + dx, ny - 1, z + dz) : ''
            if (nb === 'core:water' || w.getBlock(x + dx, y - 1, z + dz) === 'core:water') hasWater = true
            if (nt === 'core:sand') hasSand = true
          }
        }
        if (hasWater && hasSand) {
          const d = Math.hypot(x - player.x, z - player.z)
          if (d < bestShore) {
            bestShore = d
            shore = { x: x + 0.5, y, z: z + 0.5 }
          }
        }
      } else if (top === 'core:sand') {
        let waterCells = 0
        for (let dz = -4; dz <= 4; dz++) {
          for (let dx = -4; dx <= 4; dx++) {
            const ny = w.surfaceY(x + dx, z + dz)
            if (w.getBlock(x + dx, ny, z + dz) === 'core:water' || w.getBlock(x + dx, y - 1, z + dz) === 'core:water') waterCells++
          }
        }
        if (waterCells >= 14) {
          const d = Math.hypot(x - player.x, z - player.z)
          if (d < bestBeach) {
            bestBeach = d
            oceanBeach = { x: x + 0.5, y, z: z + 0.5 }
          }
        }
      }
    }
  }

  // Find a tree near grass for closeups.
  let tree = { ...player }
  let bestTree = Infinity
  for (const e of g.entities.world.with('tree', 'transform')) {
    const t = e.transform
    const d = Math.hypot(t.x - shore.x, t.z - shore.z)
    if (d > 2 && d < bestTree) {
      bestTree = d
      tree = { x: t.x, y: t.y, z: t.z }
    }
  }

  // Find house position.
  let house = { ...player }
  for (const e of g.entities.world.with('blocker', 'transform')) {
    if ((e.blocker.w ?? 1) >= 4 && (e.blocker.d ?? 1) >= 4) {
      house = { x: e.transform.x, y: e.transform.y, z: e.transform.z + 2.5 }
      break
    }
  }

  return { player, shore, oceanBeach, tree, house }
})

async function snap(name, opts) {
  const { pos, hour, month, zoom, hud = false, rotY = 0 } = opts
  await page.evaluate(
    ({ pos, zoom, hud, rotY, month }) => {
      const g = globalThis.game
      const p = [...g.entities.world.with('player', 'transform')][0].transform
      p.x = pos.x
      p.y = g.world.surfaceY(Math.floor(pos.x), Math.floor(pos.z))
      p.z = pos.z
      p.rotY = rotY
      g.engineConfig.camera.zoom = zoom
      g.renderer.iso.target.set(p.x, p.y + g.engineConfig.camera.focusHeight, p.z)
      g.ui.cinema.value = !hud
      // also emit the real season event so tree canopies & grass match the requested month
      const season = month >= 3 && month <= 5 ? 'spring' : month >= 6 && month <= 8 ? 'summer' : month >= 9 && month <= 11 ? 'autumn' : 'winter'
      g.events.emit('time:season', { season })
    },
    { pos, zoom, hud, rotY, month },
  )
  await cmd(`weather clear`)
  await cmd(`time ${hour}`)
  await cmd(`seasons ${month}`)
  await settle(1100)
  const file = resolve(outDir, `${name}.png`)
  await page.screenshot({ path: file })
  const stats = await page.evaluate(() => globalThis.game.renderer.frameStats())
  console.log(`[shot] ${name}.png (${stats.calls} calls, ${Math.round(stats.triangles / 1000)}k tris)`)
}

// 1. Winter diorama closeup (matches Concept 1)
await snap('01-winter-closeup', { pos: spots.shore, hour: '17:00', month: 12, zoom: 5.0, hud: false, rotY: 0 })

// 2. Winter HUD scene (matches user's in-game screenshot)
await snap('02-winter-hud', { pos: spots.shore, hour: '15:44', month: 12, zoom: 4.6, hud: true, rotY: 0 })

// 3. Spring blossom wide diorama (matches Concept 2 bottom)
await snap('03-spring-wide', { pos: spots.house, hour: '17:20', month: 4, zoom: 2.2, hud: false, rotY: 0 })

// 4. Spring blossom & shore closeup (matches Concept 2 top)
await snap('04-spring-closeup', { pos: spots.tree, hour: '17:15', month: 4, zoom: 4.8, hud: false, rotY: 0 })

// 5. Summer shoreline & water detail (actual coastal beach + ocean foam)
await snap('05-summer-shore', { pos: spots.oceanBeach, hour: '16:30', month: 7, zoom: 4.2, hud: false, rotY: 0.4 })

// 6. Plush SDF character lineup (matches docs/concepts/07-characters-animals.jpg & 08-characters-player.jpg)
await snap('06-character-lineup', { pos: spots.player, hour: '15:30', month: 5, zoom: 4.0, hud: false, rotY: 0 })
await cmd('lineup')
await settle(1000)
await page.screenshot({ path: resolve(outDir, '06-character-lineup.png') })
{
  const stats = await page.evaluate(() => globalThis.game.renderer.frameStats())
  console.log(`[shot] 06-character-lineup.png [lineup] (${stats.calls} calls, ${Math.round(stats.triangles / 1000)}k tris)`)
}
await cmd('lineup off')
await settle(400)

// 7. Close-up of player holding a sculpted tool in front studio shot
await page.evaluate(() => {
  const g = globalThis.game
  const pl = [...g.entities.world.with('player', 'transform')][0]
  if (pl?.inventory) pl.inventory.equipped = 0
  const t = pl.transform
  t.rotY = 0.25
  const cam = g.renderer.iso
  cam.shot.target.set(t.x, t.y + 0.65, t.z)
  cam.shot.yaw = 10
  cam.shot.pitch = 16
  cam.shot.zoom = 8.5
  cam.shot.clip = 200
  cam.cut(true, 0.05)
})
await settle(800)
await page.screenshot({ path: resolve(outDir, '07-player-tool-closeup.png') })
{
  const stats = await page.evaluate(() => globalThis.game.renderer.frameStats())
  console.log(`[shot] 07-player-tool-closeup.png (${stats.calls} calls, ${Math.round(stats.triangles / 1000)}k tris)`)
}
await page.evaluate(() => globalThis.game.renderer.iso.cut(false, 0.05))

// 8. Tight close-up of the 5 Concept-07 Animal Villagers (Badger Scholar, Fox Postman, Hedgehog Baker, Owl Bookworm, Bear/Otter Lantern)
await cmd('lineup bublik iriska kolyuchka ugu')
await page.evaluate(() => {
  const g = globalThis.game
  const pl = [...g.entities.world.with('player', 'transform')][0]
  if (pl?.inventory) pl.inventory.equipped = null
  g.renderer.iso.shot.zoom = 5.2
})
await settle(900)
await page.screenshot({ path: resolve(outDir, '08-villagers-closeup.png') })
{
  const stats = await page.evaluate(() => globalThis.game.renderer.frameStats())
  console.log(`[shot] 08-villagers-closeup.png (${stats.calls} calls, ${Math.round(stats.triangles / 1000)}k tris)`)
}
await cmd('lineup off')
await settle(400)

// 9. Showcase of the 4 Concept-09 Human Outfits (Professor, Baker, Sailor in Raincoat, Gardener in Overalls)
await page.evaluate(() => {
  const g = globalThis.game
  const pl = [...g.entities.world.with('player', 'transform')][0]
  const px = pl.transform.x
  const pz = pl.transform.z
  const py = g.world.surfaceY(px, pz)
  pl.transform.rotY = 0
  const looks = ['wardrobe:look_professor', 'wardrobe:look_gardener', 'wardrobe:look_sailor', 'wardrobe:look_sunny']
  const reg = g.registries.get('wardrobe:options')
  const spawned = []
  looks.forEach((id, i) => {
    const opt = reg.get(id)
    if (!opt) return
    const slot = i < 2 ? i - 2 : i - 1
    const x = px + slot * 1.24
    const y = g.world.surfaceY(x, pz)
    spawned.push(
      g.entities.spawn({
        name: opt.name,
        transform: { x, y, z: pz, rotY: 0 },
        model: {
          shape: 'rig',
          ref: 'core:chibi',
          palette: opt.palette,
          parts: opt.parts,
          face: opt.face,
          size: [1, 1, 1],
          color: '#fff',
          anchor: 'bottom',
        },
        biped: { speed: 0 },
        blobShadow: { radius: 0.38, opacity: 0.34 },
      }),
    )
  })
  globalThis.__humanProps = spawned
  const cam = g.renderer.iso
  cam.shot.target.set(px, py + 0.72, pz)
  cam.shot.yaw = 0
  cam.shot.pitch = 13
  cam.shot.zoom = 5.0
  cam.shot.clip = 200
  cam.cut(true, 0.05)
})
await settle(900)
await page.screenshot({ path: resolve(outDir, '09-human-outfits.png') })
{
  const stats = await page.evaluate(() => globalThis.game.renderer.frameStats())
  console.log(`[shot] 09-human-outfits.png (${stats.calls} calls, ${Math.round(stats.triangles / 1000)}k tris)`)
}
await page.evaluate(() => {
  const g = globalThis.game
  for (const e of globalThis.__humanProps ?? []) g.entities.despawn(e)
  g.renderer.iso.cut(false, 0.05)
})

await browser.close()
console.log(`Saved shots to ${outDir}`)
