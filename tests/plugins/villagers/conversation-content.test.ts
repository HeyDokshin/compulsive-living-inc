/** What neighbours say and ask for, as shipped: every question can be answered three ways, every request names a real thing, and no line is left with a gap. */
import { describe, expect, it } from 'vitest'
import JSON5 from 'json5'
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

const villagers = new Map(all<VillagerDef>('villagers.villagers').map((v) => [v.id, v]))
const lines = all<LineDef>('villagers.lines')
const pieces = new Map(all<{ id: string; variants: Array<{ id: string }> }>('decor.pieces').map((p) => [p.id, p]))
const items = new Map(all<{ id: string; tags?: string[] }>('items').map((i) => [i.id, i]))
const hasItem = (id: string) => items.has(id) || [...pieces.values()].some((p) => p.variants.some((v) => `${p.id}_${v.id}` === id))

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
    for (const v of villagers.values()) expect(v.bio, v.id).toMatch(/\S/)
    const bios = [...villagers.values()].map((v) => v.bio)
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
  })
})
