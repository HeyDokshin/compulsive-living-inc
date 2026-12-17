/**
 * Visual comparison shots (`npm run shots`, task 0.7 in docs/08-master-plan.md & HEY-90):
 * opens the built game (default: Medium shipping preset) and saves fixed-camera PNGs + manifest.json
 * for visual inspection against docs/concepts/. No assertions — purely for visual review.
 *
 * Usage:
 *   npm run build && npm run shots
 *   node tools/shots.mjs --quality medium --out e2e-results/shots
 */
import { chromium } from '@playwright/test'
import { execSync } from 'node:child_process'
import { mkdirSync, existsSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

function parseArgs(argv) {
  const opts = {
    dist: 'dist/index.html',
    quality: 'medium',
    out: 'e2e-results/shots',
    viewport: '1280x760',
    timeoutMs: 240_000,
    only: null,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--dist') opts.dist = argv[++i]
    else if (a === '--quality') opts.quality = argv[++i]
    else if (a === '--out') opts.out = argv[++i]
    else if (a === '--viewport') opts.viewport = argv[++i]
    else if (a === '--timeout-ms') opts.timeoutMs = Math.max(10_000, Number(argv[++i]) || 240_000)
    else if (a === '--only')
      opts.only = new Set(
        argv[++i]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      )
    else if (!a.startsWith('-')) opts.out = a
  }
  const [w, h] = opts.viewport.split('x').map(Number)
  opts.width = w > 0 ? w : 1280
  opts.height = h > 0 ? h : 760
  return opts
}

const opts = parseArgs(process.argv.slice(2))
const want = (name) => !opts.only || opts.only.has(name)
const outDir = resolve(opts.out)
mkdirSync(outDir, { recursive: true })

const distHtml = resolve(opts.dist)
if (!existsSync(distHtml)) {
  console.error(`Build artifact not found: ${distHtml} — run \`npm run build\` first.`)
  process.exit(1)
}
const url = pathToFileURL(distHtml).href + '?test'

let commit = 'unknown'
try {
  commit = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
} catch {
  // ignore
}

async function launch() {
  const gpuArgs = ['--enable-webgl', '--ignore-gpu-blocklist']
  const swArgs = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox']
  const candidates = [
    () => chromium.launch({ channel: 'chrome', headless: true, args: gpuArgs }),
    () => chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: swArgs }),
    () => chromium.launch({ headless: true, args: swArgs }),
  ]
  let lastErr
  for (const fn of candidates) {
    try {
      return await fn()
    } catch (e) {
      lastErr = e
    }
  }
  throw lastErr
}

