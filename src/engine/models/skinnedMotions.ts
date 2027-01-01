/** The clips of characters' files, apart from their bodies: whoever borrows them needs no more, and they are small beside the bodies, so they stay. */
import type { AnimationClip } from 'three'
import type { Registry } from '../registry/Registry'
import type { ModelDef } from './defs'
import { readGltf } from './gltfFile'
import { steadyTurns, stretchTurns } from './motion'
import { pinRootMotion } from './rootMotion'
import { THIGH, rootBone, type Motion } from './skinnedTemplate'

/** Seconds of averaging that take the tremor out of a file's clips: standing still (slow), and the rest. */
const STEADY_IDLE = 0.45
const STEADY = 0.045

export class Motions {
  /** By file. */
  private readonly read = new Map<string, Promise<Motion | null>>()
  /** Files that could not be read. */
  private readonly mute = new Set<string>()

  constructor(private readonly models: Registry<ModelDef>) {}

  clear(): void {
    this.read.clear()
    this.mute.clear()
  }

  /** What could not be read is read again by the next who asks for it (and not by everyone who borrows from it). */
  forgetMissing(): void {
    for (const key of this.mute) this.read.delete(key)
    this.mute.clear()
  }

  /** The clips in the file of `id` (its lighter one: `file`) and in its file of walks, steadied and with the root pinned. */
  of(id: string, file?: string): Promise<Motion | null> {
    const key = file ?? id
    let p = this.read.get(key)
    if (!p) {
      const coming = (p = this.load(id, key))
      this.read.set(key, coming)
      const missed = () => void (this.read.get(key) === coming && this.mute.add(key))
      coming.then((motion) => motion ?? missed(), missed)
    }
    return p
  }

  private async load(id: string, file: string): Promise<Motion | null> {
    const k = this.models.get(id)?.skinned
    const url = this.models.get(file)?.url
    if (!k || !url) return null
    const { scene, animations } = await readGltf(url, 'motion')
    const root = rootBone(scene)
    const clips = new Map<string, AnimationClip>()
    const loops = [k.clips.idle ?? 'idle', k.clips.walk ?? 'walk', k.clips.run ?? 'run']
    const take = (clip: AnimationClip, spread: number, loops: boolean) => {
      // (sizes that are 1 all along: a bone keeps the size it is given, a head of one's own)
      clip.tracks = clip.tracks.filter((track) => !track.name.endsWith('.scale') || track.values.some((v) => Math.abs(v - 1) > 1e-3))
      for (const track of clip.tracks) {
        if (root && track.name === `${root.name}.position`) pinRootMotion(track.values)
        if (track.name.endsWith('.quaternion')) track.values = steadyTurns(track.times, track.values, spread, loops)
      }
      clips.set(clip.name, clip)
    }
    for (const clip of animations) take(clip, clip.name === loops[0] ? STEADY_IDLE : STEADY, loops.includes(clip.name))
    if (k.walks) {
      const more = this.models.get(k.walks)?.url
      if (!more) throw new Error(`no walks "${k.walks}"`)
      for (const clip of (await readGltf(more, 'motion')).animations) {
        take(clip, STEADY, true)
        loops.push(clip.name)
      }
    }
    for (const name of loops.slice(1))
      for (const track of clips.get(name)?.tracks ?? []) if (THIGH.test(track.name)) track.values = stretchTurns(track.values, k.stride)
    return { root, clips }
  }
}
