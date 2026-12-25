/** A museum hall as content writes it (`museum:layouts`): its plan, its surfaces, its light and dressing. */
import { z, type RegistryEntry, type Services } from '@sdk'

type Spec = Parameters<Services['rooms:kit']['build']>[0]

const Surface = z.object({ material: z.string(), color: z.string() })

export interface LayoutDef extends RegistryEntry {
  rows: string[]
  look: z.infer<typeof LayoutSchema>['look']
  /** Floor block per layout character ('.' = default). */
  floors: Record<string, string>
  blocks: { wall: string; wainscot: string; glass: string; pedestal: string; desk: string }
  props: { tank: string; terrarium: string; placard: string; plant: string; lamp: string; bell: string }
  /** What the rooms kit takes for this hall as it is: its light after dark, its own air, its dressing, more wall lamps (cells of `rows`). */
  room: { night?: Spec['night']; mood?: Spec['mood']; dressing?: Spec['dressing']; lamps?: Array<[number, number]> }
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
