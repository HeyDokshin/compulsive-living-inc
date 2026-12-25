/**
 * The maps: a round one in the bottom left corner, a window in a glass rim — the land around the
 * player, turned the way the camera looks — and the whole place, with names, on a click, a key or
 * «Карта» on the phone. Both are drawn from one `MapData` read off the world (`mapData.ts`,
 * `paint.ts`), again whenever the land changes. What hasn't been walked yet lies under fog; what has
 * is saved, for the island and for each islet. Inside a room the map shows the island and its door.
 */
import { definePlugin, signal, t, ui, useEffect, useRef, useState, z, type Components, type PluginApi, type RegistryEntry } from '@sdk'
import { FOG_CELL, Fog, inBounds, scan, type Bounds, type MapData, type SavedFog } from './mapData'
import { drawBase, drawFog, paint, rgb, type Pin, type View } from './paint'
import './strings'

export interface MapPlace {
  x: number
  z: number
  /** A dashed circle that radius, in blocks, instead of a point. */
  ring?: number
}

/** A plugin's marks on the maps. */
export interface MapMark extends RegistryEntry {
  color: string
  /** An emoji on a round chip (none: a dot). */
  icon?: string
  /** The name (or a text key): on the full map and in its legend. */
  label?: string
  /** Named in the legend only: there are many, or they walk about. */
  quiet?: boolean
  /** Lower — more important: drawn on top, named first. */
  order?: number
  /** Only on the full map. */
  minor?: boolean
  /** Shown through fog, and at the round map's edge when further out: where one is being sent. */
  always?: boolean | (() => boolean)
  /** Where, in world coordinates (asked every frame: keep it cheap)… */
  places?(): ReadonlyArray<MapPlace>
  /** …or every entity with this component, under `label`. */
  of?: keyof Components & string
  /** With `of`: each under its own name, there being many. */
  named?: boolean
}

export interface IslandMapPicture {
  /** The whole island drawn, without fog or marks (drawn now if it hasn't been). Shared: don't draw on it. */
  picture(): HTMLCanvasElement
  /** The land it shows, cell by cell (also from inside a room); null before the first island. */
  land(): MapData | null
}

declare module '@sdk' {
  interface Registries {
    'minimap:marks': MapMark
  }
  interface Services {
    'minimap:island': IslandMapPicture
  }
}

const Config = z.object({
  /** Blocks from the player to the edge of the round map. */
  radius: z.number().min(6).max(64).default(22).meta({ step: 1 }),
  /** Pixels across the map's picture (the theme sizes it on screen per layout: --cl-map-size). */
  size: z.number().int().min(80).max(320).default(280).meta({ step: 2 }),
  /** Seconds after a change before the island picture is redrawn. */
  redraw: z.number().min(0.1).max(10).default(1).meta({ label: 'redraw after (s)', step: 0.1 }),
  /** Milliseconds a frame may spend redrawing changed land. */
  budget: z.number().min(0.5).max(10).default(2).meta({ label: 'redraw budget (ms)', step: 0.5 }),
  /** Pixels per block in the drawn land. */
  detail: z.number().int().min(2).max(10).default(6).meta({ step: 1 }),
  /** Blocks around the player the fog lifts from. */
  reveal: z.number().min(4).max(40).default(14).meta({ label: 'fog lifts within', step: 1 }),
  /** How far the fog's edge reaches over seen land (0 — hardly, 1 — a lot). */
  fogSoft: z.number().min(0).max(1).default(0.6).meta({ label: 'soft fog edge', step: 0.05 }),
  /** Icons' size on the round and the full map (pixels on screen). */
  icon: z.number().min(8).max(40).default(19).meta({ step: 1 }),
  iconFull: z.number().min(8).max(48).default(25).meta({ step: 1 }),
  /** …but at most this share of the map's width, so on a phone they don't cover it. */
  iconShare: z.number().min(0.03).max(0.3).default(0.13).meta({ step: 0.01 }),
  iconFullShare: z.number().min(0.02).max(0.2).default(0.055).meta({ step: 0.005 }),
  /** The full map's size: at most this many pixels, and this share of the window's height. */
  full: z.number().int().min(240).max(1200).default(680).meta({ step: 10 }),
  fullShare: z.number().min(0.3).max(0.9).default(0.68).meta({ step: 0.01 }),
})

