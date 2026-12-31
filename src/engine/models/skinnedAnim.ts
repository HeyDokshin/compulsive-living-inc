/** What one skinned character plays: its clips mixed, and the small moves laid over them (breath, lean, glances). */
import { AnimationMixer, LoopOnce, type AnimationClip, Quaternion, Vector3, type AnimationAction, type Bone, type Material, type Object3D } from 'three'
import { BodyLife } from './bodyLife'
import { gaitAt, type GaitShift } from './gaitLayer'
import { bounce, type Off } from './inertia'
import { lay, layOver, type Laid } from './laid'
import { approach, follow, gaitMix, glanceToward, smooth, turned, within, type GaitMix } from './motion'
import { cadence, loopAt } from './rootMotion'
import { FootPlacement, type FootGround, type FootLanding } from './footPlacement'
import { Hands } from './hands'
import { rootBone } from './skinnedTemplate'
import { SoftMotion } from './softMotion'
import { hangingOf, type Hanging } from './softParts'
import { UpperShot } from './upperMoves'
import { LAYS, type Blending, type HandSpot, type Lay, type SkinnedAnim, type Template } from './skinnedTypes'

/** The legs go at most this many times faster than their clip. */
const MOST_HASTE = 3.6

/** Turning this fast (radians/s) one leans all the way; a change of pace (walking paces/s) that does. */
const FULL_TURN = 5
const FULL_PUSH = 6
/** Seconds the lean takes to follow. */
const LEAN_TIME = 0.16
/** One gets tired, and fresh again, in about so many seconds. */
const TIRE_TIME = 1.2
/** Standing on one leg: the hips go over it and down (shares of how high they are). */
const SHIFT_SIDE = 0.055
const SHIFT_DOWN = 0.012

/** A blow shakes the arms this fast and dies down so soon (see `bounce`). */
const JAR_PACE = 46
const JAR_DAMP = 0.26
/** Moves with both hands on the handle (of a thing that has a place for the second), and those with both on something else. */
const BOTH_HANDS: ReadonlySet<string> = new Set(['chop', 'dig'])
const HOLDING_ON: ReadonlySet<string> = new Set(['rowing', 'climb'])
/** Moves of one who stands about with something in the hand: the hand goes on holding it (what lies on the palm would fall). */
const STILL_HOLDING: ReadonlySet<string> = new Set(['peer', 'roll', 'rock'])
/** …and those that leave the hands on what they are on in the world. */
const HANDS_STAY: ReadonlySet<string> = new Set([...STILL_HOLDING, 'nod'])

/** A bone as the clips left it (put back before they play on), the same with what the upper body does by itself (`raise`), and how far off that it still is after a jump of theirs. */
interface Posed {
  bone: Object3D
  bare: Quaternion
  made: Quaternion
  off: Quaternion
}
/** A move asked for while the file is on its way is made if that comes within so many seconds: later it would answer nothing. */
const LATE = 2.5
/** Loops of one who sits: the hips stay on the seat, however long the legs. */
const SITS: ReadonlySet<string> = new Set(['seated', 'seatedWave', 'seatedWaveL', 'writing', 'rowing'])

const NONE = new Quaternion()
const part = new Quaternion()
/** Before the name of a clip played once, among the tracks. */
const ONCE = 'once:'

/** A clip in the mix: how much of it there is now and how much there should be. */
interface Track {
  action: AnimationAction
  weight: number
  target: number
  /** Of a move played once, this frame: how much of the legs and how much of the upper body it has. */
  legs: number
  top: number
  /** …and it on the upper body alone, for what the mixer gives that too little of. */
  upper?: UpperShot
}

/**
 * Everything a character plays, mixed: loops (idle, walk and run by its speed, or one named loop) and
 * a one-shot over them. Each clip's share only ever slides towards its target, so a change of mind
 * halfway through a blend never jumps; the shares always add up to 1.
 */
