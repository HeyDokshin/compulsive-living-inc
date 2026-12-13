export type Dispose = () => void

/** Collects cleanup callbacks and runs them in reverse order. */
export class DisposableStack {
  private items: Dispose[] = []

  add(fn: Dispose): Dispose {
    let active = true
    const release: Dispose = () => {
      if (!active) return
      active = false
      const i = this.items.indexOf(release)
      if (i >= 0) this.items.splice(i, 1)
      fn()
    }
    this.items.push(release)
    return release
  }

  dispose(): void {
    const items = this.items.reverse()
    this.items = []
    for (const fn of items) {
      try {
        fn()
      } catch (e) {
        console.error('[dispose]', e)
      }
    }
  }
}
