/**
 * The maps: a round one in the bottom left corner, a window in a glass rim — the land around the
 * player, turned the way the camera looks — and the whole place, with names, on a click, a key or
 * «Карта» on the phone. Both are drawn from one `MapData` read off the world (`mapData.ts`,
 * `paint.ts`), again whenever the land changes. What hasn't been walked yet lies under fog; what has
 * is saved, for the island and for each islet. Inside a room the map shows the island and its door.
 */
import { definePlugin, signal, t, ui, useEffect, useRef, type Entity, type PluginApi, type RegistryEntry, type z } from '@sdk'
import { uiZoom } from '@shared/uiZoom'
import { paint } from './paint'
import type { MapData } from './mapData'
import { setupFullMap } from './fullMap'
import { Config, Maps, type MapMark, type Saved } from './maps'
import './strings'

export type { MapMark, MapPlace } from './maps'

export interface IslandMapPicture {
  /** The whole island drawn, without fog or marks (drawn now if it hasn't been). Shared: don't draw on it. */
  picture(): HTMLCanvasElement
  /** The land it shows, cell by cell (also from inside a room); null before the first island. */
  land(): MapData | null
}

/** Who brings home a player who is stuck or lost: the full map offers it. */
export interface Rescue extends RegistryEntry {
  /** Is there where to bring them? */
  when(): boolean
  run(actor: Entity): void
}

declare module '@sdk' {
  interface Registries {
    'minimap:marks': MapMark
    'minimap:rescue': Rescue
  }
  interface Services {
    'minimap:island': IslandMapPicture
  }
}

/** The round map, drawn every frame while it's on screen. */
function MapCanvas({ api, maps, cfg, size }: { api: PluginApi; maps: Maps; cfg: z.infer<typeof Config>; size: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const ratio = Math.min(2, (window.devicePixelRatio || 1) * uiZoom())
  useEffect(() => {
    const c = ref.current
    const g = c?.getContext('2d')
    if (!c || !g) return
    // the theme sizes the round map: icons follow its real size
    let css = c.clientWidth || size
    const watch = new ResizeObserver(() => (css = c.clientWidth || size))
    watch.observe(c)
    const opts = { radius: cfg.radius as number, center: null, turn: 0, unit: 1, icon: 0, round: true, labels: false }
    let raf = 0
    const loop = () => {
      raf = requestAnimationFrame(loop)
      const view = maps.look(false)
      if (!view) return
      opts.unit = c.width / css
      opts.radius = cfg.radius
      opts.icon = Math.min(cfg.icon, css * cfg.iconShare)
      // the camera's forward is up on the map
      const f = api.render.camera.forwardXZ()
      opts.turn = -Math.PI / 2 - Math.atan2(f.z, f.x)
      paint(g, view, opts)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      watch.disconnect()
    }
  }, [size])
  // it follows --cl-map-size when the theme sets it (a phone: smaller)
  const css = `var(--cl-map-size, ${size}px)`
  return <canvas ref={ref} width={Math.round(size * ratio)} height={Math.round(size * ratio)} style={{ width: css, height: css, display: 'block' }} />
}

export default definePlugin({
  id: 'minimap',
  version: '0.2.0',
  description: 'Круглая мини-карта и карта острова с туманом',
  optionalDependsOn: ['terrain'],

  setup(api) {
    const cfg = api.config.define(Config)
    api.createRegistry<MapMark>('minimap:marks')
    api.createRegistry<Rescue>('minimap:rescue')
    const maps = new Maps(api, cfg)
    api.services.provide('minimap:island', { picture: () => maps.picture(), land: () => maps.land() })
    api.save.register<Saved>({
      version: 2,
      save: () => maps.save(),
      load: (d) => maps.load(d),
      // v1 was the fog alone
      migrations: { 1: (d) => ({ ...(d as Omit<Saved, 'liked'>), liked: [] }) },
    })

    /** The round map is up on the island and on islets: in a room there is nothing to find. */
    const outside = signal(api.interiors.outdoors)
    api.events.on('world:generated', () => maps.fresh())
    // islands from before the fog were walked all over already: theirs never had any
    api.events.on('save:loaded', () => maps.loaded(!api.save.hasData))
    api.events.on('world:blockChanged', ({ x, z }) => maps.touch(x, z))
    const tree = ({ entity }: { entity: { tree?: unknown; transform?: { x: number; z: number } } }) => {
      if (entity.tree && entity.transform) maps.touch(entity.transform.x, entity.transform.z)
    }
    api.events.on('entity:spawned', tree)
    api.events.on('entity:despawned', tree)
    const moved = () => (outside.value = api.interiors.outdoors)
    api.events.on('interior:changed', moved)
    api.events.on('session:started', moved)
    api.systems.add({ id: 'fog', phase: 'update', run: () => maps.walk() })

    const HudMap = () => {
      const glass = ui.useGlass()
      return (
        <button type="button" class="cl-minimap cl-lg" title={t('map.open')} ref={glass} onClick={() => api.ui.open('minimap:full')}>
          <MapCanvas api={api} maps={maps} cfg={cfg} size={cfg.size} />
        </button>
      )
    }
    api.ui.slot('hud.bottomLeft', () => outside.value && <HudMap />, { order: 10 })
    const key = api.input.action('map', ['KeyM', 'Pad8'], 'Карта')
    api.input.on(key, () => {
      if (api.ui.openId.value === 'minimap:full') api.ui.close()
      else if (!api.ui.modalOpen.value && !api.control.locked) api.ui.open('minimap:full')
    })
    setupFullMap(api, maps, cfg, key)
  },
})
