import type { ResearchFacts } from '../../../src/plugins/museum/research'
import { describe, expect, it } from 'vitest'
import { ALL_HALL_IDS, HALL_ID } from '../../../src/plugins/museum/halls'
import { edging } from '../../../src/plugins/museum/edging'
import { floorBlock, parseHall, runFrame, SLOT_KINDS } from '../../../src/plugins/museum/layout'
import { seat } from '../../../src/plugins/museum/places'
import { Interiors, MAX_ROOM_SIZE } from '../../../src/engine/world/Interiors'
import { repoJson5 } from '../../helpers/content'
import { cellsFor, hallPlan, LAYOUTS, reach } from '../../helpers/museum'

/** The models the museum ships. */
const museumModels = new Set((repoJson5('content/museum/models.json5') as Array<{ id: string }>).map((m) => m.id))

describe('museum hall plan', () => {
  it('fits every hall in a room, its doors to be reached and leading somewhere, back too', () => {
    expect(LAYOUTS.map((l) => l.id).sort()).toEqual([...ALL_HALL_IDS].sort())
    for (const { id } of LAYOUTS) {
      const plan = hallPlan(id)
      expect(Math.max(plan.width, plan.depth), id).toBeLessThanOrEqual(MAX_ROOM_SIZE)
      const seen = reach(plan)
      for (const c of [...plan.doors, ...plan.ways.flatMap((w) => w.cells)]) expect(seen.has(`${c.x},${c.z}`), `${id} door ${c.x},${c.z}`).toBe(true)
      for (const { to, spawn } of plan.ways) {
        // one comes out beside the door one went in at, on free floor
        expect(plan.blocked.has(`${Math.floor(spawn.x)},${Math.floor(spawn.z)}`), `${id} from ${to}`).toBe(false)
        expect(
          hallPlan(to).ways.map((w) => w.to),
          `${id} → ${to}`,
        ).toContain(id)
      }
      // out to the island only by the lobby
      expect(plan.doors.length > 0, id).toBe(id === HALL_ID)
    }
  })

  it('every species that can be donated has a place: the island’s in the halls of its kind, the islets’ in their showcases (HEY-160)', () => {
    const read = (path: string) => (repoJson5(path) as { entries: Array<{ id: string; kind: string; place?: string[]; tags?: string[] }> }).entries
    const all = ['collection', 'expeditions', 'minerals'].flatMap((d) => read(`content/${d}/collection.species.json5`))
    // the islets' species are tagged: the island's halls leave them out (museum config `hall.elsewhere`)
    const islets = all.filter((s) => s.tags?.includes('expeditions:islet'))
    const island = all.filter((s) => !islets.includes(s))
    for (const kind of SLOT_KINDS) {
      const of = island.filter((s) => s.kind === kind)
      const shown = LAYOUTS.flatMap(({ id }) => {
        const p = hallPlan(id)
        const shelves = Object.entries(p.cases).map(([c, def]) => ({ def, cells: p.slots[c]!.length }))
        return seat(kind, of, shelves).flat(2)
      })
      // each once, and no cell has a crowd
      expect(shown.map((s) => s.id).sort(), kind).toEqual(of.map((s) => s.id).sort())
      expect(of.length / cellsFor(kind), kind).toBeLessThanOrEqual(2)
    }
    const exhibits = (
      repoJson5('content/museum/museum.exhibits.json5') as {
        entries: Array<{ hallId: string; speciesIds: string[] }>
      }
    ).entries
    const shown = new Set(exhibits.filter((e) => e.hallId === 'museum:hall_expeditions').flatMap((e) => e.speciesIds))
    expect(islets.length).toBeGreaterThan(0)
    expect(islets.filter((s) => !shown.has(s.id)).map((s) => s.id)).toEqual([])
  })

  it('finds the entrance, doors, desk and blocked cells of the lobby', () => {
    const plan = hallPlan(HALL_ID)
    expect(plan.spawn).toEqual({ x: 9, z: 10.5, rotY: Math.PI })
    expect(plan.doors).toEqual([
      { x: 8, z: 11 },
      { x: 9, z: 11 },
    ])
    expect(plan.desks.length).toBe(4)
    expect(plan.curator).toEqual({ x: 9, z: 1.5 }) // behind the desk
    expect(plan.blocked.has('8,6')).toBe(true) // the archive's case
    expect(plan.blocked.has('8,10')).toBe(false) // where you appear
    expect(plan.ways.map((w) => w.to)).toHaveLength(ALL_HALL_IDS.length - 1)
  })

  it('gathers the cells of a case, its back too, into one thing against its wall', () => {
    const plan = parseHall(['######', '#xxx.#', '#XXX.#', '#...F#', '######'], { cases: { X: { holds: 'fish', stand: 's' } }, behind: { x: 'X' } })
    expect(plan.runs).toEqual([
      { of: 'X', x0: 1, z0: 1, x1: 4, z1: 3, wall: 'north', rotY: 0 },
      { of: 'F', x0: 4, z0: 3, x1: 5, z1: 4, wall: 'south', rotY: Math.PI },
    ])
    expect(plan.slots.X).toHaveLength(3) // whoever is there is counted once
    // its back left corner and its front, whichever way it looks
    for (const [rotY, back, front] of [
      [0, [1, 1], [1, 3]],
      [Math.PI / 2, [1, 3], [4, 3]],
      [Math.PI, [4, 3], [4, 1]],
      [-Math.PI / 2, [4, 1], [1, 1]],
    ] as const) {
      const f = runFrame({ x0: 1, z0: 1, x1: 4, z1: 3, rotY })
      expect(f.place(0, 0), `${rotY}`).toEqual({ x: back[0], z: back[1] })
      expect(f.place(0, f.deep), `${rotY}`).toEqual({ x: front[0], z: front[1] })
    }
  })

  it('runs the stripe of a carpet round its corners, on under a case and through a door', () => {
    const plan = parseHall(['######', '#aaa.#', '#aFa.#', '#aaaa#', '##1###'], { doors: { '1': 'x' } })
    const strips = edging(plan, new Set(['a']), 0.1, 0.1)
    const on = (x: number, z: number) => strips.some((s) => x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1)
    // at the edges, at a corner turned in, at one turned out
    for (const [x, z] of [[1.5, 1.15], [1.15, 2.5], [3.85, 1.5], [1.15, 1.15], [3.85, 3.15], [4.5, 3.15], [4.85, 3.85]] as const) expect(on(x, z), `${x},${z}`).toBe(true) // prettier-ignore
    // not round the case, not across the way to the door, not off the carpet
    for (const [x, z] of [[2.5, 1.85], [1.85, 2.5], [2.5, 3.85], [4.5, 1.5], [1.05, 1.5]] as const) expect(on(x, z), `${x},${z}`).toBe(false) // prettier-ignore
  })

  it('rejects ragged plans and maps floors', () => {
    expect(() => parseHall(['###', '##'])).toThrow()
    expect(floorBlock('a', { '.': 'x:floor', a: 'x:carpet' })).toBe('x:carpet')
    expect(floorBlock('S', { '.': 'x:floor' })).toBe('x:floor')
  })
})

