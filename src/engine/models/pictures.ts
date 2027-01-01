/**
 * The pictures of the models' files. Unpacked they are the heaviest thing there is (a 2048 px one is 16 MB, and a third
 * more on the graphics card), so of each there is as little as will do:
 * - nobody looks at them on the page once the card has its own copy: they are let go of then;
 * - those of a file nothing of which has been drawn for a while give way to tiny ones, and are read again as soon as
 *   something of it is drawn. Whoever holds a thing of that file need not know: it is never without a picture;
 * - one that everybody shows only dyed (`DyeBake`) gives way as well: the dyed ones have pictures of their own;
 * - a character's are smaller than in the file (`Sizes`) till somebody looks at it closely.
 */
import { SRGBColorSpace, Texture } from 'three'
import type { GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { createLogger } from '../util/log'
import { readPictures } from './gltfFile'
import type { Loads } from './loads'

const log = createLogger('pictures')

/** A side of the tiny ones (pixels). */
const TINY = 64
/** What could not be read is asked for again after so long (seconds). */
const RETRY = 10
/** One that was dyed more than once stays so long after the last time (seconds): somebody may be choosing colours. So do the whole ones of a character after the last close look. */
const STAY = 30

type Image = CanvasImageSource & { width: number; height: number; close?(): void }

/** How large a character's pictures are while nobody looks at it closely: a share of their sides in the file, of the picture and of the relief. */
export interface Sizes {
  color: number
  relief: number
  /** …till a block of it takes so many pixels of the screen. */
  wholeFrom: number
}

/** A picture of a file. What is on the page of it: `texture.image`; how big it is on the card: `texture.userData.size` (`renderStats.ts` counts its memory by that). */
interface Picture {
  readonly texture: Texture
  readonly shows: 'color' | 'relief'
  readonly tiny: Image | null
  /** The tiny one is in its place. */
  small: boolean
  /** The card has lost it, and there is no tiny one: nothing is in its place. */
  gone: boolean
  /** It was made so large last (a share of its sides in the file), and that is so many pixels: the tiny one may be in its place. */
  share: number
  size: { width: number; height: number }
  /** Everybody who shows it has it dyed: the tiny one stays in its place till somebody wants it as it is, or to dye it once more. */
  aside: boolean
  /** …but not for so long yet (seconds). */
  stay: number
  /** Draw anew each of the dyed ones made from it, so large; `stale`: they were made from the tiny one. */
  readonly dyes: Set<Redraw>
  stale: boolean
}

/** The name of a file for the console (a mod's may be the whole of it: `data:`). */
const shortly = (url: string) => url.slice(url.lastIndexOf('/') + 1, url.lastIndexOf('/') + 40)

type Redraw = (size: Readonly<{ width: number; height: number }>) => void

/** The same smaller; null: it could not be made. */
const resized = (image: unknown, resizeWidth: number, resizeHeight: number): Promise<Image | null> =>
  typeof createImageBitmap === 'function' && image
    ? createImageBitmap(image as ImageBitmap, {
        resizeWidth,
        resizeHeight,
        resizeQuality: 'high',
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
      }).catch(() => null)
    : Promise.resolve(null)

/** `image` at this share of its sides, and it itself is let go of; the same one if that cannot be had. */
async function smaller(image: Image, share: number): Promise<Image> {
  if (share >= 1) return image
  const sized = await resized(image, Math.max(1, Math.round(image.width * share)), Math.max(1, Math.round(image.height * share)))
  if (sized) image.close?.()
  return sized ?? image
}

/** The pictures of one file. */
export class PictureSet {
  /** Something of the file was drawn since it was last asked. */
  seen = true
  /** How long nothing was (seconds). */
  unseen = 0
  /** They, or one of them, could not be had: nobody asks for them for so long (seconds). */
  wait = 0
  /** The card has lost them, and it is not yet their turn to be read. */
  queued = false
  private reading: Promise<void> | null = null
  private fitting: Promise<void> | null = null
  private closed = false
  /** Where those that are in their places came from. */
  private from: string
  /** How many want them whole and as they are: whoever shows them so, and whoever is dyeing. */
  private holds = 0
  /** How many are always seen closely; and for so long yet it counts as if there were one (seconds). */
  private near = 0
  private nearFor = 0

  private constructor(
    /** Where they are read from. */
    public url: string,
    /** By their number in the file. */
    private readonly pictures: ReadonlyMap<number, Picture>,
    private readonly read: typeof readPictures,
    private readonly sizes: Readonly<Sizes> | null,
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

  /** The pictures `parser` has read, by their number in its file; `sizes`: they are a character's. */
  static async of(parser: Pick<GLTFParser, 'associations'>, url: string, read = readPictures, sizes: Readonly<Sizes> | null = null): Promise<PictureSet> {
    const pictures = new Map<number, Picture>()
    for (const [of, { textures: n }] of parser.associations as Map<object, { textures?: number }>)
      if (n !== undefined && (of as Texture).isTexture) {
        const texture = of as Texture
        const { width, height } = (texture.image ?? { width: 0, height: 0 }) as Image
        const tiny = await resized(texture.image, TINY, TINY)
        const shows = texture.colorSpace === SRGBColorSpace ? 'color' : 'relief'
        pictures.set(n, {
          ...{ texture, shows, tiny, small: false, gone: false, share: 1, size: { width, height } },
          ...{ aside: false, stay: 0, dyes: new Set(), stale: false },
        })
      }
    return new PictureSet(url, pictures, read, sizes)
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

  /** What share of the file's a picture is to be now. */
  private shareOf(p: Picture): number {
    return this.sizes && !this.near && this.nearFor <= 0 ? this.sizes[p.shows] : 1
  }

  /** One is to be larger or smaller than it was made. */
  get misfit(): boolean {
    for (const p of this.pictures.values()) if (p.share !== this.shareOf(p) && (!p.small || p.dyes.size)) return true
    return false
  }

  /** Whoever shows them now would see too little. */
  get lacking(): boolean {
    if (this.resting) return true
    for (const p of this.pictures.values()) if (p.share < this.shareOf(p) && (!p.small || p.dyes.size)) return true
    return false
  }

  /** How soon they are to be read after the card has lost all: those of the one it is, of whoever is dyed, of the rest. */
  get rank(): number {
    if (this.near) return 0
    for (const p of this.pictures.values()) if (p.dyes.size) return 1
    return 2
  }

  /** Somebody of this file is always seen closely (it is the one who plays, or a picture is taken of them) until what is returned is called. */
  closely(): () => void {
    this.near++
    return () => {
      this.near--
      this.nearFor = STAY
    }
  }

  /** One of this file is on the screen, where a block takes so many pixels. */
  seenAt(pixels: number): void {
    if (this.sizes && pixels >= this.sizes.wholeFrom) this.nearFor = STAY
  }

  /** Those that are still on the page are made as large as they are to be, before the card has them. */
  private fit(): Promise<void> {
    return (this.fitting ??= this.makeFit().finally(() => (this.fitting = null)))
  }

  private async makeFit(): Promise<void> {
    for (const p of this.pictures.values()) {
      const image = p.texture.source.data as Image | null
      const share = this.shareOf(p)
      if (!image || p.small || p.share !== 1 || share === 1) continue
      const sized = await smaller(image, share)
      // (the card has it by now: it is a misfit)
      if (p.texture.source.data !== image) sized.close?.()
      else this.place(p, sized, share)
    }
  }

  /** Somebody wants the pictures whole (not tiny ones), until `letGo`. Done when they are there (or could not be had). */
  async hold(): Promise<void> {
    this.holds++
    this.unseen = 0
    for (const p of this.pictures.values()) {
      if (p.aside || p.stay > 0) p.stay = STAY
      p.aside = false
    }
    await this.fit()
    if (this.lacking) await this.again()
    // (what was on its way already may have been for others)
    if (this.lacking && !this.wait) await this.again()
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
    if (this.nearFor > 0) this.nearFor -= seconds
    for (const p of this.pictures.values()) if (p.stay > 0 && (p.stay -= seconds) <= 0) this.spare(p)
  }

  /** How big a picture is, though the tiny one may be in its place now. */
  sizeOf(texture: Texture): Readonly<{ width: number; height: number }> {
    return this.of(texture).size
  }

  /** Something was dyed from it, which `again` does once more when it was only the tiny one, when the card has lost all, or in another size. Returns how to forget that. */
  dyedFrom(texture: Texture, again: Redraw): () => void {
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
      const share = this.shareOf(p)
      const resize = share !== p.share
      if (p.aside ? !(resize && p.dyes.size) : !(p.small || p.gone || others || resize)) {
        image?.close?.()
        continue
      }
      // (read, and could not be unpacked: what there is stays, as when the file could not be read)
      if (!image) {
        if (!this.wait) log.warn(`picture ${n} of ${shortly(from)} could not be unpacked`)
        this.wait = RETRY
        continue
      }
      const sized = await smaller(image, share)
      if (this.closed) return sized.close?.()
      this.place(p, sized, share)
      if (!p.stale && !(resize && p.dyes.size)) continue
      p.stale = false
      for (const again of p.dyes) again(p.size)
      this.spare(p)
    }
  }

  private place(p: Picture, image: Image, share: number): void {
    this.put(p, image)
    p.share = share
    p.size = { width: image.width, height: image.height }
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

  free(): void {
    for (const { texture } of this.pictures.values()) texture.dispose()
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
  /** …and how large the characters' are. */
  readonly sizes: Sizes = { color: 1, relief: 1, wholeFrom: Infinity }
  private since = 0
  /** One is being made larger or smaller: others wait, so that the page never has many of them at once. */
  private sizing = false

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
      else if (set.queued) continue
      else if (set.resting && set.seen) this.bring(set)
      else if (!this.sizing && set.seen && set.misfit) this.resize(set)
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

  /** (Nobody waits for it: what is in their places will do till then.) */
  private resize(set: PictureSet): void {
    this.sizing = true
    void set.again().finally(() => (this.sizing = false))
  }

  /** Whatever `what` is drawn with is there, however long it was not drawn, and whole if it is to be: for a picture that is taken once. */
  async ready(what: { traverse(fn: (o: object) => void): void }): Promise<void> {
    const wanted = new Set<PictureSet>()
    what.traverse((o) => {
      const { material } = o as { material?: Maps | Maps[] }
      for (const m of material ? [material].flat() : [])
        for (const map of [m.map, m.normalMap]) if (map) for (const set of this.sets) if (set.lacking && set.has(map)) wanted.add(set)
    })
    await Promise.all([...wanted].map((set) => set.again()))
  }

  /** What the graphics card has of them is given back. */
  letGo(): void {
    for (const set of this.sets) set.free()
  }

  /** The graphics card has lost all it had: who matters most has theirs first (`rank`), not all at once. */
  readAgain(): void {
    const lost = [...this.sets].filter((set) => set.lost())
    let before = null as Promise<unknown> | null
    for (const rank of [0, 1, 2]) {
      const sets = lost.filter((set) => set.rank === rank)
      if (!sets.length) continue
      for (const set of sets) set.queued = true
      const turn = before
      const read = (set: PictureSet) => ((set.queued = false), set.again())
      before = Promise.all(sets.map((set) => this.loads.track(turn ? turn.then(() => read(set)) : read(set))))
    }
  }

  /** For the console: what each file's pictures take. */
  list(): Array<{ file: string; megabytes: number; resting: boolean; unseen: number }> {
    return [...this.sets]
      .map((s) => ({
        file: shortly(s.url),
        megabytes: s.megabytes,
        resting: s.resting,
        unseen: s.unseen,
      }))
      .sort((a, b) => b.megabytes - a.megabytes)
  }
}
