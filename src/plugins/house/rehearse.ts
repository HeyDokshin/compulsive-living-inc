/** The first visit home: what the house is drawn with is made ready while the island loads, its owner still outside. */
import type { PluginApi, Services } from '@sdk'
import type { HouseConfig } from './config'

type Kit = Services['rooms:kit']

export function rehearseHome(api: PluginApi, cfg: HouseConfig, home: () => Parameters<Kit['rehearse']>[0]): void {
  api.events.on('session:started', () => {
    if (!cfg.rehearse || api.interiors.current !== null) return
    const pieces = api.services.get('decor:pieces')
    const models: Array<{ ref: string; palette?: Record<string, string> }> = []
    for (const { piece, variant } of cfg.starter) {
      const p = pieces.get(piece)
      const v = p?.variants.find((one) => one.id === variant)
      if (p && v) models.push({ ref: p.model, palette: v.palette })
    }
    api.services.get('rooms:kit').rehearse(home(), models)
  })
}
