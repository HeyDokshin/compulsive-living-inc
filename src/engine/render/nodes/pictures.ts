import { Data3DTexture, Texture } from 'three'
import { Texture3DNode, TextureNode, type Node, type NodeBuilder } from 'three/webgpu'

/**
 * Textures read at the coordinates given, as in GLSL. three asks before each reading whether the picture has to be turned
 * over, by a uniform it works out for every draw; ours never have (what is drawn into is read by `ShadowDepth`, pcss.ts).
 */
class Picture extends (TextureNode as unknown as new (value: Texture) => Reads<'vec2'>) {
  static get type(): string {
    return 'Picture'
  }
  setupUV(_builder: NodeBuilder, uv: Node): Node {
    return uv
  }
}
class Volume extends (Texture3DNode as unknown as new (value: Texture) => Reads<'vec3'>) {
  static get type(): string {
    return 'Volume'
  }
  setupUV(_builder: NodeBuilder, uv: Node): Node {
    return uv
  }
}

type Read = Node<'vec4'> & { level(level: number): Node<'vec4'>; bias(levels: number): Node<'vec4'> }
/** What three's typings leave out of a texture's node. */
export type Reads<At extends 'vec2' | 'vec3'> = Node<'vec4'> & {
  mergeable: boolean
  sample(at: Node<At>): Read
  load(at: Node<'ivec2'>): Node<'vec4'>
}

const made = new WeakMap<object, Node>()

/** A shared `{ value }` that holds a texture, or none yet, or another one later: read anew at every draw. */
function following<N extends Reads<'vec2'> | Reads<'vec3'>>(shared: { value: Texture | null }, make: () => N, none: Texture): N {
  let node = made.get(shared) as N | undefined
  if (!node) {
    node = make()
    // (two that happen to hold one texture while a shader is made are two still)
    node.mergeable = false
    Object.defineProperty(node, 'value', { get: () => shared.value ?? none, set: () => {} })
    made.set(shared, node)
  }
  return node
}

const [EMPTY, HOLLOW] = [new Texture(), new Data3DTexture()]
export const pictureOf = (shared: { value: Texture | null }): Reads<'vec2'> => following(shared, () => new Picture(EMPTY), EMPTY)
export const volumeOf = (shared: { value: Texture | null }): Reads<'vec3'> => following(shared, () => new Volume(HOLLOW), HOLLOW)
