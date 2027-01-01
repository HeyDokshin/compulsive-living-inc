/**
 * The photos people of the island give (`npm run build && node tools/photos.mjs`): each is taken in the built game, of the
 * very model it shows, so whoever changes a character takes their photo again. The guests stand among the things of their own
 * festival; the neighbours sit for a portrait before the colour of their house. Writes `content/<pack>/drawings/<id>.webp`, as
 * large as the drawing of that name says (drawings.json5).
 *
 *   node tools/photos.mjs --only pip_photo,photo_ponchik --large e2e-results/photos   (the same larger, to look at)
 *   node tools/photos.mjs --url http://localhost:5173/   (of the game `npm run dev` shows)
 */
import { chromium } from '@playwright/test'
import JSON5 from 'json5'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { installStage } from './castStage.mjs'
import { bodiless } from './shotBodies.mjs'

const arg = (/** @type {string} */ name) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : undefined)
const only = arg('only')?.split(',')
const large = arg('large')

/**
 * The guests: the event they come for, when, where they stand (east and south of their place on the plaza), what they do and
 * how far into it (seconds), and where the camera is (degrees; they face it, so it has the sun behind it, 105° at dawn to 165°
 * at dusk, for light wool and for a face under a brim; from 190° it sees the trees of the season; zoom 1 is 24 blocks high, of
 * what the frame leaves in sight; `up`: what it looks at, blocks above the ground).
 * @type {Record<string, { event: string, month: number, hour: string, at: [number, number], does: string, after: number, yaw: number, pitch: number, zoom: number, up: number }>}
 */
const GUESTS = {
  pip: { event: 'winter_lights', month: 1, hour: '10:00', at: [0.3, 1.9], does: 'wave', after: 0.7, yaw: 192, pitch: 8, zoom: 14, up: 1.13 },
  myata: { event: 'spring_bloom', month: 4, hour: '10:00', at: [0.6, 1.2], does: 'wave', after: 0.7, yaw: 125, pitch: 8, zoom: 13.8, up: 1.02 },
  plyos: { event: 'summer_fest', month: 7, hour: '14:30', at: [0.3, 1.9], does: 'wave', after: 0.7, yaw: 130, pitch: 8, zoom: 13.8, up: 1.0 },
  koritsa: { event: 'harvest', month: 10, hour: '10:00', at: [0.35, 1.9], does: 'wave', after: 0.7, yaw: 190, pitch: 8, zoom: 13, up: 1.13 },
}
/** So much of a picture goes under the mouldings on every side (pixels; tools/models/photos.py): no head, ear, horn or hat belongs there. */
const UNDER_FRAME = { guests: 14, neighbours: 12 }
/** How finely each is kept (WebP, 0…1). */
const FINE = { guests: 0.72, neighbours: 0.6 }

/** @param {string} pack @returns {Array<{ id: string, size: [number, number] }>} */
const photosOf = (pack) =>
  JSON5.parse(readFileSync(`content/${pack}/drawings.json5`, 'utf8')).filter((/** @type {{ id: string }} */ d) => /photo_|_photo/.test(d.id))
const wanted = ['festivals', 'villagers'].flatMap(photosOf).filter((d) => !only || only.includes(d.id.split(':')[1] ?? ''))

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] })
const page = await (await browser.newContext({ viewport: { width: 624, height: 784 } })).newPage()
await page.route('**/*', (route) => (/^(file:|data:|blob:|\w+:\/\/localhost)/.test(route.request().url()) ? route.continue() : route.abort()))
await page.addInitScript(() => localStorage.setItem('cl-settings', JSON.stringify({ quality: 'high', showFps: false, dynamicResolution: false })))
await page.goto(`${arg('url') ?? pathToFileURL(resolve('dist/index.html')).href}?test`)
await page.waitForFunction(() => !!(/** @type {any} */ (globalThis).game?.sessions), null, { timeout: 240_000 })
await page.evaluate(async () => {
  const { game } = /** @type {any} */ (globalThis)
  await game.title.create({ name: 'Снимки', player: 'Герой', seed: 7, intro: false })
  game.time.claim('crafting:lesson')
  game.scheduler.setEnabled('villagers:brains', false)
  game.ui.close()
  game.ui.cinema.value = true
  game.config.set('puffs', 'breath.opacity', 0) // (no steam over a face, and nobody crawls past)
  game.config.set('bugs', 'maxBugs', 0)
})
await page.evaluate(installStage)

