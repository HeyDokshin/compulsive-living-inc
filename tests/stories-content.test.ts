/** The neighbours' stories as shipped (stage 33): eight arcs, three chapters each, nothing missing and no way to get stuck. */
import { describe, expect, it } from 'vitest'
import JSON5 from 'json5'
import { PLACE_KINDS } from '../src/engine/world/places'
import type { ArcDef, ChapterDef } from '../src/plugins/stories/defs'
import { checkArc, scenesOf } from '../src/plugins/stories/script'
import { checkScript } from '../src/plugins/scenes/script'
import { checkAnswers, type LineDef } from '../src/plugins/villagers/talk'
import type { PersonalityDef, QuestionDef, RequestDef, VillagerDef } from '../src/plugins/villagers'

const files = import.meta.glob<string>('../content/**/*.json5', { query: '?raw', import: 'default', eager: true })
const all = <T>(name: string): T[] =>
  Object.entries(files)
    .filter(([p]) => p.endsWith(`/${name}.json5`))
    .flatMap(([, text]) => {
      const d = JSON5.parse(text) as T[] | { entries?: T[] }
      return Array.isArray(d) ? d : (d.entries ?? [])
    })

const arcs = all<ArcDef>('stories.arcs')
const chapters = all<ChapterDef>('stories.chapters')
const of = (a: ArcDef) => chapters.filter((c) => c.arc === a.id).sort((x, y) => x.order - y.order)
const villagers = new Map(all<VillagerDef>('villagers.villagers').map((v) => [v.id, v]))
const lines = all<LineDef>('villagers.lines')
const models = new Set(all<{ id: string }>('models').map((m) => m.id))
const pieces = new Map(all<{ id: string; model: string; unique?: boolean; variants: Array<{ id: string }> }>('decor.pieces').map((p) => [p.id, p]))
const items = new Map(all<{ id: string; model?: string; price?: number; tags?: string[] }>('items').map((i) => [i.id, i]))
const hasItem = (id: string) => items.has(id) || [...pieces.values()].some((p) => p.variants.some((v) => `${p.id}_${v.id}` === id))
const emotes = new Set(all<{ id: string }>('emotes.emotes').map((e) => e.id))
const ACTS = ['wave', 'cheer', 'nod', 'sad', 'clap', 'present']

describe("neighbours' stories content", () => {
  it('tells eight different neighbours three chapters each, with nothing to get stuck on', () => {
    expect(arcs.length).toBe(8)
    expect(new Set(arcs.map((a) => a.villager)).size).toBe(8)
    expect(chapters.length).toBe(24)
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
  it('asks only for what any island has, whatever the season', () => {
    // wood, sticks and stones from trees and boulders; shells from the beach; flowers, fruit of any kind; paint is made of flowers
    const ANY = ['core:wood', 'core:stick', 'core:stone', 'core:shell', 'crafting:paint', '#garden:flowers', '#core:fruits']
    for (const ch of chapters)
      for (const w of ch.task.ways) {
        if (w.do === 'bring') expect(ANY, `${ch.id}: ${w.item}`).toContain(w.item)
        if (w.do === 'visit') expect([...PLACE_KINDS, 'spot'], ch.id).toContain(w.place)
        if (w.do === 'act') expect(w.ids?.length, ch.id).toBeGreaterThan(0)
        expect(w.label && w.hand, ch.id).toBeTruthy()
      }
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
      expect(two!.reward.recipe).toBe(a.recipe)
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
