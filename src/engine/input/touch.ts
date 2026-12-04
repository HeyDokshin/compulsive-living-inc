/**
 * Touch gestures (pure, tested in tests/touch.test.ts). Fingers on the game picture become what the
 * mouse and the wheel would do, so gameplay code needs nothing new:
 * - one finger: the left button at that point — a tap walks there, holding sneaks after the finger;
 * - two fingers: pinch to zoom, turn them to rotate the camera by a step.
 * A second finger ends the press; nothing presses again until every finger is up.
 */

export interface GestureOut {
  /** Where the pressing finger is (client pixels). */
  point(x: number, y: number): void
  /** The one finger went down / came up (like the left mouse button). */
  down(): void
  up(): void
  /** Two fingers: zoom by this factor (above 1 = fingers apart = closer). */
  pinch(factor: number): void
  /** Two fingers turned past a step: +1 clockwise on screen, -1 the other way. */
  twist(dir: 1 | -1): void
}

type Phase = 'none' | 'press' | 'pinch' | 'done'

export class TouchGestures {
  private fingers = new Map<number, { x: number; y: number }>()
  private phase: Phase = 'none'
  private dist = 0
  private angle = 0
  private turned = 0

  /** `twistStep`: how far (radians) two fingers turn for one camera step. */
  constructor(
    private out: GestureOut,
    public twistStep = 0.6,
  ) {}

  get active(): number {
    return this.fingers.size
  }

  start(id: number, x: number, y: number): void {
    this.fingers.set(id, { x, y })
    if (this.fingers.size === 1 && this.phase === 'none') {
      this.phase = 'press'
      this.out.point(x, y)
      this.out.down()
    } else if (this.fingers.size >= 2) {
      if (this.phase === 'press') this.out.up()
      this.phase = 'pinch'
      this.measure()
      this.turned = 0
    }
  }

  move(id: number, x: number, y: number): void {
    const f = this.fingers.get(id)
    if (!f) return
    f.x = x
    f.y = y
    if (this.phase === 'press') this.out.point(x, y)
    else if (this.phase === 'pinch' && this.fingers.size >= 2) {
      const prevDist = this.dist
      const prevAngle = this.angle
      this.measure()
      if (prevDist > 0 && this.dist > 0) this.out.pinch(this.dist / prevDist)
      const d = Math.atan2(Math.sin(this.angle - prevAngle), Math.cos(this.angle - prevAngle))
      this.turned += d
      if (Math.abs(this.turned) >= this.twistStep) {
        this.out.twist(this.turned > 0 ? 1 : -1)
        this.turned = 0
      }
    }
  }

  end(id: number): void {
    if (!this.fingers.delete(id)) return
    if (this.fingers.size === 0) {
      if (this.phase === 'press') this.out.up()
      this.phase = 'none'
    } else if (this.phase === 'pinch') {
      if (this.fingers.size >= 2) this.measure()
      else this.phase = 'done' // one finger left after a pinch: it does nothing until lifted
    }
  }

  /** Every finger gone at once (the page lost focus, the browser took the touch). */
  cancel(): void {
    if (this.phase === 'press') this.out.up()
    this.fingers.clear()
    this.phase = 'none'
  }

  /** Distance and angle between the first two fingers. */
  private measure(): void {
    const it = this.fingers.values()
    const a = it.next().value!
    const b = it.next().value!
    this.dist = Math.hypot(b.x - a.x, b.y - a.y)
    this.angle = Math.atan2(b.y - a.y, b.x - a.x)
  }
}