export class Anim implements SkinnedAnim {
  private mixer: AnimationMixer | null = null
  private feet: FootPlacement | null = null
  private body: Object3D | null = null
  private t: Template | null = null
  private tracks = new Map<string, Track>()
  private loops: Track[] = []
  private shots: Track[] = []
  private shot: Track | null = null
  /** The move asked for while there was no body to make it, and the seconds it is still wanted. */
  private wanted: { name: string; rate: number; left: number } | null = null
  /** Seconds the one-shot still stands where it hit. */
  private stopped = 0
  /** The blow that comes back up the arms (ten degrees each). */
  private readonly jarring: Off = { x: 0, v: 0 }
  /** The named loop; null: by the speed. */
  private named: { name: string; rate: number } | null = null
  private wantedSpeed = 0
  private speed = 0
  private wantedGround: number | undefined
  private going = 0
  /** The ground under the feet as last told, and how much they keep to it. */
  private ground: FootGround | undefined
  private footing = 0
  landed: FootLanding | null = null
  /** Where in the step walking and running are (0…1): one for both, so the feet agree. */
  private step = 0
  private readonly mix: GaitMix = { idle: 1, walk: 0, run: 0 }
  /** What its kind's own gait adds to the walk now. */
  private readonly manner: GaitShift = { roll: 0, side: 0, up: 0 }
  private started = false
  private readonly laid: Partial<Record<Lay, Laid[]>> = {}
  private grabs = false
  private grabbing = 0
  /** The arms' part of `grab`, left and right: one hand may be on something without the other. */
  private readonly armsUp: [Laid[], Laid[]] = [[], []]
  /** What the hands are on in the world (left, right), and how far off they are. */
  private readonly spots: [HandSpot | null, HandSpot | null] = [null, null]
  readonly handGap: [number, number] = [Infinity, Infinity]
  private pulls = false
  /** …or it just walks backwards. */
  private walksBack = false
  /** Every bone the clips move, and the root's place. */
  private posed: Posed[] = []
  private hips: Object3D | null = null
  private readonly hipsBare = new Vector3()
  private readonly hipsOff = new Vector3()
  /** One of another `build.height`: so much higher its hips are, against how high they are in the file's units. */
  private taller = 0
  seat = 0
  /** A clip was wound back while it showed: what is left (1…0) of the way from the pose it was in. */
  private jumped = false
  private jump = 0
  /** Ears, tail, bag. */
  private soft: SoftMotion | null = null
  /** How much of the leaning and the footing there is: none in a named loop. */
  private freed = 1
  /** Which way the view faced last (null: not seen yet) and how fast it turns. */
  private yaw: number | null = null
  private turning = 0
  private leaning = 0
  private readonly life = new BodyLife()
  /** What it was asked to glance toward (`gaze`): the eyes go there too. */
  gazeTarget: Parameters<SkinnedAnim['gaze']>[0] = null
  /** Where the head is held (degrees to the left, up), and how much it is held there rather than left to itself. */
  private headTurn = 0
  private headUp = 0
  private headHeld = false
  private heeding = 0
  private slides = false
  /** How tired it is to be, and is. */
  private tires = 0
  private tired = 0
  /** (one function for all frames) */
  private readonly gazing = (idle: number): number => {
    const to = this.gazeTarget
    const from = this.body?.parent?.position
    return to && from ? glanceToward(idle, this.yaw ?? 0, to.x - from.x, to.y - from.y, to.z - from.z) : idle
  }
  /** Everyone stands in a moment and at a pace of their own. */
  private readonly idleFrom = Math.random()
  private readonly idlePace = 0.9 + Math.random() * 0.2
  private fists: Hands | null = null
  /** Time put by in a frame that was left out. */
  private saved = 0
  private own: readonly Material[] = []
  disposed = false
  /** Gives back the file its body is of: once, when it goes. */
  letGo: (() => void) | null = null
  names: readonly string[] = []

  constructor(private blending: Blending) {}

