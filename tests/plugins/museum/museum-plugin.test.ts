/**
 * The museum as a plugin (HEY-161): an old island's save loads into it, gifts at the desk move the research
 * on, rewards and keepsakes are paid once and survive a reload, and a save made inside a hall shows its
 * exhibits. The museum's content is the real one; the catalog, pockets, wallet and expeditions are stand-ins.
 */
import * as THREE from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import collection from '../../../src/plugins/collection'
import museum from '../../../src/plugins/museum'
import { ArchiveEntrySchema } from '../../../src/plugins/museum/archive'
import { ThematicExhibitSchema } from '../../../src/plugins/museum/exhibits'
import { LayoutSchema } from '../../../src/plugins/museum/hallLook'
import { ALL_HALL_IDS, HALL_ID } from '../../../src/plugins/museum/halls'
import { KeepsakeSchema } from '../../../src/plugins/museum/keepsakes'
import { ResearchChainSchema } from '../../../src/plugins/museum/research'
import '../../../src/plugins/museum/strings'
import type { Entity } from '../../../src/sdk'
import type { Section } from '../../../src/plugins/museum/sections'
import { mount, walk } from '../../helpers/component'
import { repoJson5 } from '../../helpers/content'
import { fakeGame, nothing } from '../../helpers/fakeApi'
import { hallPlan, reach } from '../../helpers/museum'
import { upgrade, type Saver } from '../../helpers/saves'

type Species = { id: string; kind: string; name: string; tags?: string[] }

const read = <T>(path: string) => repoJson5<{ entries: T[] }>(`content/${path}.json5`).entries
const SPECIES = [
  ...read<Species>('collection/collection.species'),
  ...read<Species>('expeditions/collection.species'),
  ...read<Species>('minerals/collection.species'),
]
const NOTES = read<{ id: string; place: string }>('expeditions/expeditions.notes')

