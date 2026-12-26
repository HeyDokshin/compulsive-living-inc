/** The first visit home: what the house is drawn with is made ready while its owner is still outside. */
import type { PluginApi, Services } from '@sdk'
import type { HouseConfig } from './config'

type Kit = Services['rooms:kit']

export function rehearseHome(api: PluginApi, cfg: HouseConfig, home: () => Parameters<Kit['rehearse']>[0]): void {
  let wait = 0
  api.events.on('session:started', () => void (wait = cfg.rehearseAfter))
  api.systems.add({
    id: 'rehearse',
    phase: 'frame',
    run: ({ dt }) => {
      if (wait <= 0 || (wait -= dt) > 0 || api.interiors.current !== null) return
      const pieces = api.services.get('decor:pieces')
      const models: Array<{ ref: string; palette?: Record<string, string> }> = []
      for (const { piece, variant } of cfg.starter) {
        const p = pieces.get(piece)
        const v = p?.variants.find((one) => one.id === variant)
        if (p && v) models.push({ ref: p.model, palette: v.palette })
      }
      api.services.get('rooms:kit').rehearse(home(), models)
    },
  })
}