  /** `own`: materials made for this character alone; they go with it. */
  bind(body: Object3D, t: Template, worn: readonly Hanging[] = [], own: readonly Material[] = []): void {
    this.body = body
    this.own = own
    this.mixer = new AnimationMixer(body)
    this.t = t
    const hips = rootBone(body)
    this.feet = hips ? FootPlacement.bind(body, hips, t.sole, t.soles) : null
    for (const name of LAYS) this.laid[name] = lay(body, t.lays[name])
    this.hips = hips
    if (hips) this.hipsBare.copy(hips.position)
    const { height = 1 } = t
    if (hips) {
      body.updateWorldMatrix(true, true)
      const high = hips.getWorldPosition(new Vector3()).y - body.getWorldPosition(new Vector3()).y
      this.seat = high / height
      if (height !== 1 && hips.position.y > 0) this.taller = (high - this.seat) / hips.position.y
    }
    const hanging = [...hangingOf(body, t.soft), ...worn]
    body.traverse((o) => {
      if ((o as Bone).isBone && !hanging.some((h) => h.object === o))
        this.posed.push({ bone: o, bare: o.quaternion.clone(), made: o.quaternion.clone(), off: new Quaternion() })
    })
    this.soft = hanging.length ? new SoftMotion(body, hanging, Math.floor(this.idleFrom * 2 ** 32)) : null
    const fists = (this.fists = new Hands(body, t))
    const grab = this.laid.grab ?? []
    for (const side of [0, 1] as const) this.armsUp[side] = grab.filter((l) => fists.ofArm(side, l.bone))
    this.laid.grab = grab.filter((l) => !fists.ofArm(0, l.bone) && !fists.ofArm(1, l.bone))
    this.names = [...new Set([...Object.keys(t.roles), ...t.clips.keys()])]
    const { wanted } = this
    this.wanted = null
    if (wanted) this.once(wanted.name, wanted.rate)
  }

  dispose(): void {
    this.disposed = true
    this.letGo?.()
    this.letGo = null
    this.feet = null
    if (this.mixer) {
      this.mixer.stopAllAction()
      if (this.body) this.mixer.uncacheRoot(this.body)
    }
    for (const m of this.own) m.dispose()
    this.own = []
    this.mixer = null
    this.body = null
    this.t = null
    this.tracks.clear()
    this.loops.length = 0
    this.shots.length = 0
    this.shot = null
    this.posed.length = 0
    this.hips = null
    this.soft = null
    this.fists = null
  }

  private clip(name: string): AnimationClip | undefined {
    return this.t?.clips.get(this.t.roles[name] ?? name)
  }

  private track(name: string, list: Track[]): Track | undefined {
    const clip = this.clip(name)
    if (!clip || !this.mixer) return undefined
    // a clip that is looped may be played once over itself: that is another track with an action of its own
    const once = list === this.shots
    const key = once ? ONCE + clip.name : clip.name
    let tr = this.tracks.get(key)
    if (!tr) {
      const taken = this.tracks.has(once ? clip.name : ONCE + clip.name)
      tr = { action: this.mixer.clipAction(taken ? clip.clone() : clip), weight: 0, target: 0, legs: 0, top: 0 }
      tr.action.setEffectiveWeight(0)
      this.tracks.set(key, tr)
    }
    if (!list.includes(tr)) list.push(tr)
    return tr
  }

  has(name: string): boolean {
    return !!this.clip(name)
  }

  seconds(name: string): number | null {
    return this.clip(name)?.duration ?? null
  }

  hit(name: string): number {
    return this.t?.hits[name] ?? 0
  }

  loop(name: string, rate = 1): boolean {
    if (this.mixer && !this.has(name)) return false
    if (this.named?.name === name) this.named.rate = rate
    else this.named = { name, rate }
    return true
  }

  gait(speed: number, ground?: number, back = false): void {
    this.walksBack = back
    this.named = null
    this.wantedGround = ground
    this.wantedSpeed = speed
  }

  gaze(target: Parameters<SkinnedAnim['gaze']>[0]): void {
    this.gazeTarget = target
  }

  head(turn: number | null, up = 0): void {
    this.headHeld = turn !== null
    if (turn === null) return
    this.headTurn = turn
    this.headUp = up
  }

  grab(on: boolean, back = false): void {
    this.grabs = on
    this.pulls = on && back
  }

  hands(left: HandSpot | null, right: HandSpot | null): void {
    this.spots[0] = left
    this.spots[1] = right
  }

  once(name: string, rate = 1): boolean {
    if (!this.mixer && !this.disposed) this.wanted = { name, rate, left: LATE }
    const tr = this.track(name, this.shots)
    if (!tr) return false
    if (this.shot && this.shot !== tr) this.shot.target = 0
    this.shot = tr
    tr.target = 1
    const a = tr.action
    // the same move again before it is over: on from the pose it was in
    if (tr.weight > 0 && a.time > 0) this.jumped = true
    a.reset().setLoop(LoopOnce, 1)
    a.clampWhenFinished = true
    a.timeScale = rate
    a.setEffectiveWeight(tr.weight).play()
    return true
  }

  rest(name: string): void {
    if (this.wanted?.name === name) this.wanted = null
    const clip = this.clip(name)
    if (this.shot && clip && this.shot === this.tracks.get(ONCE + clip.name)) this.shot.target = 0
  }