describe('museum living memory archive (HEY-21, HEY-161)', async () => {
  const { ArchiveEntrySchema, claimArchiveReward, freshArchive, loadArchive, reconcileArchive, unlockForSpecies } =
    await import('../../../src/plugins/museum/archive')

  const archiveFile = repoJson5('content/museum/museum.archive.json5') as {
    entries: unknown[]
  }
  const expeditionSpecies = repoJson5('content/expeditions/collection.species.json5') as {
    entries: Array<{ id: string; kind: string; place: string[] }>
  }

  it('links every archive entry to an islet specimen, and has an archive showcase in the hall', () => {
    const entries = archiveFile.entries.map((e) => ArchiveEntrySchema.parse(e))
    expect(entries.map((e) => e.id)).toContain('museum:archive_tide_goby')
    const pilot = entries.find((e) => e.id === 'museum:archive_tide_goby')!
    expect(pilot.reward.bells).toBeGreaterThan(0)

    const species = expeditionSpecies.entries.find((s) => s.id === pilot.speciesId)
    expect(species?.place).toContain('expeditions:caves')

    for (const e of entries)
      expect(
        expeditionSpecies.entries.some((s) => s.id === e.speciesId),
        e.id,
      ).toBe(true)
    // the showcase holds the newest entries opened; the whole archive is read at the desk
    expect(hallPlan(HALL_ID).slots.E!.length).toBeGreaterThanOrEqual(1)
  })

  it('unlocks an archive entry with its species once, and pays for it once, through saves and loads', () => {
    const entries = archiveFile.entries.map((e) => ArchiveEntrySchema.parse(e))
    const pilot = entries[0]!
    const reloaded = (a: unknown) => loadArchive(JSON.parse(JSON.stringify(a)))

    // an old island saved without an archive opens with it empty: what was donated before unlocks nothing of it
    const donated = new Map<string, number>([['collection:crucian', 1]])
    let archive = loadArchive(undefined)
    expect(archive).toEqual(freshArchive())
    expect(reconcileArchive(archive, entries, donated)).toEqual([])
    expect(pilot.id in archive.unlocked).toBe(false)

    // locked: nothing to claim, after a reload either
    archive = reloaded(archive)
    expect(claimArchiveReward(archive, entries, pilot.id, 2)).toEqual({ claimed: false, bells: 0 })

    // the islet's species is donated on day 3: its entry unlocks, unpaid yet
    expect(unlockForSpecies(archive, entries, pilot.speciesId, 3).map((e) => e.id)).toEqual([pilot.id])
    expect(archive.unlocked[pilot.id]).toBe(3)
    expect(pilot.id in archive.claimed).toBe(false)
    // a second copy unlocks nothing more, and the day of the first stays
    expect(unlockForSpecies(archive, entries, pilot.speciesId, 4)).toEqual([])
    expect(archive.unlocked[pilot.id]).toBe(3)

    // saved before the claim: still unlocked on that day, and a donation already counted unlocks nothing anew
    donated.set(pilot.speciesId, 3)
    archive = reloaded(archive)
    expect(reconcileArchive(archive, entries, donated)).toEqual([])
    expect(archive.unlocked[pilot.id]).toBe(3)

    // the reward is paid once
    expect(claimArchiveReward(archive, entries, pilot.id, 5)).toEqual({ claimed: true, bells: pilot.reward.bells })
    expect(claimArchiveReward(archive, entries, pilot.id, 5)).toEqual({ claimed: false, bells: 0 })

    // saved after the claim: unlocked, claimed, and not paid again
    archive = reloaded(archive)
    expect(reconcileArchive(archive, entries, donated)).toEqual([])
    expect(archive.unlocked[pilot.id]).toBe(3)
    expect(archive.claimed[pilot.id]).toBe(5)
    expect(claimArchiveReward(archive, entries, pilot.id, 6)).toEqual({ claimed: false, bells: 0 })
  })
})

