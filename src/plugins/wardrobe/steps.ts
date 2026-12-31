/** Steps that can be taken back and made again. Pure. */
export class Steps<T> {
  private readonly past: T[] = []
  private later: T[] = []
  /** The go the last step was made in. */
  private go: string | undefined

  constructor(private readonly most: number) {}

  /** Something was done; `before`: how it was. Steps of one go (`go`: a slider dragged, a name typed) are one: false for all but its first. */
  did(before: T, go?: string): boolean {
    if (go !== undefined && go === this.go) return false
    this.go = go
    this.past.push(before)
    if (this.past.length > this.most) this.past.shift()
    this.later = []
    return true
  }

  /** How it was a step ago (it is `now` so); nothing: there is no step to take back. */
  back(now: T): T | undefined {
    return this.move(this.past, this.later, now)
  }

  /** How it was before that was taken back. */
  forth(now: T): T | undefined {
    return this.move(this.later, this.past, now)
  }

  private move(from: T[], to: T[], now: T): T | undefined {
    if (!from.length) return undefined
    this.go = undefined
    to.push(now)
    return from.pop()
  }

  get canBack(): boolean {
    return this.past.length > 0
  }

  get canForth(): boolean {
    return this.later.length > 0
  }
}