/** A game with the museum in it: saves by key, the desk's own functions, a wallet, expeditions to report. */
function withMuseum() {
  const g = fakeGame()
  const savers: Record<string, Saver> = {}
  const windows: Record<string, { component(): { props: { deps: Desk } } }> = {}
  const scene = new THREE.Group()
  const systems = new Map<string, (dt: number) => void>()
  const gone: string[] = []
  const interiors = {
    current: null as string | null,
    changing: false,
    area: () => ({ x: 0, z: 0, w: 32, d: 32 }),
    define: () => {},
    enter: (id: string, who: Entity, at: object) => {
      gone.push(id)
      interiors.current = id
      Object.assign(who.transform!, at)
      g.events.emit('interior:changed', { id } as never)
    },
    exit: () => void gone.push('out'),
  }
  /** What is drawn, by what: the models asked for (`still` lists). */
  const drawn: Array<{ model: string; paint?: string }> = []
  const drawnAs = {
    still: (list: typeof drawn) => (drawn.push(...list), new THREE.Group()),
    rig: () => new THREE.Group(),
    voxel: (ref: string) => Object.assign(new THREE.Group(), { name: ref }),
    together: () => new THREE.Group(),
  }
  const wallet = { bells: 0, add: (n: number) => void (wallet.bells += n) }
  const expeditions = { arrived: [] as string[], notes: [] as string[], finished: [] as string[] }
  const given: string[] = []
  const pocket: Array<{ id: string; count: number }> = []
  const save = { hasData: false, register: (s: Saver, key = '') => void (savers[key] = s) }
  const byId = new Map(SPECIES.map((s) => [s.id, s]))
  Object.assign(g.api.world as object, { height: 16, ground: 4, setBlock: () => {} })
  Object.assign(g.api.config as object, { onChange: () => {} })
  Object.assign(g.api, {
    save,
    interiors,
    placement: { sizeX: 64, sizeZ: 64, find: (near: { x: number; z: number }) => ({ x: near.x, z: near.z, y: 5 }), clear: () => {} },
    commands: { register: () => {} },
    systems: { add: (d: { id: string; run(tick: { dt: number }): void }) => void systems.set(d.id, (dt) => d.run({ dt })) },
    render: new Proxy(
      {
        three: THREE,
        add: <T extends THREE.Object3D>(o: T) => (scene.add(o), o),
        remove: (o: THREE.Object3D) => void o.removeFromParent(),
        material: () => null,
        lights: { max: 0, add: () => {} },
        stylize: <T>(m: T) => m,
        models: { info: () => Promise.resolve(null), ...drawnAs },
      },
      { get: (o, k) => (k in o ? o[k as never] : nothing) },
    ),
    ui: new Proxy(
      { window: (w: { id: string }) => void (windows[w.id] = w as never), toast: (said: string) => void g.toasts.push(said) },
      { get: (o, k) => (k in o ? o[k as never] : nothing) },
    ),
  })
  g.services['collection:catalog'] = {
    get: (id: string) => byId.get(id),
    all: (kind?: string) => SPECIES.filter((s) => !kind || s.kind === kind),
    record: () => {},
  }
  g.services['items:inventory'] = {
    remove: () => 1,
    add: (_a: Entity, id: string) => (given.push(id), 0),
    count: () => 0,
    of: () => ({ slots: pocket }),
    version: { value: 0 },
  }
  g.services['economy:wallet'] = wallet
  g.services['expeditions:progress'] = { arrived: () => expeditions.arrived, notes: () => expeditions.notes, finished: () => expeditions.finished }
  g.services['rooms:kit'] = { build: () => ({ dispose: () => {}, low: () => false }) }
  for (const n of NOTES) g.registry('expeditions:notes').register(n as never, 'test')

  g.load(museum)
  const content = <T>(registry: string, file: string, schema: { parse(v: unknown): T }) => {
    for (const e of read<unknown>(file)) g.registry(registry).register(schema.parse(e) as never, 'test')
  }
  content('museum:layouts', 'museum/museum.layouts', LayoutSchema)
  content('museum:exhibits', 'museum/museum.exhibits', ThematicExhibitSchema)
  content('museum:research', 'museum/museum.research', ResearchChainSchema)
  content('museum:keepsakes', 'museum/museum.keepsakes', KeepsakeSchema)
  content('museum:archive', 'museum/museum.archive', ArchiveEntrySchema)
  for (const k of read<{ item: string }>('museum/museum.keepsakes')) g.items({ id: k.item })

  const player = g.player(10)
  const desk = () => windows['museum:desk']!.component().props.deps
  /** The island is saved, and opened again: every part of the museum's save goes through JSON. */
  const reload = () => {
    const data = Object.fromEntries(Object.entries(savers).map(([k, s]) => [k, JSON.parse(JSON.stringify(s.save()))]))
    for (const [k, s] of Object.entries(savers)) s.load(data[k])
    save.hasData = true
    g.events.emit('session:started', { loaded: true, slot: 'test' } as never)
  }
  /** The curator's window as drawn now, and one of her answers pressed. */
  const curator = () => {
    const vnode = windows['museum:desk']!.component() as unknown as { type: (p: object) => never; props: object }
    const view = mount(vnode.type, vnode.props)
    const choose = (label: string) => {
      for (const v of walk(view.render())) {
        const hit = (v.props.items as Array<[string, () => void]> | undefined)?.find((c) => c && c[0].includes(label))
        if (hit) return hit[1]()
      }
      throw new Error(`no answer "${label}"`)
    }
    /** The page of the desk that is open: what is on it, and what can be done with the first of it. */
    const page = () => [...walk(view.render())].find((v) => v.props.section)!.props.section as Section
    return { ...view, choose, page }
  }
  /** So many frames of the hall. */
  const frames = (n = 1) => {
    for (let i = 0; i < n; i++) for (const id of ['hallDoor', 'curator', 'hall']) systems.get(id)!(1 / 60)
  }
  return { ...g, savers, save, scene, interiors, gone, drawn, frames, wallet, expeditions, given, pocket, player, desk, curator, reload }
}

type Desk = {
  donate(actor: Entity, id: string): { ok: boolean; unlocked: Array<{ id: string }> }
  claimArchive(id: string): { claimed: boolean; bells: number }
  claimExhibit(id: string): { claimed: boolean; bells: number }
  claimResearch(stepId: string): { claimed: boolean; bells: number }
  claimKeepsake(actor: Entity, k: { id: string; goal: string; item: string }): string
  keepsakes(): Array<{ id: string; goal: string; item: string }>
  isExhibitComplete(id: string): boolean
  researchState(): { completedSteps: Record<string, number>; unlockedArtifacts: Record<string, number> }
}