  jar(degrees: number, hold: number): void {
    this.jarring.v += (degrees / 10) * JAR_PACE
    if (this.shot) this.stopped = hold
  }

  slide(on: boolean): void {
    this.slides = on
  }

  tire(share: number): void {
    this.tires = share
  }

  glad(share: number): void {
    this.soft?.glad(share)
  }

  get holding(): boolean {
    return !!this.fists?.holding
  }

  get soles(): SkinnedAnim['soles'] {
    return this.feet?.spots ?? null
  }

  update(passed: number, ground?: FootGround, far = false): void {
    const mixer = this.mixer
    const t = this.t
    if (!mixer || !t) {
      if (this.wanted && (this.wanted.left -= passed) <= 0) this.wanted = null
      return
    }
    // small in the picture: every other frame
    const dt = passed + this.saved
    if (far && this.saved === 0 && this.started) {
      this.saved = passed
      return
    }
    this.saved = 0
    // how fast it turns, as drawn (put facing another way at once is no turning)
    const yaw = this.body?.parent?.rotation.y ?? 0
    const by = this.yaw === null ? 0 : turned(this.yaw, yaw)
    this.yaw = yaw
    const rate = dt > 0 && Math.abs(by) < 1 ? within(by / dt, FULL_TURN * 2) : 0
    this.turning += (rate - this.turning) * follow(LEAN_TIME, dt)
    const pace = this.speed
    this.speed += (this.wantedSpeed - this.speed) * follow(this.blending.gait, dt)
    const push = dt > 0 ? within((this.speed - pace) / dt / FULL_PUSH, 1) : 0
    for (const tr of this.loops) tr.target = 0
    if (this.named) this.aim(this.named.name, 1, this.named.rate)
    else {
      const m = gaitMix(this.speed, t.walkPace, this.has('run') ? t.runPace : Infinity, this.mix)
      const idle = this.aim('idle', m.idle, this.blending.idleRate * this.idlePace)
      if (idle && !idle.action.isScheduled()) idle.action.time = this.idleFrom * idle.action.getClip().duration
      const walk = this.aim('walk', m.walk, 0)
      const run = this.aim('run', m.run, 0)
      // walking and running step together
      const going = m.walk + m.run
      if (going > 0) {
        const wLasts = walk?.action.getClip().duration ?? 1
        const rLasts = run?.action.getClip().duration ?? wLasts
        // a loop covers this much ground (standing mixed in shortens the steps), at most this often
        const stride = m.walk * t.walkSteps.stride + m.run * t.runSteps.stride
        const most = (MOST_HASTE * (m.walk / wLasts + m.run / rLasts)) / going
        const at = (m.walk * t.walkSteps.stride) / wLasts + (m.run * t.runSteps.stride) / rLasts
        // walking on the spot (against a wall, in the mirror): as fast as the clip was made for
        const own = this.wantedGround ?? (at * this.speed) / (m.walk * t.walkPace + m.run * t.runPace || 1)
        this.going += (own - this.going) * follow(this.blending.gait, dt)
        const by = cadence(this.going, stride, most) * dt
        this.step = (this.step + (this.pulls || this.walksBack ? 1 - (by % 1) : by)) % 1
      } else this.going = 0
      if (walk) walk.action.time = this.step * walk.action.getClip().duration
      if (run) run.action.time = this.step * run.action.getClip().duration
    }

    const slide = this.blending.blend > 0 ? dt / this.blending.blend : 1
    const fresh = !this.started
    this.freed = fresh ? (this.named ? 0 : 1) : approach(this.freed, this.named ? 0 : 1, slide)
    const grounded = smooth(this.freed)
    let sum = 0
    for (const tr of this.loops) {
      tr.weight = this.started ? approach(tr.weight, tr.target, slide) : tr.target
      sum += smooth(tr.weight)
    }
    // the one-shot leaves in time to be gone as its clip ends
    let over = 0
    let lets = 0
    let away = 0
    for (const tr of this.shots) {
      const a = tr.action
      if (a.getClip().duration - a.time <= this.blending.blend * a.timeScale) tr.target = 0
      tr.weight = approach(tr.weight, tr.target, slide)
      over += smooth(tr.weight)
      if (!STILL_HOLDING.has(a.getClip().name)) lets += smooth(tr.weight)
      if (!HANDS_STAY.has(a.getClip().name)) away += smooth(tr.weight)
    }
    const cover = Math.min(1, over)
    const stands = this.share(over, cover, (1 - this.mix.idle) * grounded)
    for (const tr of this.loops) put(tr.action, sum > 0 ? (smooth(tr.weight) / sum) * (1 - stands) : 0)
    // the clips go on from the bones as they left them
    this.stopped = Math.max(0, this.stopped - dt)
    for (const tr of this.shots) tr.action.paused = this.stopped > 0 && tr === this.shot
    this.pose(mixer, dt)
    this.started = true
    this.fists?.place(this.spots, slide, Math.min(1, away))
    this.fists?.update(slide, 1 - Math.min(1, lets), this.playing(BOTH_HANDS), this.grabs || this.playing(HOLDING_ON))
    this.grabbing = approach(this.grabbing, this.grabs ? 1 : 0, slide)
    // (hands on something in the world: leaning to it the same way)
    const grab = smooth(this.grabbing) * (1 - cover)
    const onL = Math.max(grab, this.fists?.onSpot(0) ?? 0)
    const onR = Math.max(grab, this.fists?.onSpot(1) ?? 0)
    this.over('grab', Math.max(onL, onR))
    if (onL > 0) layOver(this.armsUp[0], onL)
    if (onR > 0) layOver(this.armsUp[1], onR)
    const b = this.blending
    const { idle, walk, run } = this.mix
    const free = grounded * (1 - stands)
    const still = idle * free
    const life = this.life
    life.update(dt, still, run * free, push * free, b.breathEvery, this.gazing)
    // (the overlays are ten degrees)
    this.over('breath', (life.breath * b.breath * (1 - cover * 0.5)) / 10)
    // into the turn (the more the faster one goes), forward when setting off, back when stopping
    this.leaning += (within(this.turning / FULL_TURN, 1) * (1 - idle) - this.leaning) * follow(LEAN_TIME, dt)
    this.over('lean', (this.leaning * b.lean * free) / 10)
    this.over('sway', (life.weight * b.sway) / 10)
    this.heeding = approach(this.heeding, this.headHeld ? 1 : 0, slide)
    const heed = smooth(this.heeding)
    this.over('glance', (life.look * b.glance * (1 - heed) + this.headTurn * heed) / 10)
    this.over('lift', (life.lift * b.glance * 0.4 * (1 - heed) + this.headUp * heed) / 10)
    this.tired += (this.tires - this.tired) * follow(TIRE_TIME, dt)
    this.over('tired', this.tired * free)
    const { manner } = this
    const own = walk * free * b.manner
    if (t.gait && own > 0) gaitAt(this.step, t.walkSteps.contact, t.gait, manner)
    else manner.roll = manner.side = manner.up = 0
    this.over('waddle', (manner.roll * own) / 10)
    this.over('jar', bounce(this.jarring, JAR_PACE, JAR_DAMP, dt))
    if (this.hips) {
      const high = this.hipsBare.y
      const side = life.weight * b.sway * high
      this.hips.position.x += side * SHIFT_SIDE
      this.hips.position.y -= Math.abs(side) * SHIFT_DOWN
      this.hips.position.y += (idle * t.idleRise + walk * t.walkSteps.rise + run * t.runSteps.rise) * grounded
      this.hips.position.x += manner.side * own * high
      this.hips.position.y += manner.up * own * high
    }
    if (this.taller && this.hips && this.body) {
      let sits = 0
      for (const tr of this.loops) if (SITS.has(tr.action.getClip().name)) sits += smooth(tr.weight)
      this.body.position.y = sum > 0 ? (-this.taller * this.hips.position.y * sits) / sum : 0
    }
    if (ground) this.ground = ground
    if (this.ground && this.feet) {
      this.footing = fresh ? (ground ? 1 : 0) : approach(this.footing, ground ? 1 : 0, slide)
      const at = this.step
      this.feet.landed = this.landed
      this.feet.slides = this.slides
      const left = idle + walk * loopAt(t.walkSteps.contact[0], at) + run * loopAt(t.runSteps.contact[0], at)
      const right = idle + walk * loopAt(t.walkSteps.contact[1], at) + run * loopAt(t.runSteps.contact[1], at)
      this.feet.update(dt, this.ground, grounded * smooth(this.footing), yaw, left + (1 - left) * stands, right + (1 - right) * stands, idle > 0.6)
    }
    // (the hips are down already: the lean is of what is above them)
    this.over('pitch', (life.push * b.lean + (this.feet?.slope ?? 0) * (2 - idle) * b.lean) / 10)
    this.fists?.reach(this.handGap)
    this.soft?.update(dt, b.soft, b.lively, b)
  }

