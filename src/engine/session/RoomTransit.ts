import { sampleBackdrop, type BackdropKey } from '../render/RoomBackdrop'
import type { Game } from '../Game'
import { t } from '../i18n/i18n'
import { createLogger } from '../util/log'
import { footing, placeReady, type Readiness } from './readiness'
import './strings'
import type { Entity } from '../types'
import { fromCorner, type Interiors, legacyCorners, type Place, type SavedInteriorsV1 } from '../world/Interiors'
import { VoxelWorld } from '../world/VoxelWorld'

const log = createLogger('transit')

/** Who goes where: a room (id) or the island (null); where they stand there, and where they come out of it. */
interface Way {
  actor: Entity
  id: string | null
  at?: Place
  out?: Place
}

const placeOf = ({ transform: t }: Entity): Place => ({ x: t!.x, y: t!.y, z: t!.z, rotY: t!.rotY })

/** Pictures of a new place drawn before the veil opens on it (with the first is seen whose pictures have to come back, with the second they are sent for). */
const FIRST_PICTURES = 3
/** Seconds more it stays closed, at most, till the eye has got used to the light there and pictures long not drawn are back. */
const EYE_WAIT = 1

/**
 * Going into rooms and back out: the veil, the room's own world, where the actor lands, the camera,
 * the light and the sound inside. `Interiors` knows where rooms lie and who is in which; this moves
 * the game between them.
 */
export class RoomTransit {
  readonly interiors: Interiors

  constructor(private readonly game: Game) {
    this.interiors = game.interiors
    this.wire(this.interiors)
  }

  /** Rooms: light inside, outdoor systems paused, and the saved state (who is in which room). */
  private wire(interiors: Interiors): void {
    this.game.scheduler.indoors = () => interiors.current !== null
    // a room built or grown with the player in it (an island loaded there): under the veil `change` does it
    this.game.camera.onRoom = () => {
      if (!this.going && !this.outdoors) this.comeClose()
    }
    // inside a room only its things are drawn; outside, nothing of any room
    this.game.renderer.entityRenderer.visibleAt = (x, z) => interiors.roomAt(x, z) === interiors.current
    this.game.hooks.tap(
      'light:adjust',
      (st, { hour }) => {
        if (this.outdoors) return st
        const c = this.game.engineConfig.interior
        const { backdrop } = this.game.renderer.sky
        sampleBackdrop(this.rooms.get(interiors.current!)?.backdrop ?? c.backdrop, hour, backdrop)
        st.background.copy(backdrop.bottom).lerp(backdrop.top, 0.5)
        st.ambient = Math.max(st.ambient, c.minAmbient)
        st.sunIntensity *= c.sun
        return st
      },
      { priority: 1000 }, // after weather and other tweaks: inside, the sky doesn't matter
    )
    this.game.sessions.saves.register(
      'engine:interiors',
      {
        version: 2,
        save: () => interiors.save(),
        load: (d) => {
          const data = d as SavedInteriorsV1
          interiors.load(data)
          if (data.slots) this.leaveCorners(data)
        },
        // v1 → v2: the corner rooms move into worlds of their own when the data is loaded (above)
        migrations: { 1: (d) => d },
      },
      'engine',
    )
  }

  /** Names and icons of rooms (for the loading veil). */
  readonly rooms = new Map<string, { name: string; icon: string; echo?: number; open?: boolean; backdrop?: readonly BackdropKey[]; zoom?: number }>()

  /** Under the sky: on the island, or in an open-air place. */
  get outdoors(): boolean {
    const id = this.interiors.current
    return !id || !!this.rooms.get(id)?.open
  }
  private outdoorZoom: number | null = null

  /** Where one is on the way to; null: nowhere. */
  private going: Way | null = null
  /** Sent on while on the way: there it ends. */
  private next: Way | null = null
  private trip: Promise<void> = Promise.resolve()
  /** Which way this is: one that is no longer the last touches nothing more. */
  private turn = 0

  /** Is the player on the way into or out of a room (the veil is up)? */
  get changing(): boolean {
    return this.going !== null
  }

