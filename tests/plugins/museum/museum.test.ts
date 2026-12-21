import type { ResearchFacts } from '../../../src/plugins/museum/research'
import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { floorBlock, parseHall } from '../../../src/plugins/museum/layout'
import { Interiors, MAX_ROOM_SIZE } from '../../../src/engine/world/Interiors'

describe('museum hall plan', () => {
  const file = JSON5.parse(readFileSync(new URL('../../../content/museum/museum.layouts.json5', import.meta.url), 'utf8')) as {
    entries: Array<{ id: string; rows: string[] }>
  }
  const hall = file.entries.find((e) => e.id === 'museum:hall')!
  const species = JSON5.parse(readFileSync(new URL('../../../content/collection/collection.species.json5', import.meta.url), 'utf8')) as {
    entries: Array<{ kind: string }>
  }
  const count = (kind: string) => species.entries.filter((s) => s.kind === kind).length

  it('has a slot for every species, and fits in a room', () => {
    const plan = parseHall(hall.rows)
    expect(plan.width).toBe(32)
    expect(plan.depth).toBe(22)
    expect(Math.max(plan.width, plan.depth)).toBeLessThanOrEqual(MAX_ROOM_SIZE)
    expect(plan.slots.fish.length).toBeGreaterThanOrEqual(count('fish'))
    expect(plan.slots.bug.length).toBeGreaterThanOrEqual(count('bug'))
    const minerals = JSON5.parse(readFileSync(new URL('../../../content/minerals/collection.species.json5', import.meta.url), 'utf8')) as { entries: unknown[] }
    expect(plan.slots.mineral.length).toBeGreaterThanOrEqual(minerals.entries.length)
    expect(plan.slots.fossil.length).toBeGreaterThanOrEqual(count('fossil'))
  })

  it('every species that can be donated has a place: the island’s in the main hall, the islets’ in their showcases (HEY-160)', () => {
    const read = (path: string) =>
      (JSON5.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as { entries: Array<{ id: string; kind: string; tags?: string[] }> }).entries
    const all = ['collection', 'expeditions', 'minerals'].flatMap((d) => read(`../../../content/${d}/collection.species.json5`))
    // the islets' species are tagged: the main hall leaves them out (museum config `hall.elsewhere`)
    const islets = all.filter((s) => s.tags?.includes('expeditions:islet'))
    const island = all.filter((s) => !islets.includes(s))
    const plan = parseHall(hall.rows)
    for (const kind of ['fish', 'bug', 'fossil', 'mineral'] as const)
      expect(plan.slots[kind].length, kind).toBeGreaterThanOrEqual(island.filter((s) => s.kind === kind).length)
    const exhibits = (
      JSON5.parse(readFileSync(new URL('../../../content/museum/museum.exhibits.json5', import.meta.url), 'utf8')) as {
        entries: Array<{ hallId: string; speciesIds: string[] }>
      }
    ).entries
    const shown = new Set(exhibits.filter((e) => e.hallId === 'museum:hall_expeditions').flatMap((e) => e.speciesIds))
    expect(islets.length).toBeGreaterThan(0)
    expect(islets.filter((s) => !shown.has(s.id)).map((s) => s.id)).toEqual([])
  })

  it('finds the entrance, doors, desk and blocked cells', () => {
    const plan = parseHall(hall.rows)
    expect(plan.spawn).toEqual({ x: 16, z: 20.5 })
    expect(plan.doors).toEqual([
      { x: 15, z: 21 },
      { x: 16, z: 21 },
    ])
    expect(plan.desks.length).toBe(4)
    expect(plan.curator).toEqual({ x: 16, z: 1.5 }) // behind the desk
    expect(plan.blocked.has('1,2')).toBe(true) // a fish tank
    expect(plan.blocked.has('15,20')).toBe(false) // where you appear
    expect(plan.slots.fish[0]).toEqual({ x: 1, z: 1 }) // reading order
  })

  it('rejects ragged plans and maps floors', () => {
    expect(() => parseHall(['###', '##'])).toThrow()
    expect(floorBlock('a', { '.': 'x:floor', a: 'x:carpet' })).toBe('x:carpet')
    expect(floorBlock('S', { '.': 'x:floor' })).toBe('x:floor')
  })
})

describe('interiors', () => {
  it('remembers being inside across a save', () => {
    const i = new Interiors()
    i.enter('museum', { x: 1, y: 2, z: 3, rotY: 0 })
    const area = i.area('museum')
    const j = new Interiors()
    j.load(i.save())
    expect(j.current).toBe('museum')
    expect(j.area('museum')).toEqual(area)
    expect(j.exit()).toEqual({ x: 1, y: 2, z: 3, rotY: 0 })
    expect(j.current).toBeNull()
    expect(j.exit()).toBeNull()
  })

  it('fits the museum plan in a room', () => {
    const area = new Interiors().area('museum')
    expect(area.w).toBeGreaterThanOrEqual(16)
    expect(area.d).toBeGreaterThanOrEqual(16)
  })
})

