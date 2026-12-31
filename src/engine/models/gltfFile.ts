/** Reads a .glb: the whole of it, or only what is wanted, so that nothing else of it is unpacked. */
import type { Texture } from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { readFile } from '../assets/files'

/**
 * `body`: no clips. `motion`: the clips and the bones they are for, no meshes and pictures. `frame`: only where things
 * stand, each with the number of its mesh (`userData.shape`), which its parser reads when asked.
 */
export type GltfPart = 'body' | 'motion' | 'frame'

interface GltfJson {
  nodes?: Array<{ mesh?: number; skin?: number; extras?: object }>
  animations?: unknown[]
}

/** Strike out of a file's list of contents what is not wanted (its loader reads only what is on the list). */
export function onlyPart(json: GltfJson, part: GltfPart): void {
  if (part !== 'motion') delete json.animations
  if (part !== 'body')
    for (const node of json.nodes ?? []) {
      if (part === 'frame' && node.mesh !== undefined) node.extras = { ...node.extras, shape: node.mesh }
      // (the list of skins stays: it says which nodes are bones)
      delete node.mesh
      delete node.skin
    }
}

/** The pictures of a file, in its order. */
export async function readPictures(url: string): Promise<Texture[]> {
  const { parser } = await readGltf(url, 'frame')
  return (await parser.getDependencies('texture')) as Texture[]
}

export async function readGltf(url: string, part?: GltfPart): Promise<GLTF> {
  // files come compressed (EXT_meshopt_compression: the decoder's wasm is inline, fine over file://)
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  if (part)
    loader.register((parser) => {
      onlyPart(parser.json as GltfJson, part)
      return { name: 'part' }
    })
  return loader.parseAsync(await readFile(url), '')
}
