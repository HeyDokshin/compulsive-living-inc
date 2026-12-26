/**
 * Drawn faces for round characters: eyes, brows, mouth and blush painted in 2D onto the round heads
 * (heads whose model has a `face`). Faces blink, look at whoever they talk to, move their mouths
 * while a line is being typed, and show expressions — from emotes, from what is said
 * (`faces:control.ofLine`), or set by any plugin. The picture is redrawn only when something
 * changes, at a resolution that follows the zoom: tiny far away, crisp in a close-up.
 * Skinned characters have their eyes and mouth drawn by their own material: here only told what to do (`eyes.ts`).
 */
import { definePlugin, z, type Entity, type EyePose, type EyeSlot, type FaceSlot, type PluginApi } from '@sdk'
import { drawFace, type FacePose } from './draw'
import { moodLift, playEyes, wander, type FaceAim, type Wander } from './eyes'
import { headTo, type HeadPose } from './heads'
import { Lips } from './lips'
import { blinkAmount, EXPRESSIONS, moodOfLine, stepBlink, stripTag, type Expression, type FaceClock } from './mood'

export type { Expression } from './mood'

type Obj = InstanceType<PluginApi['render']['three']['Object3D']>
/** A character: an entity (its view) or a rig model a plugin placed itself. */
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
  /** Face pictures: texels across the face per screen pixel, and the largest size. */
  detail: z.number().min(0.5).max(3).default(1.5).meta({ step: 0.1 }),
  maxSize: z.number().int().min(32).max(1024).default(512).meta({ label: 'max size', step: 32 }),
  minSize: z.number().int().min(16).max(256).default(32).meta({ label: 'min size', step: 16 }),
  /** How far the eyes turn towards what they look at (0…1). */
  lookAmount: z.number().min(0).max(1).default(0.8).meta({ step: 0.05 }),
  /** How far they stray when there is nothing to look at (0…1; skinned characters). */
  wander: z.number().min(0).max(1).default(0.7).meta({ label: 'wandering eyes', step: 0.05 }),
  /** They look at whoever comes this near in front of them (blocks; skinned characters). */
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
/** Seconds painted lips take after a syllable. */
const LIPS = 0.024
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
  /** A voxel rig's head (null: looked for, it has none). */
  skull: Obj | null | undefined
  lookX: number
  lookY: number
  canvas: HTMLCanvasElement | null
  texture: InstanceType<PluginApi['render']['three']['CanvasTexture']> | null
  /** How open the painted mouth is. */
  mouth: number
  /** What the picture shows now (redraw only when it changes). */
  key: number
  /** The expression drawn last, and the picture it is fading from (no jumps between faces). */
  shownExpr: Expression | null
  prevCanvas: HTMLCanvasElement | null
  prevTexture: InstanceType<PluginApi['render']['three']['CanvasTexture']> | null
  /** 0 → 1 while fading from the previous expression. */
  fade: number
  /** The head's face with the character's own style over it (`model.face`), and what it was made from. */
  layout: FaceSlot['face'] | null
  layoutFrom: object | null
  /** A skinned character's eyes without the blink, and where they stray when nothing holds them. */
  held: EyePose | null
  wander: Wander
}

