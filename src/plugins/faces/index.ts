/**
 * The faces of characters: they blink, look at whoever they talk to, move their mouths while a line is being typed, and
 * show expressions — from emotes, from what is said (`faces:control.ofLine`), or set by any plugin. Eyes and mouth are
 * drawn by the character's own material: here it is only told what to do (`eyes.ts`).
 */
import { definePlugin, z, type Entity, type EyePose, type EyeSlot, type PluginApi } from '@sdk'
import { moodLift, playEyes, wander, type FaceAim, type Wander } from './eyes'
import { headTo, type HeadPose } from './heads'
import { Lips } from './lips'
import { blinkAmount, EXPRESSIONS, moodOfLine, stepBlink, stripTag, type Expression, type FaceClock } from './mood'

export type { Expression } from './mood'

type Obj = InstanceType<PluginApi['render']['three']['Object3D']>
/** A character: an entity (its view) or a model a plugin placed itself. */
export type Target = Entity | Obj

export interface Faces {
  /** Show an expression for `seconds` (default: until another one), then back to the mood. */
  show(target: Target, expr: Expression, seconds?: number): void
  /** The expression a face rests in (default neutral). */
  mood(target: Target, expr: Expression): void
  /** A line being said (true) or over: the lips move with its letters (`letter`), or by themselves when none come. */
  talk(target: Target, on: boolean): void
  /** They have just said letter `at` of `text`. */
  letter(target: Target, at: number, text: string): void
  /** They listen: whatever they hear, their mouth stays shut. */
  listen(target: Target, on: boolean): void
  /** Eyes and head follow this (null: look ahead). */
  look(target: Target, at: Target | null): void
  /** The expression a line suggests (a leading `[joy]` tag, words, punctuation) — null: none. */
  ofLine(text: string): Expression | null
}

declare module '@sdk' {
  interface Services {
    'faces:control': Faces
  }
}

/** Emotes say which face they make by a tag: `faces:joy` on an emote → the joy expression. */
const EMOTE_TAGS = EXPRESSIONS.map((e) => [e, `#faces:${e}`] as const)
const Config = z.object({
  /** Seconds between blinks (random in this range). */
  blinkMin: z.number().min(0.5).max(20).default(2.2).meta({ label: 'blink every (min s)', step: 0.1 }),
  blinkMax: z.number().min(0.5).max(30).default(5.5).meta({ label: 'blink every (max s)', step: 0.1 }),
  /** How far the eyes turn towards what they look at (0…1). */
  lookAmount: z.number().min(0).max(1).default(0.8).meta({ step: 0.05 }),
  /** How far they stray when there is nothing to look at (0…1). */
  wander: z.number().min(0).max(1).default(0.7).meta({ label: 'wandering eyes', step: 0.05 }),
  /** They look at whoever comes this near in front of them (blocks). */
  noticeWithin: z.number().min(0).max(20).default(5).meta({ label: 'notices within', step: 0.5 }),
  /** Talking, seconds a vowel holds the mouth and closed lips keep it shut. */
  vowel: z.number().min(0.03).max(0.4).default(0.085).meta({ label: 'vowel (s)', step: 0.005 }),
  close: z.number().min(0.02).max(0.3).default(0.05).meta({ label: 'closed lips (s)', step: 0.005 }),
  /** Seconds a letter takes when a line stands over the head whole, or nobody types it. */
  mutter: z.number().min(0.01).max(0.2).default(0.045).meta({ label: 'letter (s)', step: 0.005 }),
  /** How far the head turns to whom one talks with, and up or down to a taller or a shorter one (degrees). */
  headTurn: z.number().min(0).max(60).default(15).meta({ label: 'head turns (°)', step: 1 }),
  headLift: z.number().min(0).max(40).default(14).meta({ label: 'head lifts (°)', step: 1 }),
  /** …how far it hangs or rises with the mood… */
  headMood: z.number().min(0).max(30).default(11).meta({ label: 'head and mood (°)', step: 1 }),
  /** …and goes down with a stressed syllable (degrees). */
  headBeat: z.number().min(0).max(20).default(3.5).meta({ label: 'head beats (°)', step: 0.5 }),
  /** How often one blinks at the end of a phrase (0…1). */
  phraseBlink: z.number().min(0).max(1).default(0.35).meta({ label: 'blink at a pause', step: 0.05 }),
  /** Seconds an emote's expression stays. */
  emoteSeconds: z.number().min(0.2).max(20).default(2.4).meta({ step: 0.1 }),
})

