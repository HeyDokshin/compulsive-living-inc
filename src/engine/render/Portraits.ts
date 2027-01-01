import {
  AmbientLight,
  Box3,
  Color,
  DirectionalLight,
  HemisphereLight,
  OrthographicCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderTarget,
  type Mesh,
  type Object3D,
  type WebGLRenderer,
} from 'three'
import type { ReadBack } from './ReadBack'
import type { ModelSpec } from '../types'
import type { ModelLibrary } from '../models/ModelLibrary'
import type { PictureSet } from '../models/pictures'
import type { SkinnedAnim } from '../models/skinnedTypes'
import { furOf } from '../models/skinFur'
import { disposeView } from './disposeView'
import { toCanvas } from './IconRenderer'
import type { SceneUniforms } from './SceneUniforms'
import { restingEyes } from './skinFace'

/** What of a character is in the picture. */
export type PortraitOf = 'face' | 'features' | 'bust' | 'whole' | 'legs' | 'back'

export interface PortraitOptions {
  /** Pixels across (default 128). */
  px?: number
  /** Default: the face. */
  of?: PortraitOf
}

/** Where the picture is cut: its middle and half its side; the camera's turn round the character and its height (degrees). */
interface Cut {
  middle: number
  half: number
  yaw: number
  pitch: number
}

/** The middle and the half as shares of how high the eyes are above the feet. A 'face' goes from the collar to the tips of the ears. */
const CUTS: Record<Exclude<PortraitOf, 'whole' | 'face'>, Cut> = {
  features: { middle: 0.98, half: 0.27, yaw: 8, pitch: 2 },
  bust: { middle: 0.52, half: 0.38, yaw: 20, pitch: 6 },
  legs: { middle: 0.19, half: 0.28, yaw: 28, pitch: 14 },
  back: { middle: 0.58, half: 0.46, yaw: 148, pitch: 8 },
}
const COLLAR = 0.6
/** Ears and hats longer than this (the same shares) go out of the picture; a face is at least this wide. */
const EARS = 1.95
const FACE = 0.52
/** So much more than the half of a hat's brim is in the picture to each side. */
const AROUND = 1.05
/** Eyes this far up a character nobody says more about. */
const EYES = 0.68
/** Drawn this many times larger, for smooth hair. */
const FINER = 2
/** So many at a time are got ready, each waiting for its parts beside the others. */
const TOGETHER = 6
/** Pictures kept (the oldest go first), and frames a character's parts may take to come before it is drawn without the rest. */
const KEPT = 160
const PATIENCE = 240
/** Frames in which nothing more came: it is whole. */
const STILL = 3
const RAD = Math.PI / 180
/** The coat of a portrait: this share of the zoom at which it is all grown. */
const COAT = 0.94

/**
 * Portraits of characters for the interface: the model as the island shows it, standing at ease, drawn off screen one
 * after another (so that a page of them never stops the game) and kept by what they look like.
 */
