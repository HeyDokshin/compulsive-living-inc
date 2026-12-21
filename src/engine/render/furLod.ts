import { DynamicDrawUsage, InstancedBufferAttribute, type InstancedMesh } from 'three'

/** Fur geometry and materials are shared by rigs. Only the instance stream is private.
 * R stores strand coverage, G stores height. An incoming layer starts at the previous
 * tip, so the remaining shells never jump when the integer draw count changes.
 */
export function setFurBudget(mesh: InstancedMesh, budget: number): void {
  const capacity = mesh.instanceMatrix.count
  const layers = Math.max(0, Math.min(capacity, budget))
  const count = Math.ceil(layers)
  mesh.count = count
  mesh.visible = count > 0
  if (!count) return
  if (!mesh.instanceColor) {
    mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage)
  } else if (mesh.userData.furBudget === layers) return
  mesh.userData.furBudget = layers
  for (let i = 0; i < count; i++) {
    const coverage = Math.min(1, layers - i)
    mesh.instanceColor.setXYZ(i, coverage, (i + coverage) / Math.max(2, layers), 1)
  }
  mesh.instanceColor.needsUpdate = true
}
