import { z, UI_PATTERNS, Dye, FinishSchema, qualities, type Finish } from '@sdk'
import { MOST_TEMPO } from '@shared/idle'
const id = z.string().min(1)
export const tradeSchema = z
  .object({
    id,
    accent: Dye,
    name: id,
    speaker: id,
    mentor: id,
    /** What the mentor does at the work end of the aisle, and the tool (a rig with a `work` part) it is done on. */
    craft: z.enum(['throw', 'weave', 'plait']),
    tool: id,
    /** What the mentor does more or less than others with nothing to do. */
    habits: z.object({ tempo: z.number().min(0).max(MOST_TEMPO).optional(), moves: z.record(z.string(), z.number().min(0)).optional() }).optional(),
    /** What gives the room its own outline: big pieces on the floor by the back wall. `x`, `z` — where the
     * middle stands (cells of the room), `turn` — degrees, `cells` — the cells nobody walks through. */
    scene: z
      .array(
        z.object({
          model: id,
          x: z.number().min(1).max(15),
          z: z.number().min(1).max(15),
          turn: z.number().optional(),
          cells: z.array(z.tuple([z.number().int().min(1).max(14), z.number().int().min(1).max(14)])).min(1),
        }),
      )
      .default([]),
    benches: z
      .array(z.tuple([z.number().int().min(1).max(14), z.number().int().min(1).max(14)]))
      .min(1)
      .max(8),
    lessons: z.array(z.object({ after: z.number().int().min(0), until: z.number().int().min(1).max(10), line: id })).min(1),
    pitch: z.number().positive(),
    intro: id,
    recipes: z.array(id).length(10),
    orders: z
      .array(z.object({ recipe: id, hint: id, pattern: z.enum(UI_PATTERNS).optional(), color: Dye.optional(), quality: z.enum(qualities).optional() }))
      .length(4),
    shows: z.array(z.object({ name: id, works: z.array(id).length(4) })).length(2),
    study: id,
    project: id,
  })
  .refine(
    (t) =>
      new Set(t.recipes).size === 10 &&
      t.lessons.at(-1)?.until === 10 &&
      t.lessons.every((lesson, i) => lesson.after <= (t.lessons[i - 1]?.until ?? 0) && lesson.until > (t.lessons[i - 1]?.until ?? 0)) &&
      t.orders.every((o) => t.recipes.includes(o.recipe)) &&
      [...t.shows.flatMap((s) => s.works), t.study, t.project].every((i) => t.recipes.includes(i)),
  )
export type Trade = z.infer<typeof tradeSchema>
const photo = z.object({ item: id, finish: FinishSchema.optional() })
export const albumSchema = z.object({
  shelf: z.array(z.object({ id, count: z.number().int().positive(), finish: FinishSchema.optional() })).default([]),
  works: z.record(id, photo).default({}),
  orders: z.array(id).default([]),
  displays: z.record(id, z.array(photo)).default({}),
})
export type Album = z.infer<typeof albumSchema>
export function record(a: Album, recipe: string, item: string, finish?: Finish): Album {
  return { ...a, works: { ...a.works, [recipe]: { item, finish } } }
}
export function submit(a: Album, o: Trade['orders'][number]) {
  const p = a.works[o.recipe]
  if (
    !p ||
    (o.pattern && (p.finish?.quality !== 'patterned' || p.finish.pattern !== o.pattern)) ||
    a.orders.includes(o.recipe) ||
    (o.quality && o.quality !== (p.finish?.quality ?? 'normal')) ||
    (o.color && p.finish?.color !== o.color)
  )
    return a
  return { ...a, orders: [...a.orders, o.recipe] }
}
export function display(a: Album, key: string, recipes: string[]) {
  if (a.displays[key] || !recipes.every((r) => a.works[r])) return a
  return { ...a, displays: { ...a.displays, [key]: recipes.map((r) => a.works[r]!) } }
}

export function nextLesson(b: Trade, a: Album, knows: (id: string) => boolean) {
  const made = b.recipes.filter((id) => a.works[id]).length
  const lesson = b.lessons.find((l) => b.recipes.slice(0, l.until).some((id) => !knows(id)))
  return lesson ? { ...lesson, remaining: Math.max(0, lesson.after - made), recipes: b.recipes.slice(0, lesson.until).filter((id) => !knows(id)) } : null
}
export function putAway(a: Album, stack: Album['shelf'][number]): Album {
  return { ...a, shelf: [...a.shelf, stack] }
}
