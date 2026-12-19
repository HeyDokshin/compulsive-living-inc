/** «Зимние огни» as shipped (stage 34): the arc, its steps, and everything they name is there, in both languages. */
import { readFileSync, readdirSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { setLocale, t } from '../src/engine/i18n/i18n'
import { PARTS, stepOrder } from '../src/plugins/festivals/arc'
import { ArcSchema, StepSchema, type ArcDef, type FestStepDef, type Reward } from '../src/plugins/festivals/defs'
import '../src/plugins/festivals/strings'

const DIR = 'content/festivals'
const parse = (path: string) => JSON5.parse(readFileSync(path, 'utf8')) as unknown
const entries = <T>(path: string): T[] => {
  const data = parse(path) as T[] | { entries: T[] }
  return Array.isArray(data) ? data : data.entries
}
/** Ids of every entry of the files with this name, in all packs. */
const idsOf = (file: string) =>
  new Set(
    readdirSync('content')
      .filter((pack) => readdirSync(`content/${pack}`).includes(file))
      .flatMap((pack) => entries<{ id: string }>(`content/${pack}/${file}`).map((e) => e.id)),
  )

const arcs = entries<unknown>(`${DIR}/festivals.arcs.json5`).map((a) => ArcSchema.parse(a) as ArcDef)
const steps = entries<unknown>(`${DIR}/festivals.steps.json5`).map((s) => StepSchema.parse(s) as FestStepDef)
const pieces = entries<{ id: string; model: string; glow?: object; variants: Array<{ id: string }> }>(`${DIR}/decor.pieces.json5`)
const pieceItems = pieces.flatMap((p) => p.variants.map((v) => `${p.id}_${v.id}`))
const recipes = entries<{ id: string; piece?: string }>(`${DIR}/crafting.recipes.json5`)
const dishes = entries<{ id: string; learn: string }>(`${DIR}/kitchen.dishes.json5`)
const tags = (parse(`${DIR}/items.json5`) as { tags: Record<string, string[]> }).tags

describe('«Зимние огни»', () => {
  const arc = arcs.find((a) => a.event === 'events:winter_lights')!
  const order = stepOrder(steps, arc.id)

  it('is the one story of the winter festival, which is seasonal and prepared a week ahead', () => {
    expect(arcs.filter((a) => a.event === 'events:winter_lights')).toHaveLength(1)
    const event = entries<{ id: string; season?: string; prep?: number; guest?: string }>('content/events/events.calendar.json5').find(
      (e) => e.id === arc.event,
    )
    expect(event).toMatchObject({ season: 'winter', prep: 7, guest: 'events:pip' })
  })

  it('has four story steps before the morning after, the letter, and two activities', () => {
    const required = order.filter((s) => !s.optional)
    expect(required.filter((s) => s.part === 'prep')).toHaveLength(2)
    expect(required.filter((s) => s.part === 'evening')).toHaveLength(2)
    expect(required.filter((s) => s.part === 'after').map((s) => s.track)).toEqual(['morning'])
    const optional = order.filter((s) => s.optional)
    expect(optional.map((s) => s.track).sort()).toEqual(['catch', 'light'])
    expect(optional.every((s) => s.part === 'evening' && s.reward)).toBe(true)
    expect(steps.every((s) => arcs.some((a) => a.id === s.arc))).toBe(true)
    // what needs the guest on the plaza has a variant of its own for the museum
    expect(required.filter((s) => s.track === 'guest').every((s) => s.memory)).toBe(true)
  })

  it('names only what is there: scenes, items, recipes, models, tags', () => {
    const scenes = idsOf('scenes.scripts.json5')
    const models = idsOf('models.json5')
    const items = new Set([...idsOf('items.json5'), ...pieceItems, ...dishes.map((d) => d.id)])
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
      if (s.track === 'deliver') {
        const tag = String(s.params?.tag ?? '').replace('#', '')
        if (!tags[tag]?.every((id) => items.has(id))) missing.push(`tag of ${s.id}`)
      }
    }
    for (const ids of Object.values(tags)) for (const id of ids) if (!items.has(id)) missing.push(`tagged ${id}`)
    expect(missing).toEqual([])
  })

  it('gives four winter things, two of them glowing, and two recipes — each once', () => {
    const winter = tags['festivals:winter']!
    expect(winter).toHaveLength(4)
    const given = [
      ...PARTS.flatMap((p) => arc.parts[p].reward?.items ?? []),
      ...PARTS.flatMap((p) => (arc.parts[p].letter?.gift ? [arc.parts[p].letter!.gift!] : [])),
    ].map((it) => it.item)
    expect([...given].sort()).toEqual([...winter].sort())
    const glowing = pieces.filter((p) => p.glow).map((p) => p.id)
    expect(glowing).toEqual(expect.arrayContaining(['festivals:lights_lantern', 'festivals:garland']))
    const taught = [...PARTS.flatMap((p) => arc.parts[p].reward?.recipes ?? []), ...order.flatMap((s) => s.reward?.recipes ?? [])]
    expect(taught.sort()).toEqual(['festivals:paper_lantern', 'festivals:spiced_tea'])
    expect(dishes.every((d) => d.learn === 'gift')).toBe(true)
  })

  it('every key the content uses is there in Russian and in English', () => {
    const keys = new Set<string>()
    for (const f of readdirSync(DIR).filter((n) => n.endsWith('.json5') && n !== 'models.json5'))
      for (const m of readFileSync(`${DIR}/${f}`, 'utf8').matchAll(/'(fest\.[\w.]+)'/g)) keys.add(m[1]!)
    expect(keys.size).toBeGreaterThan(35)
    try {
      setLocale('ru')
      for (const k of keys) expect(t(k), k).not.toBe(k)
      setLocale('en')
      for (const k of keys) {
        expect(t(k), k).not.toBe(k)
        expect(/[а-яё]/i.test(t(k)), k).toBe(false)
      }
    } finally {
      setLocale('ru')
    }
  })
})