const cmd = (/** @type {string} */ line) => page.evaluate((l) => /** @type {any} */ (globalThis).game.devConsole.execute(l), line)
async function settle(ms = 1500) {
  await page.waitForFunction(
    () => !(/** @type {any} */ (globalThis).game.changingPlace) && /** @type {any} */ (globalThis).game.renderer.chunks.pending === 0,
    null,
    { timeout: 240_000 },
  )
  for (let i = 0; i < 360 && (await page.evaluate(bodiless)).length; i++) await page.waitForTimeout(250)
  await page.waitForTimeout(ms)
}

/** The picture alone: the browser wraps it up with half a kilobyte about what sRGB is. @param {Buffer} webp */
function bare(webp) {
  for (let i = 12; i < webp.length;) {
    const size = webp.readUInt32LE(i + 4)
    const end = i + 8 + size + (size & 1)
    if (webp.toString('latin1', i, i + 4) === 'VP8 ') {
      const head = Buffer.from('RIFF....WEBP', 'latin1')
      head.writeUInt32LE(4 + end - i, 4)
      return Buffer.concat([head, webp.subarray(i, end)])
    }
    i = end
  }
  throw new Error('no picture in it')
}

/** A picture from the page, cut to the photo's shape and made as small: the larger it was, the smoother. @param {string} id @param {string} src @param {[number, number]} size @param {number} fine */
async function keep(id, src, size, fine) {
  const made = (/** @type {number} */ k, /** @type {number} */ quality) =>
    page.evaluate(
      async ({ src, w, h, quality }) => {
        const image = new Image()
        image.src = src
        await image.decode()
        const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
        const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'))
        g.imageSmoothingQuality = 'high'
        const s = Math.max(w / image.width, h / image.height)
        g.drawImage(image, (w - image.width * s) / 2, (h - image.height * s) / 2, image.width * s, image.height * s)
        return c.toDataURL('image/webp', quality).split(',')[1] ?? ''
      },
      { src, w: size[0] * k, h: size[1] * k, quality },
    )
  const [pack, name] = id.split(':')
  const bytes = bare(Buffer.from(await made(1, fine), 'base64'))
  mkdirSync(`content/${pack}/drawings`, { recursive: true })
  writeFileSync(`content/${pack}/drawings/${name}.webp`, bytes)
  if (large) {
    mkdirSync(large, { recursive: true })
    writeFileSync(`${large}/${name}.webp`, Buffer.from(await made(3, 0.9), 'base64'))
  }
  console.log(`[photos] ${id}: ${bytes.length} bytes`)
}

/** @param {string} id @param {typeof GUESTS[string]} how @param {[number, number]} size */
async function guest(id, { event, month, hour, at, does, after, yaw, pitch, zoom, up }, size) {
  await cmd('weather clear')
  await cmd(`time ${hour}`)
  await cmd(`seasons ${month}`)
  await cmd(`event ${event}`)
  await page.waitForFunction((id) => [.../** @type {any} */ (globalThis).game.entities.world.with('guest', 'transform')][0]?.guest.id === `events:${id}`, id)
  await page.evaluate(
    ({ at: [east, south], yaw, pitch, zoom, up }) => {
      const { game, __stage } = /** @type {any} */ (globalThis)
      const [{ transform: p }] = game.entities.world.with('guest', 'transform')
      const [x, z] = [p.x + east, p.z + south]
      Object.assign(p, { x, z, y: game.world.surfaceY(Math.floor(x), Math.floor(z)) })
      // (the hero is out of the picture, and too far for the guest to look at)
      Object.assign(__stage.player().transform, { x: x - 9, z: z + 5 })
      const cam = game.renderer.iso
      cam.shot.target.set(x, p.y + up, z)
      Object.assign(cam.shot, { yaw, pitch, zoom, clip: 200 })
      cam.cut(true, 0.05)
    },
    { at, yaw, pitch, zoom: zoom * (1 - (2 * UNDER_FRAME.guests) / size[1]), up },
  )
  await settle(3000)
  return page.evaluate(
    async ({ does, after, face }) => {
      const { game, __stage } = /** @type {any} */ (globalThis)
      const [e] = game.entities.world.with('guest', 'transform')
      e.transform.rotY = face
      e.biped.action = { name: does, t: 0 }
      __stage.step(after)
      // (not in the middle of a blink)
      const blinks = () => {
        let shut = 0
        game.modelLibrary.skinned.eachEyes((/** @type {any} */ slot) => {
          for (let o = slot.root; o; o = o.parent) if (o === e.view) shut = Math.max(slot.pose.shut, slot.pose.smile)
        })
        return shut > 0.05
      }
      for (let i = 0; i < 20 && blinks(); i++) __stage.step(1 / 15)
      const blob = await __stage.picture()
      __stage.run()
      return URL.createObjectURL(blob)
    },
    { does, after, face: (yaw * Math.PI) / 180 },
  )
}