  /**
   * Deals out what the one-shots have of the body (`cover`, of `over` in all) while it walks by `going` (0…1): of the legs an
   * upper one has only what the walk leaves. The mixer gives them so much of the whole body. Returns how much of the legs they have.
   */
  private share(over: number, cover: number, going: number): number {
    const uppers = this.t?.uppers
    let stands = 0
    for (const tr of this.shots) {
      tr.top = over > 0 ? (smooth(tr.weight) / over) * cover : 0
      tr.legs = uppers?.has(tr.action.getClip().name) ? tr.top * (1 - going) : tr.top
      stands += tr.legs
      // (one that has none of the legs is not in the mix, but its time goes on)
      put(tr.action, tr.legs, tr.target > 0 || tr.weight > 0)
    }
    return stands
  }

  /** After the mixer: it gave the loops as much of the upper body as of the legs, and the one-shots take there what is theirs. */
  private raise(): void {
    const { body, shots } = this
    let cover = 0
    let stands = 0
    for (const tr of shots) {
      cover += tr.top
      stands += tr.legs
    }
    if (!body || cover - stands < 1e-6) return
    // how much of the mix stays, and what there is with what was laid so far
    const stays = Math.max(0, 1 - cover) / (1 - stands)
    let there = stays
    for (const tr of shots) {
      const lacks = tr.top - stays * tr.legs
      if (lacks < 1e-6) continue
      there += lacks
      tr.upper ??= new UpperShot(body, tr.action.getClip())
      tr.upper.lay(tr.action.time, lacks / there)
    }
  }

