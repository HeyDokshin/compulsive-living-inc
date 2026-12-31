/** The villagers' content registries: who they are, what they wear, say, ask and ask for. */
import { WEAR, z, type PluginApi, type RegistryEntry, type WearSlot } from '@sdk'
import { MOST_TEMPO } from '@shared/idle'
import { checkAnswers, FITS, type LineDef } from './talk'
import type { ActivityDef, MoodDef, OutfitDef, PersonalityDef, QuestionDef, RequestDef, VillagerDef } from './types'

export function defineRegistries(api: PluginApi) {
  const personalities = api.createRegistry<PersonalityDef>(
    'villagers:personalities',
    z.looseObject({
      id: z.string(),
      name: z.string(),
      voice: z.number().default(320),
      speed: z.number().default(0.028),
      likes: z.array(z.string()).default([]),
      dislikes: z.array(z.string()).default([]),
      gives: z.array(z.string()).default(['#decor:pieces']),
      schedule: z.array(z.tuple([z.number(), z.number(), z.string()])).default([]),
      moods: z.record(z.string(), z.number().min(0)).default({}),
      wardrobe: z.array(z.string()).default([]),
      habits: z.object({ tempo: z.number().min(0).max(MOST_TEMPO).optional(), moves: z.record(z.string(), z.number().min(0)).optional() }).optional(),
    }),
  )
  const outfits = api.createRegistry<OutfitDef>(
    'villagers:outfits',
    z.looseObject({
      id: z.string(),
      name: z.string(),
      parts: z.record(z.string(), z.string()).default({}),
      colors: z.record(z.string(), z.string()).default({}),
      prop: z.string().optional(),
    }),
  )
  const defs = api.createRegistry<VillagerDef>(
    'villagers:villagers',
    z.looseObject({
      id: z.string(),
      name: z.string(),
      she: z.boolean().default(false),
      animal: z.string(),
      head: z.string(),
      scale: z.number().min(0.75).max(1.25).default(1),
      outfit: z.string().optional(),
      anatomy: z.record(z.string(), z.string()).optional(),
      skin: z.string().optional(),
      scarf: z.string().optional(),
      wear: z.partialRecord(z.enum(Object.keys(WEAR) as [WearSlot, ...WearSlot[]]), z.string()).optional(),
      face: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
      skins: z.record(z.string(), z.string()).optional(),
      bio: z.string().optional(),
      prop: z.string().optional(),
      personality: z.string(),
      phrase: z.string(),
      colors: z.record(z.string(), z.string()).default({}),
      fur: z.string().optional(),
      house: z.record(z.string(), z.string()).default({}),
      building: z.string().optional(),
      favourite: z.object({ of: z.string(), label: z.string() }).optional(),
      hated: z.object({ of: z.string(), label: z.string() }).optional(),
    }),
  )
  const lines = api.createRegistry<LineDef & RegistryEntry>(
    'villagers:lines',
    z.looseObject({
      id: z.string(),
      topic: z.string(),
      personality: z.string().optional(),
      villager: z.string().optional(),
      when: z
        .object({
          hours: z.tuple([z.number(), z.number()]).optional(),
          weather: z.enum(['rain', 'dry']).optional(),
          minHearts: z.number().optional(),
          maxHearts: z.number().optional(),
          seasons: z.array(z.string()).optional(),
          mood: z.string().optional(),
          flag: z.string().optional(),
        })
        .optional(),
      lines: z.array(z.string()).min(1),
    }),
  )
  const moods = api.createRegistry<MoodDef>(
    'villagers:moods',
    z.looseObject({ id: z.string(), name: z.string(), face: z.string().default('neutral'), emotes: z.array(z.string()).default([]) }),
  )
  const questions = api.createRegistry<QuestionDef>(
    'villagers:questions',
    z.looseObject({
      id: z.string(),
      personality: z.string().optional(),
      villager: z.string().optional(),
      text: z.string(),
      answers: z.array(z.object({ text: z.string(), fit: z.enum(FITS), reply: z.string() })),
    }),
  )
  questions.onChange(() => {
    for (const q of questions.all()) for (const p of checkAnswers(q.answers)) api.log.warn(`question ${q.id}: ${p}`)
  })
  const requests = api.createRegistry<RequestDef>(
    'villagers:requests',
    z.looseObject({
      id: z.string(),
      personality: z.string().optional(),
      villager: z.string().optional(),
      item: z.string(),
      count: z.number().int().min(1).default(1),
      label: z.string(),
      text: z.string(),
      reward: z.object({ bells: z.number().int().min(0).optional(), item: z.string().optional(), count: z.number().int().min(1).optional() }),
    }),
  )
  // (what they do at an hour: entries hold functions, so plugins fill it from code)
  const activities = api.createRegistry<ActivityDef>('villagers:activities')
  return { personalities, outfits, defs, lines, moods, questions, requests, activities }
}
export type VillagerRegistries = ReturnType<typeof defineRegistries>
