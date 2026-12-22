import type { BufferGeometry, Material, Object3D, Texture } from 'three'

/** The slots of a material where a texture of the plugin's own making sits. */
const SLOTS = ['map', 'alphaMap', 'normalMap', 'emissiveMap', 'roughnessMap'] as const

/** Mark what is lent, not given: a texture or geometry from an engine cache stays when its borrower is released. */
export function shared<T extends Texture | BufferGeometry | Material>(thing: T): T {
  thing.userData.shared = true
  return thing
}

/**
 * Free what an object taken out of the scene held on the graphics card: geometries, materials and the textures drawn
 * for them (canvas and data textures), all through it. What is marked `userData.shared` stays, and so does a part that
 * knows how to free itself (`userData.dispose`, as the engine's models do): that is called instead, once.
 */
export function release(root: Object3D): void {
  const own = root.userData.dispose as (() => void) | undefined
  if (own) {
    if (!root.userData.disposed) {
      root.userData.disposed = true
      own()
    }
    return
  }
  const part = root as Object3D & { geometry?: BufferGeometry; material?: Material | Material[] }
  if (part.geometry && !part.geometry.userData.shared) part.geometry.dispose()
  const mats = Array.isArray(part.material) ? part.material : part.material ? [part.material] : []
  for (const m of mats) {
    if (m.userData.shared) continue
    for (const slot of SLOTS) {
      const t = (m as unknown as Record<string, Texture | null | undefined>)[slot]
      if (t && !t.userData.shared && ((t as { isCanvasTexture?: boolean }).isCanvasTexture || (t as { isDataTexture?: boolean }).isDataTexture)) t.dispose()
    }
    m.dispose()
  }
  for (const child of root.children) release(child)
}