const ISLAND = 'island'

interface Saved {
  fog: Record<string, SavedFog>
}

/** A place being mapped: the island, or the islet one is on. */
interface Ground {
  key: string
  data: MapData | null
  base: HTMLCanvasElement
  /** When the land last changed (performance.now()), or 0: the picture is up to date. */
  changed: number
  /** A new picture being drawn, a little each frame, and the land it shows. */
  job: { data: MapData; steps: Generator<void, void> } | null
  fogCanvas: HTMLCanvasElement
  fogVersion: number
}

const ground = (key: string): Ground => ({
  key,
  data: null,
  base: document.createElement('canvas'),
  changed: 1,
  job: null,
  fogCanvas: document.createElement('canvas'),
  fogVersion: 0,
})

/** Is a point on this map and out of the fog (or shown through it)? */
const shown = (m: MapData, fog: Fog, x: number, z: number, always = false) => inBounds(m, x, z) && (always || fog.seen(x - m.x, z - m.z))
const tracked = (mark: MapMark) => (typeof mark.always === 'function' ? mark.always() : !!mark.always)

class Maps {
  private island = ground(ISLAND)
  private islet: Ground | null = null
  private fogs = new Map<string, Fog>()
  /** Fog as it was saved, until the place is looked at. */
  private saved: Record<string, SavedFog> = {}
  private islandOpen = false
  private square = ''

  private blockers
  private villagers
  private trees
  private marks
  private ofs = new Map<string, Iterable<{ name?: string; transform: { x: number; z: number } }>>()
  private sorted: readonly MapMark[] | null = null
  private view: View
  private pins: Pin[] = []
  /** Pins made so far, used again every frame. */
  private pool: Pin[] = []
  private footprints: Array<{ x: number; z: number; w: number; d: number }> = []
  private people: Array<{ x: number; z: number }> = []

  constructor(
    private api: PluginApi,
    private cfg: z.infer<typeof Config>,
  ) {
    this.blockers = api.entities.query('blocker', 'transform')
    this.villagers = api.entities.query('villager', 'transform')
    this.trees = api.entities.query('tree', 'transform')
    this.marks = api.registry('minimap:marks')
    this.marks.onChange(() => (this.sorted = null))
    this.view = { data: null as never, base: this.island.base, fog: null, player: null, footprints: this.footprints, people: this.people, pins: this.pins }
  }

  /** A new island lies there: nothing of the old one counts. */
  fresh(): void {
    this.fogs.delete(ISLAND)
    delete this.saved[ISLAND]
    this.islandOpen = false
    this.island.changed = 1
  }

  load(d: unknown): void {
    this.fogs.clear()
    const fog = (d as Partial<Saved> | null)?.fog
    this.saved = fog && typeof fog === 'object' ? { ...fog } : {}
  }

  save(): Saved {
    const fog = { ...this.saved }
    for (const [key, f] of this.fogs) fog[key] = f.save()
    return { fog }
  }

  /** A save has come in (the world is the island, even when it was made in a room): read it now. */
  loaded(openIsland: boolean): void {
    if (openIsland) {
      this.fogs.clear()
      this.islandOpen = true
    }
    this.read(this.island)
    this.draw(this.island, Infinity)
  }

  /** The land of the place being played changed. */
  touch(x: number, z: number): void {
    const g = this.api.interiors.roomAt(x, z) ? this.islet : this.island
    if (g) g.changed = performance.now()
  }

