import type { Material } from 'three'

/** Trees drawn some other way than by the material `leafMaterial` made: with nodes (leafNodes.ts). */
export interface TreeLooks {
  /** In place of a tree's material out on the island (none: it is no tree's). */
  of(base: Material): Material | undefined
  /** The same with holes: on its way to another copy, or (`window`) opened round who is followed. */
  open(material: Material, window: boolean): Material | undefined
}

/** What the trees in batches are drawn with now (null: with their own materials); set by `NodeMaterials`. */
export const treeLooks: { now: TreeLooks | null } = { now: null }