const species = (kind: string, n: number) =>
  SPECIES.filter((s) => s.kind === kind && !s.tags?.includes('expeditions:islet'))
    .slice(0, n)
    .map((s) => s.id)

// some plugins write styles and paint on a canvas when they are set up; other test files get the real `document` back
// (put back after every test: `unstubGlobals` in vite.config.ts)
beforeEach(
  () => void vi.stubGlobal('document', { createElement: () => ({ getContext: () => nothing, textContent: '', remove: () => {} }), head: { append: () => {} } }),
)

describe('museum plugin (HEY-161)', () => {
  it('opens an old island: donations of version 1, research saved with its old counts', () => {
    const g = withMuseum()
    const fish = species('fish', 2)
    g.save.hasData = true
    g.savers['']!.load({ [fish[0]!]: 3, [fish[1]!]: 4, 'expeditions:tide_goby': 5 })
    const research = g.savers['research']!
    g.savers['research']!.load(
      upgrade(research, { progress: { 'museum:q_tides_1': 1 }, completedSteps: { 'museum:q_tides_1': 3 }, unlockedArtifacts: {}, claimedRewards: {} }, 1),
    )
    g.savers['archive']!.load(undefined) // saved before the archive existed
    g.expeditions.arrived.push('expeditions:caves')
    g.events.emit('session:started', { loaded: true, slot: 'test' } as never)

    const state = g.desk().researchState()
    // the gifts and the visit made before count; the note step waits for a note of the caves
    expect(Object.keys(state.completedSteps)).toEqual(['museum:q_tides_1', 'museum:q_tides_2'])
    expect(state.completedSteps['museum:q_tides_1']).toBe(3) // kept as it was
    // the islet fish given long ago opened its archive entry
    const entry = read<{ id: string; reward: { bells: number } }>('museum/museum.archive').find((e) => e.id === 'museum:archive_tide_goby')!
    expect(entry.reward.bells).toBeGreaterThan(0)
    expect(g.desk().claimArchive(entry.id)).toEqual({ claimed: true, bells: entry.reward.bells })
  })

  it('moves the research on from gifts and expeditions as they happen, and pays every reward once across a reload', () => {
    const g = withMuseum()
    g.events.emit('session:started', { loaded: false, slot: 'test' } as never)
    const steps: string[] = []
    g.events.on('museum:research_step', ({ stepId }) => void steps.push(stepId))
    const [a, b, c] = species('fish', 3)
    expect(g.desk().donate(g.player, a!).ok).toBe(true)
    expect(g.desk().donate(g.player, a!).ok).toBe(false) // once
    g.expeditions.arrived.push('expeditions:caves')
    g.events.emit('expeditions:arrived', {} as never)
    g.expeditions.notes.push('expeditions:n_spring1') // another islet's note: not the caves chain's
    g.events.emit('expeditions:note', {} as never)
    expect(steps).toEqual(['museum:q_tides_1', 'museum:q_tides_2'])
    g.expeditions.notes.push('expeditions:n_caves2')
    g.events.emit('expeditions:note', {} as never)
    g.desk().donate(g.player, b!)
    g.expeditions.finished.push('expeditions:caves')
    g.events.emit('expeditions:finished', {} as never)
    g.desk().donate(g.player, c!)
    expect(steps).toEqual(['museum:q_tides_1', 'museum:q_tides_2', 'museum:q_tides_3', 'museum:q_tides_4', 'museum:q_tides_5', 'museum:q_tides_6'])

    const first = g.desk().claimResearch('museum:q_tides_6')
    expect(first.claimed).toBe(true)
    expect(g.wallet.bells).toBe(first.bells)
    g.reload()
    expect(g.desk().claimResearch('museum:q_tides_6')).toEqual({ claimed: false, bells: 0 })
    expect(Object.keys(g.desk().researchState().completedSteps)).toHaveLength(6)
    expect(g.wallet.bells).toBe(first.bells)
  })

  it('pays an exhibit and gives a hall keepsake once, and not before the hall is done', () => {
    const g = withMuseum()
    g.events.emit('session:started', { loaded: false, slot: 'test' } as never)
    const exhibits = read<unknown>('museum/museum.exhibits')
      .map((e) => ThematicExhibitSchema.parse(e))
      .filter((e) => e.hallId === 'museum:hall_memory')
    const keep = g.desk().keepsakes()
    expect(keep).toEqual([]) // nothing to give yet
    const all = read<{ id: string; goal: string; item: string }>('museum/museum.keepsakes').find((k) => k.goal === 'museum:hall_memory')!
    expect(g.desk().claimKeepsake(g.player, all)).toBe('locked')

    const [first, ...rest] = exhibits
    for (const id of first!.speciesIds) g.desk().donate(g.player, id)
    expect(g.desk().isExhibitComplete(first!.id)).toBe(true)
    expect(g.desk().claimExhibit(first!.id)).toEqual({ claimed: true, bells: first!.reward.bells })
    expect(g.desk().claimExhibit(first!.id).claimed).toBe(false)
    expect(g.desk().claimKeepsake(g.player, all)).toBe('locked')

    for (const ex of rest) for (const id of ex.speciesIds) g.desk().donate(g.player, id)
    expect(
      g
        .desk()
        .keepsakes()
        .map((k) => k.id),
    ).toContain(all.id)
    expect(g.desk().claimKeepsake(g.player, all)).toBe('given')
    g.reload()
    expect(g.desk().claimKeepsake(g.player, all)).toBe('had')
    expect(g.desk().claimExhibit(first!.id).claimed).toBe(false)
    expect(g.given.filter((id) => id === all.item)).toHaveLength(1)
    expect(g.wallet.bells).toBe(first!.reward.bells)
  })

  it('shows the exhibits when a save made inside a hall loads (no interior:changed comes), and puts them away on the way out', () => {
    for (const hall of ALL_HALL_IDS) {
      const g = withMuseum()
      const gift = SPECIES.find((s) => s.kind === 'fossil')!
      g.save.hasData = true
      g.interiors.current = hall
      g.savers['']!.load({ [gift.id]: 3 })
      g.events.emit('session:started', { loaded: true, slot: 'test' } as never)
      const before = g.scene.children.length
      g.frames()
      expect(g.scene.children.length, hall).toBeGreaterThan(before)
      g.interiors.current = null
      g.events.emit('interior:changed', { id: null } as never)
      expect(g.scene.children.length, `${hall}: out`).toBe(before)
    }
  })

  it('wakes whoever slept in a hall as it was before (32 × 22) on free floor, everything given still there', () => {
    const cells = { 'museum:hall': [32, 22], 'museum:hall_expeditions': [18, 16], 'museum:hall_memory': [22, 19] } as const
    for (const [hall, [w, d]] of Object.entries(cells)) {
      const g = withMuseum()
      const given = Object.fromEntries(SPECIES.map((s, i) => [s.id, i % 9]))
      g.save.hasData = true
      g.interiors.current = hall
      g.savers['']!.load(given)
      const plan = hallPlan(hall)
      const free = reach(plan)
      for (let z = 1; z < d - 1; z++)
        for (let x = 1; x < w - 1; x++) {
          Object.assign(g.player.transform!, { x: x + 0.5, y: 9, z: z + 0.5 })
          g.events.emit('session:started', { loaded: true, slot: 'test' } as never)
          const { x: px, z: pz } = g.player.transform!
          expect(free.has(`${Math.floor(px)},${Math.floor(pz)}`), `${hall} ${x},${z}`).toBe(true)
        }
      expect(g.savers['']!.save()).toEqual(given)
    }
  })

  it('has a card on the desk while Mira is out, and only then', () => {
    const g = withMuseum()
    let busy = true
    let mira: Entity | undefined
    g.services['visitors:people'] = {
      get: () => mira,
      busy: () => busy,
      there: () => true,
      put: (_id: string, at: Entity['transform']) => (mira = { transform: { ...at } } as Entity),
      dismiss: () => (mira = undefined),
    }
    g.interiors.current = HALL_ID
    g.events.emit('interior:changed', { id: HALL_ID } as never)
    const card = () => {
      g.frames()
      return g.scene.getObjectByName('administration:away')!.visible
    }
    expect(card()).toBe(true)
    busy = false
    expect(card()).toBe(false)
    expect(mira).toBeDefined()
  })

  it('leads through its doors: to a hall and back beside the same door, out to the island by the lobby’s', () => {
    const g = withMuseum()
    g.events.emit('session:started', { loaded: false, slot: 'test' } as never)
    for (const way of hallPlan(HALL_ID).ways) {
      g.interiors.enter(HALL_ID, g.player, { x: 9, y: 9, z: 10.5 })
      g.gone.length = 0
      const stand = (c: { x: number; z: number }) => (Object.assign(g.player.transform!, { x: c.x + 0.5, z: c.z + 0.5 }), g.frames())
      stand(way.cells[0]!)
      expect(g.gone).toEqual([way.to])
      g.frames(3) // one stands clear of the door one came by
      expect(g.gone).toHaveLength(1)
      stand(hallPlan(way.to).ways[0]!.cells[0]!)
      expect(g.gone).toEqual([way.to, HALL_ID])
      expect(g.player.transform).toMatchObject(way.spawn)
    }
    g.gone.length = 0
    Object.assign(g.player.transform!, { x: 8.5, z: 11.5 })
    g.frames()
    expect(g.gone).toEqual(['out'])
  })

  it('looks at everyone in a cell one after another, and at the shape of one not here yet', () => {
    const g = withMuseum()
    g.interiors.current = 'museum:hall_fish'
    const plan = hallPlan('museum:hall_fish')
    const [c, def] = Object.entries(plan.cases).find(([, d]) => d.places?.includes('river'))!
    const river = SPECIES.filter((s) => s.kind === 'fish' && !s.tags?.includes('expeditions:islet') && (s as { place?: string[] }).place?.[0] === 'river')
    const cell = plan.slots[c]![0]!
    const there = [river[0]!, river[plan.slots[c]!.length]!]
    expect(def.holds).toBe('fish')
    const look = () => (g.act('museum:look', { ...cell, y: 9 } as never), g.toasts.at(-1)!)
    expect(look()).toContain('тень')
    for (const s of there) g.desk().donate(g.player, s.id)
    expect([look(), look(), look()].map((said) => there.findIndex((s) => said.startsWith(s.name)))).toEqual([0, 1, 0])
  })

  it('shows the newest archive entries opened in the archive showcase', async () => {
    const { newestOpened } = await import('../../../src/plugins/museum/archive')
    const entries = read<unknown>('museum/museum.archive').map((e) => ArchiveEntrySchema.parse(e))
    expect(entries.length).toBeGreaterThan(7) // (the eighth is opened below)
    const islet = SPECIES.filter((s) => s.tags?.includes('expeditions:islet')).map((s) => s.id)
    expect(entries.map((e) => e.speciesId).sort()).toEqual(islet.sort())
    const state = { unlocked: { [entries[3]!.id]: 2, [entries[7]!.id]: 5, [entries[1]!.id]: 5 }, claimed: {} }
    const out: typeof entries = []
    expect(newestOpened(state, entries, out).map((e) => e.id)).toEqual([entries[7]!.id, entries[1]!.id, entries[3]!.id])
    expect(newestOpened({ unlocked: {}, claimed: {} }, entries, out)).toEqual([])
  })
})

