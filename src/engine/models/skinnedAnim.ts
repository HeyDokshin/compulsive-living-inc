/** What one skinned character plays: its clips mixed, and the small moves laid over them (breath, lean, glances). */
import { AnimationMixer, LoopOnce, type AnimationClip, Quaternion, Vector3, type AnimationAction, type Bone, type Object3D } from 'three'
import { approach, follow, gaitMix, glanceToward, smooth, turned, within, type GaitMix } from './motion'
import { type Overlay } from './moves'
import { cadence } from './rootMotion'
import { FootPlacement, type FootGround } from './footPlacement'
import { rootBone } from './skinnedTemplate'
import { SoftMotion } from './softMotion'
import { hangingOf, type Hanging } from './softParts'
import type { Blending, SkinnedAnim, Template } from './skinnedTypes'

/** The legs go at most this many times faster than their clip. */
const MOST_HASTE = 3.6

/** Turning this fast (radians/s) one leans all the way; a change of pace (walking paces/s) that does. */
const FULL_TURN = 5
const FULL_PUSH = 6
/** Seconds the lean takes to follow. */
const LEAN_TIME = 0.16
/** Turning on the spot: the feet step as if going this much (walking paces, blocks/s) per radian/s, at most so much. */
const TURN_STEP = 0.06
const TURN_STEP_MOST = 0.24
const TURN_GROUND = 0.2
/** Looks about every so often (seconds, from and how much more), takes this long to turn the head. */
const GLANCE_EVERY = [2.2, 4.5] as const
const GLANCE_TIME = 0.28
/** Seconds from one leg to the other and back. */
const SWAY_EVERY = 7.3

/** An overlay on one character's bone. */
interface Laid {
  bone: Object3D
  turn: Quaternion
}
/** A bone as the clips left it (put back before they play on), and how far off that it still is after a jump of theirs. */
interface Posed {
  bone: Object3D
  bare: Quaternion
  off: Quaternion
}
const lay = (body: Object3D, list: readonly Overlay[]): Laid[] =>
  list.flatMap(({ bone, turn }) => {
    const o = body.getObjectByName(bone)
    return o ? [{ bone: o, turn }] : []
  })
const NONE = new Quaternion()
const part = new Quaternion()
/** Lay a `share` of each overlay over its bone (a small turn may go either way: −1…1). */
function layOver(list: readonly Laid[], share: number): void {
  for (const l of list) {
    part.slerpQuaternions(NONE, l.turn, Math.abs(share))
    if (share < 0) part.invert()
    l.bone.quaternion.multiply(part)
  }
}

/** A clip in the mix: how much of it there is now and how much there should be. */
interface Track {
  action: AnimationAction
  weight: number
  target: number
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
  /** The named loop; null: by the speed. */
  private named: { name: string; rate: number } | null = null
  private wantedSpeed = 0
  private speed = 0
  private wantedGround: number | undefined
  private ground = 0
  /** Where in the step walking and running are (0…1): one for both, so the feet agree. */
  private step = 0
  private readonly mix: GaitMix = { idle: 1, walk: 0, run: 0 }
  private started = false
  private hold: Laid[] = []
  private grabbed: Laid[] = []
  private grabs = false
  private grabbing = 0
  private backwards = false
  private breath: Laid[] = []
  private lean: Laid[] = []
  private pitch: Laid[] = []
  private glance: Laid[] = []
  private sway: Laid[] = []
  /** Every bone the clips move, and the root's place. */
  private posed: Posed[] = []
  private hips: Object3D | null = null
  private readonly hipsBare = new Vector3()
  private readonly hipsOff = new Vector3()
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
  private pitching = 0
  private looking = 0
  private lookAt = 0
  private gazeTarget: Parameters<SkinnedAnim['gaze']>[0] = null
  private lookIn = Math.random() * GLANCE_EVERY[1]
  private swaying = Math.random()
  /** Everyone stands in a moment and at a pace of their own. */
  private readonly idleFrom = Math.random()
  private readonly idlePace = 0.9 + Math.random() * 0.2
  /** The right hand's socket: something hangs in it when something is held. */
  private socket: Object3D | undefined
  private holding = 0
  private breathing = Math.random()
  disposed = false
  names: readonly string[] = []

  constructor(private blending: Blending) {}

