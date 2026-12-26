/** Who has a place at each cell of a hall's cases, and which of them are there (`places.ts` seats them). */
import type { Services } from '@sdk'
import type { ArchiveEntryDef } from './archive'
import type { Item } from './exhibition'
import type { ThematicExhibitDef } from './exhibits'
import { SLOT_KINDS, type HallPlan } from './layout'
import { seat } from './places'
import type { ResearchArtifactDef } from './research'

export type SpeciesDef = NonNullable<ReturnType<Services['collection:catalog']['get']>>

/** An artifact's pedestal: whose it is, and whether the research has got to it. */
export interface ShownArtifact {
  def: ResearchArtifactDef
  chain: string
  found: boolean
}

/** What is on display in a cell. */
export interface Shown {
  /** Whose place it is, and whether they are here. */
  species?: SpeciesDef
  here: boolean
  archive?: ArchiveEntryDef
  thematic?: ThematicExhibitDef
  artifact?: ShownArtifact
}

export interface OnShowOptions {
  donated: (id: string) => boolean
  /** The archive entries on show, one per archive cell: the ones opened, newest first. */
  archiveShown: () => readonly ArchiveEntryDef[]
  thematicExhibits: (hallId: string) => ThematicExhibitDef[]
  /** Every chain's artifacts in order: they fill the `A` pedestals. */
  artifacts: () => ShownArtifact[]
}

const NOBODY: readonly Shown[] = []

export function onShow(catalog: () => Services['collection:catalog'], elsewhere: () => readonly string[], opts: OnShowOptions) {
  /** By case, by cell: worked out as the hall is built, not as the cursor moves over it. */
  let shown = new Map<string, readonly (readonly Shown[])[]>()
  const seatAll = (plan: HallPlan, hallId: string) => {
    shown = new Map()
    const bare = (tag: string) => tag.replace(/^#/, '')
    const away = elsewhere().map(bare)
    const of = Object.keys(plan.cases)
    const shelves = of.map((c) => ({ def: plan.cases[c]!, cells: plan.slots[c]!.length }))
    for (const kind of SLOT_KINDS) {
      if (!shelves.some((s) => s.def.holds === kind && s.cells)) continue
      const here = catalog()
        .all(kind)
        .filter((s) => !s.tags?.some((tag) => away.includes(bare(tag))))
      seat(kind, here, shelves).forEach((cells, i) => {
        if (plan.cases[of[i]!]!.holds === kind)
          shown.set(
            of[i]!,
            cells.map((list) => list.map((species) => ({ species, here: opts.donated(species.id) }))),
          )
      })
    }
    for (const c of of) {
      const { holds } = plan.cases[c]!
      const cells = plan.slots[c]!
      if (holds === 'artifact') {
        const all = opts.artifacts()
        shown.set(
          c,
          cells.map((_, i) => (all[i] ? [{ artifact: all[i], here: all[i].found }] : NOBODY)),
        )
      }
      if (holds !== 'archive') continue
      const themes = opts.thematicExhibits(hallId)
      if (!themes.length) {
        const entries = opts.archiveShown()
        shown.set(
          c,
          cells.map((_, i) => (entries[i] ? [{ archive: entries[i], species: catalog().get(entries[i].speciesId), here: true }] : NOBODY)),
        )
        continue
      }
      const list: Array<readonly Shown[]> = cells.map(() => NOBODY)
      for (const thematic of themes)
        plan.showcases[thematic.slotIndex]?.forEach((cell, i) => {
          const id = thematic.speciesIds[i]
          list[cells.findIndex((c) => c.x === cell.x && c.z === cell.z)] = [
            { thematic, species: id ? catalog().get(id) : undefined, here: !!id && opts.donated(id) },
          ]
        })
      shown.set(c, list)
    }
  }
  return {
    seat: seatAll,
    at: (of: string, cell: number): readonly Shown[] => shown.get(of)?.[cell] ?? NOBODY,
  }
}

/** As the cases show them. */
export function itemsOf(list: readonly Shown[]): Item[] {
  return list.flatMap(({ species: s, artifact, here }): Item[] => {
    if (artifact) return [{ model: artifact.def.model, kind: 'artifact', size: 3, flutters: false, here }]
    if (!s) return []
    return [{ model: s.model, kind: s.kind as Item['kind'], size: s.size ?? 3, flutters: s.flap === 'flutter', here }]
  })
}
