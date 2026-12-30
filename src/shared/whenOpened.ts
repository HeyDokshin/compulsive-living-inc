/** What is to be watched in a place begins when one sees it: not behind the veil or the title that is still up. */
import type { PluginApi } from '../engine/plugins/PluginApi'

/** Returns: do this once the player is shown the place `id`. Shown another place first, or asked for something else, it is not done. */
export function whenOpened(api: Pick<PluginApi, 'events'>): (id: string, begin: () => void) => void {
  let coming: { id: string; begin: () => void } | null = null
  api.events.on('place:opened', ({ id }) => {
    const now = coming
    coming = null
    if (now?.id === id) now.begin()
  })
  return (id, begin) => void (coming = { id, begin })
}
