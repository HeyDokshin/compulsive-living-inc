/**
 * The pictures of the models' files. Unpacked they are the heaviest thing there is (a 2048 px one is 16 MB, and a third
 * more on the graphics card), so of each there is as little as will do:
 * - nobody looks at them on the page once the card has its own copy: they are let go of then;
 * - those of a file nothing of which has been drawn for a while give way to tiny ones, and are read again as soon as
 *   something of it is drawn. Whoever holds a thing of that file need not know: it is never without a picture.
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

type Image = CanvasImageSource & { width: number; height: number; close?(): void }

/** What is on the page of a picture; `size`: how big it is on the card (`renderStats.ts` counts its memory by that). */
interface Picture {
  texture: Texture
  tiny: Image | null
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
  /** The tiny ones are in their places. */
  resting = false
  /** They could not be read: nobody asks for them for so long (seconds). */
  wait = 0
  private reading: Promise<void> | null = null
  private closed = false

  private constructor(
    /** Where they are read from. */
    public url: string,
    /** By their number in the file. */
    private readonly pictures: ReadonlyMap<number, Picture>,
    private readonly read: typeof readPictures,
  ) {
    for (const { texture, tiny } of pictures.values()) {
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
        Texture.prototype.updateMatrix.call(texture)
      }
    }
  }

  /** The pictures `parser` has read, by their number in its file. */
  static async of(parser: Pick<GLTFParser, 'associations'>, url: string, read = readPictures): Promise<PictureSet> {
    const pictures = new Map<number, Picture>()
    for (const [of, { textures: n }] of parser.associations as Map<object, { textures?: number }>)
      if (n !== undefined && (of as Texture).isTexture) pictures.set(n, { texture: of as Texture, tiny: await tinyOf((of as Texture).image) })
    return new PictureSet(url, pictures, read)
  }

  has(texture: Texture): boolean {
    for (const p of this.pictures.values()) if (p.texture === texture) return true
    return false
  }

  /** The tiny ones take their places. */
  rest(): void {
    if (this.resting || this.reading || !this.pictures.size) return
    for (const { tiny } of this.pictures.values()) if (!tiny) return
    this.shrink()
  }

  private shrink(): void {
    this.resting = true
    for (const { texture, tiny } of this.pictures.values()) if (tiny) this.put(texture, tiny)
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
    this.resting = false
    this.unseen = 0
    for (const [n, { texture }] of this.pictures) {
      const image = fresh[n]?.image as Image | undefined
      if (image) this.put(texture, image)
    }
  }

  private put(texture: Texture, image: Image): void {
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
      const { material } = o as { material?: { map?: Texture | null } | Array<{ map?: Texture | null }> }
      for (const m of material ? [material].flat() : []) if (m.map) for (const set of this.sets) if (set.resting && set.has(m.map)) wanted.add(set)
    })
    await Promise.all([...wanted].map((set) => set.again()))
  }

  /** The graphics card has lost all it had (the tiny ones are still on the page). */
  readAgain(): void {
    for (const set of this.sets) if (!set.resting) void this.loads.track(set.again())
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
