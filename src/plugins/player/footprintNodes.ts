/** The wet prints of shoes made of nodes: as `footprints.ts` has them in GLSL, each as strong as it is by now (`shown`). */
import type { NodeKit } from '@sdk'

type F = ReturnType<NodeKit['follow']['float']>

const made = new WeakMap<NodeKit, F>()

export function footprintNodes(kit: NodeKit, look: NonNullable<Parameters<NodeKit['basic']>[0]>): ReturnType<NodeKit['basic']> {
  const { attribute, materialOpacity } = kit.tsl
  // (one for all: a material's program goes by the nodes it is made of)
  let opacity = made.get(kit)
  if (!opacity) made.set(kit, (opacity = materialOpacity.mul(attribute('shown', 'float') as unknown as F)))
  const material = kit.basic(look)
  material.opacityNode = opacity
  return material
}
