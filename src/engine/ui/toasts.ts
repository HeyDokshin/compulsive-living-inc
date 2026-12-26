/**
 * Short messages at the top of the screen, a few at a time so that they never cover the island: the rest wait for
 * their turn (and those on the screen make room sooner). The same words again only start their time anew.
 */
import { signal } from '@preact/signals'
import { iconsIn } from './iconSet'

export interface ToastEntry {
  key: number
  text: string
  /** One of our pictures by its name, an address of an image, or an emoji (`ui.AnyIcon`). */
  icon?: string
  /** How long it stays, ms. */
  ms: number
  /** When it came out (none: it waits). */
  since?: number
  /** On its way out (fading). */
  leaving?: boolean
}

/** On the screen at once. */
export const TOASTS_SHOWN = 2
/** Waiting at the most: older ones are let go. */
const WAITING = 5
/** With others waiting each stays this long, ms. */
const HURRY = 1100

/** The picture a message has, and its words: a picture they begin with stands before them, as large as any other's. */
export function toastParts({ text, icon }: Pick<ToastEntry, 'text' | 'icon'>): { words: string; icon?: string } {
  const first = iconsIn(text)[0]
  if (icon || typeof first !== 'object') return { words: text, icon }
  const words = text.replace(/^\S+\s*/, '')
  return words ? { words, icon: first.icon } : { words: text }
}

export class Toasts {
  /** Those on the screen, then those that wait. */
  readonly list = signal<readonly ToastEntry[]>([])
  private timers = new Map<number, ReturnType<typeof setTimeout>>()

  constructor(
    private nextKey: () => number,
    /** Milliseconds one takes to fade. */
    private fades: number,
    /** One comes out. */
    private onShown: () => void,
  ) {}

  say(text: string, opts: { icon?: string; ms?: number } = {}): void {
    const icon = opts.icon
    const ms = opts.ms ?? 2200
    const same = this.list.value.find((t) => t.text === text && t.icon === icon && !t.leaving)
    if (same) {
      if (same.since === undefined) return
      this.change(same.key, { ms, since: performance.now() })
      return this.time()
    }
    const waiting = this.list.value.filter((t) => t.since === undefined)
    const late = waiting.length >= WAITING ? waiting[0] : undefined
    this.list.value = [...this.list.value.filter((t) => t !== late), { key: this.nextKey(), text, icon, ms }]
    this.time()
  }

  clear(): void {
    for (const id of this.timers.values()) clearTimeout(id)
    this.timers.clear()
    this.list.value = []
  }

  private change(key: number, to: Partial<ToastEntry>): void {
    this.list.value = this.list.value.map((t) => (t.key === key ? { ...t, ...to } : t))
  }

  /** Lets out those there is room for, and sets when each goes. */
  private time(): void {
    for (;;) {
      const out = this.list.value.filter((t) => t.since !== undefined)
      const next = this.list.value.find((t) => t.since === undefined)
      if (!next || out.length >= TOASTS_SHOWN) break
      this.change(next.key, { since: performance.now() })
      this.onShown()
    }
    const crowded = this.list.value.some((t) => t.since === undefined)
    for (const t of this.list.value) {
      if (t.since === undefined || t.leaving) continue
      clearTimeout(this.timers.get(t.key))
      const stays = (crowded ? Math.min(t.ms, HURRY) : t.ms) - this.fades - (performance.now() - t.since)
      this.timers.set(
        t.key,
        setTimeout(() => this.leave(t.key), Math.max(0, stays)),
      )
    }
  }

  private leave(key: number): void {
    this.change(key, { leaving: true })
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key)
        this.list.value = this.list.value.filter((t) => t.key !== key)
        this.time()
      }, this.fades),
    )
  }
}
