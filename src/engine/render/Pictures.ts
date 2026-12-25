/** Pictures asked for of the frame about to be drawn (a photo, the map's island). */
export class Pictures {
  private readonly waiting: Array<(b: Blob | null) => void> = []

  get wanted(): boolean {
    return this.waiting.length > 0
  }

  ask(): Promise<Blob | null> {
    return new Promise((resolve) => this.waiting.push(resolve))
  }

  /** Right after the frame, before the browser clears the drawing buffer. */
  give(canvas: HTMLCanvasElement): void {
    if (!this.waiting.length) return
    const all = this.waiting.splice(0)
    canvas.toBlob((b) => all.forEach((fn) => fn(b)), 'image/png')
  }
}
