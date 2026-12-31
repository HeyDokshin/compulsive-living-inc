/** The four festival stories as shipped (stage 34): each arc, its steps, and everything they name is there, in both languages. */
import { readdirSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { setLocale, t } from '../../../src/engine/i18n/i18n'
import { PARTS, stepOrder } from '../../../src/plugins/festivals/arc'
import { ArcSchema, DriftLook, SetOutLook, StepSchema, type ArcDef, type FestStepDef, type Reward } from '../../../src/plugins/festivals/defs'
import '../../../src/plugins/festivals/strings'
import { repoJson5, repoPath, repoText } from '../../helpers/content'

const DIR = 'content/festivals'
const parse = (path: string) => repoJson5(path)
/** The names in a folder of the repository. */
const dir = (path: string) => readdirSync(repoPath(path))
const entries = <T>(path: string): T[] => {
  const data = parse(path) as T[] | { entries: T[] }
  return Array.isArray(data) ? data : data.entries
}
/** Ids of every entry of the files with this name, in all packs. */
const idsOf = (file: string) =>
  new Set(
    dir('content')
      .filter((pack) => dir(`content/${pack}`).includes(file))
      .flatMap((pack) => entries<{ id: string }>(`content/${pack}/${file}`).map((e) => e.id)),
  )

type Piece = { id: string; model: string; glow?: object; variants: Array<{ id: string }> }
let arcs: ArcDef[] = []
let steps: FestStepDef[] = []
let pieces: Piece[] = []
let pieceItems: string[] = []
let recipes: Array<{ id: string; piece?: string }> = []
let dishes: Array<{ id: string; learn: string }> = []
let tags: Record<string, string[]> = {}
let events: Array<{ id: string; season?: string; prep?: number; guest?: string; hours?: [number, number] }> = []
let guests: Array<{ id: string; skin: string }> = []
beforeAll(() => {
  arcs = entries<unknown>(`${DIR}/festivals.arcs.json5`).map((a) => ArcSchema.parse(a) as ArcDef)
  steps = entries<unknown>(`${DIR}/festivals.steps.json5`).map((s) => StepSchema.parse(s) as FestStepDef)
  pieces = entries<Piece>(`${DIR}/decor.pieces.json5`)
  pieceItems = pieces.flatMap((p) => p.variants.map((v) => `${p.id}_${v.id}`))
  recipes = entries(`${DIR}/crafting.recipes.json5`)
  dishes = entries(`${DIR}/kitchen.dishes.json5`)
  tags = (parse(`${DIR}/items.json5`) as { tags: Record<string, string[]> }).tags
  events = entries('content/events/events.calendar.json5')
  guests = entries('content/events/events.guests.json5')
})

/** What each festival is: its event and guest, the tag of its things, its two recipes and its two activities. */
const FESTIVALS = [
  {
    event: 'events:winter_lights',
    season: 'winter',
    guest: 'events:pip',
    tag: 'festivals:winter',
    recipes: ['festivals:paper_lantern', 'festivals:spiced_tea'],
    activities: ['catch', 'light'],
  },
  {
    event: 'events:spring_bloom',
    season: 'spring',
    guest: 'events:myata',
    tag: 'festivals:spring',
    recipes: ['festivals:bloom_salad', 'festivals:flower_tub'],
    activities: ['collect', 'light'],
  },
  {
    event: 'events:summer_fest',
    season: 'summer',
    guest: 'events:plyos',
    tag: 'festivals:summer',
    recipes: ['festivals:berry_lemonade', 'festivals:paper_boat'],
    activities: ['catch', 'collect'],
  },
  {
    event: 'events:harvest',
    season: 'autumn',
    guest: 'events:koritsa',
    tag: 'festivals:autumn',
    recipes: ['festivals:harvest_basket', 'festivals:harvest_pie'],
    activities: ['cook', 'light'],
  },
] as const

describe('the year of festivals', () => {
  it('is four stories with four guests, 16 story steps, 8 activities, 16 things and 8 recipes', () => {
    expect(arcs.map((a) => a.event).sort()).toEqual(FESTIVALS.map((f) => f.event).sort())
    expect(new Set(FESTIVALS.map((f) => f.guest)).size).toBe(4)
    const story = steps.filter((s) => !s.optional && s.track !== 'morning')
    expect(story).toHaveLength(16)
    expect(steps.filter((s) => s.optional)).toHaveLength(8)
    expect(FESTIVALS.flatMap((f) => tags[f.tag]!)).toHaveLength(16)
    expect(new Set(FESTIVALS.flatMap((f) => tags[f.tag]!)).size).toBe(16)
    expect(new Set(FESTIVALS.flatMap((f) => f.recipes)).size).toBe(8)
    expect(steps.every((s) => arcs.some((a) => a.id === s.arc))).toBe(true)
    expect(dishes.every((d) => d.learn === 'gift')).toBe(true)
  })

  it('no two activities of the kinds that put things out are the same: each has a look of its own', () => {
    const looks = steps
      .filter((s) => s.track === 'light' || s.track === 'catch')
      .map((s) => `${String(s.params?.model)} ${JSON.stringify(s.params?.dim ?? s.params?.palette ?? null)}`)
    expect(new Set(looks).size).toBe(looks.length)
  })
})

describe.each(FESTIVALS)('$event', (fest) => {
  let arc!: ArcDef
  let order: FestStepDef[] = []
  beforeAll(() => {
    arc = arcs.find((a) => a.event === fest.event)!
    order = stepOrder(steps, arc.id)
  })

  it('is the one story of its festival, which is seasonal, prepared a week ahead, and has a guest of its own', () => {
    expect(arcs.filter((a) => a.event === fest.event)).toHaveLength(1)
    const event = events.find((e) => e.id === arc.event)
    expect(event).toMatchObject({ season: fest.season, prep: 7, guest: fest.guest })
    const guest = guests.find((g) => g.id === fest.guest)!
    expect(idsOf('models.json5').has(guest.skin)).toBe(true)
    // its activities are out while the guest is on the plaza
    const [from, to] = arc.hours ?? [17, 24]
    expect(from).toBeGreaterThanOrEqual(event!.hours![0])
    expect(to).toBeLessThanOrEqual(event!.hours![1] + 1)
  })

  it('has four story steps before the morning after, the letter, and two activities', () => {
    const required = order.filter((s) => !s.optional)
    expect(required.filter((s) => s.part === 'prep')).toHaveLength(2)
    expect(required.filter((s) => s.part === 'evening')).toHaveLength(2)
    expect(required.filter((s) => s.part === 'after').map((s) => s.track)).toEqual(['morning'])
    const optional = order.filter((s) => s.optional)
    expect(optional.map((s) => s.track).sort()).toEqual([...fest.activities])
    expect(optional.every((s) => s.part === 'evening' && s.reward)).toBe(true)
    // what needs the guest on the plaza has a variant of its own for the museum
    expect(required.filter((s) => s.track === 'guest').every((s) => s.memory)).toBe(true)
  })

  it('names only what is there: scenes, items, recipes, models, tags', () => {
    const scenes = idsOf('scenes.scripts.json5')
    const models = idsOf('models.json5')
    const items = new Set([...idsOf('items.json5'), ...pieceItems, ...dishes.map((d) => d.id)])
    const allTags = new Set(
      dir('content')
        .filter((pack) => dir(`content/${pack}`).includes('items.json5'))
        .flatMap((pack) => {
          const data = parse(`content/${pack}/items.json5`) as { tags?: Record<string, string[]> } | unknown[]
          const list = entries<{ tags?: string[] }>(`content/${pack}/items.json5`)
          return [...Object.keys((Array.isArray(data) ? {} : data.tags) ?? {}), ...list.flatMap((e) => e.tags ?? [])]
        }),
    )
    // what is caught gets its tag from the collection (src/plugins/collection: KIND_TAG)
    for (const tag of ['collection:fish', 'collection:bugs']) allTags.add(tag)
    const known = new Set([...recipes.map((r) => r.id), ...dishes.map((d) => d.id)])
    const rewards: Reward[] = [...PARTS.map((p) => arc.parts[p].reward), ...order.map((s) => s.reward)].filter((r): r is Reward => !!r)
    const missing: string[] = []
    for (const id of [arc.intro, ...PARTS.map((p) => arc.parts[p].scene), ...order.map((s) => s.scene)]) if (id && !scenes.has(id)) missing.push(`scene ${id}`)
    for (const r of rewards) {
      for (const it of r.items ?? []) if (!items.has(it.item)) missing.push(`item ${it.item}`)
      for (const id of r.recipes ?? []) if (!known.has(id)) missing.push(`recipe ${id}`)
    }
    for (const p of PARTS) {
      const gift = arc.parts[p].letter?.gift
      if (gift && !items.has(gift.item)) missing.push(`gift ${gift.item}`)
    }
    for (const p of pieces) if (!models.has(p.model)) missing.push(`model ${p.model}`)
    for (const r of recipes) if (r.piece && !pieces.some((p) => p.id === r.piece)) missing.push(`piece ${r.piece}`)
    for (const s of order) {
      if (s.track === 'craft' && !known.has(String(s.params?.recipe))) missing.push(`recipe of ${s.id}`)
      if (s.track === 'deliver' || s.track === 'collect') {
        const { tag, item } = (s.params ?? {}) as { tag?: string; item?: string }
        if (tag ? !allTags.has(tag.replace('#', '')) : !item || !items.has(item)) missing.push(`what ${s.id} asks for`)
      }
      if (s.track === 'light') {
        const look = SetOutLook.parse(s.params)
        for (const m of [look.model, look.done]) if (m && !models.has(m)) missing.push(`model ${m} of ${s.id}`)
      }
      if (s.track === 'catch' && !models.has(DriftLook.parse(s.params).model)) missing.push(`model of ${s.id}`)
    }
    for (const ids of Object.values(tags)) for (const id of ids) if (!items.has(id)) missing.push(`tagged ${id}`)
    expect(missing).toEqual([])
  })

  it('gives four things of its season and two recipes — each once', () => {
    const things = tags[fest.tag]!
    expect(things).toHaveLength(4)
    const given = [
      ...PARTS.flatMap((p) => arc.parts[p].reward?.items ?? []),
      ...PARTS.flatMap((p) => (arc.parts[p].letter?.gift ? [arc.parts[p].letter!.gift!] : [])),
    ].map((it) => it.item)
    expect([...given].sort()).toEqual([...things].sort())
    const taught = [...PARTS.flatMap((p) => arc.parts[p].reward?.recipes ?? []), ...order.flatMap((s) => s.reward?.recipes ?? [])]
    expect(taught.sort()).toEqual([...fest.recipes])
    // the recipe of the workbench is taught before the step that asks to make it
    const craft = order.find((s) => s.track === 'craft')!
    expect(arc.parts.prep.reward?.recipes).toContain(craft.params?.recipe)
  })
})

describe('the festivals’ words', () => {
  it('the lanterns, the garland and the jar of fireflies glow', () => {
    const glowing = pieces.filter((p) => p.glow).map((p) => p.id)
    expect(glowing).toEqual(expect.arrayContaining(['festivals:lights_lantern', 'festivals:garland', 'festivals:firefly_jar', 'festivals:pumpkin_lantern']))
  })

  it('every key the content uses is there in Russian and in English', () => {
    const keys = new Set<string>()
    for (const f of dir(DIR).filter((n) => n.endsWith('.json5') && n !== 'models.json5'))
      for (const m of repoText(`${DIR}/${f}`).matchAll(/'(fest\.[\w.]+)'/g)) keys.add(m[1]!)
    expect(keys.size).toBeGreaterThan(180)
    setLocale('ru')
    for (const k of keys) expect(t(k), k).not.toBe(k)
    setLocale('en') // (put back after the test: tests/setup.ts)
    for (const k of keys) {
      expect(t(k), k).not.toBe(k)
      expect(/[а-яё]/i.test(t(k)), k).toBe(false)
    }
  })

  it('Pip is a girl in a striped bobble hat, in Russian and in English', () => {
    const words = [
      'src/plugins/festivals/strings.ts',
      'src/plugins/events/events.en.json',
      'content/events/events.calendar.json5',
      'content/events/events.guests.json5',
    ]
    const lines = words.flatMap((path) => repoText(path).split('\n'))
    expect(lines.filter((l) => /ушанк|ushanka|ear flaps/i.test(l))).toEqual([])
    expect(lines.filter((l) => /Пип (привёз|приехал|оставил|принёс)(?![а-яё])/.test(l))).toEqual([])
    for (const [locale, hat] of [
      ['ru', /шапке с помпоном/],
      ['en', /bobble hat/],
    ] as const) {
      setLocale(locale)
      for (const k of ['fest.wl.letter', 'fest.item.pip_photo', 'fest.item.pip_photo.about']) expect(t(k), k).toMatch(hat)
    }
    expect(t('fest.item.pip_photo')).toBe('Photo of Pip in her bobble hat')
  })
})
