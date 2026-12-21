import type { Texture } from 'three'

/** Worn ground (trails): one byte per column, where the island's corner is and how big it is; off when 0. */
export const createWearUniforms = () => ({
  uWear: { value: null as Texture | null },
  uWearOn: { value: 0 },
  uWearOrigin: { value: [0, 0] as [number, number] },
  uWearSize: { value: [1, 1] as [number, number] },
})