  /** The place the maps show now: an islet when on one, else the island. */
  private here(): Ground {
    const id = this.api.interiors.current
    if (!id || !this.api.interiors.outdoors) {
      this.islet = null
      return this.island
    }
    if (this.islet?.key !== id) this.islet = ground(id)
    return this.islet
  }

  /** Is this place the world being played (only then can it be read)? */
  private playable(g: Ground): boolean {
    return (this.api.interiors.current ?? ISLAND) === g.key
  }

  private read(g: Ground): void {
    const { api } = this
    const w = api.world
    const blocks = api.registry('blocks')
    const water = api.services.find('terrain:water') ?? null
    const at: Bounds = g.key === ISLAND ? { x: 0, z: 0, w: w.sizeX, d: w.sizeZ } : api.interiors.bounds(g.key)
    const data = scan(
      {
        surfaceY: w.surfaceY,
        getBlock: w.getBlock,
        isLiquid: (id) => blocks.isTagged(id, '#core:liquid'),
        waterKind: (x, z) => (g.key === ISLAND ? (water?.kindAt(x, z) ?? null) : null),
        isPath: (id) => blocks.isTagged(id, '#landscaping:paved'),
        isDeck: (id) => blocks.isTagged(id, '#core:wood'),
      },
      at,
    )
    const steps = drawBase(g.base, data, {
      k: this.cfg.detail,
      ground: w.ground,
      color: (id) => rgb(blocks.get(id)?.color ?? ''),
      trees: Array.from(this.trees, (e) => e.transform),
      relief: g.key === ISLAND ? (x, z) => Math.max(0, api.render.ground.lift(x, z) - api.render.ground.snowDepth(x, z)) : undefined,
    })
    g.job = { data, steps }
    g.changed = 0
  }

  /** Go on drawing for so many ms; the old picture stays until the new one is done. */
  private draw(g: Ground, ms: number): void {
    if (!g.job) return
    const until = performance.now() + ms
    do
      if (g.job.steps.next().done) {
        g.data = g.job.data
        g.job = null
        return
      }
    while (performance.now() < until)
  }

  /** Up to date, as far as it can be read now. */
  private fit(g: Ground): MapData | null {
    if (!g.job && g.changed && this.playable(g) && (!g.data || performance.now() - g.changed > this.cfg.redraw * 1000)) this.read(g)
    // the first picture of a place at once (the veil is still up), later ones a little each frame
    this.draw(g, g.data ? this.cfg.budget : Infinity)
    return g.data
  }

  private fogOf(key: string, at: Bounds): Fog {
    let f = this.fogs.get(key)
    if (!f) {
      const s = this.saved[key]
      f = s ? Fog.load(s, at.w, at.d) : new Fog(at.w, at.d, key === ISLAND && this.islandOpen)
      this.fogs.set(key, f)
    }
    return f
  }

  /** The fog lifts round the player as they walk. */
  walk(): void {
    if (!this.api.interiors.outdoors || this.api.interiors.changing) return
    const p = this.api.entities.player()?.transform
    const g = this.here()
    const m = g.data
    if (!p || !m || !inBounds(m, p.x, p.z)) return
    const square = `${g.key}:${Math.floor(p.x / FOG_CELL)}:${Math.floor(p.z / FOG_CELL)}`
    if (square === this.square) return
    this.square = square
    this.fogOf(g.key, m).reveal(p.x - m.x, p.z - m.z, this.cfg.reveal)
  }

  picture(): HTMLCanvasElement {
    this.fit(this.island)
    return this.island.base
  }

  land(): MapData | null {
    return this.fit(this.island)
  }

  private sort(): readonly MapMark[] {
    return (this.sorted ??= [...this.marks.all()].sort((a, b) => (a.order ?? 50) - (b.order ?? 50)))
  }

  private placesOf(m: MapMark): Iterable<{ name?: string; transform: { x: number; z: number } }> {
    let q = this.ofs.get(m.of!)
    if (!q) {
      q = this.api.entities.query(m.of!, 'transform') as Iterable<{ name?: string; transform: { x: number; z: number } }>
      this.ofs.set(m.of!, q)
    }
    return q
  }

