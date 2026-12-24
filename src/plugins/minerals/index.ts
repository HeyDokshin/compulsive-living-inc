/**
 * Minerals: a rock you hit now and then gives up something rare — a crystal, an agate. They are species
 * of the collections (content/minerals/collection.species.json5): a page in the encyclopedia, a place in
 * the museum, and material for the workbench.
 */
import { definePlugin, z, registerStrings } from '@sdk'
import english from './minerals.en.json'

// English under the Russian text: the stones and what is made of them
registerStrings('en', english)

const Config = z.object({
  /** Chance that a blow which broke something off also brings out a mineral. */
  chance: z.number().min(0).max(1).default(0.09).meta({ step: 0.01 }),
})

export default definePlugin({
  id: 'minerals',
  version: '0.1.0',
  description: 'Минералы: редкие находки в камнях — для верстака, музея и энциклопедии',
  dependsOn: ['nature', 'collection'],

  setup(api) {
    const cfg = api.config.define(Config)
    api.events.on('nature:rock_hit', ({ actor, at }) => {
      if (api.random() >= cfg.chance) return
      const catalog = api.services.get('collection:catalog')
      const found = catalog.pick('mineral', undefined)
      if (found) catalog.celebrate(actor, found.id, at)
    })
  },
})
