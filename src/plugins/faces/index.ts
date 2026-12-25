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
import { playEyes, wander, type FaceAim, type Wander } from './eyes'
import { blinkAmount, EXPRESSIONS, moodOfLine, mouthOpen, stepBlink, stripTag, type Expression, type FaceClock } from './mood'

export type { Expression } from './mood'

type Obj = InstanceType<PluginApi['render']['three']['Object3D']>
/** A character: an entity (its view) or a rig model a plugin placed itself. */
export type Target = Entity | Obj

export interface Faces {
  /** Show an expression for `seconds` (default: until another one), then back to the mood. */
  show(target: Target, expr: Expression, seconds?: number): void
  /** The expression a face rests in (default neutral). */
  mood(target: Target, expr: Expression): void
  /** Moving lips (a line being said). */
  talk(target: Target, on: boolean): void
  /** Eyes follow this (null: look ahead). */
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
  /** Seconds an emote's expression stays. */
  emoteSeconds: z.number().min(0.2).max(20).default(2.4).meta({ step: 0.1 }),
})

/** How high above someone's feet their face is, roughly (blocks). */
const FACE_HEIGHT = 0.95

interface FaceState extends FaceClock {
  mood: Expression
  expr: Expression | null
  until: number
  talking: boolean
  lookAt: Target | null
  lookX: number
  lookY: number
  canvas: HTMLCanvasElement | null
  texture: InstanceType<PluginApi['render']['three']['CanvasTexture']> | null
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
          lookAt: null,
          lookX: 0,
          lookY: 0,
          blinkIn: 1 + Math.random() * 3,
          blinkLeft: 0,
          talkTime: 0,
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
      show: (t, expr, seconds) => withState(t, (s) => ((s.expr = expr), (s.until = seconds ? time + seconds : Infinity))),
      mood: (t, expr) => withState(t, (s) => void (s.mood = expr)),
      talk: (t, on) =>
        withState(t, (s) => {
          if (on && !s.talking) s.talkTime = 0
          s.talking = on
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
      saying.set(entity, time + Math.min(2.5, 0.4 + stripTag(text).length * 0.05))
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
    const pose: FacePose = { expr: 'neutral', blink: 0, mouth: 0, lookX: 0, lookY: 0 }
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
    const chance = () => Math.random()
    const aim: FaceAim = { expr: 'neutral', lookX: 0, lookY: 0, blink: 0, talk: 0 }
    const play = ({ root, height, gaze, pose: shown }: EyeSlot) => {
      const s = stateOf(root)
      if (s.expr && time > s.until) s.expr = null
      aim.expr = s.expr ?? s.mood
      stepBlink(s, frameDt, chance, blinkRange)
      aim.blink = blinkAmount(s)
      if (s.talking) s.talkTime += frameDt
      aim.talk = mouthOpen(s.talking, s.talkTime)
      const at = s.lookAt ? rootOf(s.lookAt) : null
      wander(s.wander, frameDt, chance)
      // whoever they talk to; else who is near and in front of them, but for a glance aside now and then
      let seen = false
      if (at) at.getWorldPosition(v)
      else if (gaze) v.set(gaze.x, gaze.y, gaze.z)
      if (at || gaze) {
        root.worldToLocal(v)
        seen = !!at || (v.z > 0.3 && Math.hypot(v.x, v.z) < cfg.noticeWithin && Math.abs(s.wander.x) < 0.3)
      }
      if (seen) {
        const d = Math.max(0.4, Math.hypot(v.x, v.z))
        aim.lookX = Math.max(-1, Math.min(1, (v.x / d) * 1.6)) * cfg.lookAmount
        // (their eyes are about as high as one's own)
        aim.lookY = Math.max(-1, Math.min(1, (v.y + FACE_HEIGHT - height) / d)) * cfg.lookAmount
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
      const px = slot.face.size[0] * scale * api.render.pixelsPerBlock * cfg.detail
      if (!(px > 0)) return // not placed yet
      const res = Math.min(cfg.maxSize, Math.max(cfg.minSize, 2 ** Math.ceil(Math.log2(Math.max(1, px)))))
      // eyes towards what they look at, in the head's own space (front = +z)
      let lx = 0
      let ly = 0
      const atObj = s.lookAt ? rootOf(s.lookAt) : null
      if (atObj) {
        atObj.getWorldPosition(v)
        v.y += FACE_HEIGHT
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
      const blink = pose.expr === 'happy' || pose.expr === 'joy' ? 0 : blinkAmount(s)
      if (s.talking) s.talkTime += frameDt
      const bq = Math.round(blink * 8)
      const mq = Math.round(mouthOpen(s.talking, s.talkTime) * 8)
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
      const key = ((((EXPRESSIONS.indexOf(pose.expr) * 9 + bq) * 17 + mq) * 33 + qx + 16) * 33 + qy + 16) * 2048 + res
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
