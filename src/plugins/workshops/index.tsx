import { definePlugin, z, signal, registerStrings, t, Dye, dyePalette } from '@sdk'
import type { Desk } from './desk'
import { setupGallery } from './gallery'
import { tradeSchema, albumSchema, record, type Album, type Trade } from './progress'
import { installRooms } from './rooms'
import { setupStudio } from './studio'
import { setupTalk } from './talk'
import en from './workshops.en.json'
registerStrings('en', en)
declare module '@sdk' {
  interface GameEvents {
    'workshops:displayed': { key: string }
  }
  interface Registries {
    'workshops:trades': Trade
  }
}
const money = z.number().int().nonnegative()
export const config = z.object({
  colors: z.array(Dye).nonempty().default(dyePalette),
  cost: z.object({ normal: money.default(10), whimsical: money.default(30), mythical: money.default(60), patterned: money.default(40) }).prefault({}),
  orderReward: money.default(120),
  showReward: money.default(240),
  projectReward: money.default(360),
  /** Walls of a workshop and of the exhibition hall (blocks): about two player heights. */
  wallHeight: z.number().int().min(2).max(8).default(3).meta({ label: 'wall height', step: 1 }),
  /** The close-up of a talk with a mentor. */
  talk: z
    .object({
      /** The camera stands no further round from the front of the counter than this (degrees). */
      most: z.number().min(10).max(90).default(58),
      /** How much later what stands before the two is cut away then (blocks). */
      room: z.number().min(0).max(4).default(0.8),
    })
    .prefault({}),
  /** The mentors' work at their tools. */
  craft: z
    .object({
      /** Seconds one cycle of the work takes. */
      cycle: z.number().positive().default(4.5),
      /** Seconds the tool takes to stop for a talk, and to start again. */
      settle: z.number().positive().default(0.6),
      /** Seconds the hands take to leave the tool: only then do they turn or go. No less than the engine blends them in (`render.characters.blend`). */
      letGo: z.number().min(0).max(2).default(0.3),
    })
    .prefault({}),
  /** The mentors themselves. */
  keeper: z
    .object({
      /** How fast they walk behind the counter (blocks/s). */
      pace: z.number().min(0.3).max(4).default(1.65).meta({ label: 'mentor pace', step: 0.05 }),
      /** How fast they turn (1/s), and seconds between nods in a talk. */
      turn: z.number().min(1).max(30).default(9).meta({ label: 'mentor turning', step: 0.5 }),
      nods: z.number().min(1).max(30).default(5).meta({ label: 'mentor nods (s)', step: 0.5 }),
      /** This near (blocks) someone has them stay where they are and look up. */
      near: z.number().min(0).max(8).default(2.5).meta({ label: 'mentor notices (blocks)', step: 0.1 }),
      /** How far they step back from the tool to talk (blocks). */
      stepBack: z.number().min(0).max(0.45).default(0.3).meta({ label: 'step back from the tool', step: 0.05 }),
    })
    .prefault({}),
})
export type Settings = z.infer<typeof config>
const fresh = () => albumSchema.parse({})
export default definePlugin({
  id: 'workshops',
  version: '1.0.0',
  description: 'Мастерские острова',
  dependsOn: ['crafting', 'economy', 'rooms', 'museum'],
  optionalDependsOn: ['phone', 'patterns', 'cutscene', 'characters', 'faces'],
  setup(api) {
    const cfg = api.config.define(config)
    const trades = api.createRegistry<Trade>('workshops:trades', tradeSchema)
    const album = signal<Album>(fresh())
    const at: Desk['at'] = signal({ trade: '', page: 'bench' })
    const station = (piece?: string) => trades.all().find((b) => b.project === piece)
    const interactions = api.registry('interactions')
    interactions.register({
      id: 'workshops:use',
      entity: 'decor',
      priority: 40,
      anim: 'none',
      sound: 'ui:open',
      label: (ctx) => t(station(ctx.target?.decor?.piece)?.name ?? 'Мастерские'),
      when: (ctx) => !!station(ctx.target?.decor?.piece),
      run: (ctx) => {
        at.value = { trade: station(ctx.target?.decor?.piece)?.id ?? '', page: 'bench' }
        api.ui.open('workshops:studio')
      },
    })
    interactions.register({
      id: 'workshops:take',
      entity: 'decor',
      button: 'secondary',
      priority: 20,
      anim: 'pickup',
      sound: 'core:pickup',
      label: () => t('Забрать'),
      when: (ctx) => !!station(ctx.target?.decor?.piece),
      run: (ctx) => !!ctx.target && api.services.get('decor:pieces').take(ctx.actor, ctx.target),
    })
    api.events.on('session:started', () => {
      at.value = { trade: '', page: 'bench' }
    })

    api.save.register<Album>({
      version: 2,
      migrations: { 1: (d) => albumSchema.parse(d) },
      save: () => album.value,
      load: (data) => {
        album.value = albumSchema.parse(data)
      },
    })
    api.events.on('session:started', () => {
      if (!api.save.hasData) album.value = fresh()
    })
    // the artisan is talked to, the benches are worked at
    const open = (id: string, artisan: boolean) => {
      at.value = { trade: id, page: 'bench' }
      api.ui.open(artisan ? 'workshops:talk' : 'workshops:studio')
    }
    const talkOf = () => (api.ui.openId.peek() === 'workshops:talk' ? at.peek().trade : null)
    const atHome = api.services.find('rooms:kit') ? installRooms(api, album, open, talkOf, cfg) : () => null
    const desk: Desk = { api, cfg, album, at, line: signal(null), atHome }
    api.events.on('crafting:crafted', ({ recipe, item, actor }) => {
      if (actor.player && !album.peek().works[recipe] && trades.all().some((b) => b.recipes.includes(recipe))) album.value = record(album.value, recipe, item)
    })
    setupTalk(desk)
    setupStudio(desk)
    setupGallery(desk)
  },
})
