/**
 * The pictures of the models' files. Unpacked they are the heaviest thing there is (a 2048 px one is 16 MB, and a third
 * more on the graphics card), so of each there is as little as will do:
 * - nobody looks at them on the page once the card has its own copy: they are let go of then;
 * - those of a file nothing of which has been drawn for a while give way to tiny ones, and are read again as soon as
 *   something of it is drawn. Whoever holds a thing of that file need not know: it is never without a picture;
 * - one that everybody shows only dyed (`DyeBake`) gives way as well: the dyed ones have pictures of their own.
 */
import { Texture } from 'three'
import type { GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { createLogger } from '../util/log'
import { readPictures } from './gltfFile'
import type { Loads } from './loads'

const log = createLogger('pictures')

/** A side of the tiny ones (pixels). */
const TINY = 64
/** What could not be read is asked for again after so long (seconds). */
const RETRY = 10
/** One that was dyed more than once stays so long after the last time (seconds): somebody may be choosing colours. */
const STAY = 30

type Image = CanvasImageSource & { width: number; height: number; close?(): void }

/** A picture of a file. What is on the page of it: `texture.image`; how big it is on the card: `texture.userData.size` (`renderStats.ts` counts its memory by that). */
interface Picture {
  readonly texture: Texture
  readonly tiny: Image | null
  /** The tiny one is in its place. */
  small: boolean
  /** The card has lost it, and there is no tiny one: nothing is in its place. */
  gone: boolean
  /** How big it is as the file has it. */
  whole: { width: number; height: number }
  /** Everybody who shows it has it dyed: the tiny one stays in its place till somebody wants it as it is, or to dye it once more. */
  aside: boolean
  /** …but not for so long yet (seconds). */
  stay: number
  /** Draw anew each of the dyed ones made from it; `stale`: they were made from the tiny one. */
  readonly dyes: Set<() => void>
  stale: boolean
}

const tinyOf = (image: unknown): Promise<Image | null> =>
  typeof createImageBitmap === 'function' && image
    ? createImageBitmap(image as ImageBitmap, { resizeWidth: TINY, resizeHeight: TINY, premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).catch(
        () => null,
      )
    : Promise.resolve(null)

/** The pictures of one file. */
export class PictureSet {
  /** Something of the file was drawn since it was last asked. */
  seen = true
  /** How long nothing was (seconds). */
  unseen = 0
  /** They could not be read: nobody asks for them for so long (seconds). */
  wait = 0
  private reading: Promise<void> | null = null
  private closed = false
  /** Where those that are in their places came from. */
  private from: string
  /** How many want them whole and as they are: whoever shows them so, and whoever is dyeing. */
  private holds = 0

  private constructor(
    /** Where they are read from. */
    public url: string,
    /** By their number in the file. */
    private readonly pictures: ReadonlyMap<number, Picture>,
    private readonly read: typeof readPictures,
  ) {
    this.from = url
    for (const p of pictures.values()) {
      const { texture, tiny } = p
      texture.onUpdate = () => {
        const image = texture.image as Image | null
        if (!image) return
        texture.userData.size = { width: image.width, height: image.height }
        if (image === tiny) return
        // (three does not ask for it again: what it has handed over it knows by the version)
        texture.source.data = null
        image.close?.()
      }
      // three asks for this whenever it draws with the picture, and only then: the one place to learn of it
      texture.updateMatrix = () => {
        this.seen = true
        p.aside = false
        Texture.prototype.updateMatrix.call(texture)
      }
    }
  }

  /** The pictures `parser` has read, by their number in its file. */
  static async of(parser: Pick<GLTFParser, 'associations'>, url: string, read = readPictures): Promise<PictureSet> {
    const pictures = new Map<number, Picture>()
    for (const [of, { textures: n }] of parser.associations as Map<object, { textures?: number }>)
      if (n !== undefined && (of as Texture).isTexture) {
        const texture = of as Texture
        const { width, height } = (texture.image ?? { width: 0, height: 0 }) as Image
        const tiny = await tinyOf(texture.image)
        pictures.set(n, { texture, tiny, small: false, gone: false, whole: { width, height }, aside: false, stay: 0, dyes: new Set(), stale: false })
      }
    return new PictureSet(url, pictures, read)
  }

  has(texture: Texture): boolean {
    for (const p of this.pictures.values()) if (p.texture === texture) return true
    return false
  }

  /** The tiny ones (or nothing) are in the places of those that are wanted. */
  get resting(): boolean {
    for (const p of this.pictures.values()) if ((p.small || p.gone) && !p.aside) return true
    return false
  }

  /** Somebody wants the pictures as they are in the file, until `letGo`. Done when they are there (or could not be had). */
  async hold(): Promise<void> {
    this.holds++
    this.unseen = 0
    for (const p of this.pictures.values()) {
      if (p.aside || p.stay > 0) p.stay = STAY
      p.aside = false
    }
    if (this.resting) await this.again()
    // (what was on its way already may have been for others)
    if (this.resting && !this.wait) await this.again()
  }

  letGo(): void {
    if (--this.holds === 0) for (const p of this.pictures.values()) this.spare(p)
  }

  /** Nobody shows it but dyed: it need not be on the card. */
  private spare(p: Picture): void {
    if (this.holds || p.stay > 0 || !p.dyes.size || p.stale || !p.tiny || p.small) return
    p.aside = true
    this.put(p, p.tiny)
  }

  /** So many seconds went by. */
  passed(seconds: number): void {
    for (const p of this.pictures.values()) if (p.stay > 0 && (p.stay -= seconds) <= 0) this.spare(p)
  }

  /** How big a picture is as the file has it, whatever is in its place now. */
  sizeOf(texture: Texture): Readonly<{ width: number; height: number }> {
    return this.of(texture).whole
  }

  /** Something was dyed from it, which `again` does once more when it was only the tiny one or the card has lost all. Returns how to forget that. */
  dyedFrom(texture: Texture, again: () => void): () => void {
    const p = this.of(texture)
    p.dyes.add(again)
    p.stale ||= p.small || p.gone
    return () => void p.dyes.delete(again)
  }

  private of(texture: Texture): Picture {
    for (const p of this.pictures.values()) if (p.texture === texture) return p
    throw new Error('a picture of another file')
  }

  /** The tiny ones take their places. */
  rest(): void {
    if (this.resting || this.reading || !this.pictures.size) return
    for (const { tiny } of this.pictures.values()) if (!tiny) return
    this.shrink()
  }

  private shrink(): void {
    for (const p of this.pictures.values()) if (p.tiny && !p.small) this.put(p, p.tiny)
  }

  /** The graphics card has lost all it had: tiny ones, which are on the page still, till the whole ones are read. False: nobody sees them, they go on resting. */
  lost(): boolean {
    let wanted = !this.resting
    for (const p of this.pictures.values())
      if (p.dyes.size) {
        p.stale = wanted = true
        p.aside = false
      }
    if (wanted) {
      this.shrink()
      for (const p of this.pictures.values()) p.gone ||= !p.tiny
    }
    return wanted
  }

  /** Read them again from their file, or from another that has the same ones in another size. */
  again(url = this.url): Promise<void> {
    this.url = url
    return (this.reading ??= this.bring().finally(() => (this.reading = null)))
  }

  private async bring(): Promise<void> {
    let from: string
    let fresh: Texture[]
    do {
      from = this.url
      try {
        fresh = await this.read(from)
      } catch (e) {
        log.warn('pictures could not be read again:', e)
        // (the card may have lost what it had: better tiny ones than none)
        if (!this.closed) this.shrink()
        this.wait = RETRY
        return
      }
      // (another size was asked for meanwhile)
    } while (from !== this.url && !this.closed)
    if (this.closed) return
    this.unseen = this.wait = 0
    const others = from !== this.from
    this.from = from
    for (const [n, p] of this.pictures) {
      const image = fresh[n]?.image as Image | undefined
      if (!image) continue
      if (p.aside || !(p.small || p.gone || others)) {
        image.close?.()
        continue
      }
      this.put(p, image)
      p.whole = { width: image.width, height: image.height }
      if (!p.stale) continue
      p.stale = false
      for (const again of p.dyes) again()
      this.spare(p)
    }
  }

  private put(p: Picture, image: Image): void {
    const { texture } = p
    p.small = image === p.tiny
    p.gone = false
    // (another size does not fit into the room the old one has on the card)
    texture.dispose()
    texture.source.data = image
    texture.needsUpdate = true
  }

  /** How many megabytes they take on the card. */
  get megabytes(): number {
    let bytes = 0
    for (const { texture } of this.pictures.values()) {
      const { width, height } = (texture.image ?? texture.userData.size ?? { width: 0, height: 0 }) as Image
      bytes += (width * height * 4 * 4) / 3
    }
    return bytes / 1048576
  }

  /** Whoever still draws with them (a plugin's own thing, till it makes it anew) has the tiny ones, not nothing. */
  dispose(): void {
    this.closed = true
    this.shrink()
  }
}

interface Maps {
  map?: Texture | null
  normalMap?: Texture | null
}

/** The pictures of every file that is read. */
export class Pictures {
  private readonly sets = new Set<PictureSet>()
  /** A file nothing of which was drawn for so long (seconds) lets its pictures go; 0: never. */
  keep = 0
  private since = 0

  constructor(private readonly loads: Loads) {}

  add(set: PictureSet): void {
    this.sets.add(set)
  }

  drop(set: PictureSet): void {
    if (this.sets.delete(set)) set.dispose()
  }

  /** A picture of the game was drawn, `dt` seconds after the last one. */
  drawn(dt: number): void {
    this.since += dt
    const look = this.since >= 1
    for (const set of this.sets) {
      if (set.wait > 0) set.wait -= dt
      else if (set.resting && set.seen) this.bring(set)
      if (!look) continue
      set.unseen = set.seen ? 0 : set.unseen + this.since
      set.seen = false
      set.passed(this.since)
      if (this.keep > 0 && set.unseen >= this.keep) set.rest()
    }
    if (look) this.since = 0
  }

  private bring(set: PictureSet): void {
    set.seen = false
    void this.loads.track(set.again())
  }

  /** Whatever `what` is drawn with is there, however long it was not drawn: for a picture that is taken once. */
  async ready(what: { traverse(fn: (o: object) => void): void }): Promise<void> {
    const wanted = new Set<PictureSet>()
    what.traverse((o) => {
      const { material } = o as { material?: Maps | Maps[] }
      for (const m of material ? [material].flat() : [])
        for (const map of [m.map, m.normalMap]) if (map) for (const set of this.sets) if (set.resting && set.has(map)) wanted.add(set)
    })
    await Promise.all([...wanted].map((set) => set.again()))
  }

  /** The graphics card has lost all it had. */
  readAgain(): void {
    for (const set of this.sets) if (set.lost()) void this.loads.track(set.again())
  }

  /** For the console: what each file's pictures take. */
  list(): Array<{ file: string; megabytes: number; resting: boolean; unseen: number }> {
    return [...this.sets]
      .map((s) => ({
        file: s.url.slice(s.url.lastIndexOf('/') + 1, s.url.lastIndexOf('/') + 40),
        megabytes: s.megabytes,
        resting: s.resting,
        unseen: s.unseen,
      }))
      .sort((a, b) => b.megabytes - a.megabytes)
  }
}
