/**
 * The museum hall you walk around in: a room of its own (`api.interiors`), built from the text plan
 * in `museum:layouts` — invisible blocks to walk on and into, with walls, floors, windows and lamps
 * drawn by the rooms kit. Pedestals hold tanks, terrariums and fossils for everything donated; empty
 * slots show a placard. The reception desk opens the donation window, the door takes you back out.
 */
import { t, z, type Entity, type PluginApi, type RegistryEntry, type Services } from '@sdk'
import type { ArchiveEntryDef } from './archive'
import { EXTRA_HALLS, type ThematicExhibitDef } from './exhibits'
import { floorBlock, parseHall, PEDESTALS, WALLS, type Cell, type HallPlan } from './layout'
import type { ResearchArtifactDef } from './research'

type Three = PluginApi['render']['three']
type Obj = InstanceType<Three['Object3D']>
type SpeciesDef = NonNullable<ReturnType<Services['collection:catalog']['get']>>
type Shell = ReturnType<Services['rooms:kit']['build']>
type SlotKind = 'fish' | 'bug' | 'fossil' | 'mineral'
const SLOT_KINDS: readonly SlotKind[] = ['fish', 'bug', 'fossil', 'mineral']

const Surface = z.object({ material: z.string(), color: z.string() })

/** The showcases that hold catalog species, in the order `slotAt` looks through them. */
/** Where (x, z) is in a list of cells, -1 if nowhere (no closure: asked every frame). */
const cellIndex = (cells: readonly Cell[], x: number, z: number): number => {
  for (let i = 0; i < cells.length; i++) if (cells[i]!.x === x && cells[i]!.z === z) return i
  return -1
}

export const HALL_ID = 'museum:hall'
export const ALL_HALL_IDS: readonly string[] = [HALL_ID, ...EXTRA_HALLS.map((h) => h.id)]

export interface LayoutDef extends RegistryEntry {
  rows: string[]
  look: z.infer<typeof LayoutSchema>['look']
  /** Floor block per layout character ('.' = default). */
  floors: Record<string, string>
  blocks: { wall: string; wainscot: string; glass: string; pedestal: string; desk: string }
  props: { tank: string; terrarium: string; placard: string; plant: string; lamp: string; bell: string }
  curator: string
  seat: { model: string; high: number }
}

export const LayoutSchema = z.looseObject({
  id: z.string(),
  tags: z.array(z.string()).optional(),
  rows: z.array(z.string()).min(3),
  floors: z.record(z.string(), z.string()).default({
    '.': 'museum:parquet',
    a: 'museum:carpet_fish',
    b: 'museum:carpet_bugs',
    c: 'museum:carpet_fossils',
    O: 'museum:carpet_fossils',
    M: 'museum:carpet_fossils',
    E: 'museum:carpet_fossils',
    A: 'museum:carpet_fossils',
    D: 'museum:mat',
  }),
  blocks: z
    .object({
      wall: z.string().default('museum:wall'),
      wainscot: z.string().default('museum:wainscot'),
      glass: z.string().default('museum:glass'),
      pedestal: z.string().default('museum:pedestal'),
      desk: z.string().default('museum:desk'),
    })
    .prefault({}),
  props: z
    .object({
      tank: z.string().default('museum:tank'),
      terrarium: z.string().default('museum:terrarium'),
      placard: z.string().default('museum:placard'),
      plant: z.string().default('museum:plant'),
      lamp: z.string().default('museum:lamp'),
      bell: z.string().default('museum:bell'),
    })
    .prefault({}),
  /** Rig of the curator standing at the C cells. */
  curator: z.string().default('museum:curator'),
  /** What she sits on behind the desk, and how high its seat is (blocks). */
  seat: z.object({ model: z.string(), high: z.number().min(0).max(2) }).default({ model: 'museum:stool', high: 0.79 }),
  /** What the hall looks like (rooms kit surfaces); floors per layout character ('.' = default). */
  look: z
    .object({
      wall: Surface.default({ material: 'museum:damask', color: '#e6eddc' }),
      wainscot: Surface.extend({ height: z.number().min(0.1).max(3) }).default({ material: 'museum:panel', color: '#b98258', height: 1.25 }),
      trim: Surface.default({ material: 'museum:marble', color: '#f6f2ea' }),
      door: Surface.default({ material: 'core:wood', color: '#c58e5e' }),
      curtain: Surface.default({ material: 'museum:carpet', color: '#d47a86' }),
      mat: Surface.default({ material: 'museum:carpet', color: '#d08a66' }),
      /** Pedestals under the exhibits and the reception desk. */
      pedestal: Surface.default({ material: 'museum:marble', color: '#f1ece3' }),
      pedestalTop: Surface.default({ material: 'museum:marble', color: '#fbf8f2' }),
      desk: Surface.default({ material: 'museum:panel', color: '#b98258' }),
      deskTop: Surface.default({ material: 'core:wood', color: '#e2b47e' }),
      floors: z.record(z.string(), Surface).default({
        '.': { material: 'museum:parquet', color: '#d9a46c' },
        a: { material: 'museum:carpet', color: '#a6d3e4' },
        b: { material: 'museum:carpet', color: '#bddc9c' },
        c: { material: 'museum:carpet', color: '#eed8aa' },
        O: { material: 'museum:carpet', color: '#eed8aa' },
        M: { material: 'museum:carpet', color: '#eed8aa' },
        E: { material: 'museum:carpet', color: '#eed8aa' },
        A: { material: 'museum:carpet', color: '#eed8aa' },
      }),
    })
    .prefault({}),
})

