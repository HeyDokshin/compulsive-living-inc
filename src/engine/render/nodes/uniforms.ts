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
  once(shared, () => reference('value', type, shared).setGroup(renderGroup) as unknown as Node<T>)

export const floatOf = (shared: { value: number }): Node<'float'> => following(shared, 'float')
export const vec2Of = (shared: { value: Vector2 }): Node<'vec2'> => following(shared, 'vec2')
export const vec3Of = (shared: { value: Vector3 }): Node<'vec3'> => following(shared, 'vec3')
export const vec4Of = (shared: { value: Vector4 }): Node<'vec4'> => following(shared, 'vec4')
export const intOf = (shared: { value: number }): Node<'int'> => following(shared, 'int')
export const colorOf = (shared: { value: Color }): Node<'color'> => following(shared, 'color')
export const mat4Of = (shared: { value: Matrix4 }): Node<'mat4'> => following(shared, 'mat4')
/** A texture that may be swapped for another of the same kind later. */
export const textureOf = (shared: { value: Texture }): Node<'texture'> => following(shared, 'texture')

/** Four plain numbers (`uGust`): as they are, a node would take them for a list. */
export const numbersOf = (shared: { value: readonly number[] }): Node<'vec4'> =>
  once(shared, () =>
    uniform(new Vector4().fromArray(shared.value as number[]))
      .setGroup(renderGroup)
      .onRenderUpdate((_frame, self) => void (self.value as Vector4).fromArray(shared.value as number[])),
  )

/** A list of at most four things of `size` numbers each (`uLampAt`), a column for each. */
export const fourOf = (shared: { value: ArrayLike<number> }, size: 3 | 4): Node<'mat4'> =>
  once(shared, () =>
    uniform(new Matrix4())
      .setGroup(renderGroup)
      .onRenderUpdate((_frame, self) => {
        const { elements } = self.value as Matrix4
        for (let i = 0; i < 4; i++) for (let k = 0; k < size; k++) elements[i * 4 + k] = shared.value[i * size + k] ?? 0
      }),
  )