/** The halls as they were planned (HEY-29, HEY-160): so many thematic exhibits, and the islets' showcases of rarities. */
const THEMATIC = 12
const RARITIES = 3

describe('museum halls and 12 thematic exhibits (HEY-29)', async () => {
  const { claimExhibitReward, EXTRA_HALLS, freshExhibitState, isExhibitComplete, loadExhibitState, ThematicExhibitSchema } =
    await import('../../../src/plugins/museum/exhibits')

  const exhibitsFile = repoJson5('content/museum/museum.exhibits.json5') as {
    entries: unknown[]
  }
  const allSpecies = [
    ...(
      repoJson5('content/collection/collection.species.json5') as {
        entries: Array<{ id: string; rarity?: number }>
      }
    ).entries,
    ...(
      repoJson5('content/expeditions/collection.species.json5') as {
        entries: Array<{ id: string; rarity?: number }>
      }
    ).entries,
    ...(
      repoJson5('content/minerals/collection.species.json5') as {
        entries: Array<{ id: string; rarity?: number }>
      }
    ).entries,
  ]
  const speciesById = new Map(allSpecies.map((s) => [s.id, s]))

  it('has two more halls, 12 thematic exhibits and 3 showcases of rarities, each with an id of its own', () => {
    expect(EXTRA_HALLS.length).toBe(2)
    const exhibits = exhibitsFile.entries.map((e) => ThematicExhibitSchema.parse(e))
    expect(exhibits.filter((e) => !e.rare).length).toBe(THEMATIC)
    expect(exhibits.filter((e) => e.rare).length).toBe(RARITIES)
    expect(new Set(exhibits.map((e) => e.id)).size).toBe(exhibits.length)
  })

  it('fits each of the halls in a room, with a door and a free cell to come in at', () => {
    for (const hall of EXTRA_HALLS) {
      const plan = hallPlan(hall.id)
      expect(Math.max(plan.width, plan.depth)).toBeLessThanOrEqual(MAX_ROOM_SIZE)
      expect(plan.ways.map((w) => w.to)).toEqual([HALL_ID])
      expect(plan.blocked.has(`${Math.floor(plan.spawn.x)},${Math.floor(plan.spawn.z)}`)).toBe(false)
    }
  })

  it('gives every exhibit of a hall a showcase of its own that can be walked up to', () => {
    const exhibits = exhibitsFile.entries.map((e) => ThematicExhibitSchema.parse(e))
    for (const hall of EXTRA_HALLS) {
      const plan = hallPlan(hall.id)
      const hallExhibits = exhibits.filter((e) => e.hallId === hall.id)
      // the thematic exhibits are shared out evenly; the expedition hall adds the rarity showcases
      expect(hallExhibits.filter((e) => !e.rare).length).toBe(THEMATIC / EXTRA_HALLS.length)
      expect(hallExhibits.filter((e) => e.rare).length).toBe(hall.id === 'museum:hall_expeditions' ? RARITIES : 0)
      // a showcase per exhibit, a cell per species
      expect(plan.showcases.length).toBe(hallExhibits.length)
      for (const e of hallExhibits) expect(plan.showcases[e.slotIndex]?.length, e.id).toBe(e.speciesIds.length)
      // every showcase cell and pedestal can be walked up to from the door
      const seen = reach(plan)
      const beside = (c: { x: number; z: number }) =>
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx, dz]) => seen.has(`${c.x + dx!},${c.z + dz!}`))
      for (const c of [...plan.showcases.flat(), ...plan.slots.A!]) expect(beside(c), `${hall.id} ${c.x},${c.z}`).toBe(true)
      expect(new Set(hallExhibits.map((e) => e.slotIndex)).size).toBe(hallExhibits.length)
    }
  })

  it('ensures every exhibit but a showcase of rarities can be completed with common species (rarity <= 2) and claims rewards once', () => {
    const exhibits = exhibitsFile.entries.map((e) => ThematicExhibitSchema.parse(e))
    let donated = new Set<string>()
    const state = freshExhibitState()

    for (const ex of exhibits) {
      donated = new Set() // (a species may be in two exhibits)
      // Every species in the exhibit exists and is common (rarity <= 2), but in a showcase of rarities
      for (const sid of ex.speciesIds) {
        const s = speciesById.get(sid)
        expect(s, `${ex.id} ${sid}`).toBeDefined()
        if (!ex.rare) expect(s!.rarity ?? 1, `${ex.id} ${sid}`).toBeLessThanOrEqual(2)
        // ... and about most of the year: the hall's keepsake never waits for one season (HEY-161)
        const months = (s as { months?: number[] }).months?.length ?? 12
        if (!ex.rare) expect(months, `${ex.id} ${sid} months`).toBeGreaterThanOrEqual(6)
      }
      // Each gift goes on show beside the others; the last one completes the exhibit
      ex.speciesIds.forEach((sid) => {
        expect(isExhibitComplete(ex, (id) => donated.has(id))).toBe(false)
        expect(claimExhibitReward(state, exhibits, ex.id, (id) => donated.has(id), 10)).toEqual({ claimed: false, bells: 0 })
        donated.add(sid)
      })
      expect(isExhibitComplete(ex, (id) => donated.has(id))).toBe(true)

      const c1 = claimExhibitReward(state, exhibits, ex.id, (id) => donated.has(id), 10)
      expect(c1).toEqual({ claimed: true, bells: ex.reward.bells })
      expect(claimExhibitReward(state, exhibits, ex.id, (id) => donated.has(id), 10)).toEqual({ claimed: false, bells: 0 })
    }

    // Reloading state preserves claimed rewards and prevents duplicate payouts
    const reloaded = loadExhibitState(JSON.parse(JSON.stringify(state)))
    expect(claimExhibitReward(reloaded, exhibits, exhibits[0]!.id, () => true, 11)).toEqual({ claimed: false, bells: 0 })
  })

  it('reopens a save made inside either new museum hall', () => {
    for (const hall of EXTRA_HALLS) {
      const a = new Interiors()
      a.setSize(hall.id, 18, 16)
      a.enter(hall.id, { x: 10, y: 2, z: 12, rotY: 0 })
      const b = new Interiors()
      b.setSize(hall.id, 18, 16)
      b.load(a.save())
      expect(b.current).toBe(hall.id)
      expect(b.exit()).toEqual({ x: 10, y: 2, z: 12, rotY: 0 })
    }
  })
})

