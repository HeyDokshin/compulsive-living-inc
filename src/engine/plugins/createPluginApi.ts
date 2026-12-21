import { toggleCalendar } from '../time/Clock'
import * as THREE from 'three'
import { z, type ZodType } from 'zod'
import type { Game, GamePlugin } from '../Game'
import type { RegistryEntry } from '../registry/Registry'
import type { SaverDef } from '../save/SaveService'
import type { PatternFn } from '../render/textures'
import { styleUniforms } from '../render/style'
import { weatherUniforms } from '../render/surfaceWeather'
import { gustAt, gustGain } from '../render/wind'
import { terrainUniforms } from '../render/terrainMaterial'
import { AIR } from '../world/BlockPalette'
import { cellContext } from '../interact/cellContext'
import { DisposableStack } from '../util/disposables'
import { createLogger } from '../util/log'
import type { SkinnedAnim } from '../models/SkinnedLibrary'
import type { PluginApi } from './PluginApi'
import type { Registries } from '../types'
import type { PluginScope } from './PluginManager'

const coverColor = new THREE.Color()

/**
 * The API object one plugin gets. Every registration made through it is tracked and undone
 * when the plugin unloads (hot reload, session restart) — plugins never clean up by hand.
 */
export function createPluginScope(game: Game, def: GamePlugin): PluginScope<PluginApi> {
  const owner = def.id
  const stack = new DisposableStack()
  const track = <T extends () => void>(fn: T): T => (stack.add(fn), fn)
  const ns = (name: string) => (name.includes(':') ? name : `${owner}:${name}`)

  const api: PluginApi = {
    id: owner,
    log: createLogger(owner),
    engineConfig: game.engineConfig,
    testing: game.testing,

    registry: <K extends keyof Registries & string>(name: K) => game.registries.get<Registries[K] & RegistryEntry>(name).view(owner, track),
    createRegistry: <T extends RegistryEntry>(name: string, schema?: ZodType<T>) => {
      if (!name.startsWith(owner + ':')) throw new Error(`Registry "${name}" must be namespaced "${owner}:…"`)
      return game.registries.create<T>(name, schema, owner).view(owner, track)
    },

    events: {
      on: (n, fn) => track(game.events.on(n, fn)),
      once: (n, fn) => track(game.events.once(n, fn)),
      emit: (n, p) => game.events.emit(n, p),
    },
    hooks: {
      tap: (n, fn, o) => track(game.hooks.tap(n, fn, o)),
      run: (n, v, c) => game.hooks.run(n, v, c),
    },
    systems: {
      add: (s) => track(game.scheduler.add({ ...s, id: ns(s.id) }, owner)),
    },
    components: {
      define: (name, schema, o) => void track(game.entities.define(name, owner, schema, o?.persistent ?? true)),
    },
    entities: {
      world: game.entities.world,
      spawn: (src, over) => game.entities.spawn(src, over),
      despawn: (e) => game.entities.despawn(e),
    },
    config: {
      define: (schema) => game.config.define(owner, schema, owner),
      onChange: (fn) => track(game.config.onChange(owner, fn)),
    },
    input: {
      stick: game.input.stick,
      look: game.input.look,
      pointer: game.input.pointer,
      action: (name, keys, label) => {
        const id = ns(name)
        track(game.input.define(id, keys, owner, label))
        return id
      },
      keyLabel: (a) => game.input.keyLabel(a),
      isDown: (a) => game.input.isDown(a),
      wasPressed: (a) => game.input.wasPressed(a),
      on: (a, fn) => track(game.input.on(a, fn)),
      consumeWheel: () => game.input.consumeWheel(),
      device: game.input.device,
      hold: (a, down) => game.input.hold(a, down),
      capturePad: (fn) => track(game.input.capturePad(fn)),
      onGesture: (fn) => track(game.input.onGesture(fn)),
    },
    commands: {
      register: (cmd) => game.commands.register({ ...cmd, id: cmd.id ?? `${owner}:${cmd.name}` }, owner),
    },
    render: {
      three: THREE,
      scene: game.renderer.scene,
      camera: game.renderer.iso,
      stylize: (material, opts) => game.renderer.stylize(material, opts),
      voxelModel: (id, opts) => game.modelLibrary.createVoxel(id, opts),
      skinned: (view) => (view.userData.skinned as SkinnedAnim | undefined) ?? null,
      instanced: (id, places, opts) => game.modelLibrary.createInstanced(id, places, opts),
      still: (things) => game.modelLibrary.createStill(things),
      setCover: (c) => {
        const u = terrainUniforms
        if (c.snow !== undefined) u.uSnow.value = Math.max(0, Math.min(1, c.snow))
        if (c.ice !== undefined) u.uIce.value = Math.max(0, Math.min(1, c.ice))
        if (c.litter !== undefined) u.uLitter.value = Math.max(0, Math.min(1, c.litter))
        if (c.stars !== undefined) u.uStars.value = Math.max(0, Math.min(1, c.stars))
        if (c.wet !== undefined) u.uWetness.value = Math.max(0, Math.min(1, c.wet))
        if (c.wetOpen !== undefined) u.uWetOpen.value = Math.max(0, Math.min(1, c.wetOpen))
        if (c.wetShade !== undefined) u.uWetShade.value = Math.max(0, Math.min(1, c.wetShade))
        if (c.rain !== undefined) u.uRain.value = Math.max(0, c.rain)
        if (c.frost !== undefined) styleUniforms.uFrost.value = Math.max(0, Math.min(1, c.frost))
        if (c.cloudCover !== undefined) game.renderer.cloudCover = Math.max(0, Math.min(1, c.cloudCover))
        if (c.clouds !== undefined) game.renderer.clouds = Math.max(0, Math.min(1, c.clouds))
        if (c.overcast !== undefined) game.renderer.overcast = Math.max(0, Math.min(1, c.overcast))
        if (c.mist !== undefined) game.renderer.mist = Math.max(0, Math.min(1, c.mist))
        if (c.lawn !== undefined) coverColor.set(c.lawn).toArray(u.uLawnTint.value)
        if (c.litterColors) {
          const [a, b] = c.litterColors.map((h) => new THREE.Color(h))
          u.uLitterA.value = [a!.r, a!.g, a!.b]
          u.uLitterB.value = [b!.r, b!.g, b!.b]
        }
      },
      get weatherDetail() {
        return weatherUniforms.uWeatherDetail.value
      },
      get drawsMist() {
        return game.renderer.drawsMist
      },
      setWear: (map, look) => game.renderer.setWear(map, look && { block: look.block, color: look.color, on: game.blocks.resolve(look.on).map((b) => b.id) }),
      wearChanged: () => game.renderer.wearChanged(),
      setShelter: (map) => game.renderer.setShelter(map),
      shelterChanged: () => game.renderer.shelterChanged(),
      groundLift: (x, z) => game.renderer.groundLift(x, z),
      setFlat: (cells) => void (game.renderer.flat = cells),
      snowBuries: (x, z) => game.renderer.snowBuriesAt(x, z),
      get snowVersion() {
        return game.renderer.snowVersion
      },
      snowDepth: (x, z) => game.renderer.snowDepthAt(x, z),
      setSnowGone: (map) => game.renderer.setSnowGone(map),
      snowGoneChanged: () => game.renderer.snowGoneChanged(),
      puddleAt: (x, z) => game.renderer.puddleAt(x, z),
      snapshot: () => game.renderer.picture(),
      rigModel: (id, opts) =>
        opts?.skin && game.modelLibrary.skinned.has(opts.skin) ? game.modelLibrary.skinned.create(opts.skin) : game.modelLibrary.createRig(id, opts),
      refreshView: (e) => game.renderer.entityRenderer.refresh(e),
      tilt: (e, part, x, z) => game.renderer.entityRenderer.tilt(e, part, x, z),
      offset: (e, x, y, z, roll) => game.renderer.entityRenderer.offset(e, x, y, z, roll),
      setModel: (e, model) => {
        // a plain assignment would not put a new component into the ECS queries (nothing would draw it)
        if (e.model) {
          e.model = model
          game.renderer.entityRenderer.refresh(e)
        } else game.entities.world.addComponent(e, 'model', model)
      },
      modelInfo: async (id) => {
        const m = await game.modelLibrary.getModel(id)
        if (!m) return null
        const [sx, , sz] = m.model.size
        return { size: m.model.size, pivot: m.def.pivot ?? [sx / 2, 0, sz / 2], scale: m.def.scale }
      },
      preload: (ids) => game.modelLibrary.preload(ids),
      meshParts: (id, light) => game.modelLibrary.meshParts(id, light),
      shake: (amplitude, seconds) => {
        if (game.engineConfig.camera.shake > 0) game.renderer.iso.shake(amplitude * game.engineConfig.camera.shake, seconds)
      },
      setWind: (strength) => void (styleUniforms.uWind.value = strength),
      setWaterCharacter: (map) => game.renderer.setWaterCharacter(map),
      setWaterContact: (contact) => game.renderer.setWaterContact(contact),
      waterImpulse: (x, z, radius, strength, heading) => game.renderer.waterImpulse(x, z, radius, strength, heading),
      setLit: (e, k) => game.renderer.setLit(e, k),
      gust: (x, z) => gustGain(gustAt(x, z, styleUniforms.uTime.value, styleUniforms.uGust.value), styleUniforms.uGust.value[3]),
      setZoom: (zoom) => {
        const c = game.engineConfig.camera
        game.config.set('engine', 'camera.zoom', Math.min(c.maxZoom, Math.max(c.minZoom, zoom)))
      },
      eachFace: (fn) => game.modelLibrary.eachFace(fn),
      get pixelsPerBlock() {
        return game.renderer.pixelsPerBlock
      },
      lamp: (x, y, z, c, intensity, reach) => game.renderer.lamps.add(x, y, z, c.r, c.g, c.b, intensity, reach),
      get lampLights() {
        return game.engineConfig.render.lamps.lights
      },
      get vegetationDensity() {
        return game.engineConfig.render.vegetation.density
      },
      follow: (entity) => {
        game.camera.follow = entity
        if (entity) game.camera.placed = true
        track(() => {
          if (game.camera.follow === entity) game.camera.follow = null
        })
      },
      blockSurface: (blockId, rects, y, opts) => {
        const block = game.blocks.get(blockId)
        const mesh = game.renderer.createBlockSurface(blockId, rects, y, opts?.transparent ?? !!block?.transparent, opts?.cull, opts?.depth, opts?.edge)
        game.renderer.scene.add(mesh)
        track(() => {
          mesh.removeFromParent()
          mesh.geometry.dispose()
        })
        return mesh
      },
      material: (id, size = 256) => game.materialTextures.get(id, size),
      add: (obj) => {
        game.renderer.scene.add(obj)
        track(() => {
          obj.removeFromParent()
          ;(obj.userData.dispose as (() => void) | undefined)?.()
          obj.traverse((o) => {
            const g = (o as THREE.Mesh).geometry
            if (g && !g.userData.shared) g.dispose()
          })
        })
        return obj
      },
    },
    world: {
      get sizeX() {
        return game.world.voxels.sizeX
      },
      get sizeZ() {
        return game.world.voxels.sizeZ
      },
      get height() {
        return game.world.voxels.height
      },
      AIR,
      get seed() {
        return game.worldConfig.seed
      },
      get ground() {
        return game.world.ground
      },
      get levels() {
        return game.world.levels
      },
      get tier() {
        return game.world.tier
      },
      get topY() {
        return game.world.topY
      },
      get sea() {
        return game.world.sea
      },
      pick: (clientX, clientY) => game.renderer.pick(clientX, clientY),
      pickThing: (clientX, clientY, within, wants) => game.renderer.pickThing(clientX, clientY, within, wants),
      pickThrough: (skip) => track(game.renderer.pickThrough(skip)),
      blockerAt: (x, z) => game.blockers.at(x, z),
      updateBlocker: (e) => game.blockers.update(e),
      getBlock: (x, y, z) => game.world.getBlock(x, y, z),
      setBlock: (x, y, z, id) => game.world.setBlock(x, y, z, id),
      isSolid: (x, y, z) => game.world.isSolid(x, y, z),
      surfaceY: (x, z) => game.world.surfaceY(x, z),
      regenerate: (seed) => game.world.regenerate(seed),
      regenerateSoon: () => game.world.regenerateSoon(),
      sketch: (run) => game.world.sketch(run),
      get voxels() {
        return game.world.voxels
      },
    },
    walk: {
      stand: (x, z) => game.walk.stand(x, z),
      floorAt: (x, z) => game.walk.floorAt(x, z),
      path: (from, spec) => game.walk.path(from, spec),
      walker: (rules) => game.walk.walker(rules),
    },
    placement: {
      fits: (x, z, spec) => game.placement.fits(x, z, spec),
      find: (near, spec, from, to) => game.placement.find(near, spec, from, to),
      relax: (attempt) => game.placement.relax(attempt),
      clear: (site, spec) => game.placement.clear(site, spec),
      mark: (component, as) => void track(game.placement.mark(component, as)),
    },
    textures: {
      pattern: (name: string, fn: PatternFn) => {
        const patterns = game.renderer.atlas.patterns
        if (patterns.has(name)) throw new Error(`Texture pattern "${name}" already exists`)
        patterns.set(name, fn)
        game.scheduleAtlas()
        track(() => {
          patterns.delete(name)
          game.scheduleAtlas()
        })
      },
    },
    time: {
      now: () => game.time.now(),
      get hour() {
        return game.time.now().hour
      },
      get dayIndex() {
        return game.time.now().dayIndex
      },
      get season() {
        return game.time.now().season
      },
      shift: (ms) => game.time.shift(ms),
      setDate: (y, m, d) => game.time.setDate(y, m, d),
      claim: (key) => game.time.claim(key),
      claimed: (key) => game.time.claimed(key),
    },
    audio: {
      play: (id, opts) => game.audio.play(id, opts),
      note: (n) => game.audio.note(n),
      loop: (o) => {
        const h = game.audio.loop(o)
        if (h) track(() => h.stop())
        return h
      },
      get ready() {
        return game.audio.ready
      },
      get time() {
        return game.audio.time
      },
    },
    fx: {
      burst: (id, at, opts) => game.particles.burst(id, at, opts),
    },
    ui: {
      slot: (slot, component, opts) => void track(game.ui.slot(slot, component, owner, opts?.order)),
      window: (w) => void track(game.ui.window(w, owner)),
      open: (id) => game.ui.open(id),
      close: () => game.ui.close(),
      toggle: (id) => game.ui.toggle(id),
      captureEscape: (fn) => track(game.ui.captureEscape(fn)),
      toast: (text, opts) => game.ui.toast(text, opts),
      notify: (text, opts) => game.ui.notify(text, opts),
      notices: game.ui.notices,
      readNotices: () => game.ui.readNotices(),
      modalOpen: game.ui.modalOpen,
      openId: game.ui.openId,
      cinema: game.ui.cinema,
      peek: game.ui.peek,
      layout: game.ui.layout,
      hush: game.ui.hush,
      toggleCalendar,
      hasWindow: (id) => game.ui.hasWindow(id),
      itemIcon: (id) => game.icons.item(id),
    },
    interactions: {
      find: (ctx) => game.interactions.find(ctx),
      options: (ctx) => game.interactions.options(ctx),
      perform: (ctx) => game.interactions.perform(ctx),
      label: (d, ctx) => game.interactions.label(d, ctx),
      held: (actor) => game.hooks.run('interaction:held', null, { actor }),
      at: (actor, x, z) => cellContext(game.world.voxels, game.entities, game.hooks, actor, x, z, (cx, cz) => game.blockers.at(cx, cz)),
    },
    interiors: {
      define: (id, look) => {
        game.rooms.set(id, { name: look.name, icon: look.icon, ...(look.echo !== undefined ? { echo: look.echo } : {}), ...(look.open ? { open: true } : {}) })
        if (look.size) game.interiors.setSize(id, look.size.w, look.size.d)
        // defined again while you're in it (its config changed): it sounds the new way at once
        if (game.interiors.current === id) game.audio.setEcho(look.echo ?? game.engineConfig.interior.echo)
        track(() => game.rooms.delete(id))
      },
      area: (id) => game.interiors.area(id),
      bounds: (id) => game.interiors.bounds(id),
      get current() {
        return game.interiors.current
      },
      get outdoors() {
        return game.outdoors
      },
      get changing() {
        return game.changingPlace
      },
      get back() {
        return game.interiors.back
      },
      roomAt: (x, z) => game.interiors.roomAt(x, z),
      enter: (id, actor, at) => void game.changePlace(actor, id, at),
      exit: (actor) => void game.changePlace(actor, null),
    },
    options: {
      get: (id) => game.options.get(id, game.optionDefs.get(id)?.default ?? false),
    },
    session: {
      get name() {
        return game.sessions.session.name
      },
      get player() {
        return game.sessions.session.player
      },
      rename: (names) => void Object.assign(game.sessions.session, names),
    },
    save: {
      register: (d: SaverDef, name?: string) => void track(game.sessions.saves.register(name ? `${owner}:${name}` : owner, d, owner)),
      get loaded() {
        return game.sessions.session.loaded
      },
      get hasData() {
        return game.sessions.saves.hasLoaded(owner)
      },
      saveNow: () => game.sessions.save().then(() => undefined),
    },
    content: {
      registries: () =>
        game.registries
          .names()
          .map((name) => game.registries.get(name))
          .filter((r) => r.schemaOf)
          .map((r) => ({ name: r.name, owner: r.owner, size: r.size })),
      schema: (name) => {
        const schema = game.registries.get(name).schemaOf
        return schema ? (z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>) : null
      },
      ids: (name) => game.registries.get(name).ids(),
      get: (name, id) => game.registries.get(name).get(id),
      without: (name, id, modId) => game.registries.get(name).without(id, `content:${modId}`),
      ownerOf: (name, id) => game.registries.get(name).ownerOf(id),
      check: (name, entry) => game.registries.get(name).check(entry),
    },
    mods: {
      list: () => game.mods.list(),
      create: (m) => game.mods.create(m),
      read: (id, path) => game.mods.read(id, path),
      write: (id, path, text) => game.editMod(id, path, text),
      exportZip: (id) => game.mods.exportZip(id),
    },
    services: {
      provide: (name, impl) => void track(game.services.provide(name, impl, owner)),
      get: (name) => game.services.get(name),
      has: (name) => game.services.has(name),
    },
    onDispose: (fn) => void track(fn),
  }

  return {
    api,
    dispose: () => {
      stack.dispose()
      game.registries.removeOwner(owner)
      game.events.emit('plugin:unloaded', { id: owner })
    },
  }
}
