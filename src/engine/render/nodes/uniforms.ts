import { reference, renderGroup, uniform } from 'three/tsl'
import { Matrix4, Vector4, type Color, type Texture, type Vector2, type Vector3 } from 'three'
import type { Node } from 'three/webgpu'

/**
 * The shared uniforms (`SceneUniforms`) as nodes. The `{ value }` objects stay as they are: a node reads the value anew
 * for every draw, so one write reaches the GLSL materials and the node ones alike. One node for each object: asked for
 * twice, it is the same.
 */
const made = new WeakMap<object, Node>()

function once<N extends Node>(shared: object, make: () => N): N {
  let node = made.get(shared)
  if (!node) made.set(shared, (node = make()))
  return node as N
}

const following = <const T extends string>(shared: object, type: T): Node<T> =>
  once(shared, () => {
    const node = reference('value', type, shared).setGroup(renderGroup)
    // (three gives it its uniform as the first shader is made, and a material's key goes by the nodes inside its nodes: it
    // would be another one from then on, and the same shader made twice)
    ;(node as unknown as { updateValue(): void }).updateValue()
    return node as unknown as Node<T>
  })

export const floatOf = (shared: { value: number }): Node<'float'> => following(shared, 'float')
export const vec2Of = (shared: { value: Vector2 }): Node<'vec2'> => following(shared, 'vec2')
export const vec3Of = (shared: { value: Vector3 }): Node<'vec3'> => following(shared, 'vec3')
export const vec4Of = (shared: { value: Vector4 }): Node<'vec4'> => following(shared, 'vec4')
export const intOf = (shared: { value: number }): Node<'int'> => following(shared, 'int')
export const colorOf = (shared: { value: Color }): Node<'color'> => following(shared, 'color')
export const mat4Of = (shared: { value: Matrix4 }): Node<'mat4'> => following(shared, 'mat4')
/** A texture that may be swapped for another of the same kind later. */
export const textureOf = (shared: { value: Texture }): Node<'texture'> => following(shared, 'texture')

/** Up to four plain numbers in a list (`uGust`, a colour), the rest 0: as they are, a node would take them for a list. */
export const numbersOf = (shared: { value: ArrayLike<number> }): Node<'vec4'> =>
  once(shared, () => {
    const read = (to: Vector4) => {
      const from = shared.value
      return to.set(from[0] ?? 0, from[1] ?? 0, from[2] ?? 0, from[3] ?? 0)
    }
    return uniform(read(new Vector4()))
      .setGroup(renderGroup)
      .onRenderUpdate((_frame, self) => void read(self.value as Vector4))
  })

const lists = new WeakMap<object, Node<'mat4'>[]>()

/** A list of things of `size` numbers each (`uLitZone`), four to a matrix, a column for each: written with nothing made anew. */
export function foursOf(shared: { value: ArrayLike<number> }, size: 3 | 4, matrices: number): Node<'mat4'>[] {
  let list = lists.get(shared)
  if (!list) {
    list = Array.from({ length: matrices }, (_, m) =>
      uniform(new Matrix4())
        .setGroup(renderGroup)
        .onRenderUpdate((_frame, self) => {
          const { elements } = self.value as Matrix4
          for (let i = 0; i < 4; i++) for (let k = 0; k < size; k++) elements[i * 4 + k] = shared.value[(m * 4 + i) * size + k] ?? 0
        }),
    )
    lists.set(shared, list)
  }
  return list
}

/** One number of the four, or a column of a matrix, told by a number worked out in the shader. */
export const nth = <T extends 'vec4' | 'mat4'>(of: Node<T>, i: Node<'int'>) =>
  (of as unknown as { element(i: Node<'int'>): Node<T extends 'mat4' ? 'vec4' : 'float'> }).element(i)