describe('past festivals in the archive (stage 34)', () => {
  const WINTER = 'festivals:winter_lights'
  /** The festival stories, as the curator sees them: one festival in this state. */
  const festivals = (g: ReturnType<typeof withMuseum>, state: string) => {
    const calls: string[] = []
    const fake = {
      state,
      step: null as object | null,
      list: () => [{ id: WINTER, name: 'Зимние огни', year: 2026, state: fake.state }],
      active: () => (fake.state === 'memory' ? { arc: WINTER, step: fake.step, activities: [] } : null),
      remember: (id: string) => (calls.push(`remember ${id}`), (fake.state = 'memory'), true),
      progress: () => 0,
      wants: null as object | null,
      wanted: () => fake.wants,
      deliver: (id: string) => (calls.push(`deliver ${id}`), 6),
      track: (kind: string, _by?: number, match?: (p: object) => boolean) => void calls.push(`track ${kind} ${match?.({ place: 'museum' })}`),
    }
    g.services['festivals:arcs'] = fake
    g.registry('festivals:arcs').register(
      { id: WINTER, memoryNote: 'note', parts: { prep: { title: 'Подготовка' }, evening: { title: 'Вечер огней' }, after: { title: 'Наутро' } } } as never,
      'test',
    )
    return { fake, calls }
  }

  it('has no «Праздники» without the festival stories', () => {
    const g = withMuseum()
    // (the curator's talk itself comes up: only this answer is not in it)
    const view = g.curator()
    expect(() => view.choose('Праздники')).toThrow('no answer "Праздники"')
  })

  it('offers to play a missed festival from memory, and takes what its step asks right there', () => {
    const g = withMuseum()
    const { fake, calls } = festivals(g, 'missed')
    const view = g.curator()
    view.choose('Праздники')
    const use = () => view.page().entries[0]!.use
    expect(use()!.label).toBe('Пройти по памяти')
    use()!.run()
    expect(calls).toEqual([`remember ${WINTER}`])
    // being remembered: no such button any more; the step that asks for things is handed over here
    fake.step = null
    fake.wants = null
    expect(use()).toBeUndefined()
    fake.wants = { what: 'древесина', left: 6, have: 6 }
    fake.step = { id: 'festivals:wl_materials', title: 'Принести древесину', track: 'deliver', count: 6 }
    expect(use()!.label).toContain('Отдать')
    use()!.run()
    expect(calls).toEqual([`remember ${WINTER}`, `deliver ${WINTER}`])
    // a step that needed the plaza is read about in the archive instead
    fake.wants = null
    fake.step = {
      id: 'festivals:wl_big_lantern',
      title: 'Зажечь фонарь',
      track: 'guest',
      count: 1,
      memory: { track: 'visit', params: { place: 'museum' }, count: 1 },
    }
    expect(use()!.label).toContain('Прочитать')
    use()!.run()
    expect(calls[2]).toBe('track visit true')
  })

  it('retells a finished festival and offers nothing for one that is on', () => {
    const g = withMuseum()
    const { fake } = festivals(g, 'finished')
    const view = g.curator()
    view.choose('Праздники')
    const parts = [...walk(view.page().entries[0]!.about)].filter((v) => v.props.state === 'done').map((v) => v.props.name)
    expect(parts).toEqual(['Подготовка', 'Вечер огней', 'Наутро'])
    expect(view.page().entries[0]!.use).toBeUndefined()
    fake.state = 'live'
    expect(view.page().entries[0]!.use).toBeUndefined()
  })
})

