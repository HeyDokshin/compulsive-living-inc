import type { PluginApi } from '@sdk'

/** How many things the island has at so many per 1000 cells one can stand on: a bigger island has more of them, as thick on the ground. */
export const onLand = (api: PluginApi, density: number): number => Math.round((api.placement.land / 1000) * density)
