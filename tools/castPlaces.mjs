/**
 * The characters where they live, for tools/shots.mjs: talks with the guests and the masters, the desks, the shop, the lighthouse,
 * a home's door and the boat. Each scene brings the game there by its own commands, takes its pictures and leaves the island as it was.
 */

/**
 * @typedef {object} Tools
 * @property {any} page @property {(line: string) => Promise<void>} cmd @property {(ms?: number, place?: string | null) => Promise<void>} settle
 * @property {(o: object) => Promise<void>} setupScene @property {(end: string, meta?: object) => Promise<void>} shoot @property {any} spots
 *
 * @typedef {object} Place
 * @property {readonly string[]} ends its pictures: `<scene>-<end>`
 * @property {(at: Tools) => Promise<void>} take
 */

/** @param {readonly string[]} names @param {number} n */
const series = (names, n) => names.flatMap((name) => Array.from({ length: n }, (_, i) => `${name}-${i + 1}`))
/** @param {Tools} at @param {number} seconds */
const step = ({ page }, seconds) => page.evaluate((/** @type {number} */ s) => /** @type {any} */ (globalThis).__stage.step(s), seconds)
/** @param {Tools} at */
const run = ({ page }) => page.evaluate(() => /** @type {any} */ (globalThis).__stage.run())

/** The camera at a point, from a side; `x`, `z`: from the corner of the `room`, or places of the island. @param {Tools} at @param {object} view */
const look = ({ page }, view) =>
  page.evaluate((/** @type {any} */ { room, x, z, up = 0.9, yaw = 0, pitch = 20, zoom, hud = false, clip = 200 }) => {
    const { game } = /** @type {any} */ (globalThis)
    const a = room ? game.interiors.area(room) : { x: 0, z: 0 }
    const cam = game.renderer.iso
    game.ui.cinema.value = !hud
    cam.shot.target.set(a.x + x, (room ? 8 : game.world.surfaceY(Math.floor(x), Math.floor(z))) + up, a.z + z)
    Object.assign(cam.shot, { yaw, pitch, zoom, clip })
    cam.cut(true, 0.05)
  }, view)
/** @param {Tools} at */
const lookAway = async ({ page }) => {
  await page.evaluate(() => {
    const { game } = /** @type {any} */ (globalThis)
    game.ui.close()
    game.renderer.iso.cut(false, 0.05)
  })
}
/** The player stands there (from the corner of the room, if there is one). @param {Tools} at @param {object} to */
const stand = ({ page }, to) =>
  page.evaluate((/** @type {any} */ { room, x, z, rotY = Math.PI }) => {
    const { game, __stage } = /** @type {any} */ (globalThis)
    const a = room ? game.interiors.area(room) : { x: 0, z: 0 }
    const p = __stage.player().transform
    Object.assign(p, { x: a.x + x, z: a.z + z, rotY })
    if (!room) p.y = game.world.surfaceY(Math.floor(x), Math.floor(z))
  }, to)
/** What the other one of an open talk feels, and how their mouth goes with it. @param {Tools} at @param {string} mood */
const feels = ({ page }, mood) =>
  page.evaluate((/** @type {string} */ mood) => /** @type {any} */ (globalThis).game.services.get('cutscene:talk').line(`[${mood}] …`), mood)

const GUESTS = { bruno: 'bug_day', pip: 'snow_day', myata: 'spring_bloom', plyos: 'summer_fest', koritsa: 'harvest' }
const MOODS = ['joy', 'sad', 'surprised']
const TRADES = ['kiln', 'loom', 'grove']