export default definePlugin({
  id: 'faces',
  version: '0.1.0',
  description: 'Нарисованные лица круглых персонажей: мимика, моргание, взгляд, речь',

  setup(api) {
    const cfg = api.config.define(Config)
    const T = api.render.three
    const states = new WeakMap<object, FaceState>()
    /** Faces holding a picture, with their rig (to free the picture when the rig is gone). */
    const textures = new Map<FaceState, Obj>()
    let time = 0
    let frameDt = 0
    let frames = 0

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
          skull: undefined,
          lookX: 0,
          lookY: 0,
          blinkIn: 1 + Math.random() * 3,
          blinkLeft: 0,
          mouth: 0,
          canvas: null,
          texture: null,
          key: -1,
          shownExpr: null,
          prevCanvas: null,
          prevTexture: null,
          fade: 1,
          layout: null,
          layoutFrom: null,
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

    // --- every frame: pose, then repaint the faces whose picture changed -----------------------------
    const pose: FacePose = { expr: 'neutral', blink: 0, speaks: false, quiet: false, meets: false, mouth: 0, round: false, brow: 0, lookX: 0, lookY: 0 }
    const v = new T.Vector3()
    const blinkRange: [number, number] = [2, 5]
    /** The face as this character wears it: the head's layout with their own style over it. */
    const layoutOf = (s: FaceState, slot: FaceSlot, root: Obj): FaceSlot['face'] => {
      const own = root.userData.faceStyle as Record<string, string | number | boolean> | undefined
      if (!own) return slot.face
      if (s.layoutFrom !== own || !s.layout) {
        s.layoutFrom = own
        s.layout = { ...slot.face, style: { ...slot.face.style, ...own } }
      }
      return s.layout
    }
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
    const paint = (slot: FaceSlot) => {
      const root = slot.root
      if (!root.visible) return
      const s = stateOf(root)
      // size on screen → picture size
      const e = slot.mesh.matrixWorld.elements
      const scale = Math.hypot(e[0]!, e[1]!, e[2]!)
      const px = slot.face.size[0] * scale * ((root.userData.pixelsPerBlock as number | undefined) ?? api.render.pixelsPerBlock) * cfg.detail
      if (!(px > 0)) return // not placed yet
      const res = Math.min(cfg.maxSize, Math.max(cfg.minSize, 2 ** Math.ceil(Math.log2(Math.max(1, px)))))
      // eyes towards what they look at, in the head's own space (front = +z)
      let lx = 0
      let ly = 0
      const atObj = s.lookAt ? rootOf(s.lookAt) : null
      s.height = e[13]! + e[5]! * slot.face.center[1] - root.getWorldPosition(v).y
      speak(s)
      if (atObj) {
        facing(root, atObj)
        v.y -= s.height
      }
      const turned = s.head.held
      headTo(s.head, atObj ? v : null, moodLift(s.expr ?? s.mood) * cfg.headMood, cfg, frameDt)
      if (s.skull === undefined) s.skull = root.getObjectByName('head') ?? null
      if (s.skull && (turned || s.head.held)) {
        // (whoever moves the rig has bowed and tilted the head for this frame already)
        s.skull.rotation.y = (s.head.turn * Math.PI) / 180
        s.skull.rotation.x -= ((s.head.up - s.lips.beat * cfg.headBeat) * Math.PI) / 180
      }
      if (atObj) {
        atObj.getWorldPosition(v)
        v.y += stateOf(atObj).height
        slot.mesh.worldToLocal(v)
        const d = Math.max(1, Math.hypot(v.x, v.z))
        lx = Math.max(-1, Math.min(1, (v.x / d) * 2)) * cfg.lookAmount
        ly = Math.max(-1, Math.min(1, (v.y - slot.face.center[1]) / d)) * cfg.lookAmount
      }
      // ease the eyes (quantized below, so they move in small steps, not every frame)
      s.lookX += (lx - s.lookX) * 0.2
      s.lookY += (ly - s.lookY) * 0.2
      if (s.expr && time > s.until) s.expr = null
      pose.expr = s.expr ?? s.mood
      stepBlink(s, frameDt, chance, blinkRange)
      // all continuous: a blink closes and opens, lips move smoothly, eyes glide (fine steps)
      const blink = (pose.expr === 'happy' && !atObj) || pose.expr === 'joy' ? 0 : blinkAmount(s)
      const bq = Math.round(blink * 8)
      s.mouth += (s.lips.open - s.mouth) * (1 - Math.exp(-frameDt / LIPS))
      const mq = Math.round(s.mouth * 8)
      const up = Math.round(s.lips.beat * 4)
      pose.speaks = s.talking
      pose.quiet = s.listens || s.done
      pose.meets = !!atObj
      pose.round = s.lips.round > 0.5
      pose.brow = up / 4
      const how = up * 16 + Number(pose.meets) * 8 + Number(pose.speaks) * 4 + Number(pose.quiet) * 2 + Number(pose.round)
      const qx = Math.round(s.lookX * 16)
      const qy = Math.round(s.lookY * 16)
      pose.blink = bq / 8
      pose.mouth = mq / 8
      pose.lookX = qx / 16
      pose.lookY = qy / 16
      // a new expression fades in over the old one
      if (s.fade < 1) {
        s.fade = Math.min(1, s.fade + frameDt / 0.2)
        slot.fadeFrom(s.prevTexture, s.fade)
      }
      const key = (((((EXPRESSIONS.indexOf(pose.expr) * 9 + bq) * 9 + mq) * 80 + how) * 33 + qx + 16) * 33 + qy + 16) * 2048 + res
      if (key === s.key) return
      s.key = key
      const h = Math.max(8, Math.round((res * slot.face.size[1]) / slot.face.size[0]))
      // (given another size, a canvas is blank: there is no old face on it)
      const same = s.canvas?.width === res
      if (!s.canvas || !same) {
        s.canvas ??= document.createElement('canvas')
        s.canvas.width = res
        s.canvas.height = h
        s.texture?.dispose()
        s.texture = new T.CanvasTexture(s.canvas)
        s.texture.colorSpace = T.SRGBColorSpace
        s.texture.generateMipmaps = false
        s.texture.minFilter = T.LinearFilter
        textures.set(s, root)
      }
      if (!same && s.shownExpr !== pose.expr && s.fade < 1) {
        s.fade = 1
        slot.fadeFrom(null, 1)
      }
      if (s.shownExpr !== null && s.shownExpr !== pose.expr && same) {
        // keep the old face to fade from
        s.prevCanvas ??= document.createElement('canvas')
        if (s.prevCanvas.width !== res || s.prevCanvas.height !== h) {
          s.prevCanvas.width = res
          s.prevCanvas.height = h
          s.prevTexture?.dispose()
          s.prevTexture = new T.CanvasTexture(s.prevCanvas)
          s.prevTexture.colorSpace = T.SRGBColorSpace
          s.prevTexture.generateMipmaps = false
          s.prevTexture.minFilter = T.LinearFilter
        }
        const pg = s.prevCanvas.getContext('2d')!
        pg.clearRect(0, 0, res, h)
        pg.drawImage(s.canvas, 0, 0)
        s.prevTexture!.needsUpdate = true
        s.fade = 0
        slot.fadeFrom(s.prevTexture, 0)
      }
      s.shownExpr = pose.expr
      drawFace(s.canvas.getContext('2d')!, res, h, layoutOf(s, slot, root), pose)
      s.texture!.needsUpdate = true
      slot.picture(s.texture)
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
        // now and then: free the pictures of characters that are gone
        if (++frames % 300 === 0) {
          for (const [s, root] of textures) {
            let top: Obj = root
            while (top.parent) top = top.parent
            if ((top as { isScene?: boolean }).isScene) continue
            s.texture?.dispose()
            s.prevTexture?.dispose()
            s.texture = null
            s.prevTexture = null
            s.prevCanvas = null
            s.canvas = null
            s.key = -1
            textures.delete(s)
          }
        }
        blinkRange[0] = cfg.blinkMin
        blinkRange[1] = Math.max(cfg.blinkMin, cfg.blinkMax)
        api.render.models.eachFace(paint)
        api.render.models.eachEyes(play)
      },
    })
    api.onDispose(() => {
      for (const s of textures.keys()) {
        s.texture?.dispose()
        s.prevTexture?.dispose()
      }
      textures.clear()
    })
  },
})
