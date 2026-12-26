/**
 * Crafting at the workbench. Recipes are data (content/crafting/crafting.recipes.json5): a decor piece
 * (you choose its color) or a plain item, from items or tags. Some are known from the start, the
 * rest come on recipe cards (`crafting:card_<name>`, sold in the shop) — hold one and press the
 * action key to learn it. Paint repaints a decor piece in another color.
 * The workbench is given once the introduction is over: Капа sets it down next to the player and
 * teaches a recipe card and the first thing made (`crafting:lesson`). The lesson is claimed, so going
 * back in time doesn't give it again; islands from before it simply have their bench.
 */
import { type ComponentChildren, t, definePlugin, phrase, signal, z, type Entity, type Ingredient, type RegistryEntry } from '@sdk'
import { Bench } from './bench'

export interface RecipeDef extends RegistryEntry {
  /** A decor piece (pick a color when crafting)… */
  piece?: string
  /** …or a plain item. */
  item?: string
  count: number
  ingredients: Ingredient[]
  /** Known from the start, from a card (sold in the shop), or only from whoever shares it (a neighbour's story). */
  learned: 'start' | 'card' | 'shared'
  cardPrice: number
}

export interface Crafting {
  knows(recipeId: string): boolean
  learn(recipeId: string): boolean
  /** Item id of a recipe's card. */
  cardOf(recipeId: string): string
}

declare module '@sdk' {
  interface Registries {
    'crafting:recipes': RecipeDef
  }
  interface Services {
    'crafting:workshop': (ids: string[], store: (id: string, count: number) => void) => ComponentChildren
    'crafting:book': Crafting
  }
  interface GameEvents {
    'crafting:crafted': { actor: Entity; recipe: string; item: string; count: number }
  }
}

const RecipeSchema = z.looseObject({
  id: z.string(),
  tags: z.array(z.string()).optional(),
  piece: z.string().optional(),
  item: z.string().optional(),
  count: z.number().int().min(1).default(1),
  ingredients: z.array(z.object({ item: z.string().optional(), tag: z.string().optional(), count: z.number().int().min(1).default(1) })).min(1),
  learned: z.enum(['start', 'card', 'shared']).default('start'),
  cardPrice: z.number().int().min(0).default(500),
})

const Config = z.object({
  /** Decor piece that works as a workbench. */
  benchPiece: z.string().default('decor:workbench'),
  /** Item spent to repaint a piece. */
  paint: z.string().default('crafting:paint'),
  /** Made in one go at the most. */
  most: z.number().int().min(1).max(99).default(20).meta({ label: 'made in one go at the most', step: 1 }),
  /** Keep this many cells around the starting workbench free of big buildings. */
  clearance: z.number().int().min(0).max(10).default(4).meta({ step: 1 }),
  /** The lesson's recipe (a card one: learned from the card it gives). */
  lessonRecipe: z.string().default('crafting:bonfire'),
  /** After the introduction, the lesson waits this long (s) outdoors. */
  lessonDelay: z.number().min(0).max(60).default(2.5).meta({ label: 'lesson delay (s)', step: 0.5 }),
})
export type CraftingConfig = z.infer<typeof Config>

export const cardId = (recipeId: string) => `crafting:card_${recipeId.split(':').pop()}`