/** Somebody down to the waist, before the colour of their house: lighter behind the head, darker at the edges. @param {string} id @param {[number, number]} size */
const neighbour = (id, size) =>
  page.evaluate(
    async ({ id, w, h, under }) => {
      const { game } = /** @type {any} */ (globalThis)
      const v = game.registries.get('villagers:villagers').get(id)
      const model = { shape: 'skinned', size: [1, 1, 1], color: '#fff', anchor: 'bottom', ref: v.skin, scale: 1, palette: v.colors, wear: v.wear, face: v.face }
      const image = new Image()
      image.src = await game.portraits.of(model, { of: 'whole', px: 768 })
      await image.decode()
      const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
      const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d', { willReadFrequently: true }))
      // where they are in the picture: their top, and the middle of the upper half
      const all = Object.assign(document.createElement('canvas'), { width: 768, height: 768 })
      const a = /** @type {CanvasRenderingContext2D} */ (all.getContext('2d', { willReadFrequently: true }))
      a.drawImage(image, 0, 0)
      const { data } = a.getImageData(0, 0, 768, 768)
      let [top, left, right, bottom] = [768, 768, 0, 0]
      for (let y = 0; y < 768; y++)
        for (let x = 0; x < 768; x++)
          if (data[(y * 768 + x) * 4 + 3] > 127) {
            top = Math.min(top, y)
            bottom = Math.max(bottom, y)
            if (y < top + (768 - top) * 0.5) ((left = Math.min(left, x)), (right = Math.max(right, x)))
          }
      // (all of that in what the frame leaves in sight, with some air above)
      const [wide, tall] = [w - 2 * under, h - 2 * under]
      const air = tall * 0.07
      const s = Math.min((tall - air) / ((bottom - top) * 0.7), wide / ((right - left) * 1.06))
      const field = g.createRadialGradient(w / 2, h * 0.4, 0, w / 2, h * 0.4, h * 0.75)
      const tone = (/** @type {number} */ k, /** @type {string} */ to) => `color-mix(in srgb, ${v.house.q} ${k}%, ${to})`
      field.addColorStop(0, tone(45, '#fffaf0'))
      field.addColorStop(1, tone(88, '#3a2a3a'))
      g.fillStyle = field
      g.fillRect(0, 0, w, h)
      g.imageSmoothingQuality = 'high'
      g.drawImage(image, w / 2 - ((left + right) / 2) * s, under + air - top * s, 768 * s, 768 * s)
      return c.toDataURL()
    },
    { id, w: size[0] * 4, h: size[1] * 4, under: UNDER_FRAME.neighbours * 4 },
  )

await settle()
for (const { id, size } of wanted) {
  const [pack, name = ''] = id.split(':')
  if (pack === 'villagers') {
    await keep(id, await neighbour(`villagers:${name.replace('photo_', '')}`, size), size, FINE.neighbours)
    continue
  }
  const who = name.replace('_photo', '')
  const how = GUESTS[who]
  if (!how) throw new Error(`nobody says how ${id} is taken`)
  await keep(id, await guest(who, how, size), size, FINE.guests)
}
await browser.close()
