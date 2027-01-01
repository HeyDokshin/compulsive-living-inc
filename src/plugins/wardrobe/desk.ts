/** What the pages of the atelier's window work with: the character as they are now, what there is to choose, and the ways to change them. */
import { t, useRef, useState, type Entity, type PluginApi, type Signal } from '@sdk'
import type { Kept } from './closet'
import { bodyIn, fitted, wear, type Change, type Dyed, type Model } from './dress'
import { anyone } from './dice'
import { stockOf, type Body, type Stock } from './options'
import { PARTS, type Part } from './pages'
import { dressed } from './player'
import { Steps } from './steps'
import type { Trying } from './trying'

/** So many changes can be taken back. */
const BACK = 60

/** What is kept with the island. */
export interface Closet {
  readonly outfits: Signal<readonly Kept[]>
  /** Colours mixed, the last first. */
  readonly colors: Signal<readonly string[]>
  /** So many outfits are kept… */
  readonly max: number
  /** …and a colour just mixed goes among them. */
  mix(color: string): void
}

export interface Rules {
  api: PluginApi
  closet: Closet
  trying: Trying
  /** What the dice leave alone. */
  locks: Signal<ReadonlySet<Part>>
  /** How often somebody at random has a thing on, for each place (0…1); how often something of their own in build and face. */
  things: number
  own: number
  /** Somebody at random has no coat nearer to a neighbour's than this (0…1). */
  coat: number
}

/** What was done and is not told yet (a slider on its way), to be told at once; null: nothing. */
export interface Pending {
  current: (() => void) | null
}

export interface Desk extends Rules {
  me: Entity
  now: Model
  body: Body
  stock: Stock
  /** Another number whenever the character became another at once (taken back, at random, an outfit): what was being done to a part of the one before is over. */
  whole: number
  pending: Pending
  /**
   * Change the character. `big`: into another whole (they jump for joy). `go`: changes of one go (a slider dragged) are
   * taken back as one.
   */
  apply(change: Change, how?: { big?: boolean; go?: string }): void
  /** Change the outfits kept; it can be taken back like all else. */
  file(outfits: readonly Kept[], go?: string): void
  /** The colours to choose from for something dyed: its own, those of the content (`fur`: for fur), those mixed, and the one it has now. */
  colorsOf(d: Pick<Dyed, 'own'>, channel: string, now?: string, fur?: boolean): string[]
  /** Take back, make again (none: there is nothing to), somebody at random. */
  undo?(): void
  redo?(): void
  roll(): void
}

/** How everything stood before a step. */
interface Stand {
  model: Model
  outfits: readonly Kept[]
}

/** All there is to choose from here, for these models. */
export function stockHere(api: PluginApi): Stock {
  const { models } = api.render
  return stockOf(api.findRegistry('wardrobe:options')?.all() ?? [], {
    get: (id) => api.registry('models').get(id),
    headsFor: (id) => models.headsFor(id),
    faceAllows: (id) => models.faceAllows(id),
    buildLimits: (id) => models.buildLimits(id),
    marks: api.registry('marks').all(),
  })
}

/** Null: there is nobody to dress. */
export function useDesk(rules: Rules): Desk | null {
  const [, redraw] = useState(0)
  const [whole, setWhole] = useState(0)
  const kept = useRef<Steps<Stand> | null>(null)
  const steps = (kept.current ??= new Steps(BACK))
  const pending: Pending = useRef(null)
  const { api, closet, trying, locks, things, own, coat } = rules
  const me = dressed(api)
  // (the window may be drawn once more while the game is put together anew, before it is closed)
  if (!me?.model || !api.findRegistry('wardrobe:options')) return null
  const now = me.model
  const stock = stockHere(api)

  const stand = (): Stand => ({ model: me.model!, outfits: closet.outfits.value })
  const show = (model: Model) => {
    if (model !== me.model) {
      me.model = model
      api.render.views.refresh(me)
    }
    redraw((n) => n + 1)
  }
  const go = (to: Stand | undefined) => {
    if (!to) return
    closet.outfits.value = to.outfits
    setWhole((n) => n + 1)
    show(to.model)
  }
  const apply: Desk['apply'] = (change, { big = false, go } = {}) => {
    // (a press comes after what a slider still had to say)
    if (!go) pending.current?.()
    const before = stand()
    const worn = wear(before.model, change)
    const model = fitted(worn, bodyIn(stock, worn))
    if (JSON.stringify(model) === JSON.stringify(before.model)) return
    const first = steps.did(before, go)
    show(model)
    if (big) setWhole((n) => n + 1)
    // the character likes it: a smile (but not over a face that is being tried on, nor eyes that are being chosen), and a little hop for a whole new look
    if (first && trying.mood.value === 'neutral' && (big || !change.face))
      api.services.find('faces:control')?.show(me, api.random() < 0.5 ? 'happy' : 'joy', 1.6)
    if (big && me.biped && !me.biped.action) me.biped.action = { name: 'cheer', t: 0 }
  }
  return {
    ...rules,
    me,
    now,
    body: bodyIn(stock, now),
    stock,
    whole,
    pending,
    apply,
    file: (outfits, go) => {
      steps.did(stand(), go)
      closet.outfits.value = outfits
      redraw((n) => n + 1)
    },
    colorsOf: (d, channel, color, fur = false) => {
      const samples = stock.options.flatMap((o) => (o.kind === 'color' && o.channel === channel && o.fur === fur ? [o.color] : []))
      const all = [d.own, ...samples, ...closet.colors.value, ...(color ? [color] : [])]
      return all.filter((c, i) => all.findIndex((other) => other.toLowerCase() === c.toLowerCase()) === i)
    },
    undo: steps.canBack ? () => (pending.current?.(), go(steps.back(stand()))) : undefined,
    redo: steps.canForth ? () => (pending.current?.(), go(steps.forth(stand()))) : undefined,
    roll: () => {
      pending.current?.()
      if (PARTS.every((part) => locks.value.has(part))) return api.ui.toast(t('Всё под замком: открой хотя бы один.'))
      apply(
        anyone({
          stock,
          random: api.random,
          things,
          own,
          coat,
          neighbours: api.findRegistry('villagers:villagers')?.all(),
          now: me.model!,
          locked: locks.value,
        }),
        { big: true },
      )
    },
  }
}
