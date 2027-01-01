import { AttributeNode, TextureNode, type Node, type NodeBuilder } from 'three/webgpu'
import type { Texture } from 'three'

/** What a node asks of its builder, and what the bases below have, that three's typings leave out. */
export interface Builder extends NodeBuilder {
  readonly shaderStage: 'vertex' | 'fragment' | 'compute' | null
  /** WebGL: the first row of a picture is its lowest. */
  isFlipY(): boolean
  getAttribute(name: string, type: string): { readonly name: string }
  hasGeometryAttribute(name: string): boolean
  /** By facets: by the material's wish, or for want of normals. */
  isFlatShading(): boolean
}

export const AttributeBase = AttributeNode as unknown as {
  new (
    name: string,
    type: string,
  ): Node & { getNodeType(builder: NodeBuilder): string; getAttributeName(builder: NodeBuilder): string; generate(builder: NodeBuilder): string }
}

export const TextureBase = TextureNode as unknown as {
  new (value: Texture): Node & {
    setupUV(builder: NodeBuilder, uv: Node): Node
    /** The reading itself, as text: of which texture, where, and all else it may be told. */
    generateSnippet(builder: NodeBuilder, texture: string, uv: string, ...more: unknown[]): string
    sample(uv: Node<'vec2'>): { level(level: number): Node<'vec4'> }
  }
}
