/**
 * The island rating (stage 36): 0–10 stars for what the player planted and put out — bushes and
 * flowers, how many things and how different, how well they go together and how fine they are. Each
 * criterion says what it gave; the rules are config (panel F2), the counting is pure (logic.ts).
 *
 * A star reached for the first time brings a letter with whistles or a present, once
 * (content/rating/rating.milestones.json5). Others ask `rating:island` (projects, tourists).
 */
import { definePlugin, t, z, type RegistryEntry } from '@sdk'
import { rate, RulesSchema, styleOf, type Census, type CriterionId, type Rating, type Thing } from './logic'
import './strings'

export type { CriterionId, Part, Rating } from './logic'

export interface IslandRating {
  /** The rating as the island is now. */
  now(): Rating
  /** A criterion's name and how to raise it, in the player's language. */
  about(id: CriterionId): { name: string; tip: string }
}

export interface MilestoneDef extends RegistryEntry {
  stars: number
  bells: number
  gift?: { item: string; count: number }
}

interface RatingState {
  /** The stars as of the last morning (-1: not looked at yet). */
  stars: number
  /** Milestones already given. */
  claimed: string[]
}

declare module '@sdk' {
  interface Services {
    'rating:island': IslandRating
  }
  interface Registries {
    'rating:milestones': MilestoneDef
  }
  interface GameEvents {
    /** The morning's count gave another number of stars than the day before. */
    'rating:changed': { stars: number; before: number }
  }
}

const MilestoneSchema = z.object({
  id: z.string(),
  stars: z.number().int().min(1).max(10),
  bells: z.number().int().min(0).default(0),
  gift: z.object({ item: z.string(), count: z.number().int().min(1).default(1) }).optional(),
})

export default definePlugin({
  id: 'rating',
  version: '0.1.0',
  description: 'Рейтинг острова: звёзды за посадки и вещи, вклад каждого критерия и награды за звёзды',
  dependsOn: ['items'],
  optionalDependsOn: ['decor', 'garden', 'meadow', 'mail', 'economy'],

  setup(api) {
    const rules = api.config.define(RulesSchema)
    const milestones = api.createRegistry<MilestoneDef>('rating:milestones', MilestoneSchema)
    const fresh = (): RatingState => ({ stars: -1, claimed: [] })
    let state = fresh()
    api.save.register<RatingState>({ version: 1, save: () => state, load: (d) => (state = { ...fresh(), ...d }) })
    api.events.on('session:started', () => {
      if (!api.save.hasData) state = fresh()
    })

    const census = (): Census => {
      const pieces = api.services.find('decor:pieces') ?? null
      const things: Thing[] = []
      for (const e of api.entities.query('decor', 'transform')) {
        // the player's own, out in the open: rooms and what belongs to the island don't count
        if (api.interiors.roomAt(e.transform.x, e.transform.z) || api.hooks.run('decor:fixed', false, { entity: e })) continue
        const { piece, variant, pattern, finish } = e.decor
        const palette = pieces?.of(pieces.itemId(piece, variant))?.variant.palette
        const color = finish?.color ?? palette?.p ?? (palette && Object.values(palette).find((c) => c.startsWith('#')))
        things.push({ piece, style: color ? styleOf(color, rules.styles) : 'plain', quality: finish?.quality ?? (pattern ? 'patterned' : 'normal') })
      }
      let flowers = 0
      for (const e of api.entities.query('flower')) if (!e.flower.wild) flowers++
      return { bushes: api.services.find('meadow:bushes')?.planted() ?? 0, flowers, things }
    }
    const now = () => rate(census(), rules)
    api.services.provide('rating:island', { now, about: (id) => ({ name: t(`rt.${id}`), tip: t(`rt.${id}.tip`) }) })

    // Each morning: has the number of stars changed, and is a star there for the first time?
    api.events.on('time:day', ({ dayIndex }) => {
      if (!api.time.claim(`rating:morning:${dayIndex}`)) return
      const { stars } = now()
      const before = state.stars
      state.stars = stars
      if (before >= 0 && stars !== before) {
        api.ui.notify(t(stars > before ? 'rt.rose' : 'rt.fell', { stars }), { icon: 'star' })
        api.events.emit('rating:changed', { stars, before })
      }
      const mail = api.services.find('mail:box') ?? null
      for (const m of milestones.all()) {
        const wallet = api.services.find('economy:wallet')
        // (nothing to give it with: it waits)
        if (m.stars > stars || state.claimed.includes(m.id) || (m.gift && !mail) || (m.bells && !wallet)) continue
        state.claimed = [...state.claimed, m.id]
        if (m.bells) wallet?.add(m.bells)
        mail?.send({
          from: t('rt.from'),
          text: t(m.gift ? 'rt.letter.gift' : 'rt.letter.bells', { stars: m.stars, bells: m.bells }),
          ...(m.gift ? { gift: m.gift } : {}),
        })
      }
    })

    api.commands.register({
      name: 'rating',
      description: 'Рейтинг острова: звёзды, очки и вклад каждого критерия',
      run: () => {
        const r = now()
        return [
          `${r.stars}/10 ★ (${r.score}${r.next === null ? '' : ` → ${r.next}`})`,
          ...r.parts.map((p) => `${p.id.padEnd(8)} ${p.points.toFixed(1)}/${p.max} (${p.amount.toFixed(1)})`),
        ].join('\n')
      },
    })
  },
})