  bind(body: Object3D, t: Template, worn: readonly Hanging[] = []): void {
    this.body = body
    this.mixer = new AnimationMixer(body)
    this.t = t
    const hips = rootBone(body)
    this.feet = hips ? FootPlacement.bind(body, hips, t.sole) : null
    this.hold = lay(body, t.hold)
    this.grabbed = lay(body, t.grab)
    this.breath = lay(body, t.breath)
    this.lean = lay(body, t.lean)
    this.pitch = lay(body, t.pitch)
    this.glance = lay(body, t.glance)
    this.sway = lay(body, t.sway)
    this.hips = hips
    if (hips) this.hipsBare.copy(hips.position)
    const hanging = [...hangingOf(body, t.soft), ...worn]
    body.traverse((o) => {
      if ((o as Bone).isBone && !hanging.some((h) => h.object === o)) this.posed.push({ bone: o, bare: o.quaternion.clone(), off: new Quaternion() })
    })
    this.soft = hanging.length ? new SoftMotion(body, hanging) : null
    this.socket = body.getObjectByName('armR')
    this.names = [...new Set([...Object.keys(t.roles), ...t.clips.keys()])]
  }

  dispose(): void {
    this.disposed = true
    this.feet?.restore()
    this.feet = null
    if (this.mixer) {
      this.mixer.stopAllAction()
      if (this.body) this.mixer.uncacheRoot(this.body)
    }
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
    this.socket = undefined
  }

  private clip(name: string): AnimationClip | undefined {
    return this.t?.clips.get(this.t.roles[name] ?? name)
  }

  private track(name: string, list: Track[]): Track | undefined {
    const clip = this.clip(name)
    if (!clip || !this.mixer) return undefined
    let tr = this.tracks.get(clip.name)
    if (!tr) {
      tr = { action: this.mixer.clipAction(clip), weight: 0, target: 0 }
      tr.action.setEffectiveWeight(0)
      this.tracks.set(clip.name, tr)
    }
    if (!list.includes(tr)) list.push(tr)
    return tr
  }

  get looping(): string | null {
    if (!this.mixer) return null
    if (this.named) return this.named.name
    const m = this.mix
    return m.idle >= m.walk && m.idle >= m.run ? 'idle' : m.walk >= m.run ? 'walk' : 'run'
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

  gait(speed: number, ground?: number): void {
    this.named = null
    this.wantedGround = ground
    this.wantedSpeed = speed
  }

  gaze(target: Parameters<SkinnedAnim['gaze']>[0]): void {
    this.gazeTarget = target
  }

  grab(on: boolean, back = false): void {
    this.grabs = on
    this.backwards = on && back
  }

  once(name: string, rate = 1): boolean {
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
    const clip = this.clip(name)
    if (this.shot && clip && this.shot === this.tracks.get(clip.name)) this.shot.target = 0
  }

  update(dt: number, ground?: FootGround): void {
    const mixer = this.mixer
    const t = this.t
    if (!mixer || !t) return
    this.feet?.restore()
    // how fast it turns, as drawn (put facing another way at once is no turning)
    const yaw = this.body?.parent?.rotation.y ?? 0
    const by = this.yaw === null ? 0 : turned(this.yaw, yaw)
    this.yaw = yaw
    const rate = dt > 0 && Math.abs(by) < 1 ? within(by / dt, FULL_TURN * 2) : 0
    this.turning += (rate - this.turning) * follow(LEAN_TIME, dt)
    // the feet step round when one turns on the spot
    const round = Math.abs(this.turning)
    const steps = round * TURN_STEP > 0.05 ? Math.min(TURN_STEP_MOST, round * TURN_STEP) : 0
    const onTheSpot = steps > this.wantedSpeed
    const pace = this.speed
    this.speed += ((onTheSpot ? steps : this.wantedSpeed) - this.speed) * follow(this.blending.gait, dt)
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
        const stride = m.walk * t.walkStride + m.run * t.runStride
        const most = (MOST_HASTE * (m.walk / wLasts + m.run / rLasts)) / going
        const at = (m.walk * t.walkStride) / wLasts + (m.run * t.runStride) / rLasts
        // walking on the spot (against a wall, in the mirror): as fast as the clip was made for
        const own = onTheSpot
          ? round * TURN_GROUND
          : this.wantedGround === undefined
            ? (at * this.speed) / (m.walk * t.walkPace + m.run * t.runPace || 1)
            : this.wantedGround
        this.ground += (own - this.ground) * follow(this.blending.gait, dt)
        const by = cadence(this.ground, stride, most) * dt
        this.step = (this.step + (this.backwards ? 1 - (by % 1) : by)) % 1
      } else this.ground = 0
      if (walk) walk.action.time = this.step * walk.action.getClip().duration
      if (run) run.action.time = this.step * run.action.getClip().duration
    }

