/**
 * The pictures of the models' files. Unpacked they are the heaviest thing on the page (a 2048 px one is 16 MB), and
 * nobody looks at them once the graphics card has its own copy: they are let go of then, and read from the file again
 * if the card has lost its copy or another size of them is wanted.
 */
import type { Texture } from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { createLogger } from '../util/log'
import { readPictures } from './gltfFile'

const log = createLogger('pictures')

/** The pictures of one file, by their number in it. */
export interface PictureSet {
  /** Where they are read from. */
  url: string
  textures: ReadonlyMap<number, Texture>
}

/** A picture that is on the graphics card alone still says how big it is (for the count of its memory). */
export interface PictureSize {
  width: number
  height: number
}

/** Let go of a picture as soon as it has been handed over. */
export function letGoOnceDrawn(texture: Texture): void {
  texture.onUpdate = () => {
    const image = texture.image as (PictureSize & { close?(): void }) | null
    if (!image) return
    texture.userData.size = { width: image.width, height: image.height } satisfies PictureSize
    // (three does not ask for it again: what it has uploaded it knows by the version)
    texture.source.data = null
    image.close?.()
  }
}

/** The pictures a file has brought, from now on let go of once they are drawn. */
export function picturesOf(gltf: GLTF, url: string): PictureSet {
  const textures = new Map<number, Texture>()
  for (const [of, { textures: n }] of gltf.parser.associations as Map<object, { textures?: number }>) {
    if (n === undefined || !(of as Texture).isTexture) continue
    textures.set(n, of as Texture)
    letGoOnceDrawn(of as Texture)
  }
  return { url, textures }
}

/** Read them again from their file, or from another that has the same ones in another size. */
export async function readAgain(set: PictureSet, url = set.url, read = readPictures): Promise<void> {
  let fresh: Texture[]
  try {
    fresh = await read(url)
  } catch (e) {
    return log.warn('pictures could not be read again:', e)
  }
  set.url = url
  for (const [n, texture] of set.textures) {
    const image: unknown = fresh[n]?.image
    if (!image) continue
    // (another size does not fit into the room the old one has on the card)
    texture.dispose()
    texture.source.data = image
    texture.needsUpdate = true
  }
}