/** The research as it was planned (HEY-37). */
const CHAINS = 3
const QUESTS = 18
const ARTIFACTS = 12

describe('museum three research chains (HEY-37)', async () => {
  const { activeStepOf, claimResearchReward, freshResearchState, isChainComplete, loadResearchState, reconcileResearch, ResearchChainSchema } =
    await import('../../../src/plugins/museum/research')

  const researchFile = repoJson5('content/museum/museum.research.json5') as {
    entries: unknown[]
  }

  it('defines 3 independent chains with 18 distinct quests and 12 distinct artifacts', () => {
    const chains = researchFile.entries.map((e) => ResearchChainSchema.parse(e))
    expect(chains.length).toBe(CHAINS)
    const questIds = chains.flatMap((c) => c.steps.map((s) => s.id))
    const artifactIds = chains.flatMap((c) => c.artifacts.map((a) => a.id))
    expect(questIds.length).toBe(QUESTS)
    expect(new Set(questIds).size).toBe(questIds.length)
    expect(artifactIds.length).toBe(ARTIFACTS)
    expect(new Set(artifactIds).size).toBe(artifactIds.length)
    // Every referenced step artifactId exists in its own chain
    for (const c of chains) {
      const ids = new Set(c.artifacts.map((a) => a.id))
      for (const s of c.steps) if (s.artifactId) expect(ids.has(s.artifactId)).toBe(true)
    }
  })

  const none: ResearchFacts = { donated: [], arrived: [], notes: [], finished: [] }
  const gift = (id: string, kind: string) => ({ id, kind })
  /** The first note read on an islet. */
  const note = (islet: string) => ({ id: `expeditions:n_${islet}1`, place: `expeditions:${islet}` })

  it('plays a chain step by step, through a reload, and pays each reward once', () => {
    const chains = researchFile.entries.map((e) => ResearchChainSchema.parse(e))
    const [c1, c2, c3] = chains as [(typeof chains)[0], (typeof chains)[0], (typeof chains)[0]]
    let state = loadResearchState(undefined)
    expect(state).toEqual(freshResearchState())
    expect(reconcileResearch(state, chains, none, 1)).toEqual([])

    const facts: ResearchFacts = {
      donated: [gift('collection:crucian', 'fish')],
      arrived: ['expeditions:caves'],
      notes: [note('caves')],
      finished: [],
    }
    expect(reconcileResearch(state, chains, facts, 1).map((s) => s.id)).toEqual(['museum:q_tides_1', 'museum:q_tides_2', 'museum:q_tides_3'])
    // one fish is one fish: the next step waits for another
    expect(activeStepOf(state, c1)?.id).toBe('museum:q_tides_4')
    expect('museum:art_tides_1' in state.unlockedArtifacts).toBe(true)

    state = loadResearchState(JSON.parse(JSON.stringify(state)))
    expect(reconcileResearch(state, chains, facts, 2)).toEqual([])
    const more: ResearchFacts = {
      ...facts,
      donated: [...facts.donated, gift('collection:perch', 'fish'), gift('collection:roach', 'fish')],
      finished: ['expeditions:caves'],
    }
    reconcileResearch(state, chains, more, 2)
    expect(isChainComplete(state, c1)).toBe(true)
    expect(isChainComplete(state, c2)).toBe(false)
    expect(isChainComplete(state, c3)).toBe(false)

    const last = c1.steps.find((s) => s.id === 'museum:q_tides_6')!
    expect(last.reward.bells).toBeGreaterThan(0)
    expect(claimResearchReward(state, chains, last.id, 3)).toEqual({ claimed: true, bells: last.reward.bells })
    state = loadResearchState(JSON.parse(JSON.stringify(state)))
    reconcileResearch(state, chains, more, 4)
    expect(claimResearchReward(state, chains, 'museum:q_tides_6', 4)).toEqual({ claimed: false, bells: 0 })
  })

  it('completes each chain on its own: the second and the third need nothing of the others (HEY-37, HEY-161)', () => {
    const chains = researchFile.entries.map((e) => ResearchChainSchema.parse(e))
    const [c1, c2, c3] = chains as [(typeof chains)[0], (typeof chains)[0], (typeof chains)[0]]
    const facts = (kinds: string[], islet: string): ResearchFacts => ({
      donated: kinds.flatMap((k) => [1, 2, 3].map((n) => gift(`x:${k}${n}`, k))),
      arrived: [`expeditions:${islet}`],
      notes: [note(islet)],
      finished: [`expeditions:${islet}`],
    })
    const canopy = freshResearchState()
    reconcileResearch(canopy, chains, facts(['bug'], 'spring'), 1)
    expect([c1, c2, c3].map((c) => isChainComplete(canopy, c))).toEqual([false, true, false])
    const stone = freshResearchState()
    reconcileResearch(stone, chains, facts(['fossil', 'mineral'], 'cape'), 1)
    expect([c1, c2, c3].map((c) => isChainComplete(stone, c))).toEqual([false, false, true])
    // one note no longer opens the note step of every chain: only its own islet's
    const one = freshResearchState()
    const done = reconcileResearch(
      one,
      chains,
      { ...facts(['fish', 'bug', 'fossil', 'mineral'], 'caves'), arrived: [...['caves', 'cape', 'spring'].map((p) => `expeditions:${p}`)] },
      1,
    )
    expect(done.filter((s) => s.event === 'expeditions:note').map((s) => s.id)).toEqual(['museum:q_tides_3'])
  })

  it('never gets stuck: an island that did it all before the chains existed has them all done', () => {
    const chains = researchFile.entries.map((e) => ResearchChainSchema.parse(e))
    const state = freshResearchState()
    const kinds = ['fish', 'bug', 'fossil', 'mineral']
    const places = ['expeditions:caves', 'expeditions:cape', 'expeditions:spring']
    reconcileResearch(
      state,
      chains,
      {
        donated: kinds.flatMap((k) => [1, 2, 3].map((n) => gift(`x:${k}${n}`, k))),
        arrived: places,
        notes: ['caves', 'cape', 'spring'].map(note),
        finished: places,
      },
      9,
    )
    for (const c of chains) expect(isChainComplete(state, c), c.id).toBe(true)
    expect(Object.keys(state.unlockedArtifacts).sort()).toEqual(chains.flatMap((c) => c.artifacts.map((a) => a.id)).sort())
  })

  it('keeps steps done before, even when the facts behind them are gone', () => {
    const chains = researchFile.entries.map((e) => ResearchChainSchema.parse(e))
    const state = loadResearchState({
      progress: { 'museum:q_tides_1': 1 },
      completedSteps: { 'museum:q_tides_1': 4 },
      claimedRewards: { 'museum:q_tides_1': 4 },
    })
    reconcileResearch(state, chains, none, 9)
    expect(state.completedSteps).toEqual({ 'museum:q_tides_1': 4 })
    expect(claimResearchReward(state, chains, 'museum:q_tides_1', 9).claimed).toBe(false)
  })

  it('shows every artifact: a model and a pedestal of its own', () => {
    const chains = researchFile.entries.map((e) => ResearchChainSchema.parse(e))
    const pedestals = cellsFor('artifact')
    const models = chains.flatMap((c) => c.artifacts.map((a) => a.model))
    expect(pedestals).toBe(models.length)
    expect(models.length).toBeGreaterThan(0)
    expect(new Set(models).size).toBe(models.length)
    for (const m of models) expect(museumModels.has(m), m).toBe(true)
  })
})