    const slide = this.blending.blend > 0 ? dt / this.blending.blend : 1
    const fresh = !this.started
    let sum = 0
    for (const tr of this.loops) sum += tr.weight = this.started ? approach(tr.weight, tr.target, slide) : tr.target
    // the one-shot leaves in time to be gone as its clip ends
    let over = 0
    for (const tr of this.shots) {
      const a = tr.action
      if (a.getClip().duration - a.time <= this.blending.blend * a.timeScale) tr.target = 0
      tr.weight = approach(tr.weight, tr.target, slide)
      over += smooth(tr.weight)
    }
    const cover = Math.min(1, over)
    for (const tr of this.loops) put(tr.action, sum > 0 ? (tr.weight / sum) * (1 - cover) : 0)
    for (const tr of this.shots) put(tr.action, over > 0 ? (smooth(tr.weight) / over) * cover : 0, tr.target > 0)
    // the clips go on from the bones as they left them
    this.pose(mixer, dt)
    this.started = true
    this.holding = approach(this.holding, this.socket?.children.length ? 1 : 0, slide)
    if (this.holding > 0) layOver(this.hold, smooth(this.holding) * (1 - cover))
    this.grabbing = approach(this.grabbing, this.grabs ? 1 : 0, slide)
    if (this.grabbing > 0) layOver(this.grabbed, smooth(this.grabbing) * (1 - cover))
    const b = this.blending
    if (b.breathEvery > 0) this.breathing = (this.breathing + dt / b.breathEvery) % 1
    // (the overlay is ten degrees of the chest)
    layOver(this.breath, (Math.sin(this.breathing * Math.PI * 2) * b.breath * (1 - cover)) / 10)

    // into the turn (the more the faster one goes), forward when setting off, back when stopping
    const moving = 1 - this.mix.idle
    this.leaning += (within(this.turning / FULL_TURN, 1) * moving - this.leaning) * follow(LEAN_TIME, dt)
    this.pitching += (push - this.pitching) * follow(LEAN_TIME, dt)
    this.freed = fresh ? (this.named ? 0 : 1) : approach(this.freed, this.named ? 0 : 1, slide)
    const free = smooth(this.freed) * (1 - cover)
    layOver(this.lean, (this.leaning * b.lean * free) / 10)
    if (ground) this.feet?.update(dt, ground, free, yaw)
    else this.feet?.reset()
    const footing = (this.feet?.slope ?? 0) * (1 + moving)
    layOver(this.pitch, (this.pitching * b.lean * free + footing * b.lean) / 10)
    // standing: the weight from leg to leg, a look to one side or the other
    if ((this.lookIn -= dt) <= 0) {
      this.lookIn = GLANCE_EVERY[0] + Math.random() * GLANCE_EVERY[1]
      this.lookAt = Math.random() < 0.5 ? 0 : Math.random() * 2 - 1
    }
    const still = this.mix.idle * free
    const focus = this.gazeTarget
    const origin = this.body?.parent?.position
    const glance = focus && origin ? glanceToward(this.lookAt, yaw, focus.x - origin.x, focus.y - origin.y, focus.z - origin.z) : this.lookAt
    this.looking += (glance * still - this.looking) * follow(GLANCE_TIME, dt)
    layOver(this.glance, (this.looking * b.glance) / 10)
    this.swaying = (this.swaying + dt / SWAY_EVERY) % 1
    layOver(this.sway, (Math.sin(this.swaying * Math.PI * 2) * b.sway * still) / 10)
    this.soft?.update(dt, b.soft)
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
      if (jumped) p.off.copy(p.bare).multiply(part.slerpQuaternions(NONE, p.off, left))
    }
    if (hips) {
      hips.position.copy(hipsBare)
      if (jumped) hipsOff.multiplyScalar(left).add(hipsBare)
    }
    mixer.update(dt)
    for (const p of this.posed) {
      p.bare.copy(p.bone.quaternion)
      if (jumped) p.off.premultiply(part.copy(p.bare).invert())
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