describe('museum living memory archive (HEY-21, HEY-161)', async () => {
  const { ArchiveEntrySchema, claimArchiveReward, freshArchive, loadArchive, reconcileArchive, unlockForSpecies } =
    await import('../../../src/plugins/museum/archive')

  const layoutFile = JSON5.parse(readFileSync(new URL('../../../content/museum/museum.layouts.json5', import.meta.url), 'utf8')) as {
    entries: Array<{ id: string; rows: string[] }>
  }
  const archiveFile = JSON5.parse(readFileSync(new URL('../../../content/museum/museum.archive.json5', import.meta.url), 'utf8')) as {
    entries: unknown[]
  }
  const expeditionSpecies = JSON5.parse(readFileSync(new URL('../../../content/expeditions/collection.species.json5', import.meta.url), 'utf8')) as {
    entries: Array<{ id: string; kind: string; place: string[] }>
  }

  it('links every archive entry to an islet specimen, and has an archive showcase in the hall', () => {
    const entries = archiveFile.entries.map((e) => ArchiveEntrySchema.parse(e))
    expect(entries.length).toBeGreaterThanOrEqual(1)
    const pilot = entries.find((e) => e.id === 'museum:archive_tide_goby')
    expect(pilot).toBeDefined()
    expect(pilot!.reward.bells).toBeGreaterThan(0)

    const species = expeditionSpecies.entries.find((s) => s.id === pilot!.speciesId)
    expect(species).toBeDefined()
    expect(species!.place).toContain('expeditions:caves')

    for (const e of entries)
      expect(
        expeditionSpecies.entries.some((s) => s.id === e.speciesId),
        e.id,
      ).toBe(true)
    // the showcase holds the newest entries opened; the whole archive is read at the desk
    const plan = parseHall(layoutFile.entries.find((e) => e.id === 'museum:hall')!.rows)
    expect(plan.slots.archive.length).toBeGreaterThanOrEqual(1)
  })

  it('validates find -> donate -> display -> unlock -> claim, duplicate donation, old save, and reload without duplicate rewards', () => {
    const entries = archiveFile.entries.map((e) => ArchiveEntrySchema.parse(e))
    const pilot = entries[0]!

    // 1. Old island save without an archive slot opens cleanly with existing donations intact
    const oldDonated = new Map<string, number>([['collection:crucian', 1]])
    let archive = loadArchive(undefined)
    expect(archive).toEqual(freshArchive())
    expect(reconcileArchive(archive, entries, oldDonated)).toEqual([])
    expect(pilot.id in archive.unlocked).toBe(false)

    // 2. Reload before unlock keeps archive locked and reward unclaimable
    archive = loadArchive(JSON.parse(JSON.stringify(archive)))
    expect(claimArchiveReward(archive, entries, pilot.id, 2)).toEqual({ claimed: false, bells: 0 })

    // 3. Player finds 2 copies of the expedition specimen (inventory count = 2)
    let inventoryCount = 2
    let bells = 0
    const donate = (speciesId: string, day: number) => {
      if (oldDonated.has(speciesId) || inventoryCount < 1) return { ok: false, unlocked: [] as typeof entries }
      inventoryCount -= 1
      oldDonated.set(speciesId, day)
      const unlocked = unlockForSpecies(archive, entries, speciesId, day)
      return { ok: true, unlocked }
    }

    // First donation consumes 1 copy, records donation day, displays on archive slot, and unlocks archive
    const first = donate(pilot.speciesId, 3)
    expect(first.ok).toBe(true)
    expect(inventoryCount).toBe(1)
    expect(oldDonated.get(pilot.speciesId)).toBe(3)
    expect(first.unlocked.map((e) => e.id)).toEqual([pilot.id])
    expect(archive.unlocked[pilot.id]).toBe(3)
    expect(pilot.id in archive.claimed).toBe(false)

    // 4. Duplicate donation with a second copy is rejected (inventory untouched, no second unlock/reward)
    const dup = donate(pilot.speciesId, 4)
    expect(dup.ok).toBe(false)
    expect(inventoryCount).toBe(1)
    expect(oldDonated.get(pilot.speciesId)).toBe(3)
    expect(unlockForSpecies(archive, entries, pilot.speciesId, 4)).toEqual([])

    // 5. Reload after unlock (before claim) preserves donation + unlock and keeps reward claimable once
    const savedBeforeClaim = JSON.stringify({ donated: Object.fromEntries(oldDonated), archive })
    const parsedBeforeClaim = JSON.parse(savedBeforeClaim) as { donated: Record<string, number>; archive: unknown }
    const reloadedDonated = new Map<string, number>(Object.entries(parsedBeforeClaim.donated))
    archive = loadArchive(parsedBeforeClaim.archive)
    reconcileArchive(archive, entries, reloadedDonated)
    expect(reloadedDonated.get(pilot.speciesId)).toBe(3)
    expect(archive.unlocked[pilot.id]).toBe(3)

    // Claim grants reward once
    const claim1 = claimArchiveReward(archive, entries, pilot.id, 5)
    expect(claim1).toEqual({ claimed: true, bells: pilot.reward.bells })
    bells += claim1.bells
    expect(bells).toBe(pilot.reward.bells)

    // Repeated claim grants nothing
    const claim2 = claimArchiveReward(archive, entries, pilot.id, 5)
    expect(claim2).toEqual({ claimed: false, bells: 0 })
    expect(bells).toBe(pilot.reward.bells)

    // 6. Reload after claim preserves display, unlock, and claimed state without granting reward again
    const savedAfterClaim = JSON.stringify({ donated: Object.fromEntries(reloadedDonated), archive })
    const parsedAfterClaim = JSON.parse(savedAfterClaim) as { donated: Record<string, number>; archive: unknown }
    const reloadedDonated2 = new Map<string, number>(Object.entries(parsedAfterClaim.donated))
    archive = loadArchive(parsedAfterClaim.archive)
    reconcileArchive(archive, entries, reloadedDonated2)
    expect(reloadedDonated2.get(pilot.speciesId)).toBe(3)
    expect(archive.unlocked[pilot.id]).toBe(3)
    expect(archive.claimed[pilot.id]).toBe(5)
    expect(claimArchiveReward(archive, entries, pilot.id, 6)).toEqual({ claimed: false, bells: 0 })
    expect(bells).toBe(pilot.reward.bells)
  })
})

