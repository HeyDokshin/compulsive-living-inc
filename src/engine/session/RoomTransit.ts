import { waitForTerrain } from '../render/ChunkRenderer'
import { sampleBackdrop, type BackdropKey } from '../render/RoomBackdrop'
import type { Game } from '../Game'
import { t } from '../i18n/i18n'
import type { Entity } from '../types'
import { fromCorner, type Interiors, legacyCorners, type Place, type SavedInteriorsV1 } from '../world/Interiors'
import { VoxelWorld } from '../world/VoxelWorld'

/** Pictures of a new place drawn before the veil opens on it. */
const FIRST_PICTURES = 2
/** Seconds more it stays closed, at most, till the eye has got used to the light there. */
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
      if (!this.moving && !this.outdoors) this.comeClose()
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
  private moving = false
  private outdoorZoom: number | null = null

  /** Is the player on the way into or out of a room (the veil is up)? */
  get changing(): boolean {
    return this.moving
  }

  /**
   * Go into a room (id) or back out to the island (null): the veil closes, the room's own world is
   * made (its owner builds it on `interior:changed`) or thrown away, the actor moves, and the veil
   * opens once the new place is meshed. `out`: where on the island they come out of the room (else where they went in).
   */
  async change(actor: Entity, id: string | null, at?: Place, out?: Place): Promise<void> {
    if (this.moving || !actor.transform || id === this.interiors.current) return
    this.moving = true
    const c = this.game.engineConfig.interior
    let veiled = false
    try {
      const room = id ? this.rooms.get(id) : null
      const wait = this.game.hooks.run('interior:way', 0, { actor, to: id })
      veiled = true
      await this.game.ui.veil(
        id ? t(room?.name ?? 'Помещение') : this.game.sessions.session.name || t('Остров'),
        id ? (room?.icon ?? 'door') : 'island',
        c.veilIn * 1000,
        wait * 1000,
      )
      this.game.renderer.held = true
      if (id) {
        const t = actor.transform
        this.interiors.enter(id, { x: t.x, y: t.y, z: t.z, rotY: t.rotY }, out)
        this.openSpace(id)
        if (at) this.moveActor(actor, at)
      } else {
        const back = this.interiors.exit()
        this.openSpace(null)
        // out of the door, facing away from it
        if (back) this.moveActor(actor, { ...back, rotY: back.rotY + Math.PI })
        if (this.outdoorZoom !== null) {
          this.game.engineConfig.camera.zoom = this.outdoorZoom
          this.outdoorZoom = null
          if (c.zoomGlide > 0) this.game.renderer.iso.glide(c.zoomGlide)
        }
      }
      this.game.events.emit('interior:changed', { id })
      // (built: how big it is is known)
      if (id && this.comeClose() && c.zoomGlide > 0) this.game.renderer.iso.glide(c.zoomGlide)
      if (!(await waitForTerrain(this.game.renderer.chunks, c.maxWait))) {
        this.game.title.show('main', t('Не удалось подготовить поверхность. Нажмите «Продолжить», чтобы повторить попытку.'))
      }
      // all the place is drawn with is linked in the background, before any of it is drawn; its floors and walls are painted
      const painted = this.game.materialTextures.ready(c.maxWait)
      await this.game.renderer.warmUp(c.maxWait)
      // (and what came while they were: models load by themselves)
      if (await painted) await this.game.renderer.warmUp(c.maxWait)
      // the first pictures take long (all of it goes to the GPU, shiny things picture the room): still under the veil
      this.game.renderer.held = false
      const till = performance.now() + EYE_WAIT * 1000
      for (let n = 0; n < FIRST_PICTURES || (this.game.renderer.hdr?.seen === false && performance.now() < till); n++)
        await new Promise((done) => requestAnimationFrame(done))
    } finally {
      this.game.renderer.held = false
      if (veiled) this.game.ui.unveil(c.veilOut * 1000)
      this.moving = false
    }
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

  /** Another island is about to be played: the zoom kept from this one's outdoors is put back, not taken along. */
  reset(): void {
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
