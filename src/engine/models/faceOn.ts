/** The face of one view of a character: its own, or that of another whose head it has; where its eyes are, and what the head comes off at. */
import { Vector3, type Matrix4, type Object3D } from 'three'
import type { OwnHead } from '../render/ownHead'
import { restingEyes, type SkinFace } from '../render/skinFace'
import { ownFace, type Build, type BuildLimits, type BuildSpec } from './build'
import type { ModelDef } from './defs'
import { hairOf } from './marks'
import { dyedFace, type Dye, type DyeRule } from './skinDye'
import type { Anim } from './skinnedAnim'
import type { EyeSlot, Template } from './skinnedTypes'

/** What a character is dyed with, as its face needs it. */
export interface FaceDyes {
  def: NonNullable<ModelDef['skinned']>
  channels: ReadonlyArray<DyeRule['channel']>
  rules: readonly DyeRule[]
  palette: Dye['palette']
}
/** One of the two a view is made of; `dyed`: its pictures have come so. */
interface Half {
  t: Template
  taken: FaceDyes
  dyed: boolean
}

interface FaceOn {
  face: SkinFace | undefined
  /** The body's: under another's head it keeps its own (its light goes by it, and there is nothing on it to be drawn). */
  under: SkinFace | undefined
  eyes: { root: Object3D } & EyeSlot
  /** Hides the head that turns on `bone`, for one who looks out of it. */
  neck(bone: Object3D): OwnHead | undefined
}

/** `head`: another's, put on at `place`. */
export function faceOn(
  root: Object3D,
  anim: Anim,
  body: Half,
  head: (Half & { place: Matrix4 }) | null,
  look: BuildSpec,
  { size, head: large }: Build,
  limits: BuildLimits,
): FaceOn {
  const { t } = body
  const top = head ?? body
  const over = (y: number) => (head ? new Vector3(0, y, 0).applyMatrix4(head.place).y : y)
  // (a larger head has its eyes further over the bone it turns on)
  const turnsAt = t.neck?.at.y ?? 0
  const eyeLevel = t.neck ? turnsAt + (over(top.t.eyeLevel) - turnsAt) * large : over(top.t.eyeLevel)
  const dyedAs = ({ taken: { def, channels, rules, palette }, dyed }: Half) => (channels.length ? dyedFace(def, dyed ? rules : [], palette) : def)
  const face = top.t.face?.(ownFace(dyedAs(top), look.face, limits, hairOf(top.taken.def, top.taken.rules)))
  const under = head ? t.face?.(dyedAs(body)) : face
  if (face && under) under.uniforms.uWorn = face.uniforms.uWorn
  return {
    face,
    under,
    eyes: {
      root,
      height: size * t.scale * (eyeLevel - t.sole),
      pose: restingEyes(),
      get gaze() {
        return anim.gazeTarget
      },
    },
    neck(bone) {
      if (!face || !under) return undefined
      const necks = [
        [face, top.t.neck!.at],
        [under, t.neck!.at],
      ] as const
      const cuts = necks.map(([of, { x, y, z }]) => of.uniforms.uNeck.value.set(x, y, z, 0))
      const show = (on: boolean) => {
        for (const cut of cuts) cut.w = on ? 0 : 1
      }
      return { bone, eyes: size * t.scale * (eyeLevel - turnsAt), show }
    },
  }
}
