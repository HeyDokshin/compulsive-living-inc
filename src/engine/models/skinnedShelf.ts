/** What is loaded once for everyone who shows it and is heavy to keep: freed some time after the last of them. */

/** One thing of a shelf; whoever has taken it gives this back. */
export interface Kept<T> {
  readonly key: string
  readonly coming: Promise<T | null>
  /** Null: still on its way, or it could not be had. */
  thing: T | null
  /** No longer on its way. */
  came: boolean
  users: number
  /** Seconds nobody has used it. */
  idle: number
  /** Somebody had it for longer than a picture. */
  lasting: boolean
}

/** What was wanted for a picture alone goes this soon (seconds): the next pictures of a page may want it too. */
const BRIEF = 20

/**
 * Who takes a thing is its user from that moment on, whether it is there already or not, until they give it back:
 * once for each time it was taken.
 */
export class Shelf<T> {
  private readonly kept: Kept<T>[] = []

  constructor(private readonly free: (thing: T) => void) {}

  /**
   * The thing of this name, loaded if it isn't here; `brief`: for a picture. One that turned out not to be readable (null) is
   * asked for again only after `tidy` or `forgetMissing` has forgotten it; one whose load failed (rejected), by the next who takes it.
   */
  take(key: string, load: () => Promise<T | null>, brief = false): Kept<T> {
    let k = this.kept.find((one) => one.key === key)
    if (!k) this.kept.push((k = this.bring(key, load)))
    k.users++
    k.lasting ||= !brief
    return k
  }

  giveBack(k: Kept<T>): void {
    if (k.users === 0) return
    k.users--
    k.idle = 0
  }

  /** Every so often, `dt` seconds after the last time: frees what nobody has used for `keep` seconds (for a picture: `BRIEF`), and forgets what could not be had (0: nothing ever). */
  tidy(dt: number, keep: number): void {
    if (keep <= 0) return
    for (let i = this.kept.length - 1; i >= 0; i--) {
      const k = this.kept[i]!
      if (k.users > 0 || !k.came || (k.idle += dt) < (k.lasting ? keep : Math.min(keep, BRIEF))) continue
      this.kept.splice(i, 1)
      if (k.thing) this.free(k.thing)
    }
  }

  /** What could not be had and nobody holds on to any more is asked for again by the next who takes it. */
  forgetMissing(): void {
    for (let i = this.kept.length - 1; i >= 0; i--) {
      const k = this.kept[i]!
      if (k.came && !k.thing && k.users === 0) this.kept.splice(i, 1)
    }
  }

  /** Frees everything, used or not; what is still on its way, as soon as it comes. */
  clear(): void {
    for (const { thing } of this.kept.splice(0)) if (thing) this.free(thing)
  }

  /** Done when all that was asked for so far has come (or could not). */
  async settled(): Promise<void> {
    await Promise.all(this.kept.map((k) => k.coming))
  }

  private bring(key: string, load: () => Promise<T | null>): Kept<T> {
    const coming = load().then(
      (thing) => {
        k.came = true
        if (this.kept.includes(k)) return (k.thing = thing)
        // (cleared meanwhile: this one is nobody's to free later)
        if (thing) this.free(thing)
        return null
      },
      () => {
        const at = this.kept.indexOf(k)
        if (at >= 0) this.kept.splice(at, 1)
        return null
      },
    )
    const k: Kept<T> = { key, coming, thing: null, came: false, users: 0, idle: 0, lasting: false }
    return k
  }
}