  /** What to draw now, or null while there is no land to show. Reused: good until the next call. */
  look(full: boolean): View | null {
    const g = this.here()
    const m = this.fit(g)
    if (!m) return null
    const { api, view, pins, footprints, people } = this
    const fog = this.fogOf(g.key, m)
    if (!fog.open && g.fogVersion !== fog.version) {
      drawFog(g.fogCanvas, fog, this.cfg.fogSoft)
      g.fogVersion = fog.version
    }
    view.data = m
    view.base = g.base
    view.fog = fog.open ? null : g.fogCanvas
    const p = this.api.entities.player()?.transform ?? null
    view.player = p && inBounds(m, p.x, p.z) ? p : api.interiors.back
    people.length = pins.length = 0
    let feet = 0
    for (const e of this.blockers) {
      const w = e.blocker.w ?? 1
      const d = e.blocker.d ?? 1
      if (w * d < 4 || !shown(m, fog, e.transform.x, e.transform.z)) continue
      const f = (footprints[feet++] ??= { x: 0, z: 0, w: 0, d: 0 })
      f.x = e.transform.x
      f.z = e.transform.z
      f.w = w
      f.d = d
    }
    footprints.length = feet
    for (const e of this.villagers) if (shown(m, fog, e.transform.x, e.transform.z)) people.push(e.transform)
    for (const mark of this.sort()) {
      if (mark.minor && !full) continue
      const always = tracked(mark)
      const name = full && !mark.quiet ? t(mark.label ?? '') : ''
      if (mark.of)
        for (const e of this.placesOf(mark))
          if (shown(m, fog, e.transform.x, e.transform.z, always)) this.pin(mark, e.transform, e.name && (mark.named || !mark.label) ? t(e.name) : name, always)
      if (mark.places) for (const at of mark.places()) if (shown(m, fog, at.x, at.z, always)) this.pin(mark, at, name, always)
    }
    return view
  }

  private pin(mark: MapMark, at: MapPlace, label: string, always: boolean): void {
    const p = (this.pool[this.pins.length] ??= { x: 0, z: 0, color: '', icon: '', label: '', ring: 0, always: false })
    p.x = at.x
    p.z = at.z
    p.color = mark.color
    p.icon = mark.icon ?? ''
    p.label = label
    p.ring = at.ring ?? 0
    p.always = always
    this.pins.push(p)
  }

  /** The legend: every kind of mark in sight now, and how many. */
  legend(): { foggy: boolean; inside: boolean; people: number; marks: Array<{ mark: MapMark; n: number }> } {
    const view = this.look(true)
    const m = view?.data
    const marks: Array<{ mark: MapMark; n: number }> = []
    if (m) {
      const fog = this.fogOf(this.here().key, m)
      for (const mark of this.sort()) {
        if (!mark.label) continue
        let n = 0
        const always = tracked(mark)
        if (mark.of) for (const e of this.placesOf(mark)) if (shown(m, fog, e.transform.x, e.transform.z, always)) n++
        for (const at of mark.places?.() ?? []) if (shown(m, fog, at.x, at.z, always)) n++
        if (n) marks.push({ mark, n })
      }
    }
    return { foggy: !!view?.fog, inside: !!this.api.interiors.current && !this.api.interiors.outdoors, people: this.people.length, marks }
  }
}

/** How much the whole interface is enlarged (the theme's --ui-zoom). */
const uiZoom = () => Number(getComputedStyle(document.documentElement).getPropertyValue('--ui-zoom')) || 1

