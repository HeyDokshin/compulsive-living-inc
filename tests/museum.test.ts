import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { floorBlock, parseHall } from '../src/plugins/museum/layout'
import { Interiors, MAX_ROOM_SIZE } from '../src/engine/world/Interiors'

describe('museum hall plan', () => {
  const file = JSON5.parse(readFileSync(new URL('../content/museum/museum.layouts.json5', import.meta.url), 'utf8')) as {
    entries: Array<{ id: string; rows: string[] }>
  }
  const hall = file.entries.find((e) => e.id === 'museum:hall')!
  const species = JSON5.parse(readFileSync(new URL('../content/collection/collection.species.json5', import.meta.url), 'utf8')) as {
    entries: Array<{ kind: string }>
  }
  const count = (kind: string) => species.entries.filter((s) => s.kind === kind).length

  it('has a slot for every species, and fits in a room', () => {
    const plan = parseHall(hall.rows)
    expect(plan.width).toBe(24)
    expect(plan.depth).toBe(22)
    expect(Math.max(plan.width, plan.depth)).toBeLessThanOrEqual(MAX_ROOM_SIZE)
    expect(plan.slots.fish.length).toBeGreaterThanOrEqual(count('fish'))
    expect(plan.slots.bug.length).toBeGreaterThanOrEqual(count('bug'))
    const minerals = JSON5.parse(readFileSync(new URL('../content/minerals/collection.species.json5', import.meta.url), 'utf8')) as { entries: unknown[] }
    expect(plan.slots.mineral.length).toBeGreaterThanOrEqual(minerals.entries.length)
    expect(plan.slots.fossil.length).toBeGreaterThanOrEqual(count('fossil'))
  })

  it('finds the entrance, doors, desk and blocked cells', () => {
    const plan = parseHall(hall.rows)
    expect(plan.spawn).toEqual({ x: 12, z: 20.5 })
    expect(plan.doors).toEqual([
      { x: 11, z: 21 },
      { x: 12, z: 21 },
    ])
    expect(plan.desks.length).toBe(4)
    expect(plan.curator).toEqual({ x: 12, z: 1.5 }) // behind the desk
    expect(plan.blocked.has('1,2')).toBe(true) // a fish tank
    expect(plan.blocked.has('11,20')).toBe(false) // where you appear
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

describe('museum living memory archive pilot (HEY-21)', async () => {
  const { ArchiveEntrySchema, claimArchiveReward, freshArchive, loadArchive, reconcileArchive, unlockForSpecies } =
    await import('../src/plugins/museum/archive')

  const layoutFile = JSON5.parse(readFileSync(new URL('../content/museum/museum.layouts.json5', import.meta.url), 'utf8')) as {
    entries: Array<{ id: string; rows: string[] }>
  }
  const archiveFile = JSON5.parse(readFileSync(new URL('../content/museum/museum.archive.json5', import.meta.url), 'utf8')) as {
    entries: unknown[]
  }
  const expeditionSpecies = JSON5.parse(readFileSync(new URL('../content/expeditions/collection.species.json5', import.meta.url), 'utf8')) as {
    entries: Array<{ id: string; kind: string; place: string[] }>
  }

  it('links the pilot archive entry to an existing expedition specimen and has an archive display slot', () => {
    const entries = archiveFile.entries.map((e) => ArchiveEntrySchema.parse(e))
    expect(entries.length).toBeGreaterThanOrEqual(1)
    const pilot = entries.find((e) => e.id === 'museum:archive_tide_goby')
    expect(pilot).toBeDefined()
    expect(pilot!.reward.bells).toBeGreaterThan(0)

    const species = expeditionSpecies.entries.find((s) => s.id === pilot!.speciesId)
    expect(species).toBeDefined()
    expect(species!.place).toContain('expeditions:caves')

    const plan = parseHall(layoutFile.entries.find((e) => e.id === 'museum:hall')!.rows)
    expect(plan.slots.archive.length).toBeGreaterThanOrEqual(entries.length)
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

describe('museum halls and 12 thematic exhibits (HEY-29)', async () => {
  const { claimExhibitReward, displayedSpecies, EXTRA_HALLS, freshExhibitState, isExhibitComplete, loadExhibitState, ThematicExhibitSchema } =
    await import('../src/plugins/museum/exhibits')

  const layoutFile = JSON5.parse(readFileSync(new URL('../content/museum/museum.layouts.json5', import.meta.url), 'utf8')) as {
    entries: Array<{ id: string; rows: string[] }>
  }
  const exhibitsFile = JSON5.parse(readFileSync(new URL('../content/museum/museum.exhibits.json5', import.meta.url), 'utf8')) as {
    entries: unknown[]
  }
  const allSpecies = [
    ...(
      JSON5.parse(readFileSync(new URL('../content/collection/collection.species.json5', import.meta.url), 'utf8')) as {
        entries: Array<{ id: string; rarity?: number }>
      }
    ).entries,
    ...(
      JSON5.parse(readFileSync(new URL('../content/expeditions/collection.species.json5', import.meta.url), 'utf8')) as {
        entries: Array<{ id: string; rarity?: number }>
      }
    ).entries,
    ...(
      JSON5.parse(readFileSync(new URL('../content/minerals/collection.species.json5', import.meta.url), 'utf8')) as {
        entries: Array<{ id: string; rarity?: number }>
      }
    ).entries,
  ]
  const speciesById = new Map(allSpecies.map((s) => [s.id, s]))

  it('defines two reusable halls within MAX_ROOM_SIZE with walkable entrances/exits and 12 thematic exhibit slots', () => {
    expect(EXTRA_HALLS.length).toBe(2)
    const exhibits = exhibitsFile.entries.map((e) => ThematicExhibitSchema.parse(e))
    expect(exhibits.length).toBe(12)
    expect(new Set(exhibits.map((e) => e.id)).size).toBe(12)

    for (const hall of EXTRA_HALLS) {
      const def = layoutFile.entries.find((e) => e.id === hall.id)
      expect(def).toBeDefined()
      const plan = parseHall(def!.rows)
      expect(Math.max(plan.width, plan.depth)).toBeLessThanOrEqual(MAX_ROOM_SIZE)
      expect(plan.doors.length).toBeGreaterThanOrEqual(1)
      expect(plan.desks.length).toBeGreaterThanOrEqual(1)
      expect(plan.blocked.has(`${Math.floor(plan.spawn.x)},${Math.floor(plan.spawn.z)}`)).toBe(false)

      const hallExhibits = exhibits.filter((e) => e.hallId === hall.id)
      expect(hallExhibits.length).toBe(6)
      expect(plan.slots.archive.length).toBeGreaterThanOrEqual(hallExhibits.length)
      expect(new Set(hallExhibits.map((e) => e.slotIndex)).size).toBe(hallExhibits.length)
    }
  })

  it('ensures every exhibit can be completed with common reproducible species (rarity <= 2) and claims rewards once', () => {
    const exhibits = exhibitsFile.entries.map((e) => ThematicExhibitSchema.parse(e))
    const donated = new Set<string>()
    const state = freshExhibitState()

    for (const ex of exhibits) {
      // Every species in the exhibit exists and is common (rarity <= 2)
      for (const sid of ex.speciesIds) {
        const s = speciesById.get(sid)
        expect(s).toBeDefined()
        expect(s!.rarity ?? 1).toBeLessThanOrEqual(2)
      }
      expect(isExhibitComplete(ex, (id) => donated.has(id))).toBe(false)
      expect(displayedSpecies(ex, (id) => donated.has(id))).toBeNull()

      // Donate the first common species: exhibit displays & becomes claimable
      donated.add(ex.speciesIds[0]!)
      expect(displayedSpecies(ex, (id) => donated.has(id))).toBe(ex.speciesIds[0])
      expect(isExhibitComplete(ex, (id) => donated.has(id))).toBe(true)

      const c1 = claimExhibitReward(state, exhibits, ex.id, (id) => donated.has(id), 10)
      expect(c1).toEqual({ claimed: true, bells: ex.reward.bells })
      expect(claimExhibitReward(state, exhibits, ex.id, (id) => donated.has(id), 10)).toEqual({ claimed: false, bells: 0 })
    }

    // Reloading state preserves claimed rewards and prevents duplicate payouts
    const reloaded = loadExhibitState(JSON.parse(JSON.stringify(state)))
    expect(claimExhibitReward(reloaded, exhibits, exhibits[0]!.id, (id) => donated.has(id), 11)).toEqual({ claimed: false, bells: 0 })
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
  const { activeStepOf, claimResearchReward, freshResearchState, isChainComplete, loadResearchState, recordResearchEvent, ResearchChainSchema } =
    await import('../src/plugins/museum/research')

  const researchFile = JSON5.parse(readFileSync(new URL('../content/museum/museum.research.json5', import.meta.url), 'utf8')) as {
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

  it('plays Chain 1 end-to-end with mid-chain reload, replay protection, and independent Chain 2 / Chain 3 completion', () => {
    const chains = researchFile.entries.map((e) => ResearchChainSchema.parse(e))
    const [c1, c2, c3] = chains as [(typeof chains)[0], (typeof chains)[0], (typeof chains)[0]]

    // Old save loads cleanly
    let state = loadResearchState(undefined)
    expect(state).toEqual(freshResearchState())
    expect(activeStepOf(state, c1)?.id).toBe('museum:q_tides_1')

    // Advance Chain 1 steps 1..3
    recordResearchEvent(state, chains, 'museum:donated', ['collection:crucian', 'fish'], 1)
    recordResearchEvent(state, chains, 'expeditions:arrived', ['expeditions:caves'], 1)
    recordResearchEvent(state, chains, 'expeditions:note', ['expeditions:n_caves1'], 1)
    expect('museum:art_tides_1' in state.unlockedArtifacts).toBe(true)
    expect(activeStepOf(state, c1)?.id).toBe('museum:q_tides_4')

    // Reload mid-chain
    state = loadResearchState(JSON.parse(JSON.stringify(state)))
    expect(activeStepOf(state, c1)?.id).toBe('museum:q_tides_4')
    expect('museum:art_tides_1' in state.unlockedArtifacts).toBe(true)

    // Complete Chain 1 steps 4..6
    recordResearchEvent(state, chains, 'museum:donated', ['expeditions:tide_goby', 'fish'], 2)
    recordResearchEvent(state, chains, 'expeditions:finished', ['expeditions:caves'], 2)
    recordResearchEvent(state, chains, 'museum:donated', ['collection:perch', 'fish'], 2)
    expect(isChainComplete(state, c1)).toBe(true)
    expect(c1.artifacts.every((a) => a.id in state.unlockedArtifacts)).toBe(true)

    // Claim final step reward once; reload & replay completion event grants no second reward
    const r1 = claimResearchReward(state, chains, 'museum:q_tides_6', 3)
    expect(r1).toEqual({ claimed: true, bells: 220 })
    state = loadResearchState(JSON.parse(JSON.stringify(state)))
    const replay = recordResearchEvent(state, chains, 'museum:donated', ['collection:roach', 'fish'], 4)
    expect(replay.completedSteps).toEqual([])
    expect(claimResearchReward(state, chains, 'museum:q_tides_6', 4)).toEqual({ claimed: false, bells: 0 })

    // Chain 2 and Chain 3 are still completely independent and uncompleted
    expect(isChainComplete(state, c2)).toBe(false)
    expect(isChainComplete(state, c3)).toBe(false)

    // Complete Chain 3 independently (without touching Chain 2)
    recordResearchEvent(state, chains, 'museum:donated', ['collection:ammonite', 'fossil'], 5)
    recordResearchEvent(state, chains, 'expeditions:arrived', ['expeditions:cape'], 5)
    recordResearchEvent(state, chains, 'expeditions:note', ['expeditions:n_cape1'], 5)
    recordResearchEvent(state, chains, 'museum:donated', ['minerals:agate', 'mineral'], 5)
    recordResearchEvent(state, chains, 'expeditions:finished', ['expeditions:cape'], 5)
    recordResearchEvent(state, chains, 'museum:donated', ['collection:trilobite', 'fossil'], 5)
    expect(isChainComplete(state, c3)).toBe(true)
    expect(isChainComplete(state, c2)).toBe(false)

    // Complete Chain 2 independently
    recordResearchEvent(state, chains, 'museum:donated', ['collection:ladybug', 'bug'], 6)
    recordResearchEvent(state, chains, 'expeditions:arrived', ['expeditions:spring'], 6)
    recordResearchEvent(state, chains, 'expeditions:note', ['expeditions:n_spring1'], 6)
    recordResearchEvent(state, chains, 'museum:donated', ['collection:bumblebee', 'bug'], 6)
    recordResearchEvent(state, chains, 'expeditions:finished', ['expeditions:spring'], 6)
    recordResearchEvent(state, chains, 'museum:donated', ['collection:moth', 'bug'], 6)
    expect(isChainComplete(state, c2)).toBe(true)
    expect(Object.keys(state.unlockedArtifacts).length).toBe(12)
  })
})