export const HallConfig = z
  .object({
    /** Floor level of the room (the player stands one above). */
    floorY: z.number().int().min(2).max(24).default(8).meta({ label: 'floor y', step: 1 }),
    wallHeight: z.number().int().min(1).max(8).default(4).meta({ label: 'wall height', step: 1 }),
    /** Exhibits are scaled to fit this many voxels (1/16 block). */
    fitFish: z.number().min(4).max(24).default(11).meta({ label: 'fit fish', step: 0.5 }),
    fitBug: z.number().min(4).max(24).default(9).meta({ label: 'fit bug', step: 0.5 }),
    fitFossil: z.number().min(4).max(32).default(14).meta({ label: 'fit fossil', step: 0.5 }),
    waterColor: z.string().default('#8fd6ef').meta({ color: true }),
    waterOpacity: z.number().min(0).max(1).default(0.32).meta({ label: 'water opacity', step: 0.01 }),
    swimSpeed: z.number().min(0).max(3).default(0.6).meta({ label: 'exhibit swim', step: 0.05 }),
    curatorScale: z.number().min(0.3).max(3).default(1.25).meta({ label: 'curator scale', step: 0.05 }),
    /** Species with these tags are shown in a hall of their own (the islets' ones, in the expeditions
     * hall): the main hall's rows leave them out, so its places go to the island's species. */
    elsewhere: z.array(z.string()).default(['#expeditions:islet']),
    /** How long a pedestal's note stays up (ms): a story (artifact, showcase, archive), a plain name. */
    storyToastMs: z.number().int().min(500).max(20000).default(4200).meta({ label: 'story note (ms)', step: 100 }),
    plainToastMs: z.number().int().min(500).max(20000).default(3600).meta({ label: 'plain note (ms)', step: 100 }),
  })
  .prefault({})
type HallConfig = z.infer<typeof HallConfig>

interface Exhibit {
  obj: Obj
  kind: 'fish' | 'bug' | 'fossil' | 'mineral' | 'still'
  x: number
  y: number
  z: number
  facing: number
  phase: number
}

export interface Hall {
  plan(hallId?: string): HallPlan | null
  /** Where the player appears inside (world coordinates). */
  entrance(hallId?: string): { x: number; y: number; z: number; rotY: number } | null
  /** Where to put someone standing in a wall or a pedestal of the current hall (its entrance); null if they're fine. */
  freeSpot(x: number, z: number): { x: number; y: number; z: number } | null
  /** Build the room's voxels (on the way in, or loading a save made inside). */
  build(): void
  /** Exhibits changed (a donation): rebuild them next time they are seen. */
  refresh(): void
  /** The curator is speaking (nods while text appears). */
  setTalking(on: boolean): void
  /** The curator's rig, while the hall is built. */
  curator(): InstanceType<PluginApi['render']['three']['Object3D']> | null
}

/** What is on display in a slot. */
interface Shown {
  kind: SlotKind | 'archive' | 'thematic' | 'artifact'
  species?: SpeciesDef
  archive?: ArchiveEntryDef
  thematic?: ThematicExhibitDef
  artifact?: ShownArtifact
}