  /** Is one of these moves on (until it starts to leave)? */
  private playing(moves: ReadonlySet<string>): boolean {
    if (this.named) return moves.has(this.named.name)
    const shot = this.shot
    return !!shot && shot.target > 0 && moves.has(shot.action.getClip().name)
  }

  private over(name: Lay, share: number): void {
    const list = this.laid[name]
    if (list && Math.abs(share) > 1e-4) layOver(list, share)
  }

  /** The clips' pose for this frame, leaving the one it was in gradually where a clip was wound back. */
  private pose(mixer: AnimationMixer, dt: number): void {
    const { hips, hipsBare, hipsOff } = this
    const left = smooth(this.jump)
    const jumped = this.jumped && this.started
    this.jumped = false
    for (const p of this.posed) {
      p.bone.quaternion.copy(p.bare)
      // (kept until the new pose is known: where it was, not how far off)
      if (jumped) p.off.copy(p.made).multiply(part.slerpQuaternions(NONE, p.off, left))
    }
    if (hips) {
      hips.position.copy(hipsBare)
      if (jumped) hipsOff.multiplyScalar(left).add(hipsBare)
    }
    mixer.update(dt)
    for (const p of this.posed) p.bare.copy(p.bone.quaternion)
    this.raise()
    for (const p of this.posed) {
      p.made.copy(p.bone.quaternion)
      if (jumped) p.off.premultiply(part.copy(p.made).invert())
    }
    if (hips) {
      hipsBare.copy(hips.position)
      if (jumped) hipsOff.sub(hipsBare)
    }
    const fade = this.blending.blend > 0 ? dt / this.blending.blend : 1
    this.jump = jumped ? 1 : approach(this.jump, 0, fade)
    const still = smooth(this.jump)
    if (still <= 0) return
    for (const p of this.posed) p.bone.quaternion.multiply(part.slerpQuaternions(NONE, p.off, still))
    hips?.position.addScaledVector(hipsOff, still)
  }

  /** Set how much of a loop there should be. */
  private aim(name: string, target: number, rate: number): Track | undefined {
    const tr = this.track(name, this.loops)
    if (!tr) return undefined
    tr.target = target
    tr.action.timeScale = rate
    return tr
  }
}

/** Give an action its share of the mix, starting it when it has any and stopping it when it has none (unless it is `due`). */
function put(a: AnimationAction, weight: number, due = false): void {
  if (weight > 0 || due) {
    a.setEffectiveWeight(weight)
    if (!a.isScheduled()) a.play()
  } else if (a.isScheduled()) a.stop()
}
