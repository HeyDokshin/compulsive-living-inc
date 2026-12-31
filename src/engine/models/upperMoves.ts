/** A move made by the upper body while the legs walk on: its clip laid over the bones from the waist up, after the mixer. */
import { Quaternion, type AnimationClip, type Interpolant, type Object3D } from 'three'

/** The lowest bone of the upper body: this and all that hangs on it. A skeleton without it has no such moves. */
export const WAIST = 'spine001'

interface Turning {
  bone: Object3D
  at: Interpolant
}
const turn = new Quaternion()

/** One move on one body. */
export class UpperShot {
  private readonly turning: Turning[] = []

  constructor(body: Object3D, clip: AnimationClip) {
    body.getObjectByName(WAIST)?.traverse((bone) => {
      const track = clip.tracks.find((t) => t.name === `${bone.name}.quaternion`)
      if (track) this.turning.push({ bone, at: track.InterpolantFactoryMethodLinear() })
    })
  }

  /** The upper body goes a `share` (0…1) of the way from its pose to the clip's at `time` (seconds). */
  lay(time: number, share: number): void {
    for (const { bone, at } of this.turning) bone.quaternion.slerp(turn.fromArray(at.evaluate(time)), share)
  }
}