export class Portraits {
  private readonly scene = new Scene()
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 40)
  private readonly targets = new Map<number, WebGLRenderTarget>()
  private readonly kept = new Map<string, Promise<string>>()
  private readonly queue: Array<() => Promise<void>> = []
  private busy = 0
  private turns: Promise<void> = Promise.resolve()
  private readonly sitting = new Set<Object3D>()
  private gone = false
  private readonly box = new Box3()
  private readonly size = new Vector3()
  private readonly clear = new Color()

  constructor(
    private readonly uniforms: SceneUniforms,
    private readonly renderer: WebGLRenderer,
    private readonly library: ModelLibrary,
    private readonly back: Pick<ReadBack, 'read'>,
    /** `passing`: its pictures are taken as they are, nobody's files are read whole for a portrait. */
    private readonly create: (spec: ModelSpec, passing: true) => Object3D,
  ) {
    const sun = new DirectionalLight('#fff1e0', 2)
    sun.position.set(2.5, 4, 5)
    this.scene.add(new HemisphereLight('#ffffff', '#dccfc4', 1.7), new AmbientLight('#ffffff', 0.35), sun)
  }

  /** Models or content changed: whoever asks again gets a new picture. */
  forget(): void {
    this.kept.clear()
  }

  /** A data URL ('' if there is nothing to draw). */
  of(spec: ModelSpec, { px = 128, of = 'face' }: PortraitOptions = {}): Promise<string> {
    const key = JSON.stringify([
      px,
      of,
      spec.shape,
      spec.ref,
      spec.head,
      spec.scale,
      spec.build,
      spec.marks,
      spec.palette,
      spec.parts,
      spec.wear,
      spec.clothing,
      spec.face,
    ])
    let p = this.kept.get(key)
    if (p) this.kept.delete(key)
    else {
      const as = structuredClone(spec)
      // (without a file that could not be read it is no picture of them: whoever asks again gets another)
      const asked = (p = new Promise<string>((resolve) =>
        this.queue.push(() =>
          this.draw(as, px, of)
            .catch(() => ({ src: '', whole: false }))
            .then(({ src, whole }) => {
              if (!whole && this.kept.get(key) === asked) this.kept.delete(key)
              resolve(src)
            }),
        ),
      ))
      this.next()
    }
    this.kept.set(key, p)
    if (this.kept.size > KEPT) this.kept.delete(this.kept.keys().next().value!)
    return p
  }

  private next(): void {
    while (this.busy < TOGETHER && this.queue.length) {
      this.busy++
      void this.queue.shift()!().then(() => (this.busy--, this.next()))
    }
  }

  /** `whole`: all of them is in it. */
  private async draw(spec: ModelSpec, px: number, of: PortraitOf): Promise<{ src: string; whole: boolean }> {
    const none = { src: '', whole: false }
    await this.turn()
    if (this.gone) return none
    const who = this.brief(spec)
    this.sitting.add(who)
    this.scene.add(who)
    try {
      if (!(await this.whole(who))) return none
      const anim = who.userData.skinned as SkinnedAnim | undefined
      this.library.skinned.blow(0) // (the wind, like the fur below, is set anew every frame)
      for (let i = 0; i < 4; i++) anim?.update(0.1)
      who.updateMatrixWorld(true)
      const cut = this.cutOf(who, of, spec.wear?.hat)
      // (many of them are small: only whoever is large in theirs has their files' pictures whole for it, as on the island)
      for (const set of (who.userData.pictures as readonly PictureSet[] | undefined) ?? []) set.seenAt(px / (cut.half * 2))
      await this.library.pictures.ready(who)
      const target = this.targetOf(px * FINER)
      const before = this.renderer.getRenderTarget()
      this.renderer.setRenderTarget(target)
      const linked = this.renderer.compileAsync(who, this.camera, this.scene)
      this.renderer.setRenderTarget(before)
      await linked
      await this.turn()
      if (this.gone) return none
      this.eyesOf(who) // (not in the middle of a blink)
      this.aim(cut)
      return { src: smaller(toCanvas(await this.shoot(who, target), px * FINER), px), whole: !who.userData.lacksHead }
    } finally {
      this.sitting.delete(who)
      who.removeFromParent()
      disposeView(who)
    }
  }

  /** Someone made for a picture alone: their files leave memory soon. */
  private brief(spec: ModelSpec): Object3D {
    const { skinned } = this.library
    skinned.brief = true
    try {
      return this.create(spec, true)
    } finally {
      skinned.brief = false
    }
  }

  /** A frame of one's own: of all that takes long (building someone, drawing them) there is one thing a frame. */
  private turn(): Promise<void> {
    return (this.turns = this.turns.then(nextFrame).then(() => undefined))
  }

  /** Its parts are there: all that were on their way. */
  private async whole(who: Object3D): Promise<boolean> {
    let was = 0
    let still = 0
    // (nobody is hurried whose files are still on their way)
    for (let i = 0; i < PATIENCE && still < STILL; i += this.library.loads.pending ? 0 : 1) {
      await nextFrame()
      if (this.gone) return false
      let now = 0
      who.traverse((o) => void ((o as Mesh).isMesh && now++))
      still = now > 0 && now === was ? still + 1 : 0
      was = now
    }
    return was > 0
  }

  /** How high the eyes are above the feet (blocks); they look ahead, open. */
  private eyesOf(who: Object3D): number {
    let at = 0
    this.library.skinned.eachEyes((slot) => {
      if (slot.root !== who) return
      at = slot.height
      Object.assign(slot.pose, restingEyes())
    })
    if (at) return at
    return this.box.setFromObject(who).max.y * EYES
  }

  /** Where the picture of them as they stand now is cut (blocks); `hat`: the model of the one put on them. */
  private cutOf(who: Object3D, of: PortraitOf, hat?: string): Cut {
    const eyes = this.eyesOf(who)
    if (of !== 'face' && of !== 'whole') {
      const { middle, half, yaw, pitch } = CUTS[of]
      return { middle: eyes * middle, half: eyes * half, yaw, pitch }
    }
    this.box.setFromObject(who)
    if (of === 'face') {
      const top = Math.min(this.box.max.y * 1.03, eyes * EARS)
      // (a brim may be wider than they are: the whole of it is what the picture is of)
      const on = hat && who.getObjectByName(hat)
      const brim = on ? Math.max(this.box.setFromObject(on).max.x, -this.box.min.x) * AROUND : 0
      const half = Math.max((top - eyes * COLLAR) / 2, eyes * FACE, brim)
      return { middle: top - half, half, yaw: 16, pitch: 7 }
    }
    this.box.getSize(this.size)
    return { middle: this.box.min.y + this.size.y / 2, half: Math.max(this.size.y, this.size.x) * 0.54, yaw: 16, pitch: 7 }
  }

  private aim({ middle, half, yaw, pitch }: Cut): void {
    const { camera } = this
    const away = 10
    camera.position.set(
      Math.sin(yaw * RAD) * Math.cos(pitch * RAD) * away,
      middle + Math.sin(pitch * RAD) * away,
      Math.cos(yaw * RAD) * Math.cos(pitch * RAD) * away,
    )
    camera.lookAt(0, middle, 0)
    Object.assign(camera, { left: -half, right: half, top: half, bottom: -half })
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)
  }

  private targetOf(px: number): WebGLRenderTarget {
    let target = this.targets.get(px)
    if (!target) {
      target = new WebGLRenderTarget(px, px, { samples: 4 })
      target.texture.colorSpace = SRGBColorSpace
      this.targets.set(px, target)
    }
    return target
  }

  /** One picture, with the coat as thick as in a close-up; the game's own look is put back at once. */
  private async shoot(who: Object3D, target: WebGLRenderTarget): Promise<Uint8Array> {
    const { renderer: r, library } = this
    const before = r.getRenderTarget()
    const curve = this.uniforms.style.uCurve.value
    const fur = { ...library.skinned.fur }
    r.getClearColor(this.clear)
    const alpha = r.getClearAlpha()
    const info = { calls: r.info.render.calls, triangles: r.info.render.triangles }
    this.uniforms.style.uCurve.value = 0
    library.updateFur(library.look.skinFurFull * COAT)
    furOf(who)?.at(0)
    r.setRenderTarget(target)
    r.setClearColor(0x000000, 0)
    r.clear()
    for (const one of this.sitting) one.visible = one === who
    r.render(this.scene, this.camera)
    for (const one of this.sitting) one.visible = true
    const pixels = new Uint8Array(target.width * target.height * 4)
    const read = this.back.read(target, pixels)
    r.setRenderTarget(before)
    r.setClearColor(this.clear, alpha)
    this.uniforms.style.uCurve.value = curve
    Object.assign(library.skinned.fur, fur) // (the rest of the fur is set anew every frame)
    r.info.render.calls = info.calls
    r.info.render.triangles = info.triangles
    await read
    return pixels
  }

  dispose(): void {
    this.gone = true
    for (const target of this.targets.values()) target.dispose()
    this.targets.clear()
    this.kept.clear()
  }
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

function smaller(big: HTMLCanvasElement, px: number): string {
  const c = document.createElement('canvas')
  c.width = c.height = px
  const g = c.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  g.drawImage(big, 0, 0, px, px)
  return c.toDataURL('image/png')
}