export default definePlugin({
  id: 'crafting',
  version: '0.1.0',
  description: 'Крафт: верстак, рецепты и открытки с рецептами, перекраска поделок',
  dependsOn: ['items', 'decor'],
  // placed after the museum, the shop and the sell box so the workbench doesn't take their spots
  optionalDependsOn: ['museum', 'economy', 'shop', 'daily', 'onboarding', 'scenes', 'visitors'],

  setup(api) {
    const cfg = api.config.define(Config)
    const recipes = api.createRegistry<RecipeDef>('crafting:recipes', RecipeSchema)
    const decor = () => api.services.get('decor:pieces')
    const known = new Set<string>()
    /** The recipe learned last, until it is made: the bench opens on it. */
    const fresh = signal<string | null>(null)
    /** An island from before the lesson (its bench was already there): the lesson counts as had. */
    let before = false
    api.save.register<{ known: string[]; before?: boolean }>({
      version: 2,
      save: () => ({ known: [...known], before }),
      // v1 was the known recipes alone, on islands that had their bench from the start
      migrations: { 1: (d) => ({ known: d as string[], before: true }) },
      load: (d) => {
        known.clear()
        fresh.value = null
        for (const id of d.known) known.add(id)
        before = !!d.before
      },
    })

    const resultName = (r: RecipeDef) => (r.piece ? decor().get(r.piece)?.name : api.registry('items').get(r.item ?? '')?.name) ?? r.id
    const book: Crafting = {
      knows: (id) => known.has(id) || recipes.get(id)?.learned === 'start',
      learn: (id) => {
        if (book.knows(id)) return false
        known.add(id)
        fresh.value = id
        return true
      },
      cardOf: cardId,
    }
    api.services.provide('crafting:book', book)

    // Recipe cards: one item per card recipe.
    const cards = new Map<string, string>() // card item → recipe
    const registerCards = () => {
      const items = api.registry('items')
      cards.clear()
      for (const r of recipes.all()) {
        if (r.learned !== 'card') continue
        const id = cardId(r.id)
        cards.set(id, r.id)
        if (items.has(id)) continue
        items.register({
          id,
          name: phrase(() => t('Рецепт: {name}', { name: t(resultName(r)) })),
          description: 'Возьмите в руки и нажмите действие, чтобы выучить.',
          stack: 1,
          model: 'crafting:card',
          price: r.cardPrice,
          tags: ['crafting:cards'],
          held: { tilt: 0, scale: 1 },
          ground: { lie: false },
        })
      }
    }
    api.events.on('content:loaded', registerCards)
    registerCards()

    const inventory = () => api.services.get('items:inventory')
    const interactions = api.registry('interactions')
    interactions.register({
      id: 'crafting:learn',
      tool: '#crafting:cards',
      priority: 90,
      anim: 'none',
      label: 'Выучить рецепт',
      run: (ctx) => {
        const recipe = cards.get(ctx.held ?? '')
        const r = recipe ? recipes.get(recipe) : undefined
        if (!r) return false
        if (!book.learn(r.id)) {
          api.ui.toast(t('Этот рецепт вы уже знаете.'))
          return false
        }
        inventory().remove(ctx.actor, ctx.held!, 1)
        api.ui.notify(`${t('Новый рецепт')}: ${t(resultName(r))}! ${t('Смастерить можно на верстаке.')}`, { icon: '📜' })
        api.audio.play('ui:pop')
      },
    })
    interactions.register({
      id: 'crafting:bench',
      entity: 'decor',
      priority: 40,
      anim: 'none',
      sound: 'ui:open',
      label: () => t('Мастерить'),
      when: (ctx) => ctx.target?.decor?.piece === cfg.benchPiece,
      run: () => void api.ui.open('crafting:bench'),
    })
    // The bench's main action is making things; taking it away is the lesser one (the player chooses).
    interactions.register({
      id: 'crafting:bench_take',
      entity: 'decor',
      button: 'secondary',
      priority: 20,
      anim: 'pickup',
      sound: 'core:pickup',
      label: 'Забрать верстак',
      when: (ctx) => ctx.target?.decor?.piece === cfg.benchPiece,
      run: (ctx) => decor().take(ctx.actor, ctx.target!),
    })

    // a recipe card in hand is for learning: no choice between that and taking away or turning what stands there
    api.hooks.tap('interaction:resolve', (found, ctx) => (ctx.button === 'secondary' && ctx.held && cards.has(ctx.held) ? null : found))

    api.services.provide('crafting:workshop', (ids, store) => (
      <Bench
        api={api}
        cfg={cfg}
        recipes={() => recipes.all().filter((r) => ids.includes(r.id))}
        fresh={fresh}
        book={book}
        resultName={resultName}
        store={store}
        embedded
      />
    ))
    api.ui.window({
      id: 'crafting:bench',
      get title() {
        return t('Верстак')
      },
      sheet: 'full',
      component: () => <Bench api={api} cfg={cfg} recipes={() => recipes.all()} fresh={fresh} book={book} resultName={resultName} />,
    })

    // --- the workbench and the lesson ------------------------------------------------------------------
    const benches = () => [...api.entities.query('decor')].filter((e) => e.decor.piece === cfg.benchPiece)
    const player = () => api.entities.player()
    /** A free spot for the bench, nearest to (cx, cz) going outwards from `from` cells away. */
    const placeBench = (cx = Math.floor(api.placement.sizeX / 2), cz = Math.floor(api.placement.sizeZ / 2), from = 3) => {
      const at = api.placement.find({ x: cx, z: cz }, { building: true, ground: ['#core:ground'], apart: cfg.clearance }, from)
      return at && decor().place(cfg.benchPiece, 'natural', at.x, at.z, 0)
    }
    const LESSON = 'crafting:lesson'
    const intro = () => api.services.find('onboarding:stage')?.value ?? 'done'
    const scenes = () => api.services.find('scenes:play') ?? null
    let lessonOn = false
    let lessonTimer: ReturnType<typeof setTimeout> | undefined
    /** The lesson's end (or its skip): the bench stays, the card is known, and it's never given again. */
    const finishLesson = () => {
      lessonOn = false
      api.time.claim(LESSON)
      const p = player()
      if (p && !benches().length) placeBench(Math.floor(p.transform.x), Math.floor(p.transform.z), 2)
      book.learn(cfg.lessonRecipe)
      void api.save.saveNow()
    }
    /** What the lesson is played with (null: it is not the time for it, or it was given); the bench is there for it. */
    const stageLesson = (again: boolean) => {
      const p = player()
      if (lessonOn || !p || (!again && api.time.claimed(LESSON)) || intro() !== 'done' || api.interiors.current !== null) return null
      const bench = benches()[0] ?? placeBench(Math.floor(p.transform.x), Math.floor(p.transform.z), 2)
      if (!bench) {
        api.log.warn('no place for the workbench')
        return null
      }
      lessonOn = true
      made.clear()
      const card = cardId(cfg.lessonRecipe)
      const recipe = recipes.get(cfg.lessonRecipe)
      return {
        actors: { bench },
        actions: {
          lead: () => {
            const t = bench.transform
            if (t) api.services.find('visitors:people')?.lead('kapa', { x: Math.floor(t.x), z: Math.floor(t.z) }, 1.5)
          },
          card: () => {
            const inv = inventory()
            if (!book.knows(cfg.lessonRecipe) && !inv.count(p, card)) inv.give(p, card, 1, { fresh: true })
            // into the hands: learning it is one press away
            const slot = p.inventory?.slots.findIndex((x) => x?.id === card) ?? -1
            if (slot >= 0) inv.equip(p, slot)
            for (const ing of recipe?.ingredients ?? []) {
              const lack = ing.item ? ing.count - inv.count(p, ing.item) : 0
              if (ing.item && lack > 0) inv.give(p, ing.item, lack)
            }
          },
          done: finishLesson,
        },
        tasks: {
          'crafting:learn': { check: () => book.knows(cfg.lessonRecipe) },
          'crafting:make': { check: () => made.has(cfg.lessonRecipe) },
        },
      }
    }
    /** Told when there is a moment for it; `again`: asked for, so at once. */
    const lesson = async (again = false) => {
      const s = scenes()
      if (lessonOn || !player() || (!again && api.time.claimed(LESSON)) || intro() !== 'done') return
      // no scenes (a mod took them away): just the bench
      if (!s) return finishLesson()
      if (again) {
        const stage = stageLesson(true)
        if (stage) await s.play(LESSON, { ...stage, interrupt: true })
      } else await s.tell({ topic: 'lesson', teller: 'kapa', script: LESSON, stage: () => stageLesson(false) })
      if (lessonOn) finishLesson()
    }
    /** Recipes made since the lesson began (its last task watches for its own). */
    const made = new Set<string>()
    api.events.on('crafting:crafted', ({ recipe }) => {
      made.add(recipe)
      if (fresh.value === recipe) fresh.value = null
    })
    const later = () => {
      clearTimeout(lessonTimer)
      lessonTimer = setTimeout(() => void lesson(), cfg.lessonDelay * 1000)
    }
    api.events.on('onboarding:stage', ({ stage }) => stage === 'done' && later())
    api.events.on('interior:changed', ({ id }) => id === null && !api.time.claimed(LESSON) && later())
    api.events.on('session:started', ({ loaded }) => {
      lessonOn = false
      if (!api.save.hasData) before = false
      if (before) api.time.claim(LESSON)
      // a new island is saved before its first day begins: on a slow device the lesson would get in first
      if (loaded && !api.time.claimed(LESSON)) later()
    })
    api.events.on('session:created', () => !api.time.claimed(LESSON) && later())
    api.onDispose(() => {
      clearTimeout(lessonTimer)
      lessonOn = false // (a lesson still going is not this plugin's to finish any more)
    })

    api.commands.register({
      name: 'recipes',
      description: 'Рецепты: recipes (список) · recipes all (выучить все) · recipes lesson (урок у верстака ещё раз)',
      usage: '[all | lesson]',
      run: ([what]) => {
        if (what === 'lesson') {
          known.delete(cfg.lessonRecipe)
          void lesson(true)
          return 'урок начинается'
        }
        if (what === 'all') for (const r of recipes.all()) known.add(r.id)
        return recipes
          .all()
          .map((r) => `${book.knows(r.id) ? '✓' : '·'} ${r.id.padEnd(22)} ${resultName(r)}`)
          .join('\n')
      },
    })
  },
})