describe('museum keepsakes', async () => {
  const { KeepsakeSchema, claimKeepsake, loadKeepsakes } = await import('../../../src/plugins/museum/keepsakes')
  const read = <T>(file: string) => (repoJson5(`content/museum/${file}.json5`) as { entries: T[] }).entries
  const keepsakes = read<unknown>('museum.keepsakes').map((k) => KeepsakeSchema.parse(k))

  it('has one unique piece of decor for each hall and each chain', () => {
    const goals = [...new Set(read<{ hallId: string }>('museum.exhibits').map((e) => e.hallId)), ...read<{ id: string }>('museum.research').map((c) => c.id)]
    expect(keepsakes.map((k) => k.goal).sort()).toEqual(goals.sort())
    const pieces = new Map(read<{ id: string; unique?: boolean; model: string; variants: Array<{ id: string }> }>('decor.pieces').map((p) => [p.id, p]))
    for (const k of keepsakes) {
      const piece = [...pieces.values()].find((p) => p.variants.some((v) => `${p.id}_${v.id}` === k.item))
      expect(piece?.unique, k.item).toBe(true)
      expect(museumModels.has(piece!.model), piece!.model).toBe(true)
    }
  })

  it('is given once, only for a finished goal, and not lost to full pockets', () => {
    const k = keepsakes[0]!
    const state = loadKeepsakes(undefined)
    let given = 0
    const give = () => (given++, true)
    expect(claimKeepsake(state, k, false, give, 1)).toBe('locked')
    expect(claimKeepsake(state, k, true, () => false, 1)).toBe('full')
    expect(claimKeepsake(state, k, true, give, 2)).toBe('given')
    const again = loadKeepsakes(JSON.parse(JSON.stringify(state)))
    expect(claimKeepsake(again, k, true, give, 3)).toBe('had')
    expect(given).toBe(1)
  })

  it('opens a hall keepsake on the thematic exhibits alone, not waiting for the rarity showcases', async () => {
    const { isHallDone, ThematicExhibitSchema } = await import('../../../src/plugins/museum/exhibits')
    const inHall = read<unknown>('museum.exhibits')
      .map((e) => ThematicExhibitSchema.parse(e))
      .filter((e) => e.hallId === 'museum:hall_expeditions')
    expect(inHall.some((e) => e.rare)).toBe(true)
    expect(isHallDone(inHall, (id) => !inHall.find((e) => e.id === id)!.rare)).toBe(true)
    expect(isHallDone(inHall, (id) => id !== inHall.find((e) => !e.rare)!.id)).toBe(false)
    expect(isHallDone([], () => true)).toBe(false)
  })
})