/** An artifact's pedestal: whose it is, and whether the research has got to it. */
export interface ShownArtifact {
  def: ResearchArtifactDef
  chain: string
  found: boolean
}

export function setupHall(
  api: PluginApi,
  cfg: HallConfig,
  opts: {
    donated: (id: string) => boolean
    /** The archive entries on show, one per archive cell: the ones opened, newest first. */
    archiveShown: () => readonly ArchiveEntryDef[]
    thematicExhibits: (hallId: string) => ThematicExhibitDef[]
    /** Every chain's artifacts in order: they fill the `A` pedestals. */
    artifacts: () => ShownArtifact[]
    onDesk: (actor: Entity) => void
    /** The hall's size from its layout (cells, walls included): the room is defined that big. */
    size: (hallId: string, w: number, d: number) => void
  },
): Hall {
  const T = api.render.three
  const layouts = api.createRegistry<LayoutDef>('museum:layouts', LayoutSchema)
  const catalog = () => api.services.get('collection:catalog')
  const hallSet = new Set(ALL_HALL_IDS)
  const activeHallId = () => (api.interiors.current && hallSet.has(api.interiors.current) ? api.interiors.current : HALL_ID)
  const area = (hallId = activeHallId()) => api.interiors.area(hallId)
  const layout = (hallId = activeHallId()) => layouts.get(hallId) ?? undefined
  const plans = new Map<string, HallPlan>()
  const sized = new Map<string, string>()
  const getPlan = (hallId = activeHallId()): HallPlan | null => {
    const l = layout(hallId)
    if (!l) return null
    let plan = plans.get(hallId) ?? null
    if (!plan) {
      try {
        plan = parseHall(l.rows)
        plans.set(hallId, plan)
      } catch (e) {
        api.log.error(String(e))
        return null
      }
    }
    // the room is as big as its layout (before anyone goes in: the room's world is made that big)
    const key = `${plan.width}x${plan.depth}`
    if (sized.get(hallId) !== key) {
      sized.set(hallId, key)
      opts.size(hallId, plan.width, plan.depth)
    }
    return plan
  }
  const syncPlans = () => {
    for (const id of ALL_HALL_IDS) getPlan(id)
  }
  api.events.on('content:loaded', syncPlans)
  syncPlans()
  // Editing the layout file rebuilds the hall live (dev hot reload).
  let live = false
  let rebuildRoom = false
  api.events.on('session:started', () => (live = true))
  layouts.onChange(() => {
    plans.clear()
    syncPlans()
    rebuildRoom = live && inside()
  })
  const inside = () => !!api.interiors.current && hallSet.has(api.interiors.current)
  const local = (x: number, z: number) => {
    const a = area()
    return { x: x - a.x, z: z - a.z }
  }
  const wx = (c: Cell) => area().x + c.x + 0.5
  const wz = (c: Cell) => area().z + c.z + 0.5

  // --- voxels -----------------------------------------------------------------------------------
  const build = () => {
    slotLists.clear()
    const l = layout()
    const p = getPlan()
    if (!l || !p) return
    const w = api.world
    const a = area()
    const F = cfg.floorY
    const set = (x: number, y: number, z: number, id: string) => {
      if (w.getBlock(x, y, z) !== id) w.setBlock(x, y, z, id)
    }
    for (let z = 0; z < a.d; z++) {
      for (let x = 0; x < a.w; x++) {
        const X = a.x + x
        const Z = a.z + z
        const ch = x < p.width && z < p.depth ? p.at(x, z) : ' '
        for (let y = F; y < w.height; y++) {
          let id = w.AIR
          if (ch !== ' ') {
            if (y === F) id = floorBlock(ch, l.floors)
            else if (y > F) {
              const h = y - F
              if (WALLS.includes(ch)) id = h <= cfg.wallHeight ? l.blocks.wall : w.AIR
              else if (h === 1 && PEDESTALS.includes(ch)) id = l.blocks.pedestal
              else if (h === 1 && ch === 'R') id = l.blocks.desk
              else if (h === 1 && ch === 'C') id = floorBlock('.', l.floors) // a little stage behind the desk
            }
          }
          set(X, y, Z, id)
        }
      }
    }
    dirty = true
    group.visible = inside() // (a save made in here loads without `interior:changed`)
    showShell()
  }

  // The look: walls, floors, windows, the door, lamps — the rooms kit over the invisible blocks.
  let shell: Shell | null = null
  const showShell = () => {
    shell?.dispose()
    shell = null
    const l = layout()
    const p = getPlan()
    if (!l || !p || !inside()) return
    const a = area()
    const cells = (test: (ch: string) => boolean) => {
      const out: Cell[] = []
      for (let z = 0; z < p.depth; z++) for (let x = 0; x < p.width; x++) if (test(p.at(x, z))) out.push({ x: a.x + x, z: a.z + z })
      return out
    }
    const floors = l.look.floors
    shell = api.services.get('rooms:kit').build({
      box: { x0: a.x, z0: a.z, w: p.width, d: p.depth },
      floorY: cfg.floorY + 1,
      height: cfg.wallHeight,
      doors: cells((ch) => ch === 'D'),
      windows: cells((ch) => ch === 'w'),
      look: {
        wall: l.look.wall,
        wainscot: l.look.wainscot,
        floor: floors['.'] ?? l.look.wall,
        trim: l.look.trim,
        door: l.look.door,
        curtain: l.look.curtain,
        mat: l.look.mat,
      },
      floorAt: (x, z) => floors[p.at(x - a.x, z - a.z)] ?? null,
      builtIns: [
        { cells: cells((ch) => PEDESTALS.includes(ch)), body: l.look.pedestal, top: l.look.pedestalTop, height: 1 },
        { cells: cells((ch) => ch === 'R'), body: l.look.desk, top: l.look.deskTop, height: 1 },
      ],
    })
  }
  api.onDispose(() => shell?.dispose())

  // Slots, decor and the desk can't be walked into (a pedestal is one block: it would be climbable).
  api.hooks.tap('movement:blocked', (b, { x, y, z }) => {
    if (b) return b
    const p = getPlan()
    const a = area()
    if (!p || x < a.x || z < a.z || x >= a.x + p.width || z >= a.z + p.depth) return false
    const l = local(x, z)
    return p.blocked.has(`${l.x},${l.z}`) && y > cfg.floorY && y <= cfg.floorY + cfg.wallHeight
  })

  // --- exhibits -----------------------------------------------------------------------------------
  const group = api.render.add(new T.Group(), { cull: true })
  group.visible = inside()
  // The hall exists only while you're in it (its world is made fresh each time you go in).
  api.events.on('interior:changed', ({ id }) => {
    if (id && hallSet.has(id)) return build()
    group.visible = false
    showShell() // gone out: the shell goes too
  })
  const waterGeo = new T.BoxGeometry(0.76, 0.5, 0.76)
  const waterMat = api.render.stylize(new T.MeshLambertMaterial({ color: cfg.waterColor, transparent: true, opacity: cfg.waterOpacity, depthWrite: false }))
  api.config.onChange(() => {
    waterMat.color.set(cfg.waterColor)
    waterMat.opacity = cfg.waterOpacity
    dirty = true
  })
  api.onDispose(() => (waterGeo.dispose(), waterMat.dispose()))
  let exhibits: Exhibit[] = []
  let dirty = true
  let built = 0 // bumps on each rebuild: async model fits from an older rebuild are dropped

  /** The main hall's species of a kind, in slot order: those shown in a hall of their own left out. */
  // the species of each kind of slot, worked out as the hall is built (not as the cursor moves over it)
  const slotLists = new Map<SlotKind, SpeciesDef[]>()
  const slotSpecies = (kind: SlotKind) => {
    let list = slotLists.get(kind)
    if (!list) {
      const away = cfg.elsewhere.map((t) => t.replace(/^#/, ''))
      list = catalog()
        .all(kind)
        .filter((s) => !s.tags?.some((t) => away.includes(t.replace(/^#/, ''))))
      slotLists.set(kind, list)
    }
    return list
  }
  const fitModel = (id: string, fit: number, parent: Obj, at: { x: number; y: number; z: number }, rotY: number, gen: number): Obj => {
    const holder = new T.Group()
    holder.position.set(at.x, at.y, at.z)
    holder.rotation.y = rotY
    parent.add(holder)
    void api.render.models.info(id).then((info) => {
      if (!info || gen !== built) return
      const longest = Math.max(info.size[0], info.size[1], info.size[2])
      // behind glass and on stands: no shadow of their own (a draw call less each)
      holder.add(api.render.models.voxel(id, { scale: info.scale * Math.min(1, fit / longest), shadow: false }))
    })
    return holder
  }

  /** The props standing in rows (tanks, terrariums, placards, water): instanced, freed on rebuild. */
  const rows: Obj[] = []
  const clearRows = () => {
    for (const o of rows) (o.userData.dispose as (() => void) | undefined)?.()
    rows.length = 0
  }
  api.onDispose(clearRows)
  const rebuildExhibits = () => {
    dirty = false
    built++
    clearRows()
    group.clear()
    exhibits = []
    const l = layout()
    const p = getPlan()
    if (!l || !p) return
    const top = cfg.floorY + 2 // on the pedestal
    const a = area()
    const center = { x: a.x + p.width / 2, z: a.z + p.depth / 2 }
    const facing = (c: Cell) => Math.atan2(center.x - wx(c), center.z - wz(c))
    const still = (id: string, c: Cell, y: number, rot = facing(c)) => {
      const o = api.render.models.voxel(id)
      o.position.set(wx(c), y, wz(c))
      o.rotation.y = rot
      group.add(o)
    }
    // props in rows: one draw call per kind of prop, however many slots the hall has
    const props = new Map<string, Array<{ x: number; y: number; z: number; rotY: number }>>()
    const prop = (id: string, c: Cell, y: number, rotY: number) => {
      let list = props.get(id)
      if (!list) props.set(id, (list = []))
      list.push({ x: wx(c), y, z: wz(c), rotY })
    }
    const waters: Cell[] = []
    /** A species in its case on a pedestal (or a placard while there is none); `i` sets its animation off from its neighbours'. */
    const show = (s: SpeciesDef | undefined, c: Cell, i: number) => {
      const rot = facing(c)
      if (!s) return prop(l.props.placard, c, top, rot)
      if (s.kind === 'fish') {
        prop(l.props.tank, c, top, rot)
        waters.push(c)
        const obj = fitModel(s.model, cfg.fitFish, group, { x: wx(c), y: top + 0.18, z: wz(c) }, rot, built)
        exhibits.push({ obj, kind: 'fish', x: wx(c), y: top + 0.18, z: wz(c), facing: rot, phase: i * 1.7 })
      } else if (s.kind === 'bug') {
        prop(l.props.terrarium, c, top, rot)
        const obj = fitModel(s.model, cfg.fitBug, group, { x: wx(c), y: top + 0.14, z: wz(c) }, rot, built)
        exhibits.push({ obj, kind: 'bug', x: wx(c), y: top + 0.14, z: wz(c), facing: rot, phase: i * 2.3 })
      } else fitModel(s.model, cfg.fitFossil, group, { x: wx(c), y: top, z: wz(c) }, rot + 0.5, built)
    }
    for (const kind of ['fish', 'bug', 'fossil', 'mineral'] as const) {
      const list = slotSpecies(kind)
      p.slots[kind].forEach((c, i) => show(list[i] && opts.donated(list[i].id) ? list[i] : undefined, c, i))
    }
    const thematicList = opts.thematicExhibits(activeHallId())
    if (thematicList.length)
      for (const ex of thematicList)
        p.showcases[ex.slotIndex]?.forEach((c, i) => {
          const id = ex.speciesIds[i]
          show(id && opts.donated(id) ? catalog().get(id) : undefined, c, ex.slotIndex * 3 + i)
        })
    else {
      const archiveList = opts.archiveShown()
      p.slots.archive.forEach((c, i) => {
        const entry = archiveList[i]
        show(entry ? catalog().get(entry.speciesId) : undefined, c, i)
      })
    }
    const artifacts = opts.artifacts()
    p.slots.artifact.forEach((c, i) => {
      const a = artifacts[i]
      // they have a front: towards the way in
      if (a?.found) fitModel(a.def.model, cfg.fitFossil, group, { x: wx(c), y: top, z: wz(c) }, 0, built)
      else prop(l.props.placard, c, top, 0)
    })
    for (const [id, places] of props) {
      const o = api.render.models.instanced(id, places)
      rows.push(o)
      group.add(o)
    }
    if (waters.length) {
      const water = new T.InstancedMesh(waterGeo, waterMat, waters.length)
      const m = new T.Matrix4()
      waters.forEach((c, i) => water.setMatrixAt(i, m.makeTranslation(wx(c), top + 0.32, wz(c))))
      water.computeBoundingSphere()
      water.userData.dispose = () => water.dispose()
      rows.push(water)
      group.add(water)
    }
    for (const d of p.decor) still(d.kind === 'plant' ? l.props.plant : l.props.lamp, d, cfg.floorY + 1, 0)
    const bellAt = p.desks[0]
    if (bellAt) still(l.props.bell, bellAt, cfg.floorY + 2, 0)
    curator = null
    if (p.curator) {
      curator = api.render.models.rig(l.curator)
      curator.position.set(a.x + p.curator.x, cfg.floorY + 1 + l.seat.high, a.z + p.curator.z)
      still(l.seat.model, { x: p.curator.x - 0.5, z: p.curator.z - 0.5 }, cfg.floorY + 1, 0)
      curator.scale.setScalar(cfg.curatorScale)
      group.add(curator)
    }
  }
  let curator: Obj | null = null
  let talking = false

  let time = 0
  api.systems.add({
    id: 'hall',
    phase: 'render',
    before: ['faces:faces'], // the head it moves is then turned to whom she talks with
    run: ({ dt }) => {
      if (rebuildRoom) {
        rebuildRoom = false
        build()
      }
      if (!inside()) return
      if (dirty) rebuildExhibits()
      time += dt
      for (const e of exhibits) {
        const t = time * cfg.swimSpeed + e.phase
        if (e.kind === 'fish') {
          // back and forth across the tank, turning at the ends
          const s = Math.sin(t)
          e.obj.position.set(
            e.x + Math.sin(e.facing + Math.PI / 2) * s * 0.18,
            e.y + Math.sin(t * 2.3) * 0.03,
            e.z + Math.cos(e.facing + Math.PI / 2) * s * 0.18,
          )
          e.obj.rotation.y = e.facing + (Math.cos(t) >= 0 ? 0 : Math.PI)
        } else if (e.kind === 'bug') {
          e.obj.position.y = e.y + Math.max(0, Math.sin(t * 1.3)) * 0.05
          e.obj.rotation.y = e.facing + Math.sin(t * 0.4) * 0.6
        }
      }
      // the curator breathes, turns to the player and nods while talking
      if (curator) {
        const pl = player()
        if (pl) {
          const face = Math.atan2(pl.transform.x - curator.position.x, pl.transform.z - curator.position.z)
          const want = api.services.find('cutscene:talk')?.cheat(face) ?? face
          const d = Math.atan2(Math.sin(want - curator.rotation.y), Math.cos(want - curator.rotation.y))
          curator.rotation.y += d * Math.min(1, dt * 5)
        }
        const body = curator.getObjectByName('body')
        const head = curator.getObjectByName('head')
        if (body) body.scale.y = 1 + Math.sin(time * 2.2) * 0.025
        if (head) {
          head.rotation.x = talking ? Math.sin(time * 9) * 0.08 + 0.05 : Math.sin(time * 0.7) * 0.03
          head.rotation.z = talking ? 0 : Math.sin(time * 0.5) * 0.08
        }
      }
    },
  })

  // --- inside: going out, the desk, looking at exhibits -----------------------------------------
  const player = () => api.entities.player()
  api.systems.add({
    id: 'hallDoor',
    phase: 'update',
    run: () => {
      if (!inside()) return
      const p = getPlan()
      const pl = player()
      if (!p || !pl) return
      const a = area()
      if (cellIndex(p.doors, Math.floor(pl.transform.x) - a.x, Math.floor(pl.transform.z) - a.z) >= 0) {
        if (api.interiors.changing) return
        api.interiors.exit(pl) // out of the door, facing away from it
        api.audio.play('ui:close')
      }
    },
  })

  /** What is on display in a world cell, if it is a slot. */
  const slotAt = (x: number, z: number): Shown | null => {
    const p = getPlan()
    if (!p) return null
    const a = area()
    const lx = x - a.x
    const lz = z - a.z
    for (let k = 0; k < SLOT_KINDS.length; k++) {
      const kind = SLOT_KINDS[k]!
      const i = cellIndex(p.slots[kind], lx, lz)
      if (i < 0) continue
      const s = slotSpecies(kind)[i]
      return { kind, species: s && opts.donated(s.id) ? s : undefined }
    }
    const art = opts.artifacts()[cellIndex(p.slots.artifact, lx, lz)]
    if (art) return { kind: 'artifact', artifact: art }
    const ai = cellIndex(p.slots.archive, lx, lz)
    if (ai >= 0) {
      let si = -1
      for (let r = 0; r < p.showcases.length; r++)
        if (cellIndex(p.showcases[r]!, lx, lz) >= 0) {
          si = r
          break
        }
      const thematic = opts.thematicExhibits(activeHallId()).find((e) => e.slotIndex === si)
      if (thematic) {
        const id = thematic.speciesIds[cellIndex(p.showcases[si]!, lx, lz)]
        return { kind: 'thematic', species: id && opts.donated(id) ? catalog().get(id) : undefined, thematic }
      }
      const entry = opts.archiveShown()[ai]
      return { kind: 'archive', species: entry ? catalog().get(entry.speciesId) : undefined, archive: entry }
    }
    return null
  }
  const interactions = api.registry('interactions')
  interactions.register({
    id: 'museum:look',
    block: '#museum:displays',
    priority: 60,
    anim: 'none',
    label: (ctx) => {
      const s = slotAt(ctx.x, ctx.z)
      if (s?.artifact) return s.artifact.found ? t('mus.artifact_look', { name: t(s.artifact.def.title) }) : t('mus.artifact_empty')
      if (s?.thematic) return t(s.species ? 'Экспозиция: {name}' : 'Витрина: {name}', { name: t(s.thematic.title) })
      if (s?.archive && s.species) return t('Архив: {name}', { name: t(s.species.name) })
      return s?.species ? t('Посмотреть: {name}', { name: t(s.species.name) }) : t('Пустая витрина')
    },
    when: (ctx) => inside() && !!slotAt(ctx.x, ctx.z),
    run: (ctx) => {
      const s = slotAt(ctx.x, ctx.z)
      if (!s) return false
      if (s.artifact) {
        const { def, chain, found } = s.artifact
        api.ui.toast(found ? `${t(def.title)}. ${t(def.lore)}` : t('mus.artifact_hint', { chain: t(chain) }), { ms: cfg.storyToastMs })
        return
      }
      if (s.thematic) {
        const title = t(s.thematic.title)
        const about = t(s.thematic.curatorText)
        const said = s.species ? `${title} — ${t(s.species.name)}. ${about}` : `${title}. ${about} ${t('Подарите подходящий экспонат у стойки.')}`
        api.ui.toast(said, { ms: cfg.storyToastMs })
        return
      }
      if (s.archive && s.species) {
        api.ui.toast(`${t(s.archive.title)} — ${t(s.species.name)}. ${t(s.archive.curatorNote)}`, { ms: cfg.storyToastMs })
        return
      }
      const about = s.species && `${t(s.species.name)}. ${t(s.species.description ?? '')}`
      api.ui.toast(about ?? t('Здесь пока пусто. Подарите музею находку у стойки.'), { ms: cfg.plainToastMs })
    },
  })
  interactions.register({
    id: 'museum:desk',
    block: '#museum:desks',
    priority: 60,
    anim: 'none',
    sound: 'ui:pop',
    label: 'Поговорить со смотрительницей',
    when: () => inside(),
    run: (ctx) => opts.onDesk(ctx.actor),
  })

  return {
    plan: getPlan,
    entrance: (hallId = HALL_ID) => {
      const p = getPlan(hallId)
      const a = area(hallId)
      return p ? { x: a.x + p.spawn.x, y: cfg.floorY + 1, z: a.z + p.spawn.z, rotY: Math.PI } : null
    },
    freeSpot: (x, z) => {
      const p = getPlan()
      if (!p) return null
      const a = area()
      const l = { x: Math.floor(x - a.x), z: Math.floor(z - a.z) }
      const out = l.x < 0 || l.z < 0 || l.x >= p.width || l.z >= p.depth
      return out || p.blocked.has(`${l.x},${l.z}`) ? { x: a.x + p.spawn.x, y: cfg.floorY + 1, z: a.z + p.spawn.z } : null
    },
    build,
    refresh: () => void (dirty = true),
    setTalking: (on) => void (talking = on),
    curator: () => curator,
  }
}
