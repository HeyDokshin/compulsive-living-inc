/** What is on its way from the game's files: how much of it there is still to come, and how much has come so far. */
export class Loads {
  pending = 0
  done = 0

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