/** Cells one can walk to from where one appears. */
function reach(plan: ReturnType<typeof parseHall>): Set<string> {
  const todo = [{ x: Math.floor(plan.spawn.x), z: Math.floor(plan.spawn.z) }]
  const seen = new Set([`${todo[0]!.x},${todo[0]!.z}`])
  for (let c = todo.pop(); c; c = todo.pop())
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const n = { x: c.x + dx, z: c.z + dz }
      const key = `${n.x},${n.z}`
      if (n.x < 0 || n.z < 0 || n.x >= plan.width || n.z >= plan.depth || seen.has(key) || plan.blocked.has(key)) continue
      seen.add(key)
      todo.push(n)
    }
  return seen
}

describe('museum halls and 12 thematic exhibits (HEY-29)', async () => {
  const { claimExhibitReward, donatedForExhibit, EXTRA_HALLS, freshExhibitState, isExhibitComplete, loadExhibitState, ThematicExhibitSchema } =
    await import('../../../src/plugins/museum/exhibits')

  const layoutFile = JSON5.parse(readFileSync(new URL('../../../content/museum/museum.layouts.json5', import.meta.url), 'utf8')) as {
    entries: Array<{ id: string; rows: string[] }>
  }
  const exhibitsFile = JSON5.parse(readFileSync(new URL('../../../content/museum/museum.exhibits.json5', import.meta.url), 'utf8')) as {
    entries: unknown[]
  }
  const allSpecies = [
    ...(
      JSON5.parse(readFileSync(new URL('../../../content/collection/collection.species.json5', import.meta.url), 'utf8')) as {
        entries: Array<{ id: string; rarity?: number }>
      }
    ).entries,
    ...(
      JSON5.parse(readFileSync(new URL('../../../content/expeditions/collection.species.json5', import.meta.url), 'utf8')) as {
        entries: Array<{ id: string; rarity?: number }>
      }
    ).entries,
    ...(
      JSON5.parse(readFileSync(new URL('../../../content/minerals/collection.species.json5', import.meta.url), 'utf8')) as {
        entries: Array<{ id: string; rarity?: number }>
      }
    ).entries,
  ]
  const speciesById = new Map(allSpecies.map((s) => [s.id, s]))

  it('defines two reusable halls within MAX_ROOM_SIZE with walkable entrances/exits, 12 thematic exhibit slots and 3 of rarities', () => {
    expect(EXTRA_HALLS.length).toBe(2)
    const exhibits = exhibitsFile.entries.map((e) => ThematicExhibitSchema.parse(e))
    expect(exhibits.filter((e) => !e.rare).length).toBe(12)
    expect(exhibits.filter((e) => e.rare).length).toBe(3) // the islets' rarities (HEY-160)
    expect(new Set(exhibits.map((e) => e.id)).size).toBe(15)

    for (const hall of EXTRA_HALLS) {
      const def = layoutFile.entries.find((e) => e.id === hall.id)
      expect(def).toBeDefined()
      const plan = parseHall(def!.rows)
      expect(Math.max(plan.width, plan.depth)).toBeLessThanOrEqual(MAX_ROOM_SIZE)
      expect(plan.doors.length).toBeGreaterThanOrEqual(1)
      expect(plan.desks.length).toBeGreaterThanOrEqual(1)
      expect(plan.blocked.has(`${Math.floor(plan.spawn.x)},${Math.floor(plan.spawn.z)}`)).toBe(false)

      const hallExhibits = exhibits.filter((e) => e.hallId === hall.id)
      // 6 thematic exhibits per hall; the expedition hall adds 3 rarity showcases
      expect(hallExhibits.filter((e) => !e.rare).length).toBe(6)
      expect(hallExhibits.filter((e) => e.rare).length).toBe(hall.id === 'museum:hall_expeditions' ? 3 : 0)
      // a showcase per exhibit, a cell per species
      expect(plan.showcases.length).toBe(hallExhibits.length)
      for (const e of hallExhibits) expect(plan.showcases[e.slotIndex]?.length, e.id).toBe(e.speciesIds.length)
      // every showcase cell, pedestal and the desk can be walked up to from the door
      const seen = reach(plan)
      const beside = (c: { x: number; z: number }) =>
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx, dz]) => seen.has(`${c.x + dx!},${c.z + dz!}`))
      for (const c of [...plan.showcases.flat(), ...plan.slots.artifact, plan.desks[0]!]) expect(beside(c), `${hall.id} ${c.x},${c.z}`).toBe(true)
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
        expect(s).toBeDefined()
        if (!ex.rare) expect(s!.rarity ?? 1, `${ex.id} ${sid}`).toBeLessThanOrEqual(2)
        // ... and about most of the year: the hall's keepsake never waits for one season (HEY-161)
        const months = (s as { months?: number[] }).months?.length ?? 12
        if (!ex.rare) expect(months, `${ex.id} ${sid} months`).toBeGreaterThanOrEqual(6)
      }
      // Each gift goes on show beside the others; the last one completes the exhibit
      ex.speciesIds.forEach((sid, i) => {
        expect(isExhibitComplete(ex, (id) => donated.has(id))).toBe(false)
        expect(claimExhibitReward(state, exhibits, ex.id, (id) => donated.has(id), 10)).toEqual({ claimed: false, bells: 0 })
        donated.add(sid)
        expect(donatedForExhibit(ex, (id) => donated.has(id))).toEqual(ex.speciesIds.slice(0, i + 1))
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

describe('museum three research chains (HEY-37)', async () => {
  const { activeStepOf, claimResearchReward, freshResearchState, isChainComplete, loadResearchState, reconcileResearch, ResearchChainSchema } =
    await import('../../../src/plugins/museum/research')

  const researchFile = JSON5.parse(readFileSync(new URL('../../../content/museum/museum.research.json5', import.meta.url), 'utf8')) as {
    entries: unknown[]
  }

  it('defines 3 independent chains with 18 distinct quests and 12 distinct artifacts', () => {
    const chains = researchFile.entries.map((e) => ResearchChainSchema.parse(e))
    expect(chains.length).toBe(3)
    const questIds = chains.flatMap((c) => c.steps.map((s) => s.id))
    const artifactIds = chains.flatMap((c) => c.artifacts.map((a) => a.id))
    expect(questIds.length).toBe(18)
    expect(new Set(questIds).size).toBe(18)
    expect(artifactIds.length).toBe(12)
    expect(new Set(artifactIds).size).toBe(12)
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

    expect(claimResearchReward(state, chains, 'museum:q_tides_6', 3)).toEqual({ claimed: true, bells: 220 })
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
    expect(Object.keys(state.unlockedArtifacts).length).toBe(12)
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
    const layouts = JSON5.parse(readFileSync(new URL('../../../content/museum/museum.layouts.json5', import.meta.url), 'utf8')) as {
      entries: Array<{ id: string; rows: string[] }>
    }
    const pedestals = layouts.entries.reduce((n, l) => n + parseHall(l.rows).slots.artifact.length, 0)
    const models = chains.flatMap((c) => c.artifacts.map((a) => a.model))
    expect(pedestals).toBe(models.length)
    expect(new Set(models).size).toBe(12)
    for (const m of models) expect(museumModels.has(m), m).toBe(true)
  })
})

const museumModels = new Set(
  (JSON5.parse(readFileSync(new URL('../../../content/museum/models.json5', import.meta.url), 'utf8')) as Array<{ id: string }>).map((m) => m.id),
)

describe('museum keepsakes', async () => {
  const { KeepsakeSchema, claimKeepsake, loadKeepsakes } = await import('../../../src/plugins/museum/keepsakes')
  const read = <T>(file: string) =>
    (JSON5.parse(readFileSync(new URL(`../../../content/museum/${file}.json5`, import.meta.url), 'utf8')) as { entries: T[] }).entries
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