/** How high above someone's feet their face is while nothing tells it (blocks). */
const FACE_HEIGHT = 0.95
/** What is said when nobody says what (seconds of talking without a letter; the words themselves are never seen). */
const WORDLESS = 0.4
const MURMUR = 'na vo da, bo mi la nu. ma lo ri, bu ya mo ta, '

interface FaceState extends FaceClock {
  mood: Expression
  expr: Expression | null
  until: number
  talking: boolean
  lips: Lips
  /** The line that is said by itself: letters come from here, not from `letter`. */
  murmur: string | null
  /** Seconds since they began to talk, and letters of the murmur said. */
  spoken: number
  said: number
  /** The mouth stays shut: they listen… */
  listens: boolean
  /** …or have said, or heard, what the face still shows. */
  done: boolean
  lookAt: Target | null
  /** How high their eyes are above the feet (blocks), and where the head is turned. */
  height: number
  head: HeadPose
  /** Their eyes without the blink, and where they stray when nothing holds them. */
  held: EyePose | null
  wander: Wander
}

export default definePlugin({
  id: 'faces',
  version: '0.1.0',
  description: 'Лица персонажей: мимика, моргание, взгляд, речь',

  setup(api) {
    const cfg = api.config.define(Config)
    const T = api.render.three
    const states = new WeakMap<object, FaceState>()
    let time = 0
    let frameDt = 0

    const isObj = (t: Target): t is Obj => (t as Obj).isObject3D === true
    const rootOf = (t: Target): Obj | null => (isObj(t) ? t : (t.view ?? null))
    const stateOf = (root: object): FaceState => {
      let s = states.get(root)
      if (!s) {
        s = {
          mood: 'neutral',
          expr: null,
          until: 0,
          talking: false,
          lips: new Lips(),
          murmur: null,
          spoken: 0,
          said: 0,
          listens: false,
          done: false,
          lookAt: null,
          height: FACE_HEIGHT,
          head: { turn: 0, up: 0, held: false },
          blinkIn: 1 + Math.random() * 3,
          blinkLeft: 0,
          held: null,
          wander: { x: 0, y: 0, next: 1 },
        }
        states.set(root, s)
      }
      return s
    }
    const withState = (t: Target, fn: (s: FaceState) => void) => {
      const root = rootOf(t)
      if (root) fn(stateOf(root))
    }

    const control: Faces = {
      show: (t, expr, seconds) => withState(t, (s) => ((s.expr = expr), (s.done = false), (s.until = seconds ? time + seconds : Infinity))),
      mood: (t, expr) => withState(t, (s) => void (s.mood = expr)),
      talk: (t, on) =>
        withState(t, (s) => {
          if (s.talking && !on) s.done = true
          s.talking = on
          s.murmur = null
          s.spoken = s.said = 0
          s.lips.hush()
        }),
      letter: (t, at, text) =>
        withState(t, (s) => {
          s.spoken = 0
          s.murmur = null
          s.lips.hear(at, text)
        }),
      // (what they made of it is over with the listening: no mouth opens for it afterwards)
      listen: (t, on) =>
        withState(t, (s) => {
          if (s.listens && !on) s.done = true
          s.listens = on
        }),
      look: (t, at) => withState(t, (s) => void (s.lookAt = at)),
      ofLine: moodOfLine,
    }
    api.services.provide('faces:control', control)

    // a line over the head: the lips move for a moment, the face shows what it says
    const saying = new Map<Target, number>()
    api.events.on('emotes:said', ({ entity, text }) => {
      const expr = moodOfLine(text)
      if (expr) control.show(entity, expr, cfg.emoteSeconds)
      control.talk(entity, true)
      const line = stripTag(text)
      withState(entity, (s) => void (s.murmur = line))
      saying.set(entity, time + line.length * cfg.mutter)
    })
    // an emote shown over a head: the face takes the expression its `#faces:<expression>` tag names
    api.events.on('emotes:shown', ({ entity, id }) => {
      const emotes = api.findRegistry('emotes:emotes')
      for (const [expr, tag] of EMOTE_TAGS)
        if (emotes?.isTagged(id, tag)) {
          control.show(entity, expr, cfg.emoteSeconds)
          return
        }
    })

    // --- every frame: what each face does -------------------------------------------------------------
    const v = new T.Vector3()
    const blinkRange: [number, number] = [2, 5]
    const aim: FaceAim = { expr: 'neutral', lookX: 0, lookY: 0, blink: 0, speaks: false, quiet: false, meets: false, talk: 0, round: 0, beat: 0 }
    const chance = () => Math.random()
    /** The lips on by a frame: with the letters typed, or the line's own when nobody types it. */
    const speak = (s: FaceState) => {
      if (s.talking) {
        s.spoken += frameDt
        if (s.murmur === null && s.spoken > WORDLESS) s.murmur = MURMUR
        for (; s.murmur && s.said * cfg.mutter < s.spoken; s.said++) s.lips.hear(s.said % s.murmur.length, s.murmur)
      }
      s.lips.step(frameDt, cfg)
      if (!s.lips.paused) return
      s.lips.paused = false
      if (chance() < cfg.phraseBlink) s.blinkIn = 0
    }
    /** Whom they look at, from where they stand: into `v`, at the height of the other's eyes. */
    const facing = (root: Obj, at: Obj): void => {
      at.getWorldPosition(v)
      v.y += stateOf(at).height
      root.worldToLocal(v)
    }
    const play = ({ root, height, gaze, pose: shown }: EyeSlot) => {
      const s = stateOf(root)
      if (s.expr && time > s.until) s.expr = null
      aim.expr = s.expr ?? s.mood
      stepBlink(s, frameDt, chance, blinkRange)
      aim.blink = blinkAmount(s)
      s.height = height
      speak(s)
      aim.speaks = s.talking
      aim.quiet = s.listens || s.done
      aim.talk = s.lips.open
      aim.round = s.lips.round
      aim.beat = s.lips.beat
      const at = s.lookAt ? rootOf(s.lookAt) : null
      aim.meets = !!at
      wander(s.wander, frameDt, chance)
      // whoever they talk to; else who is near and in front of them, but for a glance aside now and then
      let seen = false
      if (at) facing(root, at)
      else if (gaze) root.worldToLocal(v.set(gaze.x, gaze.y + height, gaze.z))
      if (at || gaze) seen = !!at || (v.z > 0.3 && Math.hypot(v.x, v.z) < cfg.noticeWithin && Math.abs(s.wander.x) < 0.3)
      v.y -= height
      headTo(s.head, at ? v : null, moodLift(aim.expr) * cfg.headMood, cfg, frameDt)
      const anim = api.render.models.skinned(root)
      anim?.head(s.head.held ? s.head.turn : null, s.head.up - s.lips.beat * cfg.headBeat)
      if (seen) {
        // (the eyes go the rest of the way from where the head is turned)
        const turned = at ? (s.head.turn * Math.PI) / 180 : 0
        const lifted = at ? (s.head.up * Math.PI) / 180 : 0
        const aside = Math.atan2(v.x, v.z) - turned
        aim.lookX = Math.max(-1, Math.min(1, Math.sin(aside) * 1.6)) * cfg.lookAmount
        aim.lookY = Math.max(-1, Math.min(1, Math.sin(Math.atan2(v.y, Math.hypot(v.x, v.z)) - lifted) * 1.6)) * cfg.lookAmount
      } else {
        aim.lookX = s.wander.x * cfg.wander
        aim.lookY = s.wander.y * cfg.wander
      }
      playEyes(shown, (s.held ??= { ...shown }), aim, frameDt)
    }
    api.systems.add({
      id: 'faces',
      phase: 'render',
      after: ['characters:biped'],
      run: ({ dt }) => {
        time += dt
        frameDt = dt
        for (const [who, until] of saying) {
          if (time < until) continue
          control.talk(who, false)
          saying.delete(who)
        }
        blinkRange[0] = cfg.blinkMin
        blinkRange[1] = Math.max(cfg.blinkMin, cfg.blinkMax)
        api.render.models.eachEyes(play)
      },
    })
  },
})
