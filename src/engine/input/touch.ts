/**
 * Touch gestures (pure, tested in tests/engine/input/touch.test.ts). Fingers on the game picture become what the
 * mouse and the wheel would do, so gameplay code needs nothing new:
 * - one finger: the left button at that point — a tap walks there, holding sneaks after the finger;
 * - two fingers: pinch to zoom, turn them to rotate the camera by a step — or slide both up or down
 *   to tilt it. Which of the two it is, is settled by what they do first and stays so until one is lifted.
 * A second finger ends the press (and calls it off); nothing presses again until every finger is up.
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
  /** Two fingers slid up or down together by this many pixels (down is positive). */
  tilt(dy: number): void
  /** A second finger came down: the press was not one after all. */
  gesture(): void
}

type Phase = 'none' | 'press' | 'pinch' | 'done'

export class TouchGestures {
  private fingers = new Map<number, { x: number; y: number }>()
  private phase: Phase = 'none'
  private dist = 0
  private angle = 0
  private turned = 0
  /** What two fingers do: not clear yet, zoom and turn, or tilt. */
  private two: 'unclear' | 'turn' | 'tilt' = 'unclear'
  /** The first two fingers as the gesture began. */
  private began: Array<{ x: number; y: number }> = []
  private dist0 = 0
  private angle0 = 0
  /** Middle height of the two fingers, last told. */
  private midY = 0

  /** `twistStep`: how far (radians) two fingers turn for one camera step. */
  constructor(
    private out: GestureOut,
    public twistStep = 0.6,
    /** Pixels two fingers move before it is clear what they do. */
    public settle = 10,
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
      if (this.phase === 'press') {
        this.out.gesture()
        this.out.up()
      }
      this.phase = 'pinch'
      this.beginTwo()
    }
  }

  move(id: number, x: number, y: number): void {
    const f = this.fingers.get(id)
    if (!f) return
    f.x = x
    f.y = y
    if (this.phase === 'press') this.out.point(x, y)
    else if (this.phase === 'pinch' && this.fingers.size >= 2) {
      if (this.two === 'unclear') this.settleTwo()
      if (this.two === 'unclear') return
      if (this.two === 'tilt') {
        const mid = this.middle()
        if (mid !== this.midY) this.out.tilt(mid - this.midY)
        this.midY = mid
        return
      }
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
      if (this.fingers.size >= 2) this.beginTwo()
      else this.phase = 'done' // one finger left after a pinch: it does nothing until lifted
    }
  }

  /** Every finger gone at once (the page lost focus, the browser took the touch). */
  cancel(): void {
    if (this.phase === 'press') this.out.up()
    this.fingers.clear()
    this.phase = 'none'
  }

  private beginTwo(): void {
    this.measure()
    this.two = 'unclear'
    this.turned = 0
    this.dist0 = this.dist
    this.angle0 = this.angle
    this.midY = this.middle()
    const [a, b] = this.fingers.values()
    this.began = [
      { x: a!.x, y: a!.y },
      { x: b!.x, y: b!.y },
    ]
  }

  /** Both the same way up or down — a tilt; apart, together or round each other — zoom and turn. */
  private settleTwo(): void {
    const [a, b] = this.fingers.values()
    const ya = a!.y - this.began[0]!.y
    const yb = b!.y - this.began[1]!.y
    const both = Math.hypot(a!.x - this.began[0]!.x, ya) > 0 && Math.hypot(b!.x - this.began[1]!.x, yb) > 0
    const slid = ya * yb > 0 ? Math.min(Math.abs(ya), Math.abs(yb)) : 0
    this.measure()
    const spread = Math.abs(this.dist - this.dist0)
    const round = (Math.abs(Math.atan2(Math.sin(this.angle - this.angle0), Math.cos(this.angle - this.angle0))) * this.dist) / 2
    const turn = Math.max(spread, round)
    // nothing is emitted yet: zoom and turn go on from where the fingers began
    this.dist = this.dist0
    this.angle = this.angle0
    if (slid >= this.settle && slid >= turn) this.two = 'tilt'
    // one finger heard of, the other not yet (a fast slide comes in two events): wait a little longer
    else if (turn >= (both ? this.settle : this.settle * 2.5)) this.two = 'turn'
  }

  /** Height of the middle between the first two fingers. */
  private middle(): number {
    const it = this.fingers.values()
    return (it.next().value!.y + it.next().value!.y) / 2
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
