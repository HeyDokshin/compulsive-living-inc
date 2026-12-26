/** A museum hall as content writes it (`museum:layouts`): its plan, its surfaces, its light and dressing. */
import { z, type RegistryEntry, type Services } from '@sdk'
import type { CaseDef } from './layout'

type Spec = Parameters<Services['rooms:kit']['build']>[0]

const Surface = z.object({ material: z.string(), color: z.string() })

export interface LayoutDef extends RegistryEntry {
  rows: string[]
  /** What the characters of `rows` show, besides the usual ones; those that are the back of another's case; doors to other halls. */
  cases: Record<string, CaseDef>
  behind: Record<string, string>
  doors: Record<string, string>
  look: z.infer<typeof LayoutSchema>['look']
  /** Floor block per layout character ('.' = default). */
  floors: Record<string, string>
  blocks: { wall: string; pedestal: string; desk: string }
  props: { plaque: string; plant: string; lamp: string; bench: string; desk: Array<{ model: string; at: [number, number, number] }> }
  /** What the rooms kit takes for this hall as it is: its light after dark, its own air, its dressing, more wall lamps (cells of `rows`). */
  room: { night?: Spec['night']; mood?: Spec['mood']; dressing?: Spec['dressing']; lamps?: Array<[number, number]> }
  curator: string
  seat: { model: string; high: number }
}

export const LayoutSchema = z.looseObject({
  id: z.string(),
  tags: z.array(z.string()).optional(),
  rows: z.array(z.string()).min(3),
  cases: z
    .record(
      z.string().length(1),
      z.object({ holds: z.enum(['fish', 'bug', 'fossil', 'mineral', 'archive', 'artifact']), places: z.array(z.string()).optional(), stand: z.string() }),
    )
    .default({}),
  behind: z.record(z.string().length(1), z.string().length(1)).default({}),
  doors: z.record(z.string().length(1), z.string()).default({}),
  floors: z.record(z.string(), z.string()).default({
    '.': 'museum:parquet',
    a: 'museum:carpet_fish',
    b: 'museum:carpet_bugs',
    c: 'museum:carpet_fossils',
    d: 'museum:carpet_fossils',
    e: 'museum:carpet_fish',
    r: 'museum:carpet_fossils',
    D: 'museum:mat',
  }),
  blocks: z
    .object({
      wall: z.string().default('museum:wall'),
      pedestal: z.string().default('museum:pedestal'),
      desk: z.string().default('museum:desk'),
    })
    .prefault({}),
  props: z
    .object({
      plaque: z.string().default('museum:plaque'),
      plant: z.string().default('museum:plant'),
      lamp: z.string().default('museum:lamp'),
      bench: z.string().default('museum:bench'),
      /** On the desk: along it from its left end, up from its top, out from its middle (blocks). */
      desk: z.array(z.object({ model: z.string(), at: z.tuple([z.number(), z.number(), z.number()]) })).default([]),
    })
    .prefault({}),
  /** Rig of the curator standing at the C cells. */
  curator: z.string().default('museum:curator'),
  /** What she sits on behind the desk, and how high its seat is (blocks). */
  seat: z.object({ model: z.string(), high: z.number().min(0).max(2) }).default({ model: 'museum:stool', high: 0.79 }),
  /** What the hall looks like (rooms kit surfaces); floors per layout character ('.' = default). */
  room: z
    .object({
      night: z.object({ ambient: z.number().min(0), warm: z.number().min(0).max(1) }).optional(),
      mood: z
        .object({ color: z.string(), tint: z.number().min(0).max(1), ambient: z.number().min(0).optional(), sun: z.number().min(0).optional() })
        .optional(),
      dressing: z
        .object({
          set: z.union([z.string(), z.array(z.string())]),
          level: z.number().int().optional(),
          pools: z.array(z.tuple([z.number(), z.number(), z.number(), z.number()])).optional(),
          tops: z.array(z.tuple([z.number(), z.number(), z.number(), z.number(), z.number()])).optional(),
        })
        .optional(),
      lamps: z.array(z.tuple([z.number().int(), z.number().int()])).optional(),
    })
    .prefault({}),
  look: z
    .object({
      wall: Surface.default({ material: 'museum:damask', color: '#e6eddc' }),
      wainscot: Surface.extend({ height: z.number().min(0.1).max(3) }).default({ material: 'museum:panel', color: '#b98258', height: 1.25 }),
      trim: Surface.default({ material: 'museum:marble', color: '#f6f2ea' }),
      door: Surface.default({ material: 'core:wood', color: '#c58e5e' }),
      curtain: Surface.default({ material: 'museum:carpet', color: '#d47a86' }),
      mat: Surface.default({ material: 'museum:carpet', color: '#d08a66' }),
      /** The stripe round the carpets (the floors besides '.'). */
      edging: Surface.default({ material: 'museum:carpet', color: '#f0dcae' }),
      desk: Surface.default({ material: 'museum:panel', color: '#b98258' }),
      deskTop: Surface.default({ material: 'core:wood', color: '#e2b47e' }),
      floors: z.record(z.string(), Surface).default({
        '.': { material: 'museum:parquet', color: '#d9a46c' },
        a: { material: 'museum:carpet', color: '#7fb4d6' },
        b: { material: 'museum:carpet', color: '#a3c97e' },
        c: { material: 'museum:carpet', color: '#e3bd7c' },
        d: { material: 'museum:carpet', color: '#c99bb8' },
        e: { material: 'museum:carpet', color: '#6fbdb0' },
        r: { material: 'museum:carpet', color: '#c9705f' },
      }),
    })
    .prefault({}),
})
