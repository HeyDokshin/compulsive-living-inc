/**
 * The characters of `castScenes.mjs` in the page of the game: put there, told what to do, and stepped by hand from moment to
 * moment. The frames between two pictures are not drawn, so a second of theirs takes as long as it takes to reckon it and no
 * move is missed however slow the machine draws.
 */
/** Run in the page once (nothing from outside the function may be used): `__stage`. */
export function installStage() {
  const g = /** @type {any} */ (globalThis).game
  const PLAIN = { size: [1, 1, 1], color: '#fff', anchor: 'bottom' }
  const BODY = { shape: 'skinned', ...PLAIN }
  const DT = 1 / 30
  /** @type {any[]} */
  let here = []
  /** @type {Array<(dt: number) => void>} */
  let going = []
  const animOf = (/** @type {any} */ e) => e.view?.userData.skinned
  const modelOf = (/** @type {string} */ id) => {
    if (!id.startsWith('villager:')) return { ...BODY, ref: id }
    const v = g.registries.get('villagers:villagers').get(id.replace('villager:', 'villagers:'))
    return { ...BODY, ref: v.skin, scale: v.scale ?? 1, palette: v.colors, wear: v.wear, face: v.face }
  }
  const stage = {
    player: () => [...g.entities.world.with('player', 'transform')][0],
    /** Has the game go on by itself again. */
    run() {
      g.renderer.held = false
      g.loop.start()
    },
    /** So many seconds of the game, not drawn. */
    step(/** @type {number} */ seconds) {
      g.loop.stop()
      g.renderer.held = true
      for (let t = 0; t < seconds - 1e-6; t += DT) {
        for (const go of going) go(DT)
        g.loop.advance(DT)
      }
      g.renderer.held = false
    },
    /** The picture of this moment, whether the game goes on or stands. */
    picture() {
      const asked = g.renderer.picture()
      if (!g.loop.raf) g.loop.advance(1e-3)
      return asked
    },
    /** `yaw`: where the camera is (degrees); a figure's `at` is counted in its picture. */
    put(/** @type {any} */ { who, at, yaw }) {
      const turn = (yaw * Math.PI) / 180
      const spawn = (/** @type {any} */ e) => (here.push((e = g.entities.spawn(e))), e)
      const place = ([along, near] = [0, 0]) => {
        const x = at.x + Math.cos(turn) * along + Math.sin(turn) * near
        const z = at.z - Math.sin(turn) * along + Math.cos(turn) * near
        return { x, y: g.world.surfaceY(Math.floor(x), Math.floor(z)), z }
      }
      for (const f of who) {
        const spot = { ...place(f.at), rotY: turn + ((f.turn ?? 0) * Math.PI) / 180 }
        if (f.seat) spawn({ transform: { ...spot }, model: { shape: 'voxel', ref: f.seat, ...PLAIN } })
        const model = { ...modelOf(f.id), ...f.model }
        const e = spawn({
          name: f.id,
          transform: spot,
          model,
          biped: { speed: 0 },
          blobShadow: { radius: 0.36, opacity: 0.3 },
          ...(f.holds && { inventory: { slots: [{ id: f.holds, count: 1 }], equipped: 0 } }),
        })
        e.__does = f
        if (f.pose) g.services.get('characters:pose').set(e, f.pose)
      }
      const p = stage.player().transform
      Object.assign(p, place([-13, 0]))
      return here.length
    },
    /** Their bodies are there: whoever sits is put on the seat by the hips, whoever walks sets out. */
    ready() {
      for (const e of here) {
        const f = e.__does
        if (!f) continue
        if (f.seat) e.transform.y += SEATS[f.seat] - animOf(e).seat
        if (f.walks) {
          const { x, z, rotY } = e.transform
          let far = 0
          going.push((dt) => {
            far += f.walks * dt
            e.transform.x = x + Math.sin(rotY) * far
            e.transform.z = z + Math.cos(rotY) * far
            e.biped.speed = 1
          })
        }
      }
    },
    /** What each was told to do, begun now. */
    act() {
      for (const e of here) {
        const does = e.__does?.does
        if (!does) continue
        if (GESTURES.has(does)) e.biped.action = { name: does, t: 0 }
        else animOf(e)?.once(does)
      }
    },
    camera(/** @type {any} */ { at, yaw, pitch, zoom, up, follows }) {
      const cam = g.renderer.iso
      const first = follows && here.find((e) => e.__does)
      const from = first && { ...first.transform }
      const aim = () => cam.shot.target.set(at.x + (first ? first.transform.x - from.x : 0), at.y + up, at.z + (first ? first.transform.z - from.z : 0))
      aim()
      if (first) going.push(aim)
      Object.assign(cam.shot, { yaw, pitch: pitch ?? g.engineConfig.camera.pitch, zoom, clip: 5 })
      cam.cut(true, 0.05)
    },
    clear() {
      for (const e of here) g.entities.despawn(e)
      here = []
      going = []
      g.renderer.iso.cut(false, 0.05)
      stage.run()
    },
    who: () => here.filter((e) => e.__does),
  }
  /** How high one sits on it (blocks). */
  const SEATS = /** @type {Record<string, number>} */ ({ 'decor:bench': 0.44, 'decor:chair': 0.45 })
  /** What a `biped` is told by its name; other moves are clips. */
  const GESTURES = new Set(['swing', 'chop', 'dig', 'water', 'pickup', 'wave', 'cheer', 'nod', 'sad', 'clap', 'present', 'point', 'row', 'climb'])
  Object.assign(globalThis, { __stage: stage })
}
