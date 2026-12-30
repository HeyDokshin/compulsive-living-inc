import { FileLost } from '../assets/files'

/** What is on its way from the game's files: how much of it there is still to come, and how much has come so far. */
export class Loads {
  pending = 0
  done = 0
  /** Those that could not be had since a place was last asked to be whole: what is without them is built again then. */
  lost = 0
  onLost: (() => void) | null = null

  /** Is it only that the file could not be had now? Then it is forgotten that it was asked for, and the next who wants it asks again. */
  isLost(error: unknown, forget: () => void): boolean {
    if (!(error instanceof FileLost)) return false
    this.lost++
    forget()
    this.onLost?.()
    return true
  }

  track<T>(load: Promise<T>): Promise<T> {
    this.pending++
    void load.then(this.end, this.end)
    return load
  }

  private readonly end = (): void => {
    this.pending--
    this.done++
  }
}