/** @type {Record<string, Place>} */
export const PLACES = {
  // a talk with each guest on the plaza, shown close: calm, and as the words are glad, sad and full of wonder
  'talk-guest': {
    ends: Object.keys(GUESTS).flatMap((id) => [id, ...MOODS.map((m) => `${id}-${m}`)]),
    async take(at) {
      const { page, cmd, settle, setupScene, shoot, spots } = at
      for (const [id, event] of Object.entries(GUESTS)) {
        await setupScene({ pos: spots.museum, hour: id === 'plyos' ? '16:00' : '12:00', month: 6, zoom: 3, hud: true, wait: 0 })
        await cmd(`event ${event}`)
        await page.waitForFunction(
          (/** @type {string} */ id) => [.../** @type {any} */ (globalThis).game.entities.world.with('guest', 'transform')][0]?.guest.id === `events:${id}`,
          id,
        )
        await page.evaluate(() => {
          const { game, __stage } = /** @type {any} */ (globalThis)
          const guest = [...game.entities.world.with('guest', 'transform')][0]
          const actor = __stage.player()
          Object.assign(actor.transform, { x: guest.transform.x + 1.1, y: guest.transform.y, z: guest.transform.z + 0.8, rotY: -2.2 })
          game.registries.get('interactions').get('events:talk').run({ actor, target: guest })
        })
        await settle(5000)
        await shoot(id, { hud: true })
        for (const mood of MOODS) {
          await feels(at, mood)
          await page.waitForTimeout(1500)
          await shoot(`${id}-${mood}`, { hud: true })
        }
        await lookAway(at)
      }
      await cmd('event auto')
    },
  },
  // the end of a talk in each workshop, a picture every third of a second till the camera is back and the work goes on
  'craft-end': {
    ends: [...series(TRADES, 8), ...TRADES.flatMap((t) => MOODS.map((m) => `${t}-${m}`))],
    async take(at) {
      const { page, cmd, settle, shoot } = at
      await cmd('weather clear')
      await cmd('time 16:00')
      for (const trade of TRADES) {
        const room = `workshops:${trade}`
        await page.evaluate((/** @type {string} */ room) => {
          const { game, __stage } = /** @type {any} */ (globalThis)
          const a = game.interiors.area(room)
          void game.transit.change(__stage.player(), room, { x: a.x + 8.5, y: 8, z: a.z + 13.5, rotY: Math.PI })
        }, room)
        await settle(1200, room)
        await lookAway(at)
        await stand(at, { room, x: 10.3, z: 7.2 })
        await settle(2500, room)
        await page.evaluate((/** @type {string} */ room) => {
          const { game, __stage } = /** @type {any} */ (globalThis)
          const a = game.interiors.area(room)
          game.ui.cinema.value = false
          game.interactions.perform({ actor: __stage.player(), held: null, block: 'air', entities: [], x: a.x + 9, y: 8, z: a.z + 5 })
        }, room)
        await settle(3500, room)
        for (const mood of MOODS) {
          await feels(at, mood)
          await page.waitForTimeout(1500)
          await shoot(`${trade}-${mood}`, { room, hud: true })
        }
        await page.evaluate(() => /** @type {any} */ (globalThis).game.ui.close())
        for (let i = 1; i <= 8; i++) {
          await step(at, 1 / 3)
          await shoot(`${trade}-${i}`, { room })
        }
        await run(at)
        await page.evaluate(() => {
          const { game, __stage } = /** @type {any} */ (globalThis)
          void game.transit.change(__stage.player(), null)
        })
        await settle(800)
      }
    },
  },
  // Runa at her loom with nobody near: her sleeves and shoulders, and her ears with the window behind them
  loom: {
    ends: ['work', 'work-side', 'work-back'],
    async take(at) {
      const { page, cmd, settle, shoot } = at
      const room = 'workshops:loom'
      await cmd('weather clear')
      await cmd('time 16:00')
      await page.evaluate((/** @type {string} */ room) => {
        const { game, __stage } = /** @type {any} */ (globalThis)
        const a = game.interiors.area(room)
        void game.transit.change(__stage.player(), room, { x: a.x + 8.5, y: 8, z: a.z + 13.5, rotY: Math.PI })
      }, room)
      await settle(2500, room)
      for (const [end, yaw] of /** @type {const} */ ([
        ['work', 20],
        ['work-side', 75],
        ['work-back', 170],
      ])) {
        await page.evaluate((/** @type {number} */ yaw) => {
          const { game } = /** @type {any} */ (globalThis)
          /** @type {any} */
          let runa = null
          game.renderer.scene.traverse((/** @type {any} */ o) => o.userData.skinned && o.name === 'workshops:runa' && (runa = o))
          const at = runa.getWorldPosition(runa.position.clone())
          const cam = game.renderer.iso
          game.ui.cinema.value = true
          cam.shot.target.set(at.x, at.y + 0.9, at.z)
          Object.assign(cam.shot, { yaw: (runa.rotation.y * 180) / Math.PI + yaw, pitch: 14, zoom: 9, clip: 3 })
          cam.cut(true, 0.05)
        }, yaw)
        await settle(1200, room)
        await shoot(end, { room })
      }
      await lookAway(at)
      await page.evaluate(() => {
        const { game, __stage } = /** @type {any} */ (globalThis)
        void game.transit.change(__stage.player(), null)
      })
      await settle(800)
    },
  },
  // Mira at her desk: writing, looked at from the talk's side, and what she does without getting up
  museum: {
    ends: ['lobby', 'lobby-night', 'close', 'writes', 'nod', 'cheer', 'clap', 'talk', 'insects', 'insects-close'],
    async take(at) {
      const { page, cmd, settle, shoot } = at
      const room = 'museum:hall'
      await cmd('weather clear')
      await cmd('time 13:00')
      await cmd('museum in')
      await settle(1500, room)
      // (she may still be on her way to the chair)
      await page.waitForFunction(() =>
        [.../** @type {any} */ (globalThis).game.entities.world.with('visitor', 'transform')].some(
          (e) => e.model?.ref === 'museum:mira' && e.view?.children.length,
        ),
      )
      const seat = await page.evaluate(() => {
        const { game } = /** @type {any} */ (globalThis)
        const mira = [...game.entities.world.with('visitor', 'transform')].find((e) => e.model?.ref === 'museum:mira')
        return { x: mira.transform.x, z: mira.transform.z }
      })
      await stand(at, { x: seat.x + 0.6, z: seat.z + 3 })
      await page.evaluate((/** @type {any} */ y) => /** @type {any} */ (globalThis.__stage.player().transform.y = y), 8)
      const view = (/** @type {object} */ more) =>
        page.evaluate(
          (/** @type {any} */ { x, z, up, yaw, pitch, zoom, clip = 200 }) => {
            const { game } = /** @type {any} */ (globalThis)
            const cam = game.renderer.iso
            game.ui.cinema.value = true
            cam.shot.target.set(x, 8 + up, z)
            Object.assign(cam.shot, { yaw, pitch, zoom, clip })
            cam.cut(true, 0.05)
          },
          { ...seat, ...more },
        )
      await view({ up: 1, yaw: 45, pitch: 35, zoom: 2.4 })
      await settle(1500, room)
      await shoot('lobby')
      // (the hero before the desk is cut away)
      await view({ up: 1.35, yaw: 35, pitch: 14, zoom: 7, clip: 2 })
      await settle(500, room)
      await shoot('close')
      await settle(7000, room)
      await shoot('writes')
      for (const name of ['nod', 'cheer', 'clap']) {
        await page.evaluate((/** @type {string} */ name) => {
          const { game } = /** @type {any} */ (globalThis)
          const mira = [...game.entities.world.with('visitor', 'transform')].find((e) => e.model?.ref === 'museum:mira')
          mira.biped.action = { name, t: 0 }
        }, name)
        await step(at, 0.35)
        await shoot(name)
        await step(at, 1.4)
      }
      await run(at)
      await view({ up: 1, yaw: 45, pitch: 35, zoom: 2.4 })
      await cmd('time 22:30')
      await settle(2500, room)
      await shoot('lobby-night')
      await page.evaluate(() => {
        const { game } = /** @type {any} */ (globalThis)
        game.renderer.iso.cut(false, 0.05)
        game.ui.cinema.value = false
        game.ui.open('museum:desk')
      })
      await settle(4000, room)
      await shoot('talk', { hud: true })
      await lookAway(at)
      await cmd('time 13:00')
      await cmd('museum all')
      await cmd('museum out')
      await settle(500)
      await cmd('museum in insects')
      await settle(4000, 'museum:hall_insects')
      await shoot('insects', { hud: true })
      await page.evaluate(() => {
        const { game } = /** @type {any} */ (globalThis)
        const { x, z } = game.renderer.iso.target
        const cam = game.renderer.iso
        game.ui.cinema.value = true
        cam.shot.target.set(x, 9, z - 3)
        Object.assign(cam.shot, { yaw: 20, pitch: 25, zoom: 5, clip: 200 })
        cam.cut(true, 0.05)
      })
      await settle(1500, 'museum:hall_insects')
      await shoot('insects-close')
      await lookAway(at)
      await cmd('museum out')
      await settle(800)
    },
  },
  // Tosha by the door and before her till, from the front and from the side, and Kapa over her papers
  keepers: {
    ends: ['tosha-talk', 'tosha', 'tosha-side', 'tosha-till', 'kapa', 'kapa-side', 'kapa-writes'],
    async take(at) {
      const { page, cmd, settle, shoot } = at
      await cmd('weather clear')
      await cmd('time 13:00')
      const close = (/** @type {string} */ ref, /** @type {number} */ yaw, { clip = 200, stands = true } = {}) =>
        page.evaluate(
          (/** @type {any} */ { ref, yaw, clip, stands }) => {
            const { game, __stage } = /** @type {any} */ (globalThis)
            /** @type {any} */
            let who = null
            game.renderer.scene.traverse((/** @type {any} */ o) => o.userData.skinned && o.name === ref && (who = o))
            who ??= [...game.entities.world.with('model', 'view')].find((e) => e.model.ref === ref)?.view
            const at = who.getWorldPosition(who.position.clone())
            const turn = who.rotation.y
            // (before the desk, so near that they look)
            if (stands)
              Object.assign(__stage.player().transform, { x: at.x + Math.sin(turn) * 2.6 + 0.4, z: at.z + Math.cos(turn) * 2.6, rotY: turn + Math.PI })
            const cam = game.renderer.iso
            game.ui.cinema.value = true
            cam.shot.target.set(at.x, at.y + 0.95, at.z)
            Object.assign(cam.shot, { yaw: (turn * 180) / Math.PI + yaw, pitch: 12, zoom: 10, clip })
            cam.cut(true, 0.05)
          },
          { ref, yaw, clip, stands },
        )
      /** A talk with her, filmed from where the player's own view is. */
      const talks = async (/** @type {string} */ end) => {
        await lookAway(at)
        await settle(1500, 'shop:room')
        await page.evaluate(() => {
          const { game } = /** @type {any} */ (globalThis)
          game.ui.cinema.value = false
          game.ui.open('shop:counter')
        })
        await settle(4000, 'shop:room')
        await shoot(end, { hud: true })
        await lookAway(at)
      }
      await cmd('shop in')
      await settle(1500, 'shop:room')
      // (where she meets whoever comes in)
      await talks('tosha-talk')
      // (the two of them before the till, as if they had walked there together: she comes after the player)
      await page.evaluate(() => {
        const { game, __stage } = /** @type {any} */ (globalThis)
        const p = __stage.player().transform
        Object.assign(p, { x: p.x - 0.5, z: p.z - 4, rotY: Math.PI })
        game.renderer.scene.traverse((/** @type {any} */ o) => o.userData.skinned && o.name === 'shop:tosha' && o.position.set(p.x + 1.4, p.y, p.z + 0.1))
      })
      await settle(4000, 'shop:room')
      // (who stands right before her is cut away, and the end of the till)
      for (const [end, yaw, clip] of /** @type {const} */ ([
        ['tosha', 0, 0.7],
        ['tosha-side', -35, 0.6],
      ])) {
        await close('shop:tosha', yaw, { clip, stands: false })
        await settle(1200, 'shop:room')
        await shoot(end)
      }
      await talks('tosha-till')
      await page.evaluate(() => {
        const { game, __stage } = /** @type {any} */ (globalThis)
        void game.transit.change(__stage.player(), null)
      })
      await settle(800)
      await cmd('office level 1')
      await cmd('office in')
      await settle(2500, 'administration:hall')
      await lookAway(at)
      await close('onboarding:kapa', 0)
      await settle(1200, 'administration:hall')
      await shoot('kapa')
      await close('onboarding:kapa', 50)
      await settle(1200, 'administration:hall')
      await shoot('kapa-side')
      await settle(7000, 'administration:hall')
      await shoot('kapa-writes')
      await lookAway(at)
      await page.evaluate(() => {
        const { game, __stage } = /** @type {any} */ (globalThis)
        void game.transit.change(__stage.player(), null)
      })
      await settle(800)
    },
  },
  // the old keeper of the lighthouse by its door, in the evening
  efim: {
    ends: ['evening', 'close', 'side', 'talk', 'back'],
    async take(at) {
      const { page, cmd, settle, setupScene, shoot, spots } = at
      await cmd('lighthouse night')
      await cmd('lighthouse next')
      await setupScene({ pos: spots.museum, hour: '19:00', month: 6, zoom: 3, wait: 0 })
      await cmd('lighthouse go')
      const he = await page.evaluate(() => {
        const { game, __stage } = /** @type {any} */ (globalThis)
        game.services.get('scenes:play').skip()
        const { transform } = [...game.entities.world.with('lightkeeper', 'transform')][0]
        Object.assign(__stage.player().transform, { x: transform.x + 0.6, y: transform.y, z: transform.z + 2.2 })
        return { x: transform.x, z: transform.z }
      })
      await look(at, { ...he, yaw: 20, pitch: 25, zoom: 3, up: 1.5 })
      await settle(2500)
      await shoot('evening')
      for (const [end, yaw] of /** @type {const} */ ([
        ['close', 10],
        ['side', 80],
        ['back', 190],
      ])) {
        await look(at, { ...he, yaw, pitch: 12, zoom: 10, clip: 1.5 })
        await settle(800)
        await shoot(end)
      }
      await lookAway(at)
      await page.evaluate(() => {
        const { game, __stage } = /** @type {any} */ (globalThis)
        game.ui.cinema.value = false
        const target = [...game.entities.world.with('lightkeeper', 'transform')][0]
        game.registries.get('interactions').get('lighthouse:efim').run({ actor: __stage.player(), target })
      })
      await settle(5000)
      await shoot('talk', { hud: true })
      await page.evaluate(() => /** @type {any} */ (globalThis).game.services.get('scenes:play').skip())
      await lookAway(at)
    },
  },
  // whoever has the tallest hat, in the door of his house and of the shop; and at home
  hat: {
    ends: ['door', 'shop-door', 'home'],
    async take(at) {
      const { page, cmd, settle, setupScene, shoot, spots } = at
      await setupScene({ pos: spots.house, hour: '12:00', month: 6, zoom: 3, wait: 0 })
      await cmd('villagers add pirozhok')
      for (const end of ['door', 'shop-door']) {
        const door = await page.evaluate((/** @type {string} */ end) => {
          const { game, __stage } = /** @type {any} */ (globalThis)
          const him = [...game.entities.world.with('villager', 'transform')].find((e) => e.villager.id === 'villagers:pirozhok')
          const house =
            end === 'door'
              ? [...game.entities.world.with('villagerHome', 'transform')].find((e) => e.villagerHome.id === 'villagers:pirozhok')
              : [...game.entities.world.with('blocker', 'transform')].find((e) => e.name === 'Лавка Тоши')
          const { x, y, z } = house.transform
          const front = z + (house.blocker?.d ?? 3) / 2
          Object.assign(him.transform, { x, y, z: front - 0.15, rotY: 0 })
          Object.assign(__stage.player().transform, { x: x + 3, z: front + 3 })
          return { x, z: front }
        }, end)
        await look(at, { ...door, yaw: 25, pitch: 12, zoom: 7 })
        await settle(1500)
        await shoot(end)
      }
      await lookAway(at)
      await cmd('villagers visit pirozhok')
      await page.waitForFunction(() => /** @type {any} */ (globalThis).game.interiors.current)
      const room = await page.evaluate(() => /** @type {any} */ (globalThis).game.interiors.current)
      await settle(3000, room)
      await shoot('home', { hud: true })
      await page.evaluate(() => {
        const { game, __stage } = /** @type {any} */ (globalThis)
        void game.transit.change(__stage.player(), null)
      })
      await settle(800)
    },
  },
  // the way in by boat, the ferrywoman from the front, and with a cape and with a bag on
  boat: {
    ends: ['in', 'osya', 'cape', 'satchel', 'tall', 'mixed'],
    async take(at) {
      const { page, cmd, settle, shoot, tune } = /** @type {Tools & { tune: any }} */ (at)
      // (the ride's own zoom is so many times the usual one, which the scene before may have left anyhow)
      const usual = await page.evaluate(() => /** @type {any} */ (globalThis).game.engineConfig.camera.zoom)
      const from = (/** @type {number} */ yaw, /** @type {number} */ zoom) => [
        'onboarding',
        'shot',
        [0, 1].map((t) => ({ at: t, yaw, pitch: 4, zoom: zoom / usual, focus: 1 })),
      ]
      const before = await page.evaluate(tune, [['onboarding', 'rideSeconds', 60], ['onboarding', 'lookRound', 0], from(118, 9)])
      const was = await page.evaluate(() => ({ .../** @type {any} */ (globalThis).__stage.player().model }))
      await cmd('time 13:00')
      await cmd('intro ride')
      await settle(6000)
      await shoot('in')
      await page.evaluate(tune, [from(40, 8.5)])
      await settle(700)
      await shoot('osya')
      await page.evaluate(tune, [from(118, 9)])
      for (const [end, model] of Object.entries({
        cape: { ref: 'player:maggie', wear: { back: 'worn:cape' } },
        satchel: { ref: 'player:curly', wear: { bag: 'worn:satchel', hat: 'worn:straw_hat' } },
        tall: { ref: 'player:sailor', build: { height: 1.12, girth: 1.12 }, wear: { bag: 'worn:backpack' } },
        mixed: { ref: 'player:curly', head: 'player:boy', build: { height: 0.88 } },
      })) {
        await page.evaluate((/** @type {any} */ model) => {
          const { game, __stage } = /** @type {any} */ (globalThis)
          const e = __stage.player()
          e.model = { shape: 'skinned', size: [1, 1, 1], color: '#fff', anchor: 'bottom', ...model }
          game.renderer.entityRenderer.refresh(e)
        }, model)
        // (from the start for each, as the way in is soon over; they must be out of the boat before it comes anew)
        await cmd('intro skip')
        await page.waitForFunction(() => !(/** @type {any} */ (globalThis).game.ui.holds.locked.value))
        await cmd('intro ride')
        await settle(3000)
        await shoot(end)
      }
      await cmd('intro skip')
      await page.evaluate((/** @type {any} */ model) => {
        const { game, __stage } = /** @type {any} */ (globalThis)
        const e = __stage.player()
        e.model = model
        game.renderer.entityRenderer.refresh(e)
      }, was)
      await page.evaluate(tune, before)
      await settle(800)
    },
  },
  // a tourist with what they carry, from the front and from the side
  tourist: {
    ends: ['front', 'side'],
    async take(at) {
      const { page, cmd, settle, setupScene, shoot, spots } = at
      await setupScene({ pos: spots.museum, hour: '12:00', month: 6, zoom: 3, wait: 0 })
      await cmd('tourist come')
      const who = await page.evaluate(() => {
        const { game, __stage } = /** @type {any} */ (globalThis)
        const { transform } = [...game.entities.world.with('tourist', 'transform')][0]
        Object.assign(__stage.player().transform, { x: transform.x + 1.5, y: transform.y, z: transform.z + 2.5 })
        transform.rotY = 0.4
        return { x: transform.x, z: transform.z }
      })
      for (const [end, yaw] of /** @type {const} */ ([
        ['front', 20],
        ['side', 100],
      ])) {
        // (what stands before them is cut away)
        await look(at, { ...who, yaw, pitch: 12, zoom: 9, clip: 1.5 })
        await settle(1200)
        await shoot(end)
      }
      await lookAway(at)
    },
  },
  // the photos of the four guests in a row on the grass, and in the bag
  photos: {
    ends: ['row', 'bag'],
    async take(at) {
      const { page, cmd, settle, setupScene, shoot, spots } = at
      const photos = ['pip', 'myata', 'plyos', 'koritsa'].map((id) => `festivals:${id}_photo_default`)
      for (const id of photos) await cmd(`give ${id}`)
      await setupScene({ pos: spots.stage, hour: '12:00', month: 6, zoom: 3, wait: 0 })
      await page.evaluate(() => {
        const { game, __stage } = /** @type {any} */ (globalThis)
        const p = __stage.player().transform
        const at = { x: Math.floor(p.x), z: Math.floor(p.z) - 1 }
        const put = ['pip', 'myata', 'plyos', 'koritsa'].map((id, i) =>
          game.entities.spawn({
            transform: { x: at.x - 0.7 + i * 0.8, y: p.y, z: at.z + 0.5, rotY: 0 },
            model: { shape: 'voxel', ref: `festivals:${id}_photo`, size: [1, 1, 1], color: '#fff', anchor: 'bottom' },
          }),
        )
        Object.assign(globalThis, { __photos: put })
        const cam = game.renderer.iso
        game.ui.cinema.value = true
        cam.shot.target.set(at.x + 0.5, p.y + 0.3, at.z + 0.5)
        Object.assign(cam.shot, { yaw: 0, pitch: 25, zoom: 9, clip: 200 })
        cam.cut(true, 0.05)
        p.x += 4
      })
      await settle(2000)
      await shoot('row')
      await lookAway(at)
      await page.evaluate(() => {
        const { game, __photos } = /** @type {any} */ (globalThis)
        for (const e of __photos) game.entities.despawn(e)
        game.ui.cinema.value = false
        game.ui.open('items:pockets')
      })
      await settle(3000)
      await shoot('bag', { hud: true })
      await lookAway(at)
    },
  },
  // the crown of a tree as it is shaken
  shaken: {
    ends: ['1', '2', '3', '4'],
    async take(at) {
      const { page, setupScene, settle, shoot, spots } = at
      await setupScene({ pos: { ...spots.tree, z: spots.tree.z + 1.4 }, hour: '12:00', month: 6, zoom: 4.5, rotY: Math.PI, wait: 1500 })
      await settle(500)
      await page.evaluate((/** @type {any} */ near) => {
        const { game, __stage } = /** @type {any} */ (globalThis)
        const far = (/** @type {any} */ e) => Math.hypot(e.transform.x - near.x, e.transform.z - near.z)
        const target = [...game.entities.world.with('tree', 'transform')].sort((a, b) => far(a) - far(b))[0]
        game.registries.get('interactions').get('nature:shake').run({ actor: __stage.player(), target, held: null })
      }, spots.tree)
      for (const i of [1, 2, 3, 4]) {
        await step(at, 0.12)
        await shoot(String(i))
      }
      await run(at)
    },
  },
  // from the eyes of a hero put together of two, and the same from behind on the move
  eyes: {
    ends: ['ahead', 'down', 'behind'],
    async take(at) {
      const { page, setupScene, settle, shoot, spots } = at
      const was = await page.evaluate(() => ({ .../** @type {any} */ (globalThis).__stage.player().model }))
      const dress = (/** @type {any} */ model) =>
        page.evaluate((/** @type {any} */ model) => {
          const { game, __stage } = /** @type {any} */ (globalThis)
          const e = __stage.player()
          e.model = model
          game.renderer.entityRenderer.refresh(e)
        }, model)
      await dress({
        ...was,
        ref: 'player:sailor',
        head: 'player:professor',
        build: { height: 1.12, girth: 1.12 },
        wear: { hat: 'worn:straw_hat', bag: 'worn:backpack' },
        marks: [{ id: 'core:heart', side: 'both' }],
      })
      await setupScene({ pos: spots.stage, hour: '12:00', month: 6, zoom: 4, rotY: 0, wait: 800 })
      await look(at, { x: spots.stage.x, z: spots.stage.z, yaw: 160, pitch: 15, zoom: 9, clip: 1.5 })
      await settle(800)
      await shoot('behind')
      await lookAway(at)
      await page.evaluate(() => /** @type {any} */ (globalThis).game.renderer.iso.setView('eye'))
      await settle(2500)
      await shoot('ahead')
      await page.evaluate(() => /** @type {any} */ (globalThis).game.renderer.iso.lookBy(0, -70))
      await settle(1200)
      await shoot('down')
      await page.evaluate(() => /** @type {any} */ (globalThis).game.renderer.iso.setView('top'))
      await dress(was)
      await settle(500)
    },
  },
  // the shade under the feet where the ground ends: at the edge of a terrace
  edges: {
    ends: ['ledge', 'ledge-side'],
    async take(at) {
      const { page, settle, setupScene, shoot, spots } = at
      const level = (/** @type {number} */ up, /** @type {number} */ yaw) =>
        page.evaluate(
          (/** @type {any} */ { up, yaw }) => {
            const { game, __stage } = /** @type {any} */ (globalThis)
            const t = __stage.player().transform
            const cam = game.renderer.iso
            game.ui.cinema.value = true
            cam.shot.target.set(t.x, t.y + up, t.z)
            Object.assign(cam.shot, { yaw: (t.rotY * 180) / Math.PI + yaw, pitch: 28, zoom: 11, clip: 200 })
            cam.cut(true, 0.05)
          },
          { up, yaw },
        )
      await setupScene({ pos: spots.terrace, hour: '12:00', month: 6, zoom: 3, wait: 0 })
      // (the nearest grass a block over the next, its edge under the toes)
      await page.evaluate((/** @type {any} */ from) => {
        const { game, __stage } = /** @type {any} */ (globalThis)
        const high = (/** @type {number} */ x, /** @type {number} */ z) => game.world.surfaceY(Math.floor(x), Math.floor(z))
        for (let r = 0; r < 14; r++)
          for (let dx = -r; dx <= r; dx++)
            for (const dz of [-r, r]) {
              const [x, z] = [Math.floor(from.x) + dx, Math.floor(from.z) + dz]
              const y = high(x, z)
              if (high(x, z + 1) !== y - 1 || high(x, z + 2) !== y - 1 || high(x, z - 1) !== y) continue
              return void Object.assign(__stage.player().transform, { x: x + 0.5, y, z: z + 0.86, rotY: 0 })
            }
      }, spots.terrace)
      for (const [end, yaw] of /** @type {const} */ ([
        ['ledge', 25],
        ['ledge-side', 80],
      ])) {
        await level(0.3, yaw)
        await settle(800)
        await shoot(end)
      }
      await lookAway(at)
    },
  },
  // cloth with a pattern on furniture, and a firefly in its jar: they are drawn by what draws the characters too
  furniture: {
    ends: ['patterned', 'near'],
    async take(at) {
      const { page, setupScene, settle, shoot, spots } = at
      await setupScene({ pos: { ...spots.lawn, z: spots.lawn.z + 6 }, hour: '12:00', month: 6, zoom: 3, wait: 0 })
      await page.evaluate((/** @type {any} */ lawn) => {
        const { game } = /** @type {any} */ (globalThis)
        const finishes = [
          { quality: 'patterned', color: '#c8622e', pattern: 'dots' },
          { quality: 'patterned', color: '#2f7f86', weave: 'twill', pattern: 'own:0000000000600f01f81f80f0060000000000' },
          { quality: 'mythical', color: '#8a62c0' },
          undefined,
        ]
        /** @type {any[]} */
        const put = []
        finishes.forEach((finish, i) => {
          for (const [ref, dz] of [
            ['decor:armchair', 0],
            ['decor:rug_square', 1.7],
          ])
            put.push(
              game.entities.spawn({
                transform: { x: lawn.x + (i - 1.5) * 1.7, y: lawn.y, z: lawn.z + Number(dz), rotY: 0.3 },
                model: { shape: 'voxel', ref, size: [1, 1, 1], color: '#fff', anchor: 'bottom', finish },
              }),
            )
        })
        put.push(
          game.entities.spawn({
            transform: { x: lawn.x, y: lawn.y, z: lawn.z + 1.2, rotY: 0 },
            model: { shape: 'voxel', ref: 'festivals:firefly_jar', size: [1, 1, 1], color: '#fff', anchor: 'bottom' },
          }),
        )
        Object.assign(globalThis, { __furniture: put })
      }, spots.lawn)
      await look(at, { x: spots.lawn.x, z: spots.lawn.z + 0.8, up: 0.3, pitch: 35, zoom: 6 })
      await settle(2000)
      await shoot('patterned')
      await look(at, { x: spots.lawn.x - 0.6, z: spots.lawn.z + 0.8, up: 0.3, pitch: 30, zoom: 13 })
      await settle(1500)
      await shoot('near')
      await lookAway(at)
      await page.evaluate(() => {
        const { game, __furniture } = /** @type {any} */ (globalThis)
        for (const e of __furniture) game.entities.despawn(e)
      })
    },
  },
}
