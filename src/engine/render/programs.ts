import type { WebGLRenderer } from 'three'

const kept = new WeakSet<object>()

/**
 * Keep the shader programs there are now for as long as the page lives. three throws a program away with its last
 * material, and a room is built anew each time it is entered: its dozen programs were linked again at every visit,
 * a long frame each time. There are as many as there are kinds of materials, not things.
 */
export function keepPrograms(renderer: Pick<WebGLRenderer, 'info'>): void {
  for (const p of renderer.info.programs ?? []) {
    if (kept.has(p)) continue
    kept.add(p)
    p.usedTimes++
  }
}
