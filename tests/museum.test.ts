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
