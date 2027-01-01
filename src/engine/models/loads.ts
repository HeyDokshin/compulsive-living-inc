import { FileLost } from '../assets/files'

/** What is on its way from the game's files: how much of it there is still to come, and how much has come so far. */
export class Loads {
  pending = 0
  done = 0
  /** Those that could not be had since a place was last asked to be whole: what is without them is built again then. */
  lost = 0
  /** Characters whose file came and could not be read (a phone short of memory): asked for again in play like the lost, but no place waits for them. */
  unread = 0
  /** There are some of either kind. */
  onLost: (() => void) | null = null
  /** All that was asked for has come, and nobody lacks anything. */
  onWhole: (() => void) | null = null

  /** Is it only that the file could not be had now? Then it is forgotten that it was asked for, and the next who wants it asks again. */
  isLost(error: unknown, forget: () => void): boolean {
    if (!(error instanceof FileLost)) return false
    this.lost++
    forget()
    this.onLost?.()
    return true
  }

  /** A character that is not there, for one reason or the other. */
  missed(error: unknown, forget: () => void): void {
    if (this.isLost(error, forget)) return
    this.unread++
    this.onLost?.()
  }

  track<T>(load: Promise<T>): Promise<T> {
    this.pending++
    void load.then(this.end, this.end)
    return load
  }

  private readonly end = (): void => {
    this.pending--
    this.done++
    // (whoever asked for it says after this, and before that, whether it was lost)
    if (!this.pending) queueMicrotask(this.whole)
  }

  private readonly whole = (): void => {
    if (!this.pending && !this.lost && !this.unread) this.onWhole?.()
  }
}