/** A canvas a map is drawn into every frame while it's on screen. */
function MapCanvas({ api, maps, cfg, size, full }: { api: PluginApi; maps: Maps; cfg: z.infer<typeof Config>; size: number; full: boolean }) {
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
    const opts = { radius: full ? null : cfg.radius, turn: 0, unit: 1, icon: 0, round: !full, labels: full }
    let raf = 0
    const loop = () => {
      raf = requestAnimationFrame(loop)
      const view = maps.look(full)
      if (!view) return
      opts.unit = c.width / css
      opts.radius = full ? null : cfg.radius
      opts.icon = full ? Math.min(cfg.iconFull, css * cfg.iconFullShare) : Math.min(cfg.icon, css * cfg.iconShare)
      if (!full) {
        // the camera's forward is up on the map
        const f = api.render.camera.forwardXZ()
        opts.turn = -Math.PI / 2 - Math.atan2(f.z, f.x)
      }
      paint(g, view, opts)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      watch.disconnect()
    }
  }, [full, size])
  // the HUD's map follows --cl-map-size when the theme sets it (a phone: smaller); the big map keeps its size
  const css = full ? `${size}px` : `var(--cl-map-size, ${size}px)`
  return <canvas ref={ref} width={Math.round(size * ratio)} height={Math.round(size * ratio)} style={{ width: css, height: css, display: 'block' }} />
}

function FullMap({ api, maps, cfg }: { api: PluginApi; maps: Maps; cfg: z.infer<typeof Config> }) {
  const fit = () => {
    const zoom = uiZoom()
    return Math.round(Math.max(220, Math.min(cfg.full, (window.innerHeight / zoom) * cfg.fullShare, (window.innerWidth / zoom) * 0.82)))
  }
  const [size, setSize] = useState(fit)
  useEffect(() => {
    const on = () => setSize(fit())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  const { foggy, inside, people, marks } = maps.legend()
  const islet = !!api.interiors.current && !inside
  const row = (icon: string, color: string, text: string, n = 1) => (
    <div class="cl-map-row">
      <span class="cl-map-chip" style={{ borderColor: color }}>
        {icon}
      </span>
      <span>
        {text}
        {n > 1 && ` × ${n}`}
      </span>
    </div>
  )
  return (
    <div class="cl-map-full">
      <div class="cl-map-sheet">
        <MapCanvas api={api} maps={maps} cfg={cfg} size={size} full />
      </div>
      <div class="cl-map-legend">
        <div class="cl-map-name">{islet ? t('map.islet') : api.session.name}</div>
        {row('➤', '#ff8f2e', t(inside ? 'map.youInside' : 'map.you'))}
        {marks.map(({ mark, n }) => row(mark.icon ?? '●', mark.color, t(mark.label!), n))}
        {people > 0 && row('●', '#f08a6c', t('map.people'), people)}
        {foggy && <div class="cl-map-note">{t('map.fog')}</div>}
      </div>
    </div>
  )
}

export default definePlugin({
  id: 'minimap',
  version: '0.2.0',
  description: 'Круглая мини-карта и карта острова с туманом',
  optionalDependsOn: ['terrain'],

  setup(api) {
    const cfg = api.config.define(Config)
    api.createRegistry<MapMark>('minimap:marks')
    const maps = new Maps(api, cfg)
    api.services.provide('minimap:island', { picture: () => maps.picture(), land: () => maps.land() })
    api.save.register<Saved>({ version: 1, save: () => maps.save(), load: (d) => maps.load(d) })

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
          <MapCanvas api={api} maps={maps} cfg={cfg} size={cfg.size} full={false} />
        </button>
      )
    }
    api.ui.slot('hud.bottomLeft', () => outside.value && <HudMap />, { order: 10 })
    const key = api.input.action('map', ['KeyM', 'Pad8'], 'Карта')
    api.input.on(key, () => {
      if (api.ui.openId.value === 'minimap:full') api.ui.close()
      else if (!api.ui.modalOpen.value && !api.control.locked) api.ui.open('minimap:full')
    })
    api.ui.window({ id: 'minimap:full', key, title: 'map.title', wide: true, component: () => <FullMap api={api} maps={maps} cfg={cfg} /> })
  },
})