  /**
   * Go into a room (id) or back out to the island (null): the veil closes, the room's own world is
   * made (its owner builds it on `interior:changed`) or thrown away, the actor moves, and the veil opens once all of
   * the new place can be seen (`placeReady`) — or the player says what to do instead. `out`: where on the island they
   * come out of the room (else where they went in). Sent on while on the way, one ends up where one was sent last.
   */
  change(actor: Entity, id: string | null, at?: Place, out?: Place): Promise<void> {
    if (!actor.transform) return Promise.resolve()
    const way: Way = { actor, id, at, out }
    if (this.going) {
      this.next = way
      return this.trip
    }
    if (id === this.interiors.current) return Promise.resolve()
    this.going = way
    return (this.trip = this.travel(way, ++this.turn))
  }

  private async travel(way: Way, turn: number): Promise<void> {
    const g = this.game
    const c = g.engineConfig.interior
    const wanted = () => turn === this.turn
    let veiled = false
    let again = false
    try {
      const room = way.id ? this.rooms.get(way.id) : null
      const wait = g.hooks.run('interior:way', 0, { actor: way.actor, to: way.id })
      veiled = true
      await g.ui.veil(
        way.id ? t(room?.name ?? 'Помещение') : g.sessions.session.name || t('Остров'),
        way.id ? (room?.icon ?? 'door') : 'island',
        c.veilIn * 1000,
        wait * 1000,
      )
      if (!wanted()) return
      const from: Way = { actor: way.actor, id: this.interiors.current, at: placeOf(way.actor) }
      for (;;) {
        // (sent on meanwhile, also by the owner of the place, who could not make it)
        while (this.next) [way, this.next] = [this.next, null]
        g.renderer.held = true
        if (way.id !== this.interiors.current) this.go(way)
        if (this.next) continue
        // (sent in without being told where to stand, one stands nowhere in particular)
        const here = footing(g.world.voxels, way.id && way.at ? way.actor.transform : undefined)
        const ready: Readiness = here
          ? await placeReady(g, { maxWait: c.maxWait, again, wanted: () => wanted() && !this.next })
          : { state: 'late', missing: ['place'] }
        if (!wanted()) return
        if (this.next) continue
        if (ready.state !== 'late') break
        log.warn(`"${way.id ?? 'the island'}" is not whole, without: ${ready.missing.join(', ')}`)
        const answer = await g.ui.askVeiled(t('Не получилось подготовить это место.'), [t('Ещё раз'), way.id ? t('Вернуться') : t('На титульный экран')])
        if (!wanted()) return
        if (answer === 0) {
          again = true
          // (built anew: what its owner could not do then it may now, and what lacked its file asks for it again)
          if (way.id) this.interiorAgain(way)
          continue
        }
        if (way.id) way = from.id === way.id ? { actor: way.actor, id: null } : from
        else {
          g.title.show('main', t('Не удалось подготовить остров. Нажмите «Продолжить», чтобы повторить попытку.'))
          break
        }
      }
      // the first pictures take long (all of it goes to the GPU, shiny things picture the room): still under the veil
      g.renderer.held = false
      const till = performance.now() + EYE_WAIT * 1000
      // (what is on its way holds nobody who has asked twice, or who is back at the title)
      const coming = () => !again && g.modelLibrary.loads.pending > 0 && !g.title.visible.value
      for (let n = 0; n < FIRST_PICTURES || ((g.renderer.hdr?.seen === false || coming()) && performance.now() < till); n++)
        await new Promise((done) => requestAnimationFrame(done))
    } finally {
      if (wanted()) {
        g.renderer.held = false
        if (veiled) g.ui.unveil(c.veilOut * 1000)
        this.going = this.next = null
      }
    }
    // (under the title nobody has come anywhere yet: it tells of it when it closes)
    if (wanted() && !g.title.visible.value) g.events.emit('place:opened', { id: this.interiors.current })
  }

  /** The game moves over to a place: its world, who goes there, the camera. Its owner builds it now. */
  private go({ actor, id, at, out }: Way): void {
    const g = this.game
    const c = g.engineConfig.interior
    if (id) {
      this.interiors.enter(id, placeOf(actor), out)
      this.openSpace(id)
      if (at) this.moveActor(actor, at)
    } else {
      const back = this.interiors.exit()
      this.openSpace(null)
      // out of the door, facing away from it
      if (back) this.moveActor(actor, { ...back, rotY: back.rotY + Math.PI })
      if (this.outdoorZoom !== null) {
        g.engineConfig.camera.zoom = this.outdoorZoom
        this.outdoorZoom = null
        if (c.zoomGlide > 0) g.renderer.iso.glide(c.zoomGlide)
      }
    }
    g.events.emit('interior:changed', { id })
    // (built: how big it is is known)
    if (id && this.comeClose() && c.zoomGlide > 0) g.renderer.iso.glide(c.zoomGlide)
  }

