/** The neighbours' stories as shipped (stages 33 and 37): sixteen arcs, three chapters each, four stories of two — nothing missing and no way to get stuck. */
import { describe, expect, it } from 'vitest'
import JSON5 from 'json5'
import { PLACE_KINDS } from '../../../src/engine/world/places'
import type { ArcDef, ChapterDef, CrossDef, ExchangeDef } from '../../../src/plugins/stories/defs'
import { checkArc, checkCross, exchangeScenes, scenesOf } from '../../../src/plugins/stories/script'
import { checkScript } from '../../../src/plugins/scenes/script'
import { checkAnswers, type LineDef } from '../../../src/plugins/villagers/talk'
import type { PersonalityDef, QuestionDef, RequestDef, VillagerDef } from '../../../src/plugins/villagers'

const files = import.meta.glob<string>('../../../content/**/*.json5', { query: '?raw', import: 'default', eager: true })
const all = <T>(name: string): T[] =>
  Object.entries(files)
    .filter(([p]) => p.endsWith(`/${name}.json5`))
    .flatMap(([, text]) => {
      const d = JSON5.parse(text) as T[] | { entries?: T[] }
      return Array.isArray(d) ? d : (d.entries ?? [])
    })

const arcs = all<ArcDef>('stories.arcs')
const chapters = all<ChapterDef>('stories.chapters')
const crosses = all<CrossDef>('stories.crossovers')
const exchanges = all<ExchangeDef>('stories.exchanges')
/** Part II (stage 37): their recipe is told for a thing they need, not with the second chapter. */
const traded = (a: ArcDef) => exchanges.find((x) => x.villager === a.villager)
const of = (a: ArcDef) => chapters.filter((c) => c.arc === a.id).sort((x, y) => x.order - y.order)
const villagers = new Map(all<VillagerDef>('villagers.villagers').map((v) => [v.id, v]))
const lines = all<LineDef>('villagers.lines')
const models = new Set(all<{ id: string }>('models').map((m) => m.id))
const pieces = new Map(all<{ id: string; model: string; unique?: boolean; variants: Array<{ id: string }> }>('decor.pieces').map((p) => [p.id, p]))
const items = new Map(all<{ id: string; model?: string; price?: number; tags?: string[] }>('items').map((i) => [i.id, i]))
const hasItem = (id: string) => items.has(id) || [...pieces.values()].some((p) => p.variants.some((v) => `${p.id}_${v.id}` === id))
const emotes = new Set(all<{ id: string }>('emotes.emotes').map((e) => e.id))
const ACTS = ['wave', 'cheer', 'nod', 'sad', 'clap', 'present']
/** What the stories asked for at first: the basics any ordinary request is made of. */
const BASICS = ['core:wood', 'core:stick', 'core:stone', 'core:shell', 'crafting:paint', '#garden:flowers', '#core:fruits']
/** Item ids and tags the game makes out of its content, the way the plugins name them. */
const KIND_TAG = { fish: 'collection:fish', bug: 'collection:bugs', fossil: 'collection:fossils', mineral: 'collection:minerals' }
const species = all<{ id: string; kind: keyof typeof KIND_TAG; place?: string[] }>('collection.species')
const dishes = all<{ id: string; kind: string }>('kitchen.dishes')
const crops = all<{ id: string }>('farm.crops')
const itemIds = new Set([...items.keys(), ...species.map((s) => s.id), ...dishes.map((d) => d.id), ...crops.map((c) => c.id)])
const itemTags = new Set([
  ...[...items.values()].flatMap((i) => i.tags ?? []),
  ...species.flatMap((s) => [KIND_TAG[s.kind], ...(s.place ?? []).map((p) => `${KIND_TAG[s.kind]}_${p}`)]),
  ...dishes.map((d) => (d.kind === 'drink' ? 'kitchen:drinks' : 'kitchen:dishes')),
  ...[...pieces.keys()], // a piece of any colour
  'farm:crops',
  'farm:seeds',
  'garden:flowers',
  'garden:wild',
  'garden:seeds',
])
const carried = (what: string) => (what.startsWith('#') ? itemTags.has(what.slice(1)) : itemIds.has(what))
const plugins = Object.values(import.meta.glob<string>('../../../src/plugins/*/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })).join('\n')

describe("neighbours' stories content", () => {
  it('tells sixteen different neighbours three chapters each, with nothing to get stuck on', () => {
    expect(arcs.length).toBe(16)
    expect(new Set(arcs.map((a) => a.villager)).size).toBe(16)
    expect(chapters.length).toBe(48)
    for (const a of arcs) {
      expect(villagers.has(a.villager), a.id).toBe(true)
      expect(checkArc(of(a)), a.id).toEqual([])
    }
  })
  it('plays every scene: labels, cast, emotes and gestures exist', () => {
    const cast = { name: 'x', voice: 300, speed: 0.03 }
    for (const ch of chapters)
      for (const s of scenesOf(ch, cast)) {
        expect(checkScript(s as never), s.id).toEqual([])
        for (const step of s.steps) {
          if (step.emote) expect(emotes.has(step.id!), `${s.id}: ${step.id}`).toBe(true)
          if (step.act) expect(ACTS, s.id).toContain(step.anim)
        }
      }
  })
  it('asks for things, places and deeds the game has', () => {
    for (const ch of chapters)
      for (const w of ch.task.ways) {
        if (w.do === 'bring') expect(carried(w.item ?? ''), `${ch.id}: ${w.item}`).toBe(true)
        if (w.do === 'visit') expect([...PLACE_KINDS, 'spot'], ch.id).toContain(w.place)
        if (w.do === 'act') {
          expect(w.ids?.length, ch.id).toBeGreaterThan(0)
          for (const id of w.ids ?? []) expect(plugins, `${ch.id}: ${id}`).toContain(`id: '${id}'`)
        }
        expect(w.count ?? 1, ch.id).toBeLessThanOrEqual(3)
        expect(w.label && w.hand, ch.id).toBeTruthy()
      }
  })
  it('asks each neighbour for something of their own, never for what an ordinary request does (HEY-165)', () => {
    // what every neighbour asks for now and then, and what the stories used to ask for
    const ordinary = new Set([...all<RequestDef>('villagers.requests').map((r) => r.item), ...BASICS])
    const askedBy = new Map<string, Set<string>>()
    for (const a of arcs) {
      const own = new Set(
        of(a)
          .flatMap((ch) => ch.task.ways)
          .flatMap((w) => (w.do === 'bring' ? [w.item!] : [])),
      )
      // a thing of their own in every chapter
      for (const ch of of(a)) expect(ch.task.ways.filter((w) => w.do !== 'visit' && w.do !== 'talk').length, ch.id).toBeGreaterThan(0)
      expect(own.size, a.id).toBeGreaterThanOrEqual(3)
      for (const item of own) {
        expect(ordinary.has(item), `${a.id}: ${item}`).toBe(false)
        askedBy.set(item, (askedBy.get(item) ?? new Set()).add(a.id))
      }
    }
    // and no two stories ask for the same
    for (const [item, who] of askedBy) expect([...who], item).toHaveLength(1)
  })
  it('gives each neighbour a place, a keepsake, two pieces and a recipe of their own', () => {
    const recipes = new Map(all<{ id: string; piece?: string; learned?: string }>('crafting.recipes').map((r) => [r.id, r]))
    const seen = new Set<string>()
    for (const a of arcs) {
      for (const x of [a.keepsake, a.recipe, a.place.big.piece, a.place.name]) {
        expect(seen.has(x), x).toBe(false)
        seen.add(x)
      }
      expect(items.get(a.keepsake)?.price, a.keepsake).toBe(0)
      expect(models.has(items.get(a.keepsake)!.model!), a.keepsake).toBe(true)
      for (const ref of [a.place.big, a.place.small, ...Object.values(a.endings).map((e) => ({ piece: a.place.big.piece, variant: e.variant }))]) {
        const p = pieces.get(ref.piece)
        expect(p?.unique, ref.piece).toBe(true)
        expect(models.has(p!.model), p!.model).toBe(true)
        expect(
          p!.variants.some((v) => v.id === ref.variant),
          `${ref.piece} ${ref.variant}`,
        ).toBe(true)
      }
      expect(a.endings.a.variant).not.toBe(a.endings.b.variant)
      expect(recipes.get(a.recipe)?.learned, a.recipe).toBe('shared')
      // the recipe comes with the second chapter, the small piece with the first
      const [one, two] = of(a)
      const x = traded(a)
      if (x) {
        expect(x.recipe, x.id).toBe(a.recipe)
        expect(
          chapters.some((ch) => ch.arc === a.id && ch.reward.recipe),
          a.id,
        ).toBe(false)
      } else expect(two!.reward.recipe).toBe(a.recipe)
      expect(one!.reward.items?.[0]?.item).toBe(`${a.place.small.piece}_${a.place.small.variant}`)
    }
    for (const ch of chapters) for (const it of ch.reward.items ?? []) expect(hasItem(it.item), `${ch.id}: ${it.item}`).toBe(true)
  })
  it('is remembered in ordinary talk, differently for each ending', () => {
    for (const a of arcs)
      for (const e of ['a', 'b'])
        for (const topic of ['chat', 'greet']) {
          const said = lines.filter((l) => l.villager === a.villager && l.when?.flag === `${a.id}_${e}` && l.topic === topic)
          expect(said.length, `${a.id}_${e} ${topic}`).toBeGreaterThan(0)
        }
  })
})

describe('stories of two and recipes for a thing (stage 37)', () => {
  const cast = { name: 'x', voice: 300, speed: 0.03 }
  it('tells four stories of two that play, ask for what the game has and cannot get stuck', () => {
    expect(crosses).toHaveLength(4)
    const used = new Set<string>()
    for (const x of crosses) {
      const ch = { ...x.chapter, arc: x.id, order: 1 }
      expect(checkCross(ch), x.id).toEqual([])
      expect(villagers.has(x.host) && villagers.has(x.guest), x.id).toBe(true)
      for (const need of x.needs)
        expect(
          arcs.some((a) => a.id === need),
          `${x.id}: ${need}`,
        ).toBe(true)
      expect(x.needs.map((n) => arcs.find((a) => a.id === n)!.villager).sort(), x.id).toEqual([x.host, x.guest].sort())
      for (const who of [x.host, x.guest]) {
        expect(used.has(who), who).toBe(false)
        used.add(who)
      }
      for (const s of scenesOf(ch, cast, cast)) {
        expect(checkScript(s as never), s.id).toEqual([])
        for (const step of s.steps) {
          if (step.emote) expect(emotes.has(step.id!), `${s.id}: ${step.id}`).toBe(true)
          if (step.act) expect(ACTS, s.id).toContain(step.anim)
        }
      }
      for (const w of ch.task.ways) {
        if (w.do === 'bring') expect(carried(w.item ?? ''), `${x.id}: ${w.item}`).toBe(true)
        if (w.do === 'visit') expect(PLACE_KINDS, x.id).toContain(w.place)
        expect(w.count ?? 1, x.id).toBeLessThanOrEqual(3)
      }
      expect(x.chapter.reward.bells, x.id).toBeGreaterThan(0)
      // both have a word about it afterwards, and on a festival day
      for (const who of [x.host, x.guest])
        for (const flag of [x.id, `${x.id}_festival`])
          expect(lines.filter((l) => l.villager === who && l.when?.flag === flag && l.topic === 'chat').length, `${who} ${flag}`).toBeGreaterThan(0)
      for (const m of JSON.stringify(x).matchAll(/\{(\w*|…)\}/g)) expect(m[1]).toBe('player')
    }
  })
  it('exchanges each recipe of part II for a thing the game has, open before the story ends', () => {
    expect(exchanges).toHaveLength(8)
    for (const x of exchanges) {
      const a = arcs.find((arc) => arc.villager === x.villager)
      expect(a?.recipe, x.id).toBe(x.recipe)
      expect(carried(x.wants), `${x.id}: ${x.wants}`).toBe(true)
      expect(x.after, x.id).toBeLessThanOrEqual(3)
      for (const s of exchangeScenes(x, cast)) expect(checkScript(s as never), s.id).toEqual([])
      for (const text of [x.offer, x.need, x.thanks]) expect(text, x.id).not.toMatch(/\{/)
    }
  })
})

describe('conversation rules content', () => {
  const people = all<PersonalityDef>('villagers.personalities')
  it('every question has a fitting, a neutral and a hurtful answer; every character has two', () => {
    const qs = all<QuestionDef>('villagers.questions')
    for (const q of qs) expect(checkAnswers(q.answers), q.id).toEqual([])
    for (const p of people) expect(qs.filter((q) => q.personality === p.id).length, p.id).toBeGreaterThanOrEqual(2)
  })
  it('requests name a real thing and what is given for it', () => {
    const rs = all<RequestDef>('villagers.requests')
    for (const r of rs) {
      expect(hasItem(r.item), r.id).toBe(true)
      expect(!!r.reward.bells || hasItem(r.reward.item ?? ''), r.id).toBe(true)
      expect(items.get(r.item)?.tags ?? [], `${r.id}: an island may not have this fruit`).not.toContain('core:fruits')
    }
    for (const p of people)
      expect(
        rs.some((r) => r.personality === p.id),
        p.id,
      ).toBe(true)
  })
  it('moods, outfits and life stories are there for everyone', () => {
    const moods = new Set(all<{ id: string }>('villagers.moods').map((m) => m.id))
    const outfits = new Set(all<{ id: string }>('villagers.outfits').map((o) => o.id))
    expect(moods.has('villagers:calm')).toBe(true)
    for (const p of people) {
      expect(
        Object.keys(p.moods).filter((m) => !moods.has(m)),
        p.id,
      ).toEqual([])
      expect(
        p.wardrobe.filter((o) => !outfits.has(o)),
        p.id,
      ).toEqual([])
      expect(p.wardrobe.length, p.id).toBeGreaterThan(1)
    }
    const bios = [...villagers.values()].map((v) => v.bio)
    expect(bios.every(Boolean)).toBe(true)
    expect(new Set(bios).size).toBe(bios.length)
  })
  it('leaves no gap in a line: only names everyone fills in', () => {
    const known = /^(name|phrase|animal|player|a|sya|hearts|item|request|other|fancy|level)$/
    const texts = [
      ...lines.flatMap((l) => l.lines),
      ...all<QuestionDef>('villagers.questions').flatMap((q) => [q.text, ...q.answers.flatMap((a) => [a.text, a.reply])]),
      ...all<RequestDef>('villagers.requests').map((r) => r.text),
    ]
    for (const s of texts) for (const m of s.matchAll(/\{([^}]*)\}/g)) expect(m[1], s).toMatch(known)
    // stories are written for one neighbour: nothing but the player's name
    for (const m of JSON.stringify(chapters).matchAll(/\{(\w*|…)\}/g)) expect(m[1]).toBe('player')
  })
})

it('offers a non-delivery route without a friendship requirement for every chapter and both endings', () => {
  for (const ch of chapters) {
    const routes = ch.task.ways.filter((w) => !w.minHearts && (w.do === 'visit' || w.do === 'act'))
    expect(routes.length, ch.id).toBeGreaterThan(0)
    if (ch.order === 3) expect(new Set(routes.map((w) => w.ending)), ch.id).toEqual(new Set(['a', 'b']))
  }
})

it('does not consistently give away the fitting reply by length', () => {
  for (const group of [chapters.map((ch) => ch.opening.answers), all<QuestionDef>('villagers.questions').map((q) => q.answers)]) {
    const ranks = [0, 0, 0]
    for (const answers of group) {
      const good = answers.find((a) => a.fit === 'good')!
      const rank = answers.filter((a) => a.text.length < good.text.length).length
      ranks[rank]!++
    }
    expect(Math.max(...ranks)).toBeLessThanOrEqual(group.length / 2)
  }
})
