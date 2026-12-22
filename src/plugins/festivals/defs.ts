/** A festival story's data shapes, the saved state and the service (shared by the plugin, its journal and its activities). */
import { z, type RegistryEntry } from '@sdk'
import type { ArcState, Part, StepDef, Tracked } from './arc'

export interface Reward {
  items?: Array<{ item: string; count: number }>
  bells?: number
  recipes?: string[]
}
export interface Letter {
  from: string
  text: string
  gift?: { item: string; count: number }
}
export interface PartDef {
  title: string
  /** The guest's first words while this part is played (a text key). */
  greet?: string
  /** Played when the part's story steps are done. */
  scene?: string
  /** Comes the morning after the part is done. */
  letter?: Letter
  reward?: Reward
}
/** A festival's story: text fields are text keys. */
export interface ArcDef extends RegistryEntry {
  /** The calendar event (`events:calendar`) it is the story of. */
  event: string
  name: string
  /** Played once a year, when the guest is first talked to. */
  intro?: string
  parts: Record<Part, PartDef>
  /** Hours its activities are out, from… to (may wrap over midnight); the config's evening if not given. */
  hours?: [number, number]
  /** What the museum's keeper says of playing it from memory. */
  memoryNote: string
}
export interface FestStepDef extends RegistryEntry, StepDef {
  title: string
  /** From memory the step may be worded its own way (`title`); `note` is what the museum's keeper reads out when it is done there. */
  memory?: Tracked & { title?: string; note?: string }
  scene?: string
  /** An activity's own reward (a story step's reward is its part's). */
  reward?: Reward
}

const Palette = z.record(z.string(), z.string())
/** What an activity's things set out around the island look like (the `params` of a `light` step). Texts are keys. */
export const SetOutLook = z.object({
  model: z.string(),
  /** Its model once done (the same one if not given), and the colours it has until then. */
  done: z.string().optional(),
  dim: Palette.optional(),
  name: z.string(),
  label: z.string(),
  /** Blocks per voxel (the config's if not given); done ones twinkle unless told not to. */
  scale: z.number().min(0.01).max(0.5).optional(),
  twinkle: z.boolean().optional(),
})
export type SetOutLook = z.infer<typeof SetOutLook>
/** What an activity's things adrift look like (the `params` of a `catch` step). */
export const DriftLook = z.object({
  model: z.string(),
  palette: Palette.optional(),
  name: z.string(),
  label: z.string(),
  scale: z.number().min(0.005).max(0.3).optional(),
})
export type DriftLook = z.infer<typeof DriftLook>

export type ArcStatus = 'never' | 'live' | 'memory' | 'missed' | 'finished'

/** What other plugins may ask of the festival stories. */
export interface FestivalArcs {
  /** Every festival with a story: the year of its current or latest holding and how that one stands. */
  list(): Array<{ id: string; name: string; year: number; state: ArcStatus }>
  /** The festival being played, its story step (null: only the aftermath's morning is awaited… or activities) and the activities open now. */
  active(): { arc: string; step: FestStepDef | null; activities: FestStepDef[] } | null
  /** Play a missed festival from memory (false: it is on, being played or finished). */
  remember(arc: string): boolean
  progress(step: string): number
  /** Something that counts happened (`light`, `catch`, `visit`…): the steps tracking it move on. */
  track(track: string, by?: number, match?: (params: Record<string, unknown>) => boolean): void
  /** What the story step of `arc` asks to be handed over now (null: nothing). `what` is a name to show. */
  wanted(arc: string): { what: string; left: number; have: number } | null
  /** Hand it over from the pockets; how many were taken. */
  deliver(arc: string): number
}

/** A step's words: its own for a festival played from memory, if it has them. */
export const titleKey = (step: FestStepDef, s: Pick<ArcState, 'mode'>) => (s.mode === 'memory' && step.memory?.title) || step.title

export interface Saved {
  arcs: Record<string, ArcState>
}

const RewardSchema = z.object({
  items: z.array(z.object({ item: z.string(), count: z.number().int().min(1) })).optional(),
  bells: z.number().int().min(0).optional(),
  recipes: z.array(z.string()).optional(),
})
const PartSchema = z.object({
  title: z.string(),
  greet: z.string().optional(),
  scene: z.string().optional(),
  letter: z.object({ from: z.string(), text: z.string(), gift: z.object({ item: z.string(), count: z.number().int().min(1) }).optional() }).optional(),
  reward: RewardSchema.optional(),
})
export const ArcSchema = z.looseObject({
  id: z.string(),
  event: z.string(),
  name: z.string(),
  intro: z.string().optional(),
  parts: z.object({ prep: PartSchema, evening: PartSchema, after: PartSchema }),
  hours: z.tuple([z.number().min(0).max(24), z.number().min(0).max(24)]).optional(),
  memoryNote: z.string(),
})
const TrackedSchema = {
  // the festival's own `deliver`, `guest`, `light`, `catch`, `morning`; or any deed: `craft`, `cook`, `visit`, `talk`,
  // `collect` (what is caught for the collection), a mod's `mymod:dance`
  track: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
  count: z.number().int().min(1).default(1),
}
export const StepSchema = z
  .looseObject({
    id: z.string(),
    arc: z.string(),
    part: z.enum(['prep', 'evening', 'after']),
    order: z.number(),
    title: z.string(),
    ...TrackedSchema,
    optional: z.boolean().optional(),
    memory: z.object({ ...TrackedSchema, title: z.string().optional(), note: z.string().optional() }).optional(),
    scene: z.string().optional(),
    reward: RewardSchema.optional(),
  })
  // an activity that puts things into the world says what they look like
  .superRefine((step, ctx) => {
    const look = step.track === 'light' ? SetOutLook : step.track === 'catch' ? DriftLook : null
    const bad = look?.safeParse(step.params ?? {}).error
    if (bad)
      ctx.addIssue({
        code: 'custom',
        path: ['params'],
        message: `the look of a "${step.track}" step: ${bad.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`,
      })
  })