describe('giving finds at the desk', () => {
  it('gives one, then all the rest at once, and the talk goes on', () => {
    const g = withMuseum()
    const three = species('fish', 3)
    g.pocket.push(...three.map((id) => ({ id, count: 1 })))
    const view = g.curator()
    view.choose('Подарить находку')
    expect(view.page().entries.map((e) => e.id)).toEqual(three)
    view.page().entries[1]!.use!.run()
    expect(view.page().entries.map((e) => e.id)).toEqual([three[0], three[2]])
    view.page().also!(view.page().entries[0]!)!.run()
    expect([...walk(view.render())].some((v) => v.props.section)).toBe(false)
    expect(three.every((id) => (g.services['museum:donations'] as { has(id: string): boolean }).has(id))).toBe(true)
  })
})

describe('collection journal (HEY-161)', () => {
  it('keeps what was caught, and on which day, through a save', () => {
    const g = fakeGame()
    let saver: Saver | undefined
    Object.assign(g.api, { save: { hasData: false, register: (s: Saver) => void (saver = s) } })
    Object.assign(g.api.config as object, { onChange: () => {} })
    g.load(collection)
    for (const sp of SPECIES.slice(0, 3)) g.registry('collection:species').register(sp as never, 'test')
    const catalog = g.services['collection:catalog'] as { record(id: string): boolean; has(id: string): boolean; version: { value: number } }
    const [a, b, c] = SPECIES.map((s) => s.id)
    g.time.dayIndex = 4
    expect(catalog.record(a!)).toBe(true)
    g.time.dayIndex = 9
    expect(catalog.record(b!)).toBe(true)
    expect(catalog.record(a!)).toBe(false) // once

    const data = JSON.parse(JSON.stringify(saver!.save()))
    expect(data).toEqual({ [a!]: 4, [b!]: 9 })
    catalog.record(c!) // a new find after the save: gone when the save is opened again
    const before = catalog.version.value
    saver!.load(data)
    expect([a, b, c].map((id) => catalog.has(id!))).toEqual([true, true, false])
    expect(catalog.version.value).toBeGreaterThan(before) // the book redraws
    expect(catalog.record(a!)).toBe(false)
  })
})