const browser = await launch()
try {
  const context = await browser.newContext({ viewport: { width: opts.width, height: opts.height } })
  const page = await context.newPage()

  // Block external network requests (weather APIs) so shots are deterministic and instant.
  await page.route('**/*', (route) => {
    const u = route.request().url()
    return u.startsWith('file:') || u.startsWith('data:') || u.startsWith('blob:') ? route.continue() : route.abort()
  })
  // A gamepad plugged in here (a stick that drifts) would walk the player and turn the camera.
  await page.addInitScript(() => {
    navigator.getGamepads = () => []
  })
  await page.addInitScript((q) => localStorage.setItem('cl-settings', JSON.stringify({ quality: q, showFps: false })), opts.quality)

  console.log(`[shots] boot ${opts.dist} (${opts.quality}, ${opts.width}x${opts.height})`)
  await page.goto(url)
  await page.waitForFunction(() => typeof globalThis.game !== 'undefined' && !!globalThis.game.sessions, null, { timeout: opts.timeoutMs })
  await page.evaluate(() => globalThis.game.title.create({ name: 'Снимки', player: 'Герой', seed: 7, intro: false }))
  await page.evaluate(() => globalThis.game.time.claim('crafting:lesson'))
  await page.evaluate(() => globalThis.game.scheduler.setEnabled('villagers:brains', false))

  async function settle(ms = 900, place = null) {
    await page.waitForFunction(
      (p) => globalThis.game.interiors.current === p && !globalThis.game.changingPlace && globalThis.game.renderer.chunks.pending === 0,
      place,
      {
        timeout: opts.timeoutMs,
      },
    )
    await page.waitForTimeout(ms)
  }

  async function cmd(line) {
    await page.evaluate((l) => globalThis.game.devConsole.execute(l), line)
  }

  await settle(1200)
  await page.evaluate(() => globalThis.game.ui.close())

  // Find deterministic landmarks on seed 7: player spawn, nearest shore, nearest tree, house.
  const spots = await page.evaluate(() => {
    const g = globalThis.game
    const w = g.world
    const p = [...g.entities.world.with('player', 'transform')][0].transform
    const player = { x: p.x, y: p.y, z: p.z }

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

    let house = { ...player }
    for (const e of g.entities.world.with('blocker', 'transform')) {
      if ((e.blocker.w ?? 1) >= 4 && (e.blocker.d ?? 1) >= 4) {
        house = { x: e.transform.x, y: e.transform.y, z: e.transform.z + 2.5 }
        break
      }
    }

    return { player, shore, oceanBeach, tree, house }
  })

  const manifestShots = []

  async function recordShot(name, meta) {
    const file = resolve(outDir, `${name}.png`)
    let captured = false
    if (!meta.hud) {
      const b64 = await page.evaluate(async () => {
        const blob = await globalThis.game.renderer.picture()
        if (!blob) return null
        return await new Promise((resolve) => {
          const reader = new FileReader()
          reader.onload = () => {
            const s = String(reader.result || '')
            const i = s.indexOf(',')
            resolve(i >= 0 ? s.slice(i + 1) : null)
          }
          reader.onerror = () => resolve(null)
          reader.readAsDataURL(blob)
        })
      })
      if (b64) {
        writeFileSync(file, Buffer.from(b64, 'base64'))
        captured = true
      }
    }
    if (!captured) await page.screenshot({ path: file, timeout: opts.timeoutMs, animations: 'disabled' })
    const info = await page.evaluate(() => {
      const g = globalThis.game
      const f = g.renderer.frameStats()
      return { calls: f.calls, triangles: f.triangles, pipeline: g.renderer.pipeline, renderScale: g.renderer.governor.scale }
    })
    manifestShots.push({ name, file: `${name}.png`, ...meta, ...info })
    console.log(`[shot] ${name}.png (${info.calls} calls, ${Math.round(info.triangles / 1000)}k tris)`)
  }

  async function setupScene(shotOpts) {
    const { pos, hour, month, zoom, hud = false, rotY = 0, weather = 'clear' } = shotOpts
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
        const season = month >= 3 && month <= 5 ? 'spring' : month >= 6 && month <= 8 ? 'summer' : month >= 9 && month <= 11 ? 'autumn' : 'winter'
        g.events.emit('time:season', { season })
      },
      { pos, zoom, hud, rotY, month },
    )
    await cmd(`weather ${weather}`)
    await cmd(`time ${hour}`)
    await cmd(`seasons ${month}`)
    await settle(1100)
  }

  async function snap(name, shotOpts) {
    if (!want(name)) return
    console.log(`[shots] capturing ${name}`)
    await setupScene(shotOpts)
    await recordShot(name, {
      scene: name,
      hour: shotOpts.hour,
      month: shotOpts.month,
      weather: shotOpts.weather ?? 'clear',
      zoom: shotOpts.zoom,
      hud: !!shotOpts.hud,
    })
  }

  await snap('01-winter-closeup', { pos: spots.shore, hour: '17:00', month: 12, zoom: 5.0, hud: false, rotY: 0 })
  await snap('02-winter-hud', { pos: spots.shore, hour: '15:44', month: 12, zoom: 4.6, hud: true, rotY: 0 })
  await snap('03-spring-wide', { pos: spots.house, hour: '17:20', month: 4, zoom: 2.2, hud: false, rotY: 0 })
  await snap('04-spring-closeup', { pos: spots.tree, hour: '17:15', month: 4, zoom: 4.8, hud: false, rotY: 0 })
  await snap('05-summer-shore', { pos: spots.oceanBeach, hour: '16:30', month: 7, zoom: 4.2, hud: false, rotY: 0.4 })

  if (want('06-character-lineup')) {
    console.log('[shots] capturing 06-character-lineup')
    await setupScene({ pos: spots.player, hour: '15:30', month: 5, zoom: 4.0, hud: false, rotY: 0 })
    await cmd('lineup')
    await settle(1000)
    await recordShot('06-character-lineup', { scene: 'character-lineup', hour: '15:30', month: 5, weather: 'clear', zoom: 4.0, hud: false })
    await cmd('lineup off')
    await settle(400)
  }

  if (want('07-player-tool-closeup')) {
    console.log('[shots] capturing 07-player-tool-closeup')
    await setupScene({ pos: spots.player, hour: '15:30', month: 5, zoom: 4.0, hud: false, rotY: 0 })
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
    await recordShot('07-player-tool-closeup', { scene: 'player-tool-closeup', hour: '15:30', month: 5, weather: 'clear', zoom: 8.5, hud: false })
    await page.evaluate(() => globalThis.game.renderer.iso.cut(false, 0.05))
  }

  if (want('08-villagers-closeup')) {
    console.log('[shots] capturing 08-villagers-closeup')
    await setupScene({ pos: spots.player, hour: '15:30', month: 5, zoom: 4.0, hud: false, rotY: 0 })
    await cmd('lineup bublik iriska kolyuchka ugu')
    await page.evaluate(() => {
      const g = globalThis.game
      const pl = [...g.entities.world.with('player', 'transform')][0]
      if (pl?.inventory) pl.inventory.equipped = null
      g.renderer.iso.shot.zoom = 5.2
    })
    await settle(900)
    await recordShot('08-villagers-closeup', { scene: 'villagers-closeup', hour: '15:30', month: 5, weather: 'clear', zoom: 5.2, hud: false })
    await cmd('lineup off')
    await settle(400)
  }

  if (want('09-human-outfits')) {
    console.log('[shots] capturing 09-human-outfits')
    await setupScene({ pos: spots.player, hour: '15:30', month: 5, zoom: 4.0, hud: false, rotY: 0 })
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
    await recordShot('09-human-outfits', { scene: 'human-outfits', hour: '15:30', month: 5, weather: 'clear', zoom: 5.0, hud: false })
    await page.evaluate(() => {
      const g = globalThis.game
      for (const e of globalThis.__humanProps ?? []) g.entities.despawn(e)
      g.renderer.iso.cut(false, 0.05)
    })
  }

  if (want('10-interior-house')) {
    console.log('[shots] capturing 10-interior-house')
    await page.evaluate(() => (globalThis.game.ui.cinema.value = true))
    await cmd('house in')
    await settle(1000, 'house:home')
    await recordShot('10-interior-house', { scene: 'house:home', hour: '15:30', month: 5, weather: 'clear', zoom: 3.2, hud: false })
    await cmd('house out')
    await settle(400)
  }

  // Тоша's shop: the whole room, then as it is played (default zoom, HUD), then grown to its last level
  if (want('11-interior-shop')) {
    console.log('[shots] capturing 11-interior-shop')
    const meta = { scene: 'shop:room', hour: '15:30', month: 5, weather: 'clear' }
    await cmd('weather clear')
    await cmd('time 15:30')
    await cmd('seasons 5')
    await cmd('shop in')
    await settle(1200, 'shop:room')
    await page.evaluate(() => globalThis.game.ui.close())
    const stand = (whole) =>
      page.evaluate((whole) => {
        const g = globalThis.game
        const a = g.interiors.area('shop:room')
        const x0 = a.x + Math.floor((a.w - 12) / 2)
        const z0 = a.z + Math.floor((a.d - 10) / 2)
        const p = [...g.entities.world.with('player', 'transform')][0].transform
        Object.assign(p, { x: x0 + 5.5, z: z0 + 7.6, rotY: Math.PI })
        g.engineConfig.camera.zoom = 4.6
        g.ui.cinema.value = whole
        const cam = g.renderer.iso
        cam.target.set(p.x, p.y + g.engineConfig.camera.focusHeight, p.z)
        if (whole) {
          cam.shot.target.set(x0 + 6, p.y + 1, z0 + 5)
          cam.shot.yaw = 45
          cam.shot.pitch = g.engineConfig.camera.pitch
          cam.shot.zoom = 2
          cam.shot.clip = 200
        }
        cam.cut(whole, 0.05)
      }, whole)
    await stand(true)
    await settle(1800, 'shop:room')
    await recordShot('11-interior-shop', { ...meta, zoom: 2, hud: false })
    await stand(false)
    await settle(1800, 'shop:room')
    await recordShot('11-interior-shop-hud', { ...meta, zoom: 4.6, hud: true })
    await page.evaluate(() => {
      const g = globalThis.game
      const shop = g.services.get('shop:counter')
      const pl = [...g.entities.world.with('player', 'transform')][0]
      for (let n = shop.next(); n; n = shop.next()) {
        g.services.get('economy:wallet').bells.value = n.bells
        for (const it of n.items) g.services.get('items:inventory').add(pl, it.item, it.count, { quiet: true })
        if (shop.upgrade(pl) !== 'ok') throw new Error(`shots: the shop stays at level ${shop.level()}`)
      }
    })
    await stand(true)
    await settle(1800, 'shop:room')
    await recordShot('11-interior-shop-l5', { ...meta, zoom: 2, hud: false, shopLevel: 5 })
    await page.evaluate(() => globalThis.game.renderer.iso.cut(false, 0.05))
  }

  const manifest = {
    commit,
    generatedAt: new Date().toISOString(),
    quality: opts.quality,
    pipeline: manifestShots[0]?.pipeline ?? 'unknown',
    viewport: { width: opts.width, height: opts.height },
    seed: 7,
    shots: manifestShots,
  }
  writeFileSync(resolve(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2))
  console.log(`Saved ${manifestShots.length} shots and manifest.json to ${outDir}`)
} finally {
  await browser.close()
}