  /** Its owner is asked to build a place once more. */
  private interiorAgain({ id }: Way): void {
    this.openSpace(id)
    this.game.events.emit('interior:changed', { id })
  }

  /**
   * The camera comes as near as the room asks: one that fits the picture fills it, in a bigger one it is no farther
   * than `minZoom` and no nearer than `hallZoom`, or as near as it says itself (`zoom`); the zoom outside is kept for the way out. Did it move?
   */
  private comeClose(): boolean {
    const { camera, interior } = this.game.engineConfig
    this.outdoorZoom ??= camera.zoom
    const fills = this.game.camera.roomZoom()
    const own = this.rooms.get(this.interiors.current ?? '')?.zoom
    const zoom =
      own !== undefined
        ? Math.min(Math.max(own, fills ?? own), camera.maxZoom)
        : fills !== null && fills >= interior.minZoom
          ? Math.min(fills, camera.maxZoom)
          : Math.max(interior.minZoom, fills === null ? this.outdoorZoom : Math.min(this.outdoorZoom, interior.hallZoom))
    if (camera.zoom === zoom) return false
    camera.zoom = zoom
    return true
  }

  /**
   * Another island is about to be played: who was on the way somewhere on this one is not any more, and the zoom kept
   * from this one's outdoors is put back, not taken along.
   */
  reset(): void {
    if (this.going) {
      this.turn++
      this.going = this.next = null
      this.game.renderer.held = false
      this.game.ui.unveil(0)
    }
    if (this.outdoorZoom !== null) this.game.engineConfig.camera.zoom = this.outdoorZoom
    this.outdoorZoom = null
  }

  /** An island was loaded where it was left: in a room (id), or on the island itself (null). */
  resume(id: string | null): void {
    this.openSpace(id)
    if (id) this.comeClose()
  }

  /** Play in a room's own fresh world (id) or on the island again (null). */
  openSpace(id: string | null): void {
    const room = id ? this.rooms.get(id) : null
    if (id) {
      const v = new VoxelWorld(this.game.world.island.palette)
      const n = this.interiors.chunks(id)
      v.reset(n, n, this.game.world.island.height)
      const o = this.interiors.origin(id)
      v.setOrigin(o.x, o.z)
      this.game.world.use(v)
    } else this.game.world.use(null)
    this.game.renderer.useSpace(id ? this.game.world.voxels : null, !id || !!room?.open)
    this.game.audio.setEcho(id ? (room?.echo ?? this.game.engineConfig.interior.echo) : 0)
  }

  /**
   * Version 1 rooms lived in corner chunks of the island: their furniture moves into the rooms' own
   * worlds and the corners become sea again.
   */
  private leaveCorners(data: SavedInteriorsV1): void {
    for (const { id, box } of legacyCorners(data, this.game.worldConfig.chunksX, this.game.worldConfig.chunksZ)) {
      for (const e of this.game.entities.world.with('transform')) {
        const t = e.transform
        if (t.x < box.x || t.z < box.z || t.x >= box.x + box.w || t.z >= box.z + box.d) continue
        const p = fromCorner(box, this.interiors.area(id), t.x, t.z)
        t.x = p.x
        t.z = p.z
        this.game.blockers.update(e)
      }
      this.restoreSea(box)
    }
  }

  /** Give a corner of the island back to the sea: every column becomes a copy of the column just outside it. */
  private restoreSea(box: { x: number; z: number; w: number; d: number }): void {
    const v = this.game.world.island
    const refX = box.x + box.w < v.sizeX ? box.x + box.w : box.x - 1
    for (let z = box.z; z < box.z + box.d; z++)
      for (let x = box.x; x < box.x + box.w; x++)
        for (let y = 0; y < v.height; y++) {
          const n = v.get(refX, y, z)
          if (v.get(x, y, z) !== n) v.set(x, y, z, n)
        }
  }

  /** Move an actor (teleport, snap the camera, no interpolation sweep). */
  moveActor(actor: { transform?: Place }, to: Place): void {
    if (!actor.transform) return
    Object.assign(actor.transform, to)
    this.game.renderer.entityRenderer.snapshot()
    this.game.camera.snap()
  }
}
